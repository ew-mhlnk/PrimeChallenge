"""Какие матчи мы показываем: одно правило для Дейли, поста в Telegram, сообщений бота и таблицы.

Не показываем Кубок Дэвиса и Кубок Билли Джин Кинг, турниры 125 и ниже (челленджеры, ITF) и квалификацию любых
турниров, включая Шлемы.

- unwanted_name(*names)            по названию или категории турнира;
- wanted_schedule(db, rows)        оставить нужные строки расписания [(ScheduleMatch, Tournament)];
- hide_unwanted_daily(db, days)    скрыть лишнее в Дейли, вызывает загрузка.

API-Tennis квалификацию часто никак не помечает, поэтому смотрим по порядку:
1) стадия в официальном расписании тура; 2) есть ли игроки в нашей основной сетке; 3) день раньше начала турнира
по нашему календарю. Не хватает данных — матч оставляем.
"""
from __future__ import annotations

import re
from datetime import date, timedelta
from typing import Iterable, Optional

from sqlalchemy import func
from sqlalchemy.orm import Session

from database.models import BracketMatch, DailyMatch, DailyPick, ScheduleMatch, Tournament

# source матча Дейли, который скрыло это правило, а не админ. Такой матч оно же и вернёт, если узнает, что ошиблось
SKIPPED = "skip"

_UNWANTED = re.compile(r"davis cup|billie jean king|world group|challenger|\b(?:wta|atp)?\s?125k?\b|\bitf\b|"
                       r"куб\w+ дэвиса|билли джин|челленджер", re.I)


def unwanted_name(*names: Optional[str]) -> bool:
    return any(_UNWANTED.search(n) for n in names if n)


def _qualifying(stage: Optional[str], day: date, t: Optional[Tournament], players: tuple, main: set[int],
                by_day: bool = True) -> bool:
    if stage:
        return stage == "Q"
    if main and all(players):
        inside = sum(p in main for p in players)
        if inside == 2:
            return False
        # Позже второго дня квалификации уже нет: значит, игроки просто записаны в справочнике дважды
        if not inside and t and t.start_date and day <= t.start_date + timedelta(days=2):
            return True
    return bool(by_day and t and t.start_date and day < t.start_date)


class _MainDraws:
    """Игроки основной сетки турнира. Почти пустая сетка ничего не доказывает, у командных турниров она из стран."""

    def __init__(self, db: Session):
        self.db, self.seen = db, {}

    def __call__(self, t: Optional[Tournament]) -> set[int]:
        from services.team_event import is_team_event
        if t is None or not t.draw_size or is_team_event(t):
            return set()
        if t.id not in self.seen:
            rows = self.db.query(BracketMatch.player1_id, BracketMatch.player2_id).filter_by(tournament_id=t.id, round_no=1)
            ids = {i for row in rows for i in row if i}
            self.seen[t.id] = ids if len(ids) >= t.draw_size * 0.6 else set()
        return self.seen[t.id]


def wanted_schedule(db: Session, rows: Iterable[tuple[ScheduleMatch, Tournament]]) -> list[tuple[ScheduleMatch, Tournament]]:
    main = _MainDraws(db)
    out = []
    for s, t in rows:
        ids = tuple(side[0].get("player_id") if s.kind == "singles" and len(side or []) == 1 else None
                    for side in (s.side1, s.side2))
        # Квалификацию в файлах тура подписывают всегда, а основные пары часто начинают за день до старта по календарю
        pairs = s.kind == "doubles" and not s.stage
        if not unwanted_name(t.name, t.name_en, t.type) and not _qualifying(s.stage, s.day, t, ids, main(t), by_day=not pairs):
            out.append((s, t))
    return out


# ---------- Дейли ----------

_ALIASES = {"roland garros": "french open", "s hertogenbosch": "hertogenbosch"}


