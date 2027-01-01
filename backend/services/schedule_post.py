"""Готовый пост с расписанием дня по кортам для Telegram и ВК.

Данные из schedule_matches: время матчей там уже посчитано (expected_at), здесь только русский текст.
Имена пишем полностью, инициалов в посте не бывает.
Русское имя ищем по порядку: лист Players из Google-таблицы админов (подключённый или его копия в коде), написанное в админке
(schedule_terms), справочник игроков вместе с рейтинговым списком, список парников. Не нашли: пишем как на сайте
и показываем в админке, что осталось перевести.
"""
from __future__ import annotations

import re
from collections import Counter, defaultdict
from datetime import date, datetime, timezone
from typing import Optional

import pytz
from sqlalchemy.orm import Session

from database.models import ScheduleMatch, ScheduleSheet, ScheduleTerm, Tournament
from services import player_directory
from services.doubles_names import DOUBLES
from services.english import _CITIES
from services.match_filter import wanted_schedule
from services.players_import import _norm
from services.players_sheet import PLAYERS
from services.profile_cabinet import category_of
from services.team_event import TEAMS, is_team_event

MSK = pytz.timezone("Europe/Moscow")
FOOTER = "‼ В течение дня список трансляций может обновляться."
NO_TIME = "время уточняется"

# Нет ни на листе Players, ни в других наших списках
_ABSENT = (("Tahlia Kokkinis", "Талия Коккинис", "AU"), ("Mia Wan", "Мия Ван", "AU"), ("Elizara Yaneva", "Элизара Янева", "BG"))

_COURTS = {
    "ken rosewall arena": "Кен Роузволл Арена", "rac arena": "RAC Arena", "pat rafter arena": "Пэт Рафтер Арена",
    "rod laver arena": "Род Лейвер Арена", "margaret court arena": "Маргарет Корт Арена",
    "john cain arena": "Джон Кейн Арена", "kia arena": "Киа Арена", "memorial drive": "Мемориал Драйв",
    "court philippe chatrier": "Корт Филипп Шатрие", "court suzanne lenglen": "Корт Сюзанн Ленглен",
    "court simonne mathieu": "Корт Симон Матьё", "arthur ashe stadium": "Стадион Артура Эша",
    "louis armstrong stadium": "Стадион Луи Армстронга", "grandstand": "Грандстенд", "stadium": "Стадион",
}
_CENTRAL = re.compile(r"(centre|center|central)( court)?|court central", re.I)
_NUMBERED = re.compile(r"(court|stadium|show court|court no\.?) (\d+)", re.I)
_NOBODY = {"tbd": "Соперник уточняется", "tba": "Соперник уточняется", "qualifier": "Квалифаер",
           "lucky loser": "Лаки-лузер", "квалифаер": "Квалифаер"}
_CITY_RU = {en: ru for ru, en in _CITIES.items()} | {"Sydney": "Сидней", "Perth": "Перт"}
_ARENA_CITY = {"ken rosewall arena": "Сидней", "rac arena": "Перт"}
_TEAM_RU = {code: ru for code, ru, _ in TEAMS}
_LATE = {"QF": "Четвертьфиналы", "SF": "Полуфиналы", "F": "Финал", "RR": "Групповой этап", "Q": "Квалификация"}
_CYRILLIC = re.compile("[а-яё]", re.I)
_SHORT_RU = re.compile(r"(^|\s)[А-ЯЁ]\.")


def term_key(en: str) -> str:
    return _norm(re.sub(r"\(\d+\)", " ", en))[:120]


def flag(country: Optional[str]) -> str:
    return "".join(chr(0x1F1E6 + ord(c) - 65) for c in player_directory.iso_country(country))


def sheet_players(rows: list[list[str]]) -> player_directory._Side:
    """Лист Players: [en, short_en, ru, страна] в том виде, в каком его умеет искать справочник."""
    return player_directory._Side([
        {"key": i, "en": en, "short_en": short, "name": ru, "short": player_directory._short_ru(ru, country), "country": country}
        for i, (en, short, ru, country) in enumerate(rows)])


