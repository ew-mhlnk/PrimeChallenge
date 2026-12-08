"""Наполнение справочника игроков из листа DICTIONARY Google-таблицы.

Колонки листа (как их читает tennis_service.load_dictionary_from_sheets):
A — полное имя EN, D — короткое имя EN, F — флаг, J — имя RU.
Игрок ищется по имени EN без учёта регистра. Уже заполненные в админке поля не перезаписываются.
"""
from __future__ import annotations

from sqlalchemy import func
from sqlalchemy.orm import Session

from database.models import Player


def parse_dictionary_rows(rows: list[list[str]]) -> list[dict]:
    out, seen = [], set()
    for row in rows[1:]:
        cell = lambda i: row[i].strip() if len(row) > i and row[i] else ""  # noqa: E731
        name_en = cell(0) or cell(3)
        if not name_en or name_en.lower() in seen:
            continue
        seen.add(name_en.lower())
        out.append({"name_en": name_en, "name_ru": cell(9) or None, "country": cell(5) or None})
    return out


def import_players(db: Session, items: list[dict]) -> dict:
    created = updated = unchanged = 0
    for it in items:
        p = db.query(Player).filter(func.lower(Player.name_en) == it["name_en"].lower()).first()
        if p is None:
            db.add(Player(**it))
            created += 1
            continue
        changed = False
        for k in ("name_ru", "country"):
            if it.get(k) and not getattr(p, k):
                setattr(p, k, it[k])
                changed = True
        if changed:
            updated += 1
        else:
            unchanged += 1
    return {"created": created, "updated": updated, "unchanged": unchanged, "total": len(items)}


def load_dictionary_rows() -> list[list[str]]:
    from config import GOOGLE_SHEET_ID
    from services.tennis_service import get_google_client

    client = get_google_client()
    if not client:
        raise RuntimeError("Нет доступа к Google-таблице")
    return client.open_by_key(GOOGLE_SHEET_ID).worksheet("DICTIONARY").get_all_values()
