"""Сверка справочника игроков с листом Players Google-таблицы админов. Первоисточник — лист.

Лист читаем живой, если ссылка на таблицу сохранена в «Расписании», иначе берём копию из players_sheet.py.
Форму имени не меняем: где в базе «Я. Синнер», берём колонку «И. Фамилия», где полное имя — «Имя Фамилия».
Сами правим только при точном совпадении имени латиницей; всё, что похоже, но не наверняка, решает админ.
"""
from __future__ import annotations

import logging
import re
from collections import defaultdict

from sqlalchemy.orm import Session

from database.models import Player, PlayerAlias, ScheduleSheet
from services.player_directory import _NOT_PLAYER, _is_short, _letters, _norm, _Side, _short_ru, iso_country
from services.players_import import add_alias
from services.players_sheet import PLAYERS, SHORT
from services.team_event import TEAM_TOUR

logger = logging.getLogger(__name__)

_FLAG = re.compile("[\U0001F1E6-\U0001F1FF]+")
_CYRILLIC = re.compile("[а-яё]", re.I)


def _initial_form(ru: str) -> str:
    first, _, rest = ru.partition(" ")
    return f"{first[0]}. {rest}" if rest else ru


def _row(en: str, ru: str, short: str, country: str) -> dict:
    # «Э.Франц» → «Э. Франц»
    short = re.sub(r"(\w\.)(?=\w{2})", r"\1 ", short) or _initial_form(ru)
    return {"key": en, "en": en, "short_en": en if _is_short(en) else _initial_form(en),
            "name": ru, "short": _short_ru(ru, country), "short_ru": short, "country": country}


def parse_sheet(values: list[list[str]]) -> list[dict]:
    """Колонки A–I: имя EN, имя, фамилия, коротко EN, флаг, имя RU, имя, фамилия, коротко RU."""
    out = []
    for raw in values[1:]:
        c = [" ".join(x.split()) for x in (raw + [""] * 9)[:9]]
        if c[0] and iso_country(c[4]) and _CYRILLIC.search(c[5]):
            out.append(_row(c[0], c[5], c[8], iso_country(c[4])))
    return out


def sheet_rows(db: Session) -> tuple[list[dict], bool]:
    """(строки листа, живой ли лист)"""
    cfg = db.get(ScheduleSheet, 1)
    if cfg:
        from services import schedule_sheet
        try:
            book = schedule_sheet._client().open_by_key(cfg.spreadsheet_id)
            rows = parse_sheet(book.worksheet(schedule_sheet.PLAYERS_TAB).get("A:I"))
            if rows:
                return rows, True
        except Exception as e:
            logger.warning(f"players check: лист не прочитан, берём копию ({type(e).__name__})")
    return [_row(en, ru, SHORT.get(en, ""), country) for en, ru, country in PLAYERS], False


def _target(p: Player, row: dict) -> dict:
    """Каким игрок станет, если это row."""
    flags = "".join(_FLAG.findall(p.name_ru or ""))
    old = _FLAG.sub("", p.name_ru or "").strip()
    full = " " in old and "." not in old and _CYRILLIC.search(old)
    name = row["name"] if full else row["short_ru"]
    country = p.country
    if row["country"] and iso_country(p.country) != row["country"]:
        country = "".join(chr(0x1F1E6 + ord(ch) - 65) for ch in row["country"])
        flags = country if flags else ""
    return {"en": row["en"], "full_ru": row["name"], "name_ru": f"{flags} {name}".strip(), "country": country}


class _Sheet:
    def __init__(self, rows: list[dict]):
        self.side = _Side(rows)
        self.letters: dict[str, list[dict]] = defaultdict(list)
        self.surname: dict[tuple[str, str], list[dict]] = defaultdict(list)
        for r in rows:
            self.letters[_letters(r["en"])].append(r)
            if _norm(r["en"]):
                self.surname[_norm(r["en"]).split()[-1], r["country"]].append(r)

    def find(self, p: Player, aliases: list[str]) -> tuple[list[dict], bool]:
        """(кто это на листе, уверены ли мы)"""
        for name in (p.name_en, *aliases):
            if _is_short(name):
                continue
            if rows := self.letters.get(_letters(name)):
                rows = [r for r in rows if r["en"].lower() == name.strip().lower()] or rows
                # игрок записан на листе дважды и по-разному: какая строка верная, решает админ
                return rows, len({(r["name"], r["short_ru"]) for r in rows}) == 1
        country = iso_country(p.country)
        if row := self.side.similar(p.name_en, p.name_ru or "", country):
            return [row], False
        words = _norm(p.name_en).split()
        ru = _norm(_FLAG.sub("", p.name_ru or ""))[:1]
        # Те же фамилия и страна, а имя начинается одинаково латиницей или по-русски (Aliaksandra и Oleksandra)
        return [r for r in self.surname.get((words[-1], country), [])
                if _norm(r["en"])[0] == words[0][0] or (ru and _norm(r["name"])[0] == ru)], False


def check(db: Session) -> dict:
    """fix: имя отличается, игрок найден точно. doubt: похож, но не наверняка. absent: на листе нет."""
    rows, live = sheet_rows(db)
    sheet = _Sheet(rows)
    aliases: dict[int, list[str]] = defaultdict(list)
    for pid, alias in db.query(PlayerAlias.player_id, PlayerAlias.alias):
        aliases[pid].append(alias)
    out = {"live": live, "total": 0, "same": 0, "fix": [], "doubt": [], "absent": []}
    for p in db.query(Player).filter(Player.tour.is_distinct_from(TEAM_TOUR)).order_by(Player.name_en):
        if not _norm(p.name_en) or _NOT_PLAYER.search(p.name_en):
            continue
        out["total"] += 1
        found, sure = sheet.find(p, aliases[p.id])
        options = []
        for r in found:
            if (t := _target(p, r)) not in options:
                options.append(t)
        item = {"id": p.id, "name_en": p.name_en, "name_ru": p.name_ru, "country": p.country, "tour": p.tour, "options": options}
        if not options:
            out["absent"].append(item)
        elif any((t["name_ru"], t["country"]) == (p.name_ru, p.country) for t in options):
            out["same"] += 1
        else:
            out["fix" if sure else "doubt"].append(item)
    return out


def apply(db: Session, p: Player, name_ru: str, country: str | None) -> None:
    """Прежнее русское имя остаётся другим написанием: по нему английская версия узнаёт игрока в старых сетках."""
    old = _FLAG.sub("", p.name_ru or "").strip()
    p.name_ru, p.country = name_ru, country
    db.flush()
    if old and _CYRILLIC.search(old) and old != _FLAG.sub("", name_ru).strip():
        add_alias(db, p, old)