def _first_names(rows: list[list[str]]) -> dict[str, str]:
    """Как имя обычно пишут по-русски: 'jil' -> 'Жиль'. Нужно, когда в справочнике только «Ж. Тайхманн»."""
    found: dict[str, Counter] = defaultdict(Counter)
    for en, _, ru, _ in rows:
        if len(en.split()) > 1 and len(ru.split()) > 1:
            found[_norm(en.split()[0])][ru.split()[0]] += 1
    return {en: options.most_common(1)[0][0] for en, options in found.items()}


class Names:
    """Русские имена и корты. missing: что осталось без перевода или с одним инициалом."""

    def __init__(self, db: Session):
        self.terms = {t.key: t.ru for t in db.query(ScheduleTerm)}
        people = player_directory.directory(db)
        self.by_id = people["by_key"]
        self.sides = {s: player_directory._Side(rows) for s, rows in people["players"].items()}
        self.doubles = {player_directory._letters(en): (ru, country) for en, ru, country in (*_ABSENT, *DOUBLES)}
        self.missing: dict[str, dict] = {}
        rows = db.query(ScheduleSheet.players).scalar() or [[en, en, ru, country] for en, ru, country in PLAYERS]
        self.sheet = sheet_players(rows)
        self.first_names = _first_names(rows)
        self.by_surname: dict[tuple[str, str], list[dict]] = defaultdict(list)
        for r in self.sheet.rows:
            self.by_surname[_norm(r["en"]).split()[-1], r["country"]].append(r)

    def _miss(self, kind: str, en: str, ru: str = "") -> None:
        self.missing.setdefault(term_key(en), {"kind": kind, "en": en, "ru": ru})

    def _known(self, p: dict, tour: Optional[str]) -> Optional[dict]:
        order = sorted(self.sides, key=lambda s: s != player_directory.SIDE.get(tour or ""))
        if p.get("player_id"):
            for s in order:
                if row := self.by_id[s].get(f"p{p['player_id']}"):
                    return row
        for s in order:
            if row := self.sides[s].exact([p["name"]], ""):
                return row
        return None

    def from_sheet(self, p: dict, tour: Optional[str] = None) -> Optional[str]:
        """«🇵🇱 Майя Хвалинска», как на листе Players. Нет на листе или подходят двое: None."""
        en = re.sub(r"\s*\(\d+\)\s*", " ", p["name"]).strip()
        row = self._known({**p, "name": en}, tour)
        found = (self.sheet.exact([en, *([row["en"]] if row else [])], row["name"] if row else "")
                 or self.sheet.similar(en, "", player_directory.iso_country(p.get("country"))) or self._namesake(en, row, p))
        return f"{flag(found['country'])} {found['name']}" if found else None

    def _namesake(self, en: str, row: Optional[dict], p: dict) -> Optional[dict]:
        """Имя латиницей записали иначе (Aliaksandra и Oleksandra), а фамилия, страна и русское имя те же."""
        country = player_directory.iso_country(p.get("country")) or (row["country"] if row else "")
        same = self.by_surname.get((_norm(en).split()[-1], country), []) if country and _norm(en) else []
        ru = self._full(en, row["name"] if row else "")
        return same[0] if len(same) == 1 and ru and same[0]["name"].split()[0] == ru.split()[0] else None

    def _full(self, en: str, ru: str) -> str:
        """«Ж. Тайхманн» и «Jil Teichmann» -> «Жиль Тайхманн». Не вышло: пусто, инициал в пост не пишем."""
        if not _SHORT_RU.search(ru):
            return ru
        initial, _, rest = ru.partition(" ")
        first = self.first_names.get(_norm(en.split()[0]), "")
        return f"{first} {rest}" if rest and first[:1] == initial[:1] and not _SHORT_RU.search(rest) else ""

    def player(self, p: dict, tour: Optional[str] = None) -> str:
        en = re.sub(r"\s*\(\d+\)\s*", " ", p["name"]).strip()
        if en.lower() in _NOBODY:
            return _NOBODY[en.lower()]
        if found := self.from_sheet(p, tour):
            return found
        row = self._known({**p, "name": en}, tour)
        ru = row["name"] if row and _CYRILLIC.search(row["name"]) else ""
        extra, country = self.doubles.get(player_directory._letters(en), ("", ""))
        if not ru or _SHORT_RU.search(ru):
            ru = extra or ru
        ru = self.terms.get(term_key(en)) or ru
        if not ru or _SHORT_RU.search(ru):
            ru = self._full(en, ru)
            self._miss("player", en, ru)  # раскрыли инициал сами: пусть админ проверит
        mark = flag(p.get("country")) or flag(row and row["country"]) or flag(country)
        return f"{mark} {ru or en}".strip()

    def court(self, en: str) -> str:
        ru = self.terms.get(term_key(en)) or _COURTS.get(term_key(en))
        if ru or _CYRILLIC.search(en):
            return ru or en
        if _CENTRAL.fullmatch(en.strip()):
            return "Центральный Корт"
        if m := _NUMBERED.fullmatch(en.strip()):
            return f"{'Стадион' if m[1].lower() == 'stadium' else 'Корт'} {m[2]}"
        self._miss("court", en)
        return en


