"""Расписание в Google-таблице админов: сервер сам заполняет лист «Расписание RUS».

Данные из schedule_matches, имена и флаги с листа Players той же таблицы. Кого там нет, берём из других наших
списков или пишем как на сайте и красим ячейку. «Комментатор» (L) не пишем никогда: когда порядок матчей меняется,
двигаем строки целиком, и комментатор едет вместе со своим матчем.

Матч узнаём по ключу в колонке M. Что сервер записал в прошлый раз, лежит в schedule_sheet.written: если в ячейке
другое, её поправил админ, и его значение остаётся. Такая ячейка жёлтая, а если после правки изменилось и само
расписание, оранжевая с подсказкой. Очистил ячейку: в неё вернётся значение из расписания.
"""
from __future__ import annotations

import logging
import re
from dataclasses import dataclass, field
from datetime import date, datetime, timezone
from typing import Optional

from fastapi import HTTPException
from sqlalchemy.orm import Session

from database.models import ScheduleMatch, ScheduleSheet, Tournament
from services import player_directory, schedule_post
from services.profile_cabinet import category_of
from services.schedule_notify import MONTHS, OPENS
from services.team_event import is_team_event

logger = logging.getLogger(__name__)

DEFAULT_TAB = "Расписание RUS"
PLAYERS_TAB = "Players"
FIRST_HEADER = "Название турнира"
KEY_HEADER = "ID матча (не менять)"
N = 11                    # A–K пишет сервер
DATE, CITY, COURT, TIME, P1 = 1, 3, 5, 6, 7
COMMENTATOR, KEY = 11, 12
MIXED = "Микст"           # состав пары ещё не объявлен
CANCELLED = "отменён"

YELLOW, ORANGE, LILAC = "FFF2A8", "FFB366", "D9C2F0"
MIXED_COLOR = "FFC7CE"   # так миксты в таблице красили руками
LEGEND = ((7, YELLOW, "Жёлтый: поправлено руками, сервер не меняет"),
          (8, ORANGE, "Оранжевый: после правки изменилось расписание"),
          (9, LILAC, "Сиреневый: игрока нет в Players"))

_URL = re.compile(r"^https://docs\.google\.com/spreadsheets/d/([\w-]{20,100})(?:[/?#]|$)")
_SLAM_CITY = (("australian", "Мельбурн"), ("garros", "Париж"), ("гаррос", "Париж"), ("wimbledon", "Лондон"),
              ("уимблдон", "Лондон"), ("us open", "Нью-Йорк"))


class SheetError(Exception):
    """Текст показывается в админке."""


@dataclass
class Row:
    """Матч, каким он должен быть в таблице."""
    key: str
    day: date
    values: list[str]
    unknown: dict[int, str] = field(default_factory=dict)  # колонка -> имя, которого нет в Players


# ---------- что записать ----------

def _category(t: Tournament) -> str:
    """ATP-1000, WTA-250, как принято в таблице."""
    if is_team_event(t):
        return "United Cup"
    text = f"{t.type or ''} {t.tag or ''}"
    tour, size = re.search("ATP|WTA", text, re.I), re.search(r"\b(1000|500|250|125)\b", text)
    return f"{tour[0].upper()}-{size[1]}" if tour and size else (t.type or t.tag or "").strip()


def _name(t: Tournament) -> str:
    """'🇭🇰 Гонконг Ж' -> 'Гонконг'"""
    name = re.sub("[\U0001F1E6-\U0001F1FF]+", "", t.name or "").strip()
    return re.sub(r"\s+[ЖМ]$|\b(ATP|WTA)\s+", "", name).strip()


def _city(t: Tournament, m: ScheduleMatch) -> str:
    if is_team_event(t):
        city = (m.round or "").split(" - ")[0]
        return schedule_post._CITY_RU.get(city, city)
    name = _name(t)
    if category_of(t) == "ТБШ":
        return next((city for part, city in _SLAM_CITY if part in name.lower()), "")
    return name


def _court(names: schedule_post.Names, en: str) -> str:
    """Имена арен в таблице пишут как на сайте, «Centre Court» и «Court 1» по-русски."""
    ru = names.terms.get(schedule_post.term_key(en))
    numbered = schedule_post._CENTRAL.fullmatch(en.strip()) or schedule_post._NUMBERED.fullmatch(en.strip())
    return ru or (names.court(en) if numbered else en)


