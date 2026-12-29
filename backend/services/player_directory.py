"""Кого можно выбрать в предсказаниях: рейтинговый список season_players плюс все игроки из справочника players.

Список даёт порядок по рейтингу и карьерные отметки, справочник — всех остальных. Одного человека из двух источников
склеиваем. Ключ ответа у игрока из списка прежний (slug), у остальных p<id>; p<id> склеенного игрока тоже понятен,
поэтому сохранённые ответы не теряются, если имя в админке потом поправили или запись объединили.
"""
from __future__ import annotations

import re
from collections import defaultdict

from sqlalchemy import func
from sqlalchemy.orm import Session

from database.models import Player, PlayerAlias, SeasonPrediction
from services.players_import import _norm
from services.season_players import CAREER, PLAYERS, SIDE_BY_NAME

SIDE = {"ATP": "m", "WTA": "w"}
UNRANKED = 10_000  # order игроков, которых нет в рейтинговом списке

# Коды стран в справочнике бывают трёх видов: флаг-эмодзи из таблицы, две буквы и три буквы (МОК или ISO)
_IOC = dict(pair.split(":") for pair in (
    "ALG:DZ AND:AD ANG:AO ARG:AR ARM:AM AUS:AU AUT:AT AZE:AZ BAH:BS BAR:BB BEL:BE BEN:BJ BIH:BA BLR:BY BOL:BO BRA:BR "
    "BUL:BG BGR:BG CAN:CA CHI:CL CHL:CL CHN:CN CIV:CI COL:CO CRC:CR CRO:HR HRV:HR CYP:CY CZE:CZ DEN:DK DNK:DK DOM:DO "
    "ECU:EC EGY:EG ESA:SV ESP:ES EST:EE FIN:FI FRA:FR GBR:GB GEO:GE GER:DE DEU:DE GRE:GR GRC:GR GUA:GT HKG:HK HUN:HU "
    "INA:ID IDN:ID IND:IN IRI:IR IRL:IE ISL:IS ISR:IL ITA:IT JAM:JM JOR:JO JPN:JP KAZ:KZ KEN:KE KGZ:KG KOR:KR KOS:XK "
    "LAT:LV LVA:LV LBN:LB LIB:LB LIE:LI LTU:LT LUX:LU MAR:MA MAS:MY MYS:MY MDA:MD MEX:MX MKD:MK MLT:MT MNE:ME MON:MC "
    "MCO:MC NED:NL NLD:NL NGR:NG NGA:NG NOR:NO NZL:NZ PAK:PK PAR:PY PRY:PY PER:PE PHI:PH PHL:PH POL:PL POR:PT PRT:PT "
    "PUR:PR PRI:PR QAT:QA ROU:RO RSA:ZA ZAF:ZA RUS:RU SER:RS SRB:RS SGP:SG SLO:SI SVN:SI SUI:CH CHE:CH SVK:SK SWE:SE "
    "SYR:SY THA:TH TPE:TW TWN:TW TUN:TN TUR:TR UAE:AE UKR:UA URU:UY URY:UY USA:US UZB:UZ VEN:VE VIE:VN VNM:VN ZIM:ZW"
).split())

# Служебные записи вместо игрока: BYE, квалификант, пара «A / B»
_NOT_PLAYER = re.compile(r"[/\d?]|^(name surname|bye|tbd|tba|qualifier|lucky loser|winner|walkover|ll|wc)\b|квалиф|лаки|победител", re.I)


# Отдельная буква или инициалы «J.J.», но не «O'Connell»
_INITIAL = re.compile(r"(^|\s)(\w|(\w\.-?)+)(\s|$)")


def iso_country(raw: str | None) -> str:
    """'🇷🇺', 'RUS' и 'RU' → 'RU'; непонятное → ''"""
    text = (raw or "").strip()
    flag = "".join(chr(ord(c) - 0x1F1E6 + 65) for c in text if 0x1F1E6 <= ord(c) <= 0x1F1FF)
    code = flag[:2] or text.upper()
    if len(code) == 3:
        return _IOC.get(code, "")
    return code if re.fullmatch(r"[A-Z]{2}", code) else ""


def _letters(name: str) -> str:
    """Одинаково для «Kwon Soonwoo» и «Soon Woo Kwon»"""
    return "".join(sorted(_norm(name).replace(" ", "")))


def _is_short(name: str) -> bool:
    """«P. Kotov», «Kotov P.»"""
    return bool(_INITIAL.search(name))


def _short_ru(name: str, country: str) -> str:
    words = name.split()
    # У китайских игроков фамилия впереди, такие имена не сокращаем
    return name if len(words) < 2 or "." in words[0] or country in ("CN", "TW") else f"{name[0]}. {' '.join(words[1:])}"


def _entry(p: Player, country: str) -> dict:
    en, ru = p.name_en.strip(), (p.name_ru or "").strip()
    return {"key": f"p{p.id}", "en": en, "name": ru or en, "short": _short_ru(ru or en, country), "short_en": _short_ru(en, country),
            "country": country, "order": UNRANKED, "slam": False, "top10": False}


