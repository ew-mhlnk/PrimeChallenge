"""Где лежат официальные PDF турнира и какой у турнира часовой пояс.

Номер турнира у каждого тура свой и не меняется год от года: Брисбен у ATP 339, у WTA 800. Списки сверены с
заголовками файлов 2025–2026 годов (ATP) и календарём WTA на 2027 год. Нет в списке: ссылку вставляют в админке.
"""
from __future__ import annotations

import re
import unicodedata
from datetime import date, timedelta
from typing import Optional

import pytz

from database.models import Tournament
from services.player_directory import iso_country

ATP, WTA = "ATP", "WTA"

_ATP_IDS = {
    "Brisbane": 339, "Hong Kong": 336, "Adelaide": 8998, "Auckland": 301, "Montpellier": 375, "Dallas": 424,
    "Rotterdam": 407, "Buenos Aires": 506, "Doha": 451, "Rio de Janeiro": 6932, "Delray Beach": 499, "Dubai": 495,
    "Acapulco": 807, "Indian Wells": 404, "Miami": 403, "Bucharest": 4462, "Houston": 717, "Marrakech": 360,
    "Monte Carlo": 410, "Barcelona": 425, "Munich": 308, "Madrid": 1536, "Rome": 416, "Hamburg": 414, "Geneva": 322,
    "Stuttgart": 321, "'s-Hertogenbosch": 440, "Halle": 500, "London": 311, "Mallorca": 8994, "Eastbourne": 741,
    "Bastad": 316, "Gstaad": 314, "Umag": 439, "Kitzbuhel": 319, "Estoril": 7290, "Washington": 418, "Los Cabos": 7480,
    "Montreal": 421, "Toronto": 421, "Cincinnati": 422, "Winston-Salem": 6242, "Chengdu": 7581, "Tokyo": 329,
    "Beijing": 747, "Shanghai": 5014, "Almaty": 9410, "Stockholm": 429, "Lyon": 496, "Brussels": 7485, "Basel": 328,
    "Vienna": 337, "Paris": 352,
}
_WTA_IDS = {
    "Brisbane": 800, "Auckland": 1049, "Hobart": 1050, "Adelaide": 2014, "Ostrava": 1154, "Abu Dhabi": 2088,
    "Cluj-Napoca": 2050, "Doha": 1003, "Dubai": 718, "Austin": 2082, "Merida": 2085, "Indian Wells": 609, "Miami": 902,
    "Charleston": 804, "Bogota": 894, "Linz": 528, "Stuttgart": 1051, "Rouen": 2066, "Madrid": 1038, "Rabat": 1005,
    "Rome": 709, "Strasbourg": 406, "'s-Hertogenbosch": 822, "London": 1111, "Nottingham": 1080, "Berlin": 2012,
    "Bad Homburg": 2017, "Eastbourne": 710, "Hamburg": 2042, "Athens": 1175, "Prague": 1082, "Iasi": 2063,
    "Washington": 1045, "Memphis": 1167, "Montreal": 806, "Toronto": 806, "Cincinnati": 1017, "Monterrey": 1039,
    "Guadalajara": 2075, "Sao Paulo": 1139, "Seoul": 1024, "Singapore": 1152, "Beijing": 1020, "Wuhan": 1075,
    "Osaka": 405, "Ningbo": 2092, "Guangzhou": 1023, "Tokyo": 1056, "Hong Kong": 1074, "Manila": 1183,
}

_ATP_FILE = re.compile(r"^https?://(?:www\.)?protennislive\.com/posting/(\d{4})/(\d+)/\w+\.pdf(?:[?#]|$)", re.I)
_WTA_FILE = re.compile(r"^https?://wtafiles\.wtatennis\.com/pdf/draws/(\d{4})/(\d+)/\w+\.pdf(?:[?#]|$)", re.I)
_WTA_PAGE = re.compile(r"^https?://(?:www\.)?wtatennis\.com/tournaments/(\d+)/[\w-]+/(\d{4})(?:[/?#]|$)", re.I)


def schedule_file(url: Optional[str]) -> Optional[tuple[str, str]]:
    """(тур, адрес PDF с расписанием). Подходит и ссылка на сетку, и страница турнира на wtatennis.com."""
    url = (url or "").strip()
    if m := _ATP_FILE.match(url):
        return ATP, f"https://www.protennislive.com/posting/{m[1]}/{m[2]}/op.pdf"
    if m := _WTA_FILE.match(url):
        return WTA, f"https://wtafiles.wtatennis.com/pdf/draws/{m[1]}/{m[2]}/OP.pdf"
    if m := _WTA_PAGE.match(url):
        return WTA, f"https://wtafiles.wtatennis.com/pdf/draws/{m[2]}/{m[1]}/OP.pdf"
    return None