def _players(names: schedule_post.Names, m: ScheduleMatch, t: Tournament) -> tuple[list[str], dict[int, str]]:
    """Четыре ячейки: игрок 1, его партнёр, игрок 2, его партнёр."""
    cells, unknown = ["", "", "", ""], {}
    sides = [getattr(m, f"side{n}") or [] for n in (1, 2)]
    if m.kind == "doubles" and is_team_event(t) and not all(sides):
        return [MIXED, "", "", ""], {}
    for s, side in enumerate(sides):
        for i, p in enumerate((side or [{"name": getattr(m, f"player{s + 1}")}])[:2]):
            col, name = s * 2 + i, " ".join(p["name"].split())
            if name.lower() in schedule_post._NOBODY:
                cells[col] = schedule_post._NOBODY[name.lower()]
            elif found := names.from_sheet(p, t.tag):
                cells[col] = found
            else:
                cells[col] = names.player(p, t.tag)  # из других наших списков, а если нет и там, то как на сайте
                unknown[P1 + col] = name
    return cells, unknown


def build_rows(db: Session, start: date) -> list[Row]:
    """Матчи начиная со start, по дням, внутри дня по турнирам и кортам."""
    names, rows, seen = schedule_post.Names(db), [], {}
    days = [d for (d,) in db.query(ScheduleMatch.day).filter(ScheduleMatch.day >= start).distinct().order_by(ScheduleMatch.day)]
    for day in days:
        for t, matches in schedule_post.day_matches(db, day):
            if t.id not in seen:
                seen[t.id] = schedule_post.seen_stages(db, t)
            for m in matches:
                stage = ""
                if m.stage:
                    stage = "Групповой Этап" if m.stage == "RR" else schedule_post._round(
                        m.stage, schedule_post.first_round(t, m.kind, seen[t.id].get(m.kind, ())))
                players, unknown = _players(names, m, t)
                rows.append(Row(f"{t.id}:{m.key}", day, [
                    _name(t), f"{day.day} {MONTHS[day.month - 1]}", _category(t), _city(t, m), stage,
                    _court(names, m.court), schedule_post.clock(m) or schedule_post.NO_TIME, *players], unknown))
    return rows


def parse_players(values: list[list[str]]) -> list[list[str]]:
    """Лист Players: [en, short_en, ru, страна]. Клубы НХЛ и НБА внизу листа не берём: у них нет английского имени."""
    out, seen = [], set()
    for raw in values[1:]:
        en, _, _, short, mark, ru = (" ".join(c.split()) for c in (raw + [""] * 6)[:6])
        country = player_directory.iso_country(mark)
        same = (player_directory._letters(en), ru, country)
        if en and country and schedule_post._CYRILLIC.search(ru) and same not in seen:
            seen.add(same)
            out.append([en, short or en, ru, country])
    return out


# ---------- что поменять в листе ----------

def _day_of(text: str, near: date) -> Optional[date]:
    """'1 января' -> ближайшее к near 1 января."""
    m = re.match(r"\s*(\d{1,2})\s+([а-я]+)", text.lower())
    if not m or m[2] not in MONTHS:
        return None
    found = []
    for year in (near.year - 1, near.year, near.year + 1):
        try:
            found.append(date(year, MONTHS.index(m[2]) + 1, int(m[1])))
        except ValueError:
            pass
    return min(found, key=lambda d: abs(d - near), default=None)


def _mark(color: str, note: str) -> list[str]:
    return [color, note]


def _merge(cells: list[str], row: Row, old: Optional[dict]) -> tuple[list[str], dict]:
    """Значения строки и новая запись о ней. Правка админа важнее расписания."""
    values, written, marks = [], [], {}
    before = (old or {}).get("v")
    for c in range(N):
        now, ours = cells[c].strip(), row.values[c]
        if before is None or not now or now in (before[c], ours):
            values.append(ours)
            written.append(ours)
            if c in row.unknown:
                marks[str(c)] = _mark(LILAC, f"Нет в {PLAYERS_TAB}: {row.unknown[c]}")
            elif row.values[P1] == MIXED and c in (P1, P1 + 2):
                marks[str(c)] = _mark(MIXED_COLOR, "")
            continue
        values.append(cells[c])
        written.append(before[c])
        if ours == before[c]:
            marks[str(c)] = _mark(YELLOW, f"Поправлено руками. По расписанию: {ours or 'пусто'}. Чтобы вернуть, очисти ячейку.")
        else:
            marks[str(c)] = _mark(ORANGE, f"Поправлено руками, а расписание потом изменилось. Было: {before[c] or 'пусто'}, "
                                          f"теперь: {ours or 'пусто'}. Чтобы взять новое, очисти ячейку.")
    return values, {"v": written, "m": marks}


