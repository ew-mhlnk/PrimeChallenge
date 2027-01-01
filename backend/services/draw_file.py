"""Сетка турнира из официального PDF: скачать, проверить, что это тот турнир, найти игроков в справочнике.

Записывает сетку draw_feed, здесь только чтение файла. Файл лежит рядом с расписанием (tour_files), ссылку подставляем
сами. Проверяем раз в пять минут условным запросом: если файл не менялся, сайт отвечает 304 и ничего не присылает.
"""
from __future__ import annotations

import logging
import re
from datetime import date, timedelta
from difflib import SequenceMatcher
from typing import Optional

from sqlalchemy.orm import Session

from database.models import BracketMatch, Player, PlayerAlias, Tournament
from services import draw_pdf, tour_files
from services.draw_pdf import DrawSheet, Entry
from services.player_directory import iso_country
from services.players_import import add_alias
from services.site_schedule import SiteError, _get, _tokens

logger = logging.getLogger(__name__)

VERSION = 4  # поднять, когда меняется разбор: воркер перечитает и те файлы, которые не менялись
_MONTHS = ("january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december")


def url_of(t: Tournament) -> Optional[str]:
    """Ссылка из настроек или по городу. Файл чужого тура не подходит: у ATP и WTA в одном городе сетки разные."""
    for url in (t.draw_url, t.schedule_url, tour_files.guess(t)):
        found = tour_files.draw_file(url)
        if found and (t.tag not in (tour_files.ATP, tour_files.WTA) or t.tag == found[0]):
            return found[1]
    return None


def first_day(header: str, near: date) -> Optional[date]:
    """'4 January — 11 January 2026', '29 December 2025 — 4 January 2026' (ATP), 'January 4-11 2026' (WTA)."""
    names = "|".join(_MONTHS)
    m = re.search(rf"\b(?:(\d{{1,2}})\s+({names})|({names})\s+(\d{{1,2}}))\b(.*)", header, re.I)
    if not m:
        return None
    month = _MONTHS.index((m[2] or m[3]).lower()) + 1
    years = re.findall(r"\b20\d\d\b", m[5])
    if not years:
        return None
    options = [int(years[0])]
    if len(years) == 1 and month == 12 and re.search(r"\bjanuary\b", m[5], re.I):
        options.append(options[0] - 1)  # '29 December — 5 January 2024': год один, и он бывает и от начала, и от конца
    try:
        return min((date(y, month, int(m[1] or m[4])) for y in options), key=lambda d: abs(d - near))
    except ValueError:
        return None


def fetch(t: Tournament, url: str, etag: Optional[str]) -> tuple[str, Optional[DrawSheet], Optional[str]]:
    """('same' | 'waiting' | 'new', сетка, метка файла). Отказ сайта и непонятный файл — SiteError."""
    # WTA присылает сжатый файл без ETag, там сравниваем по дате изменения
    headers = {"If-Modified-Since" if etag.endswith("GMT") else "If-None-Match": etag} if etag else None
    r = _get(url, headers=headers, accept=(304, 404))
    if r.status_code == 304:
        return "same", None, etag
    if r.status_code == 404:
        return "waiting", None, None
    tag = r.headers.get("ETag") or r.headers.get("Last-Modified")
    try:
        sheet = draw_pdf.parse(r.content)
    except Exception as e:
        logger.error(f"[T{t.id}] {url}: {type(e).__name__}: {e}")
        raise SiteError("Файл сетки не открылся")
    if sheet.empty or sheet.entries and not any(isinstance(e, Entry) for e in sheet.entries):
        return "waiting", None, tag
    if not sheet.entries:
        raise SiteError("Файл сетки устроен непривычно, прочитать его не получилось")
    day = first_day(sheet.header, t.start_date)
    if day is None:
        raise SiteError("В файле сетки не нашлось дат турнира")
    if abs(day - t.start_date) > timedelta(days=6):
        raise SiteError(f"В файле турнир с {day:%d.%m.%Y}, у нас с {t.start_date:%d.%m.%Y}. Проверь ссылку и даты")
    for p in sheet.problems:
        logger.warning(f"[T{t.id}] draw pdf: {p}")
    return "new", sheet, tag


# ---------- игроки ----------

def likeness(e: Entry, name: str) -> int:
    """3: то же имя; 2: сходится полное имя, но фамилия или второе имя короче; 1: сходятся только инициалы; 0: другой."""
    last, first, n = _tokens(e.last), _tokens(e.first), _tokens(name)
    if not last or not n:
        return 0
    if not e.cut and sorted(n) == sorted(last + first):  # Qinwen Zheng / Zheng Qinwen
        return 3
    if e.cut and not first:  # в файле обрезана сама фамилия: 'MARISTANY ZULETA DE R…'
        return 1 if any(" ".join(x).startswith(" ".join(last)) for x in (n, n[1:])) else 0
    if n[-len(last):] == last:
        given, whole = n[:-len(last)], True
    elif n[:len(last)] == last:
        given, whole = n[len(last):], True
    else:  # одна фамилия из двух: Paula Badosa / Paula Badosa Gibert
        given = n[:len(first)]
        rest = n[len(first):]
        whole = False
        if not rest or given != first or e.cut or rest[:len(last)] != last[:len(rest)]:
            return 0
    if not given or not first:
        return 0
    if all(len(x) == 1 for x in given):
        return 1 if [x[0] for x in first][:len(given)] == given or e.cut and given[0] == first[0][0] else 0
    a, b = given[0], first[0]
    if a == b:
        return 2
    return 1 if whole and (a.startswith(b) or b.startswith(a)) else 0  # 'Xin. Wang', обрезанное 'Al…'