class _Side:
    """Игроки одного тура и поиск того же человека среди них"""

    def __init__(self, rows: list[dict]):
        self.rows, self.taken = [], set()
        self.letters: dict[str, dict] = {}
        self.ru: dict[str, dict] = {}
        self.short: dict[frozenset, list[dict]] = defaultdict(list)
        self.short_ru: dict[str, list[dict]] = defaultdict(list)
        self.by_country: dict[str, list[tuple[set, dict]]] = defaultdict(list)
        for row in rows:
            self.add(row)

    def add(self, row: dict) -> dict:
        self.rows.append(row)
        self.short_ru[_norm(row["short"])].append(row)
        self.short[frozenset(_norm(row["short_en"]).split())].append(row)
        if not _is_short(row["en"]):
            self.letters.setdefault(_letters(row["en"]), row)
            self.by_country[row["country"]].append((set(_norm(row["en"]).split()), row))
        if " " in row["name"] and not _is_short(row["name"]):
            self.ru.setdefault(_norm(row["name"]), row)
        return row

    def exact(self, names: list[str], ru: str) -> dict | None:
        for n in names:
            if not _is_short(n) and _letters(n) in self.letters:
                return self.letters[_letters(n)]
        return self.ru.get(_norm(ru)) if " " in ru.strip() else None

    def similar(self, en: str, ru: str, country: str) -> dict | None:
        """Запись с сокращённым или иначе записанным именем. Берём, только если подходит ровно один человек"""
        same = lambda r: not country or not r["country"] or r["country"] == country  # noqa: E731
        words = frozenset(_norm(en).split())
        if _is_short(en):
            found = [r for r in self.short.get(words, []) if same(r)]
            if not found and country and len(words) > 1:
                # «D. Merida Aguilar» и «Daniel Merida», «M. Huesler» и «Marc Andrea Huesler»
                found = [r for _, r in self.by_country.get(country, []) if r["en"][0].lower() == _norm(en)[0]
                         and min(len(words), len(w := set(_norm(r["short_en"]).split()))) > 1 and (words <= w or w <= words)]
        else:
            # «Chak Lam Coleman Wong» и «Coleman Wong» из одной страны
            found = [r for w, r in (self.by_country.get(country, []) if country else [])
                     if min(len(words), len(w)) > 1 and (words <= w or w <= words)]
            if not found and country and _is_short(ru):
                found = [r for r in self.short_ru.get(_norm(ru), []) if r["country"] == country and r["key"] not in self.taken]
        return found[0] if len(found) == 1 else None


def build(players: list[Player], aliases: dict[int, list[str]]) -> dict:
    sides = {s: _Side([dict(r) for r in rows]) for s, rows in PLAYERS.items()}
    by_key = {s: {r["key"]: r for r in side.rows} for s, side in sides.items()}
    rest = []

    def link(p: Player, side: str, row: dict):
        sides[side].taken.add(row["key"])
        by_key[side][f"p{p.id}"] = row
        if not row["country"]:
            row["country"] = iso_country(p.country)

    def where(p: Player) -> list[str]:
        if p.tour in SIDE:
            return [SIDE[p.tour]]
        full = p.name_en.strip().lower()
        side = SIDE_BY_NAME.get(full) or SIDE_BY_NAME.get(full.split()[0])
        return [side] if side else list(sides)

    # Сначала точные совпадения, полные имена раньше сокращённых: так «P. Kotov» найдёт «Pavel Kotov»
    for p in sorted(players, key=lambda p: (_is_short(p.name_en or ""), p.id)):
        if not _norm(p.name_en) or _NOT_PLAYER.search(p.name_en):
            continue
        names = [p.name_en, *aliases.get(p.id, [])]
        hit = next(((s, r) for s in where(p) if (r := sides[s].exact(names, p.name_ru or ""))), None)
        if hit:
            link(p, *hit)
        else:
            rest.append(p)
    for p in rest:
        country = iso_country(p.country)
        names = [p.name_en, *aliases.get(p.id, [])]
        hit = next(((s, r) for s in where(p)
                    if (r := sides[s].exact(names, p.name_ru or "") or sides[s].similar(p.name_en, p.name_ru or "", country))), None)
        if hit:
            link(p, *hit)
            continue
        # Тур не указан, и по имени его не понять: игрока находят и у мужчин, и у женщин
        for s in where(p):
            row = sides[s].add(_entry(p, country))
            marks = CAREER[s].get(frozenset(_norm(p.name_en).split()) if _is_short(p.name_en) else _letters(p.name_en), "")
            row["slam"], row["top10"] = "S" in marks, "T" in marks
            by_key[s][row["key"]] = row
    rows = {s: sorted(side.rows, key=lambda r: (r["order"], r["name"].lower())) for s, side in sides.items()}
    return {"players": rows, "by_key": by_key}


_cache: tuple[tuple, dict] | None = None


def directory(db: Session) -> dict:
    """{"players": {"m": [...], "w": [...]}, "by_key": {"m": {ключ: игрок}, ...}}. Пересобираем, когда справочник поменялся"""
    global _cache
    stamp = (*db.query(func.count(Player.id), func.max(Player.id), func.max(Player.updated_at)).one(),
             *db.query(func.count(PlayerAlias.id), func.max(PlayerAlias.id)).one())
    if _cache is None or _cache[0] != stamp:
        aliases: dict[int, list[str]] = defaultdict(list)
        for pid, alias in db.query(PlayerAlias.player_id, PlayerAlias.alias):
            aliases[pid].append(alias)
        _cache = (stamp, build(db.query(Player).filter(Player.tour.is_distinct_from("TEAM")).all(), aliases))
    return _cache[1]


def move_answers(db: Session, source_id: int, target_id: int) -> None:
    """Дубль объединили: ответы, где выбран source, переводим на target"""
    old, new = f"p{source_id}", f"p{target_id}"
    for row in db.query(SeasonPrediction).all():
        answers = {q: {s: new if k == old else k for s, k in given.items()} for q, given in row.answers.items()}
        if answers != row.answers:
            row.answers = answers