def _match_rows(sheet: list[list[str]], rows: list[Row], start: date) -> dict[int, Row]:
    """Номер строки листа -> матч. Сначала по ключу, потом для строк без ключа (их вносили руками) и тех, чей матч
    пропал из расписания: тот же состав в тот же день, то же место и время (сменился игрок), очередной микст корта."""
    by_key = {r.key: r for r in rows}
    out: dict[int, Row] = {}
    for i, cells in enumerate(sheet):
        if row := by_key.pop(cells[KEY], None):
            out[i] = row

    def who(v: list[str]) -> frozenset:
        return frozenset(x for x in v[P1:N] if x and x != MIXED)

    place = lambda v: (v[DATE], v[CITY], v[COURT])  # noqa: E731
    known = {r.key for r in rows}
    tests = (lambda v, w: bool(who(v)) and v[DATE] == w[DATE] and who(v) == who(w),
             lambda v, w: place(v) == place(w) and v[TIME] == w[TIME],
             lambda v, w: place(v) == place(w) and v[P1] == w[P1] == MIXED)
    for test in tests:
        for i, cells in enumerate(sheet):
            if i in out or cells[KEY] in known or not any(cells[:N]) or (_day_of(cells[DATE], start) or start) < start:
                continue
            row = next((r for r in rows if r.key in by_key and test(cells, r.values)), None)
            if row:
                out[i] = by_key.pop(row.key)
    return out


def _cell(value: Optional[str], mark: Optional[list[str]] = None) -> dict:
    out: dict = {"userEnteredValue": {"stringValue": value}} if value else {}
    if mark:
        rgb = [int(mark[0][i:i + 2], 16) / 255 for i in (0, 2, 4)]
        out["userEnteredFormat"] = {"backgroundColorStyle": {"rgbColor": dict(zip(("red", "green", "blue"), rgb))}}
        if mark[1]:
            out["note"] = mark[1]
    return out


_VALUE = "userEnteredValue"
_WITH_MARK = "userEnteredValue,userEnteredFormat.backgroundColorStyle,note"


def _cell_requests(sheet_id: int, changes: dict[tuple[int, int], tuple[dict, str]]) -> list[dict]:
    """Соседние ячейки с одинаковым набором полей одним запросом, одинаковые отрезки соседних строк тоже."""
    runs: list[list] = []  # [строка, колонка, поля, ячейки]
    for (r, c), (cell, fields) in sorted(changes.items()):
        last = runs[-1] if runs else None
        if last and last[0] == r and last[1] + len(last[3]) == c and last[2] == fields:
            last[3].append(cell)
        else:
            runs.append([r, c, fields, [cell]])
    blocks: list[list] = []  # [первая строка, колонка, поля, строки]
    open_blocks: dict[tuple, list] = {}
    for r, c, fields, cells in runs:
        shape = (c, fields, len(cells))
        block = open_blocks.get(shape)
        if block and block[0] + len(block[3]) == r:
            block[3].append(cells)
        else:
            open_blocks[shape] = block = [r, c, fields, [cells]]
            blocks.append(block)
    return [{"updateCells": {"start": {"sheetId": sheet_id, "rowIndex": r, "columnIndex": c}, "fields": fields,
                             "rows": [{"values": cells} for cells in lines]}} for r, c, fields, lines in blocks]