def _same_place(e: Entry, name: str) -> bool:
    """На том же месте сетки стоит почти то же имя: это другое написание, а не замена игрока."""
    last, n = _tokens(e.last), _tokens(name)
    if set(last) & {x for x in n if len(x) > 3}:
        return True
    initial = {x[0] for x in _tokens(e.first)}
    return bool(n) and n[0][0] in initial and SequenceMatcher(None, " ".join(last), " ".join(n[1:])).ratio() >= 0.8


class Finder:
    """Игроки файла -> наши. Ключа в файле нет, поэтому по порядку: кто стоит на этом месте, кто есть в нашей сетке,
    кто есть в справочнике. Если под запись подходят двое (X. Wang), не берём никого и заводим нового."""

    def __init__(self, db: Session, tour: str, ours: list[BracketMatch]):
        self.db, self.tour = db, tour
        self.here = {(m.position, n): getattr(m, f"player{n}_id") for m in ours if m.round_no == 1 for n in (1, 2)}
        self.draw = {i for m in ours for i in (m.player1_id, m.player2_id) if i}
        self.names: dict[int, list[str]] = {}
        self.changed = False
        self.players = {p.id: p for p in db.query(Player).filter((Player.tour.is_(None)) | (Player.tour == tour)
                                                               | Player.id.in_(self.draw))}
        for p in self.players.values():
            self.names[p.id] = [p.name_en]
        for pid, alias in db.query(PlayerAlias.player_id, PlayerAlias.alias):
            if pid in self.names:
                self.names[pid].append(alias)

    def _rank(self, e: Entry, pid: int) -> int:
        rank = max(likeness(e, n) for n in self.names[pid])
        a, b = iso_country(e.country), iso_country(self.players[pid].country)
        return 0 if rank < 3 and a and b and a != b else rank

    def find(self, entries: list) -> dict[int, int]:
        """Номер строки в файле -> id игрока."""
        found: dict[int, int] = {}
        todo = {i: e for i, e in enumerate(entries) if isinstance(e, Entry)}

        def take(i: int, pid: int) -> None:
            found[i] = pid
            e = todo.pop(i)
            if not e.cut and self._rank(e, pid) >= 2:
                add_alias(self.db, self.players[pid], e.name)

        for i, e in list(todo.items()):
            pid = self.here.get((i // 2 + 1, i % 2 + 1))
            if pid and pid not in found.values() and (self._rank(e, pid) or _same_place(e, self.players[pid].name_en)):
                take(i, pid)
        for pool in (self.draw, set(self.players)):
            for level in (3, 2, 1):
                free = pool - set(found.values())
                fits = {i: [pid for pid in free if self._rank(e, pid) == level] for i, e in todo.items()}
                claims: dict[int, int] = {}
                for pids in fits.values():
                    for pid in pids:
                        claims[pid] = claims.get(pid, 0) + 1
                for i, pids in fits.items():
                    if level == 3 and len(pids) > 1:  # дубль в справочнике: берём того, кого заполняли
                        pids = [min(pids, key=lambda x: (not self.players[x].name_ru, x))]
                    if todo[i].cut and len(pids) > 1:  # 'A. Shevchenko' и 'Aleksandr Shevchenko': берём полное имя
                        full = [x for x in pids if len(_tokens(self.players[x].name_en)[0]) > 1]
                        pids = full if len(full) == 1 else pids
                    if len(pids) == 1 and claims[pids[0]] == 1:
                        take(i, pids[0])
        for i, e in list(todo.items()):
            name = f"{e.first[0]}. {e.last}" if e.cut and e.first else e.name  # обрезанное имя в справочник не пишем
            twin = next((x for x in self.players if x not in found.values() and _tokens(self.players[x].name_en) == _tokens(name)), None)
            if e.cut and twin:
                found[i] = twin
                continue
            p = Player(name_en=name, country=e.country, tour=self.tour)
            self.db.add(p)
            self.db.flush()
            self.players[p.id], self.names[p.id] = p, [p.name_en]
            found[i] = p.id
        self._countries(entries, found)
        return found

    def _countries(self, entries: list, found: dict[int, int]) -> None:
        """Без страны у игрока нет флага. У россиян и белорусов она в файле не указана, их ищем в списке игроков."""
        from services import schedule_post
        names = None
        for i, pid in found.items():
            p = self.players[pid]
            if iso_country(p.country) or iso_country(p.name_ru):
                continue
            country = entries[i].country if iso_country(entries[i].country) else None
            if not country:
                names = names or schedule_post.Names(self.db)
                text = names.player({"name": entries[i].name, "country": None, "player_id": None}, self.tour)
                country = text[:2] if iso_country(text[:2]) and not text[:2].isascii() else None
            if country:
                p.country, self.changed = country, True
        self.db.flush()
