"""Основные сетки в Google-таблице админов: лист «Сетки RUS», строка на матч первого круга.

Таблица та же, куда пишется расписание (services/schedule_sheet.py), лист сервер создаёт сам. Строки узнаём по ключу
в последней колонке. Ячейку, которую поправил админ, не трогаем: в draw_posts.sheet_rows лежит, что писали мы.
В Google ходим, только когда сетка изменилась.
"""
from __future__ import annotations

from sqlalchemy.orm import Session

from database.models import DrawPost, ScheduleSheet
from services import schedule_sheet

TAB = "Сетки RUS"
HEADERS = ["Турнир", "Категория", "Даты", "Матч", "Посев 1", "Игрок 1", "Игрок 2", "Посев 2", "ID (не менять)"]
LAST = chr(ord("A") + len(HEADERS) - 1)


def rows_of(tid: int, card: dict) -> list[list[str]]:
    slots = card["slots"]
    return [[card["name"], card["category"], card["dates"], str(i // 2 + 1), a["seed"], a["text"], b["text"], b["seed"], f"{tid}:{i // 2 + 1}"]
            for i, (a, b) in enumerate(zip(slots, slots[1:])) if i % 2 == 0]


def enabled(db: Session) -> bool:
    return db.query(ScheduleSheet.id).filter_by(id=1, enabled=True).first() is not None


def url(db: Session) -> str | None:
    cfg = db.get(ScheduleSheet, 1)
    return f"https://docs.google.com/spreadsheets/d/{cfg.spreadsheet_id}/edit" if cfg else None


def _worksheet(book):
    found = next((w for w in book.worksheets() if w.title == TAB), None)
    if found is None:
        found = book.add_worksheet(TAB, rows=400, cols=len(HEADERS))
        found.update([HEADERS], "A1", raw=True)
        found.format(f"A1:{LAST}1", {"textFormat": {"bold": True}})
        found.freeze(rows=1)
    return found


def plan(values: list[list[str]], rows: list[list[str]], written: list[list[str]]) -> tuple[list[dict], int]:
    """Что записать: [{range, values}] и сколько строк нужно листу. values: лист с первой строки."""
    key = len(HEADERS) - 1
    grid = [(list(r) + [""] * len(HEADERS))[:len(HEADERS)] for r in values]
    at = {r[key]: i for i, r in enumerate(grid) if r[key]}
    before = {r[key]: r for r in written}
    out, fresh = [], []
    for row in rows:
        i = at.get(row[key])
        if i is None:
            fresh.append(row)
            continue
        old = before.get(row[key], row)
        merged = [ours if not now.strip() or now == was else now for now, ours, was in zip(grid[i], row, old)]
        if merged != grid[i]:
            out.append({"range": f"A{i + 1}:{LAST}{i + 1}", "values": [merged]})
    need = len(grid)
    if fresh:
        start = len(grid) + (2 if len(grid) > 1 else 1)  # между турнирами пустая строка
        need = start + len(fresh) - 1
        out.append({"range": f"A{start}:{LAST}{need}", "values": fresh})
    return out, need


def write(db: Session, post: DrawPost) -> None:
    """Ошибку бросает наружу, текст для админа даёт schedule_sheet._explain."""
    cfg = db.get(ScheduleSheet, 1)
    rows = rows_of(post.tournament_id, post.card)
    ws = _worksheet(schedule_sheet._client().open_by_key(cfg.spreadsheet_id))
    changes, need = plan(ws.get(f"A:{LAST}"), rows, post.sheet_rows or [])
    if need > ws.row_count:
        ws.add_rows(need - ws.row_count + 100)
    if changes:
        ws.batch_update(changes, raw=True)
    post.sheet_rows = rows