def plan(values: list[list[str]], rows: list[Row], written: dict, start: date, sheet_id: int,
         row_count: int, column_count: int) -> tuple[list[dict], dict]:
    """Запросы к Google (одним пакетом: применятся все или ни одного) и новая запись о том, что в листе.
    values: лист с первой строки, колонки A–M."""
    grid = [(list(r) + [""] * (KEY + 1))[:KEY + 1] for r in values]
    head = next((i for i, r in enumerate(grid[:10]) if r[0].strip() == FIRST_HEADER), None)
    if head is None:
        raise SheetError(f"На этом листе нет заголовка «{FIRST_HEADER}» в колонке A. Проверь название листа")
    top = head + 2  # под заголовком пустая строка
    sheet = grid[top:]
    while sheet and not any(c.strip() for c in sheet[-1]):
        sheet.pop()

    requests: list[dict] = []
    if column_count <= KEY:
        requests.append({"appendDimension": {"sheetId": sheet_id, "dimension": "COLUMNS", "length": KEY + 1 - column_count}})
    changes: dict[tuple[int, int], tuple[dict, str]] = {}
    if grid[head][KEY] != KEY_HEADER:
        changes[head, KEY] = (_cell(KEY_HEADER), _VALUE)
    if head and not any(grid[0]):  # первая строка свободна
        changes.update({(0, c): (_cell(text, _mark(color, "")), _WITH_MARK) for c, color, text in LEGEND})

    matched = _match_rows(sheet, rows, start)
    gone, cancelled, current = [], set(), []  # current: что сейчас стоит в строках, по порядку
    for i, cells in enumerate(sheet):
        vanished = i not in matched and cells[KEY] in written and (_day_of(cells[DATE], start) or date.min) >= start
        if vanished and not cells[COMMENTATOR].strip():
            gone.append(i)
            continue
        if vanished:
            cancelled.add(i)
        current.append(i)
    for i in reversed(gone):
        requests.append({"deleteDimension": {"range": _rows_range(sheet_id, top + i)}})
    row_count -= len(gone)

    # Нужный порядок: по дням. Чужие строки (внесены руками, прошлые дни) стоят в своём дне перед нашими
    order, last = [], date.min
    for i in current:
        if i not in matched:
            last = _day_of(sheet[i][DATE], start) or last
            order.append((last, 0, len(order), i))
    where = {r.key: i for i, r in matched.items()}
    order += [(r.day, 1, n, where.get(r.key, r)) for n, r in enumerate(rows)]
    order.sort(key=lambda x: x[:3])

    if top + len(order) > row_count:
        requests.append({"appendDimension": {"sheetId": sheet_id, "dimension": "ROWS",
                                             "length": top + len(order) - row_count + 50}})
    state: dict[str, dict] = {}
    for pos, (_, _, _, item) in enumerate(order):
        new = isinstance(item, Row)
        at = len(current) if new else current.index(item)  # новой строке отдаём первую пустую под таблицей
        if at != pos:
            requests.append({"moveDimension": {"source": _rows_range(sheet_id, top + at), "destinationIndex": top + pos}})
        current.insert(pos, item if new else current.pop(at))
        cells = [""] * (KEY + 1) if new else sheet[item]
        row = item if new else matched.get(item)
        old = written.get(cells[KEY]) if cells[KEY] else None
        if row is None:
            if item not in cancelled:
                if old and cells[KEY] not in state:
                    state[cells[KEY]] = old
                continue
            target = list(cells[:N])
            target[TIME] = CANCELLED
            marks = {c: m for c, m in old["m"].items() if c != str(TIME)}
            key, entry = cells[KEY], {"v": [*old["v"][:TIME], CANCELLED, *old["v"][TIME + 1:]], "m": marks}
        else:
            key = row.key
            target, entry = _merge(cells, row, old)
        state[key] = entry
        had = (old or {}).get("m", {})
        for c in range(N):
            mark = entry["m"].get(str(c))
            if mark != had.get(str(c)):
                changes[top + pos, c] = (_cell(target[c], mark), _WITH_MARK)
            elif target[c] != cells[c]:
                changes[top + pos, c] = (_cell(target[c]), _VALUE)
        if cells[KEY] != key:
            changes[top + pos, KEY] = (_cell(key), _VALUE)
    return requests + _cell_requests(sheet_id, changes), state


def _rows_range(sheet_id: int, row: int) -> dict:
    return {"sheetId": sheet_id, "dimension": "ROWS", "startIndex": row, "endIndex": row + 1}


# ---------- Google ----------

