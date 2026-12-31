"""Корт, стадия и время для матчей Дейли: берём из расписания с сайта тура (schedule_matches).

В сам матч Дейли ничего не пишем: его ведёт API-Tennis, а расписание живёт своей жизнью и может поменяться.
Матчи связываем по паре игроков и дню.
"""
from __future__ import annotations

import re
from datetime import timedelta
from typing import Optional

import pytz
from sqlalchemy import func, or_
from sqlalchemy.orm import Session

from database.models import DailyMatch, Player, ScheduleMatch
from services.site_schedule import _tokens, same_name

MSK = pytz.timezone("Europe/Moscow")


def _daily_players(db: Session, matches: list[DailyMatch]) -> dict[str, list[dict]]:
    """ID матча -> две стороны {id, names}. Матч могли вписать руками без игрока, тогда ищем по тексту."""
    ids = {i for m in matches for i in (m.player1_id, m.player2_id) if i}
    texts = {_plain(n) for m in matches for i, n in ((m.player1_id, m.player1), (m.player2_id, m.player2)) if not i and n}
    by_id, by_text = {}, {}
    for p in db.query(Player).filter(or_(Player.id.in_(ids), func.lower(Player.name_ru).in_(texts))):
        by_id[p.id] = p.name_en
        by_text.setdefault(_plain(p.name_ru), []).append(p.name_en)

    def side(pid: Optional[int], text: Optional[str]) -> dict:
        names = [by_id[pid]] if pid in by_id else [*by_text.get(_plain(text), []), _plain(text)]
        return {"id": pid, "names": [n for n in names if n]}
    return {m.id: [side(m.player1_id, m.player1), side(m.player2_id, m.player2)] for m in matches}


def _plain(name: Optional[str]) -> str:
    return re.sub(r"[^\w\s.'’-]", "", name or "").strip().lower()


def _likeness(ours: dict, site: dict) -> int:
    """2: тот же игрок, 1: совпала только фамилия или другое слово имени, 0: другой человек.
    Одной записи в справочнике мало: API пишет «Alexander», сайт тура «Aleksandr», а игрок бывает заведён дважды."""
    if ours["id"] and ours["id"] == site.get("player_id"):
        return 2
    there = _tokens(site["name"])
    turned = " ".join(there[1:] + there[:1])  # Wang Xinyu -> Xinyu Wang
    if any(same_name(n, site["name"]) or same_name(n, turned) for n in ours["names"]):
        return 2
    return int(any(len(w) > 2 and w in there for n in ours["names"] for w in _tokens(n)))


def _same_match(ours: list[dict], s: ScheduleMatch) -> int:
    """Насколько пара похожа, 0 — это не она. Одного игрока узнать надо точно, у второго хватит фамилии."""
    if len(s.side1 or []) != 1 or len(s.side2 or []) != 1:
        return 0
    best = 0
    for a, b in ((s.side1[0], s.side2[0]), (s.side2[0], s.side1[0])):
        x, y = _likeness(ours[0], a), _likeness(ours[1], b)
        if x and y and x + y > 2:
            best = max(best, x + y)
    return best


def site_matches(db: Session, matches: list[DailyMatch]) -> dict[str, ScheduleMatch]:
    """ID матча Дейли -> тот же матч в расписании с сайта тура. Матчей, которых нет в расписании, здесь нет."""
    dated = [m for m in matches if m.start_time]
    if not dated:
        return {}
    first, last = min(m.start_time for m in dated).date(), max(m.start_time for m in dated).date()
    near = timedelta(days=1)  # день на сайте местный, в Дейли московский
    site = db.query(ScheduleMatch).filter(ScheduleMatch.kind == "singles",
                                          ScheduleMatch.day.between(first - near, last + near)).all()
    if not site:
        return {}
    players = _daily_players(db, dated)
    out = {}
    for m in dated:
        day = m.start_time.date()
        found = [(score, s) for s in site if abs(s.day - day) <= near and (score := _same_match(players[m.id], s))]
        if not found:
            continue
        out[m.id] = min(found, key=lambda x: (-x[0], abs(x[1].day - day)))[1]
    return out


def places(db: Session, matches: list[DailyMatch]) -> dict[str, dict]:
    """ID матча Дейли -> {court, stage, group, time, not_before}. time по Москве."""
    out = {}
    for mid, s in site_matches(db, matches).items():
        group = re.search(r"\bGroup ([A-Z])\b", s.round or "")
        out[mid] = {"court": s.court, "stage": s.stage, "group": group[1] if group else None,
                    "time": s.expected_at.astimezone(MSK).strftime("%H:%M") if s.expected_at else None,
                    "not_before": s.not_before}
    return out