def _side(names: Names, m: ScheduleMatch, n: int, tour: Optional[str]) -> str:
    people, shown = getattr(m, f"side{n}") or [], getattr(m, f"player{n}")
    if people:
        return " ".join(names.player(p, tour) for p in people)
    team = re.fullmatch(r"([A-Z]{3}) \(пара\)", shown)  # United Cup: состав пары ещё не объявлен
    if team:
        code = player_directory.iso_country(team[1])
        return f"{flag(code)} {_TEAM_RU.get(code, team[1])}".strip()
    return names.player({"name": shown}, tour)


def clock(m: ScheduleMatch) -> Optional[str]:
    at = m.expected_at
    if at is None:
        return None
    at = (at if at.tzinfo else at.replace(tzinfo=timezone.utc)).astimezone(MSK)
    return f"{at.hour}:{at.minute:02d}"


def city_of(m: ScheduleMatch) -> str:
    """United Cup идёт в двух городах: город стоит в названии группы («Sydney - Group D») или виден по арене."""
    return _CITY_RU.get((m.round or "").split(" - ")[0]) or _ARENA_CITY.get(term_key(m.court), "")


def match_line(names: Names, m: ScheduleMatch, t: Tournament) -> str:
    end = " (НЕ РАНЕЕ)" if m.not_before else ""
    if m.kind == "doubles" and is_team_event(t):
        end = f" (микст){end}"
    return f"{clock(m) or NO_TIME} {_side(names, m, 1, t.tag)} - {_side(names, m, 2, t.tag)}{end}"


def _round(stage: str, first: int) -> str:
    """Номер круга зависит от сетки: в сетке на 32 круг R32 первый, а на 64 уже второй."""
    if stage in _LATE:
        return _LATE[stage]
    size, n = int(stage[1:]), 1
    while size < first:
        size, n = size * 2, n + 1
    return f"{n}-й круг"


def _title(t: Tournament) -> str:
    # «🇦🇺 Аделаида Ж»: тур уже виден из категории
    name = re.sub(r"\s+[ЖМ]$|\b(ATP|WTA)\s+", "", (t.name or "").strip()).strip()
    category = (t.type or "").strip()
    flags = re.search("[\U0001F1E6-\U0001F1FF]", name)
    if is_team_event(t) or category_of(t) in ("ТБШ", "Итоговые"):
        return name if flags or not is_team_event(t) else f"🇦🇺 {name}"
    if not re.search("ATP|WTA", category, re.I):
        category = f"{t.tag or ''} {category}".strip()
    return f"{category} {name}".strip()