def _client():
    from services.sync_service import get_google_sheets_client
    client = get_google_sheets_client()
    if hasattr(client, "set_timeout"):
        client.set_timeout(30)
    return client


def _explain(e: Exception) -> str:
    code = getattr(getattr(e, "response", None), "status_code", None)
    name = type(e).__name__
    if isinstance(e, SheetError):
        return str(e)
    if code in (401, 403) or isinstance(e, PermissionError):
        return "Google не пускает в таблицу. Дай доступ редактора почте сервера"
    if code == 404 or name == "SpreadsheetNotFound":
        return "Таблица не нашлась. Проверь ссылку и доступ"
    if name == "WorksheetNotFound":
        return f"В таблице нет листа «{e}»"
    if code == 429:
        return "Google просит подождать, следующая попытка через 2 минуты"
    return f"Не получилось записать в таблицу ({name}{f', код {code}' if code else ''})"


def server_email() -> Optional[str]:
    import json

    from config import GOOGLE_CREDENTIALS
    try:
        return json.loads(GOOGLE_CREDENTIALS or "{}").get("client_email")
    except (ValueError, AttributeError):
        return None


def sync(db: Session, cfg: ScheduleSheet, now: datetime) -> None:
    book = _client().open_by_key(cfg.spreadsheet_id)
    ws, people = book.worksheet(cfg.tab), book.worksheet(PLAYERS_TAB)
    quoted = "'" + cfg.tab.replace("'", "''") + "'"
    got = book.values_batch_get([f"{quoted}!A:M", f"{PLAYERS_TAB}!A:F"])["valueRanges"]
    players = parse_players(got[1].get("values", []))
    if not players:
        raise SheetError(f"Лист {PLAYERS_TAB} пустой, имена взять неоткуда")
    if players != cfg.players:
        cfg.players = players
        db.flush()  # их читает schedule_post.Names
    start = (now.astimezone(schedule_post.MSK) - OPENS).date()
    rows = build_rows(db, start)
    requests, state = plan(got[0].get("values", []), rows, cfg.written or {}, start, ws.id, ws.row_count, ws.col_count)
    if requests:
        book.batch_update({"requests": requests})
    cfg.written = state
    cfg.missing = sorted({name for r in rows for name in r.unknown.values()})
    cfg.synced_at, cfg.error = now, None


def run(db: Session, now: Optional[datetime] = None) -> None:
    """После каждой проверки сайтов и по кнопке в админке. Строка настроек заперта, чтобы две записи не шли разом."""
    try:
        cfg = db.query(ScheduleSheet).filter_by(id=1, enabled=True).with_for_update(skip_locked=True).first()
        if cfg:
            sync(db, cfg, now or datetime.now(timezone.utc))
        db.commit()
    except Exception as e:
        db.rollback()
        logger.error(f"schedule sheet: {type(e).__name__}: {_explain(e)}")
        db.query(ScheduleSheet).filter_by(id=1).update({"error": _explain(e)[:300]})
        db.commit()


# ---------- админка ----------

def configure(db: Session, url: str, tab: str, enabled: bool) -> None:
    m = _URL.match(url.strip())
    if not m:
        raise HTTPException(400, "Нужна ссылка на Google-таблицу: https://docs.google.com/spreadsheets/d/…")
    cfg = db.query(ScheduleSheet).filter_by(id=1).with_for_update().first()
    if cfg is None:
        cfg = ScheduleSheet(id=1)
        db.add(cfg)
    if (cfg.spreadsheet_id, cfg.tab) != (m[1], tab.strip()):
        cfg.spreadsheet_id, cfg.tab, cfg.written, cfg.missing, cfg.synced_at = m[1], tab.strip(), {}, [], None
    cfg.enabled, cfg.error = enabled, None


def state_out(db: Session) -> dict:
    cfg = db.get(ScheduleSheet, 1)
    return {"url": f"https://docs.google.com/spreadsheets/d/{cfg.spreadsheet_id}/edit" if cfg else None,
            "tab": cfg.tab if cfg else DEFAULT_TAB, "enabled": bool(cfg and cfg.enabled),
            "synced_at": cfg.synced_at.isoformat() if cfg and cfg.synced_at else None,
            "error": cfg.error if cfg else None, "missing": cfg.missing if cfg else [], "email": server_email()}