def _city(name: str) -> str:
    """'ATP Lyon (France)' и '🇫🇷 Lyon' -> 'lyon'."""
    from services.players_import import _norm
    text = _norm(re.sub(r"\([^)]*\)|\b(?:ATP|WTA|Women|Men|250|500|1000)\b", " ", name))
    return _ALIASES.get(text, text)


class _Calendar:
    """'WTA Brisbane' из API -> наш турнир, который идёт в эти дни."""

    def __init__(self, db: Session, first: date, last: date):
        from services.english import tournament_name
        self.rows = []
        for t in db.query(Tournament).filter(Tournament.start_date.isnot(None),
                                             Tournament.start_date <= last + timedelta(days=12),
                                             func.coalesce(Tournament.end_date, Tournament.start_date + 14)
                                             >= first - timedelta(days=3)):
            english = t.name_en or tournament_name(t.name or "")
            tour = t.tag if t.tag in ("ATP", "WTA") else "WTA" if re.search(r"\s(Ж|Women)$", f"{t.name} ".strip()) \
                else "ATP" if re.search(r"\s(М|Men)$", (t.name or "").strip()) else None
            self.rows.append((_city(english), tour, t))

    def find(self, name: str, day: date) -> Optional[Tournament]:
        from services.team_event import is_team_event
        city = _city(name)
        tour = next((x for x in ("ATP", "WTA") if name.upper().startswith(x)), None)
        words = set(city.split())  # «Livesport Prague Open» в API и просто «Prague» у нас
        found = [(of, t) for c, of, t in self.rows if c and set(c.split()) <= words and (of in (None, tour) or is_team_event(t))
                 and t.start_date - timedelta(days=12) <= day <= (t.end_date or t.start_date + timedelta(days=14)) + timedelta(days=3)]
        found = [t for of, t in found if of == tour] or [t for _, t in found]
        return found[0] if len(found) == 1 else None  # подошло несколько: лучше не угадывать


def hide_unwanted_daily(db: Session, days: set[str]) -> dict:
    """Скрыть лишние матчи этих дней. Матч, на который уже поставили, остаётся: его судьбу решает админ.
    -> {hidden, returned, with_picks: [{id, match, picks}]}"""
    from services.daily_place import site_matches

    rows = (db.query(DailyMatch).filter(DailyMatch.source.in_(("api", "sheet", SKIPPED)), DailyMatch.start_time.isnot(None),
                                        func.to_char(DailyMatch.start_time, "YYYY-MM-DD").in_(sorted(days))).all())
    # Скрытое админом (hidden без нашей пометки) не трогаем
    rows = [m for m in rows if not m.hidden or m.source == SKIPPED]
    out = {"hidden": 0, "returned": 0, "with_picks": []}
    if not rows:
        return out
    dates = [m.start_time.date() for m in rows]
    calendar, main, site = _Calendar(db, min(dates), max(dates)), _MainDraws(db), site_matches(db, rows)
    bad = []
    for m in rows:
        s = site.get(m.id)
        day = s.day if s else m.start_time.date()
        t = db.get(Tournament, s.tournament_id) if s else calendar.find(m.tournament or "", day)
        if unwanted_name(m.tournament, *((t.name, t.name_en, t.type) if t else ())) or _qualifying(
                s.stage if s else None, day, t, (m.player1_id, m.player2_id), main(t)):
            bad.append(m)
        elif m.source == SKIPPED:
            m.source, m.hidden = "api", False
            out["returned"] += 1
    picks = dict(db.query(DailyPick.match_id, func.count(DailyPick.id))
                 .filter(DailyPick.match_id.in_([m.id for m in bad])).group_by(DailyPick.match_id).all()) if bad else {}
    for m in bad:
        if picks.get(m.id):
            if not m.hidden:
                out["with_picks"].append({"id": m.id, "match": f"{m.player1} - {m.player2}", "picks": picks[m.id]})
        elif not m.hidden:
            m.source, m.hidden = SKIPPED, True
            out["hidden"] += 1
    db.flush()
    return out