def first_round(t: Tournament, kind: str, stages) -> int:
    """Сколько игроков или пар в первом круге. Пока видны не все круги, берём обычный размер для категории."""
    default = ({"ТБШ": 128, "1000": 64}.get(category_of(t), 32) if kind == "singles"
               else {"ТБШ": 64, "1000": 32}.get(category_of(t), 16))
    largest = max((int(s[1:]) for s in stages if re.fullmatch(r"R\d+", s)), default=0)
    return (t.draw_size if kind == "singles" else None) or max(largest, default)


def seen_stages(db: Session, t: Tournament) -> dict[str, set[str]]:
    seen: dict[str, set[str]] = defaultdict(set)
    for kind, stage in (db.query(ScheduleMatch.kind, ScheduleMatch.stage)
                        .filter(ScheduleMatch.tournament_id == t.id, ScheduleMatch.stage.isnot(None)).distinct()):
        seen[kind].add(stage)
    return seen


def header(t: Tournament, today: list[ScheduleMatch], seen: dict[str, set[str]]) -> list[str]:
    out = []
    for kind, label in (("singles", ""), ("doubles", " Пары.")):
        if kind == "doubles" and is_team_event(t):
            continue
        matches = [m for m in today if m.kind == kind or is_team_event(t)]
        if not matches:
            continue
        first = first_round(t, kind, seen.get(kind, ()))
        order = ("Q", "RR", "R128", "R64", "R32", "R16", "QF", "SF", "F")
        rounds = [_round(s, first) for s in order if s in {m.stage for m in matches}]
        out.append(f"🎾 {_title(t)}.{label}{' ' + ', '.join(rounds) + '.' if rounds else ''}")
    return out or [f"🎾 {_title(t)}."]


def day_matches(db: Session, day: date, tournament_id: Optional[int] = None) -> list[tuple[Tournament, list[ScheduleMatch]]]:
    """Матчи дня по турнирам. Квалификации, 125 и Кубка Дэвиса здесь нет: их не берут ни пост, ни бот, ни таблица."""
    query = (db.query(ScheduleMatch, Tournament).join(Tournament, Tournament.id == ScheduleMatch.tournament_id)
             .filter(ScheduleMatch.day == day, ScheduleMatch.status != "cancelled"))
    if tournament_id is not None:
        query = query.filter(ScheduleMatch.tournament_id == tournament_id)
    out: dict[int, tuple[Tournament, list[ScheduleMatch]]] = {}
    rows = query.order_by(Tournament.start_date, Tournament.id, ScheduleMatch.court_order, ScheduleMatch.court,
                          ScheduleMatch.position).all()
    for m, t in wanted_schedule(db, rows):
        out.setdefault(t.id, (t, []))[1].append(m)
    return list(out.values())


def build_post(db: Session, day: date, tournament_id: Optional[int] = None, only: Optional[set[int]] = None) -> dict:
    """only: взять из дня лишь эти турниры."""
    names = Names(db)
    blocks = []
    for t, matches in day_matches(db, day, tournament_id):
        if only is not None and t.id not in only:
            continue
        seen = seen_stages(db, t)
        courts: dict[str, list[ScheduleMatch]] = {}
        for m in matches:
            courts.setdefault(m.court, []).append(m)
        parts = []
        for court, rows in courts.items():
            city = f" ({city_of(rows[0])})" if is_team_event(t) and city_of(rows[0]) else ""
            parts.append("\n".join([f"🏟 {names.court(court)}{city}:", *(match_line(names, m, t) for m in rows)]))
        blocks.append("\n".join(header(t, matches, seen)) + "\n" + "\n\n".join(parts))
    text = "\n\n".join([*blocks, FOOTER]) if blocks else ""
    return {"day": day.isoformat(), "text": text, "missing": list(names.missing.values())}