def draw_file(url: Optional[str]) -> Optional[tuple[str, str]]:
    """(тур, адрес PDF с одиночной сеткой): лежит рядом с расписанием."""
    found = schedule_file(url)
    return (found[0], re.sub(r"op\.pdf$", "mds.pdf", found[1]).replace("OP.pdf", "MDS.pdf")) if found else None


def guess(t: Tournament) -> Optional[str]:
    """Адрес расписания по туру и городу из названия: «🇦🇺 Брисбен» у ATP."""
    from services.english import tournament_name

    ids = {ATP: _ATP_IDS, WTA: _WTA_IDS}.get((t.tag or "").strip().upper())
    if not ids or not t.start_date or "125" in (t.type or ""):
        return None  # у Шлемов тур в карточке другой, и файлы у них другие
    name = re.sub(r"\s(Women|Men)$", "", tournament_name(t.name or ""))
    name = re.sub(r"\b(ATP|WTA)\b|\b(250|500|1000)\b", " ", name)
    city = re.sub(r"^[^\w']+|[^\w]+$", "", " ".join(name.split()))
    number = ids.get(city)
    year = (t.start_date + timedelta(days=4)).year  # турнир с 28 декабря относится уже к новому сезону
    if number is None:
        return None
    if ids is _ATP_IDS:
        return f"https://www.protennislive.com/posting/{year}/{number}/op.pdf"
    return f"https://wtafiles.wtatennis.com/pdf/draws/{year}/{number}/OP.pdf"


# Страны, где поясов несколько: по стране пояс не угадать
_WIDE = {"US", "CA", "AU", "BR", "MX", "RU", "ID"}
_ZONES = {
    "indian wells": "America/Los_Angeles", "san diego": "America/Los_Angeles", "miami": "America/New_York",
    "delray beach": "America/New_York", "charleston": "America/New_York", "washington": "America/New_York",
    "washington dc": "America/New_York", "cincinnati": "America/New_York", "winston salem": "America/New_York",
    "newport": "America/New_York", "charlotte": "America/New_York", "atlanta": "America/New_York",
    "cleveland": "America/New_York", "dallas": "America/Chicago", "houston": "America/Chicago",
    "austin": "America/Chicago", "memphis": "America/Chicago", "midland": "America/New_York",
    "montreal": "America/Toronto", "canberra": "Australia/Sydney", "rio de janeiro": "America/Sao_Paulo",
    "florianopolis": "America/Sao_Paulo", "acapulco": "America/Mexico_City", "guadalajara": "America/Mexico_City",
    "los cabos": "America/Mazatlan",
}
_COUNTRY = {"u s a": "US", "great britain": "GB", "u a e": "AE", "uae": "AE", "czech republic": "CZ", "czechia": "CZ",
            "korea": "KR", "south korea": "KR", "chinese taipei": "TW", "russia": "RU", "turkiye": "TR", "turkey": "TR"}


def _plain(text: str) -> str:
    ascii_ = unicodedata.normalize("NFKD", text).encode("ascii", "ignore").decode().lower()
    return " ".join(re.sub(r"[^a-z]+", " ", ascii_).split())


def zone_of(place: str):
    """Пояс по строке из файла: 'Brisbane, Australia', 'DUBAI, UAE', 'Miami, FL, U.S.A.'. None: не узнали."""
    parts = [_plain(p) for p in place.split(",") if p.strip()]
    if not parts:
        return None
    city, country = parts[0], parts[-1]
    if city in _ZONES:
        return pytz.timezone(_ZONES[city])
    if len(parts) < 2:
        return None
    code = _COUNTRY.get(country) or next((c for c, n in pytz.country_names.items() if _plain(n) == country), "")
    code = code or iso_country(country.upper())
    zones = pytz.country_timezones.get(code) or []
    named = next((z for z in zones if _plain(z.rsplit("/", 1)[-1].replace("_", " ")) == city), None)
    if named:
        return pytz.timezone(named)
    return pytz.timezone(zones[0]) if zones and code not in _WIDE else None


def fits(t: Tournament, day: date) -> bool:
    """День из файла относится к этому турниру. Квалификация начинается раньше, финал может съехать из-за дождя."""
    return ((t.start_date is None or day >= t.start_date - timedelta(days=5))
            and (t.end_date is None or day <= t.end_date + timedelta(days=3)))
