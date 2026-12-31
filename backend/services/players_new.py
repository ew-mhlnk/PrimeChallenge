"""Кого из расписания нет в справочнике игроков: админка предлагает добавить.

Берём те же матчи, что пост и Дейли: без квалификации, 125 и Кубка Дэвиса. Прошёл квалификацию — появится сам.
Сюда же попадают игроки, которых завела загрузка из API без русского имени.
Русское имя ищем на листе Players, потом в остальных наших списках. Не нашли: вписывает админ.
"""
from __future__ import annotations

import re
from collections import defaultdict
from datetime import date, datetime, timedelta, timezone
from typing import Optional

from fastapi import HTTPException
from sqlalchemy.orm import Session

from database.models import Player, PlayerAlias, ScheduleMatch, ScheduleTerm, Tournament
from services.match_filter import wanted_schedule
from services.player_directory import _letters, _norm, _short_ru, iso_country
from services.players_import import add_alias
from services.players_sheet import SHORT
from services.schedule_notify import MONTHS
from services.schedule_post import _CYRILLIC, _NOBODY, _SHORT_RU, Names, flag, term_key
from services.season_players import SIDE_BY_NAME
from services.site_schedule import find_player_id
from services.team_event import TEAM_TOUR

DAYS_BACK = 14


def _clean(name: str) -> str:
    return " ".join(re.sub(r"\(\d+\)", " ", name).split())


def _matches(db: Session, today: date) -> list[tuple[ScheduleMatch, Tournament]]:
    rows = (db.query(ScheduleMatch, Tournament).join(Tournament, Tournament.id == ScheduleMatch.tournament_id)
            .filter(ScheduleMatch.day >= today - timedelta(days=DAYS_BACK), ScheduleMatch.status != "cancelled")
            .order_by(ScheduleMatch.day.desc(), ScheduleMatch.id).all())
    return wanted_schedule(db, rows)


def _tour(name: str, t: Tournament) -> Optional[str]:
    if t.tag in ("ATP", "WTA"):
        return t.tag
    side = SIDE_BY_NAME.get(name.lower()) or SIDE_BY_NAME.get(name.lower().split()[0])
    return {"m": "ATP", "w": "WTA"}.get(side or "")


def _similar(name: str, country: str, players: list[Player], aliases: dict[int, list[str]]) -> list[Player]:
    """Кем из справочника он может быть: те же буквы имени или та же фамилия, а страна не противоречит."""
    words, letters, exact, near = _norm(name).split(), _letters(name), [], []
    for p in players:
        if any(_letters(n) == letters for n in (p.name_en, *aliases.get(p.id, []))):
            exact.append(p)
            continue
        theirs, home = _norm(p.name_en).split(), iso_country(p.country)
        if not theirs or (country and home and country != home):
            continue
        same_initial = theirs[0][0] == words[0][0]
        surname = theirs[-1] == words[-1] and (same_initial or bool(country and home))
        # «Irina-Camelia Begu-Crivoi» и «I. Begu», «Daniel Merida Aguilar» и «Daniel Merida»
        part = same_initial and len(theirs[-1]) > 2 and (theirs[-1] in words[1:] or words[-1] in theirs[1:])
        if surname or part:
            near.append(p)
    return exact or near


def candidates(db: Session, now: Optional[datetime] = None) -> list[dict]:
    """[{name, country, tour, ru, source, where, player, similar}]. player: запись есть, но без русского имени."""
    rows = _matches(db, (now or datetime.now(timezone.utc)).date())
    players = db.query(Player).filter(Player.tour.is_distinct_from(TEAM_TOUR)).order_by(Player.id).all()
    by_id = {p.id: p for p in players}
    aliases: dict[int, list[str]] = defaultdict(list)
    for pid, alias in db.query(PlayerAlias.player_id, PlayerAlias.alias):
        aliases[pid].append(alias)
    names, found, seen = Names(db), [], set()
    for m, t in rows:
        for p in [*(m.side1 or []), *(m.side2 or [])]:
            name = _clean(p["name"])
            key = _letters(name)
            if not key or name.lower() in _NOBODY or key in seen:
                continue
            seen.add(key)
            ours = by_id.get(p.get("player_id")) or by_id.get(find_player_id(db, name))
            if ours and _CYRILLIC.search(ours.name_ru or ""):
                continue
            person = {"name": name, "country": p.get("country") or (ours.country if ours else None), "player_id": None}
            sheet = names.from_sheet(person, t.tag)
            ru = sheet or names.player(person, t.tag)
            ru = re.sub("[\U0001F1E6-\U0001F1FF]+", "", ru).strip()
            country = iso_country(person["country"]) or iso_country(sheet)
            found.append({
                "name": name, "country": flag(country) or None, "tour": (ours.tour if ours else None) or _tour(name, t),
                "ru": ru if _CYRILLIC.search(ru) else "", "source": "sheet" if sheet else "guess" if _CYRILLIC.search(ru) else None,
                "where": f"{t.name}, {m.day.day} {MONTHS[m.day.month - 1]}",
                "player": ours, "similar": [] if ours else _similar(name, country, players, aliases)[:4]})
    return found


def _pick(db: Session, name: str) -> dict:
    item = next((i for i in candidates(db) if i["name"] == name), None)
    if item is None:
        raise HTTPException(409, "Этот игрок уже есть в базе или пропал из расписания. Обнови список")
    return item


def _relink(db: Session, name: str, player_id: int) -> None:
    """Сразу привязать игрока к матчам: расписание перечитывается, только когда меняется на сайте."""
    key = _letters(name)
    for m in db.query(ScheduleMatch).filter(ScheduleMatch.day >= date.today() - timedelta(days=DAYS_BACK)):
        for side in ("side1", "side2"):
            old = getattr(m, side) or []
            new = [{**p, "player_id": player_id} if _letters(_clean(p["name"])) == key else p for p in old]
            if new != old:
                setattr(m, side, new)


def _short(name: str, ru: str, country: str, from_sheet: bool) -> str:
    """В сетках и Дейли имя короткое: «Т. Коккинис»."""
    return (SHORT.get(name) if from_sheet else None) or _short_ru(ru, country)


def add(db: Session, name: str, ru: str, tour: Optional[str]) -> tuple[Player, bool]:
    """Завести игрока или дописать русское имя тому, кто заведён без него. -> (игрок, новый ли)"""
    item, ru = _pick(db, name), " ".join(ru.split())
    if not _CYRILLIC.search(ru):
        raise HTTPException(400, "Впиши имя по-русски")
    country = iso_country(item["country"])
    from_sheet = item["source"] == "sheet" and ru == item["ru"]
    p, new = item["player"], item["player"] is None
    if new:
        p = Player(name_en=name)
        db.add(p)
    p.name_ru = _short(name, ru, country, from_sheet)
    p.country, p.tour = p.country or item["country"], tour or p.tour
    db.flush()
    if not new:
        add_alias(db, p, name)
    if not from_sheet and " " in ru and not _SHORT_RU.search(ru):
        db.merge(ScheduleTerm(key=term_key(name), ru=ru))  # пост и таблица пишут имя полностью
    _relink(db, name, p.id)
    return p, new


def link(db: Session, name: str, player_id: int) -> Player:
    """Это уже известный игрок, просто имя латиницей другое."""
    item = _pick(db, name)
    p = next((p for p in item["similar"] if p.id == player_id), None)
    if p is None:
        raise HTTPException(409, "Список изменился. Обнови его")
    if not add_alias(db, p, name):
        raise HTTPException(409, "Это имя записано у нескольких игроков. Объедини их на вкладке «Дубли»")
    _relink(db, name, p.id)
    return p
