"""United Cup: играют страны, в приложении только плей-офф (четвертьфиналы, полуфиналы, финал).

Это обычная сетка v2 на 8 мест, а страны лежат в справочнике players с tour = TEAM. Отличие одно: пары
известны не сразу, и четвертьфиналы идут в разные дни, поэтому матч закрывается для прогнозов в своё время
начала (scheduled_at). «Прогнозы закрываются» у турнира закрывает всё остальное.
"""
from __future__ import annotations

from datetime import datetime, timezone
from typing import Optional

from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from database.models import BracketMatch, Player, Tournament

TEAM_TOUR = "TEAM"
TEAM_TYPE = "UNITED CUP"

# Участники 2027 года. Новую страну достаточно дописать сюда
TEAMS = (
    ("AR", "Аргентина", "Argentina"), ("AU", "Австралия", "Australia"), ("BE", "Бельгия", "Belgium"),
    ("CA", "Канада", "Canada"), ("CH", "Швейцария", "Switzerland"), ("CZ", "Чехия", "Czechia"),
    ("DE", "Германия", "Germany"), ("DK", "Дания", "Denmark"), ("ES", "Испания", "Spain"),
    ("FR", "Франция", "France"), ("GB", "Великобритания", "Great Britain"), ("GR", "Греция", "Greece"),
    ("HR", "Хорватия", "Croatia"), ("HU", "Венгрия", "Hungary"), ("IT", "Италия", "Italy"),
    ("KZ", "Казахстан", "Kazakhstan"), ("PL", "Польша", "Poland"), ("US", "США", "USA"),
)


def is_team_event(t: Tournament) -> bool:
    """По категории или по названию: в категории могли оставить просто «ATP»."""
    return TEAM_TYPE in f"{t.type or ''} | {t.name or ''}".upper()


def ensure_teams(db: Session) -> None:
    """Завести страны в справочнике, если их там ещё нет. Правки в админке не перезаписываются."""
    flag = lambda code: "".join(chr(0x1F1E6 + ord(c) - 65) for c in code)  # noqa: E731
    have = {k for (k,) in db.query(Player.external_key).filter(Player.tour == TEAM_TOUR)}
    rows = [{"external_key": f"team:{code}", "name_ru": f"{flag(code)} {ru}", "name_en": en, "country": code,
             "tour": TEAM_TOUR} for code, ru, en in TEAMS if f"team:{code}" not in have]
    if rows:
        db.execute(insert(Player).values(rows).on_conflict_do_nothing(index_elements=["external_key"]))
        db.commit()


def closes_at(m: BracketMatch, t: Tournament) -> Optional[str]:
    """Когда закрылся или закроется прогноз на матч: с его началом, но не позже закрытия всего турнира. Сыгранный раньше расписания закрыт с момента результата."""
    utc = lambda d: d if d.tzinfo else d.replace(tzinfo=timezone.utc)  # noqa: E731
    at = min((utc(d) for d in (m.scheduled_at, t.picks_close_at) if d), default=None)
    if m.winner_id is not None and (at is None or not match_closed_by_time(at)):
        at = m.updated_at
    return at.isoformat() if at else None


def match_closed_by_time(at: datetime, now: Optional[datetime] = None) -> bool:
    start = at if at.tzinfo else at.replace(tzinfo=timezone.utc)
    return (now or datetime.now(timezone.utc)) >= start


def match_closed(m: BracketMatch, now: Optional[datetime] = None) -> bool:
    """Прогноз на матч уже не принимается: он начался или сыгран."""
    return m.winner_id is not None or (m.scheduled_at is not None and match_closed_by_time(m.scheduled_at, now))
