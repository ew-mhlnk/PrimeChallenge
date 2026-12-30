"""Корт, стадия и «не раньше» для матчей Дейли: берём из расписания с сайта тура (schedule_matches).

В сам матч Дейли ничего не пишем: его ведёт API-Tennis, а расписание живёт своей жизнью и может поменяться.
Матчи связываем по паре игроков и дню.
"""
from __future__ import annotations

import re
from datetime import timedelta, timezone
from typing import Optional

import pytz
from sqlalchemy.orm import Session

from database.models import DailyMatch, ScheduleMatch

MSK = pytz.timezone("Europe/Moscow")


def _pair(a: Optional[int], b: Optional[int]) -> Optional[frozenset]:
    return frozenset((a, b)) if a and b and a != b else None


def _site_pair(m: ScheduleMatch) -> Optional[frozenset]:
    ids = [side[0].get("player_id") if len(side or []) == 1 else None for side in (m.side1, m.side2)]
    return _pair(*ids)


def places(db: Session, matches: list[DailyMatch]) -> dict[str, dict]:
    """ID матча Дейли -> {court, stage, group, not_before}. Матчей, которых нет в расписании, здесь нет."""
    dated = [m for m in matches if m.start_time and _pair(m.player1_id, m.player2_id)]
    if not dated:
        return {}
    first, last = min(m.start_time for m in dated).date(), max(m.start_time for m in dated).date()
    near = timedelta(days=1)  # день на сайте местный, в Дейли московский
    site: dict[frozenset, list[ScheduleMatch]] = {}
    for s in db.query(ScheduleMatch).filter(ScheduleMatch.kind == "singles",
                                            ScheduleMatch.day.between(first - near, last + near)):
        pair = _site_pair(s)
        if pair:
            site.setdefault(pair, []).append(s)
    out = {}
    for m in dated:
        day = m.start_time.date()
        found = [s for s in site.get(_pair(m.player1_id, m.player2_id), []) if abs(s.day - day) <= near]
        if not found:
            continue
        s = min(found, key=lambda x: abs(x.day - day))
        group = re.search(r"\bGroup ([A-Z])\b", s.round or "")
        starts = s.starts_at
        if starts and not starts.tzinfo:
            starts = starts.replace(tzinfo=timezone.utc)
        out[m.id] = {"court": s.court, "stage": s.stage, "group": group[1] if group else None,
                     "not_before": starts.astimezone(MSK).strftime("%H:%M") if s.not_before and starts else None}
    return out
