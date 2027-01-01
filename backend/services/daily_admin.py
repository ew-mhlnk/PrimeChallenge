"""Daily Challenge без таблицы: пересчёт очков и разбор списка матчей, вставленного текстом."""
from __future__ import annotations

import re
from typing import Optional

from sqlalchemy import text
from sqlalchemy.orm import Session

from database.models import Player


def recalc_daily(db: Session) -> None:
    """Пересчитать все прогнозы и таблицу Daily. Дёшево: один UPDATE и один INSERT ... SELECT."""
    from utils import cache
    db.execute(text("SELECT pg_advisory_xact_lock(724601)"))  # воркер и админка не пересчитывают одновременно
    cache.mark(db, "daily")
    db.execute(text("""
        UPDATE daily_picks dp
        SET is_correct = CASE WHEN dm.status = 'COMPLETED' AND dm.winner IS NOT NULL
                              THEN dp.predicted_winner = dm.winner END,
            points = CASE WHEN dm.status = 'COMPLETED' AND dm.winner IS NOT NULL
                               AND dp.predicted_winner = dm.winner THEN 1 ELSE 0 END
        FROM daily_matches dm
        WHERE dp.match_id = dm.id
    """))
    db.execute(text("DELETE FROM daily_leaderboard"))
    db.execute(text("""
        INSERT INTO daily_leaderboard (user_id, total_points, correct_picks, total_picks)
        SELECT dp.user_id, COALESCE(SUM(dp.points), 0), COUNT(CASE WHEN dp.is_correct THEN 1 END), COUNT(*)
        FROM daily_picks dp JOIN daily_matches dm ON dm.id = dp.match_id
        WHERE NOT dm.hidden
        GROUP BY dp.user_id
    """))


_LINE = re.compile(r"^\s*(?:(\d{1,2})[:.](\d{2})\s+)?(.+?)\s+(?:-|–|—|vs\.?|v)\s+(.+?)\s*$", re.IGNORECASE)


def parse_lines(raw: str) -> list[dict]:
    """'12:30 Синнер - Алькарас' -> {'time': (12, 30), 'p1': 'Синнер', 'p2': 'Алькарас'}; без времени тоже можно."""
    out = []
    for n, line in enumerate(raw.splitlines(), 1):
        if not line.strip():
            continue
        m = _LINE.match(line)
        if not m:
            out.append({"line": n, "error": line.strip()})
            continue
        hh, mm, p1, p2 = m.groups()
        out.append({"line": n, "time": (int(hh), int(mm)) if hh else None, "p1": p1.strip(), "p2": p2.strip()})
    return out


def find_player(db: Session, name: str) -> Optional[Player]:
    """Совпадение по русскому или английскому имени без учёта регистра.
    Если точного нет, подходит фамилия ('Medvedev' -> 'Daniil Medvedev'), но только когда такой игрок один."""
    from sqlalchemy import func, or_
    key = " ".join(name.strip().lower().split())
    if not key:
        return None
    exact = (db.query(Player)
             .filter(or_(func.lower(Player.name_ru) == key, func.lower(Player.name_en) == key))
             .order_by(Player.id).first())
    if exact:
        return exact
    by_surname = (db.query(Player)
                  .filter(or_(func.lower(Player.name_en).like(f"% {key}"), func.lower(Player.name_ru).like(f"% {key}")))
                  .limit(2).all())
    return by_surname[0] if len(by_surname) == 1 else None


def flag_of(p: Player) -> str:
    from services.player_directory import iso_country
    return "".join(chr(0x1F1E6 + ord(c) - 65) for c in iso_country(p.country))


def display_name(p: Player) -> str:
    """Имя для матча Daily и сетки: с флагом впереди, как раньше приходило из таблицы («🇪🇸 К. Алькарас»).
    По флагу приложение рисует кружок страны."""
    from services.player_directory import iso_country
    name = p.name_ru or p.name_en
    flag = "" if iso_country(name) else flag_of(p)
    return f"{flag} {name}" if flag else name
