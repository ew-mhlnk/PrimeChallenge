"""Когда закрыть приём сеток: к первому матчу основной сетки. Время ставит сервер, админ только открывает турнир.

Воркер раз в минуту зовёт run. Откуда время:
- официальное расписание тура (schedule_matches): самый ранний одиночный матч основной сетки, квалификация не в счёт;
- если PDF с расписанием у турнира нет (Шлемы) или его не удалось прочитать, время тех же матчей в Дейли;
- матч первого круга уже идёт или сыгран, а приём ещё открыт: закрываем сразу. Матч «следом» может начаться раньше,
  чем мы посчитали.

Время, которое поставил админ, не трогаем (picks_close_auto = false). Поле очистили: снова ставим сами.
Расписание сдвинулось до закрытия: время едет за ним. Закрытый приём сами не открываем: чужие сетки уже видны.
"""
from __future__ import annotations

import logging
import re
from datetime import datetime, time, timedelta, timezone
from typing import Optional

from sqlalchemy import or_
from sqlalchemy.orm import Session

from database.models import BracketMatch, DailyMatch, Player, ScheduleMatch, Tournament, TournamentStatus
from services import tour_files
from services.daily_place import MSK, _same_match
from services.match_filter import SKIPPED
from services.site_schedule import NOT_OUT
from services.team_event import is_team_event
from utils import cache

logger = logging.getLogger(__name__)

START_BEFORE = timedelta(days=4)
_MAIN = re.compile(r"R\d+|QF|SF|F")


def _first_round(db: Session, t: Tournament) -> list[tuple[int, int]]:
    return [(a, b) for a, b in db.query(BracketMatch.player1_id, BracketMatch.player2_id).filter(
        BracketMatch.tournament_id == t.id, BracketMatch.round_no == 1) if a and b]


def _from_schedule(db: Session, t: Tournament, pairs: list[tuple[int, int]]) -> Optional[datetime]:
    """В файлах ATP круг не подписан, и квалификация выглядит так же. Там берём только пары первого круга нашей сетки."""
    rows = (db.query(ScheduleMatch).filter(
        ScheduleMatch.tournament_id == t.id, ScheduleMatch.kind == "singles", ScheduleMatch.expected_at.isnot(None),
        ScheduleMatch.status != "cancelled").order_by(ScheduleMatch.expected_at).all())
    names = dict(db.query(Player.id, Player.name_en).filter(Player.id.in_({i for p in pairs for i in p}))) if pairs else {}
    ours = [[{"id": i, "names": [names[i]]} for i in p] for p in pairs]
    for m in rows:
        if _MAIN.fullmatch(m.stage) if m.stage else any(_same_match(p, m) for p in ours):
            return m.expected_at
    return None


def _daily(db: Session, t: Tournament, pairs: list[tuple[int, int]]) -> list[DailyMatch]:
    """Матчи первого круга в Дейли. Полуфинал или финал той же пары в эти дни доигрывают с прошлой недели."""
    known = {frozenset(p) for p in pairs}
    if not known or not t.start_date:
        return []
    since = datetime.combine(t.start_date, time())
    rows = db.query(DailyMatch).filter(
        DailyMatch.start_time >= since, DailyMatch.start_time < since + timedelta(days=5),
        DailyMatch.source != SKIPPED, DailyMatch.status.in_(("PLANNED", "LIVE", "COMPLETED")),
        or_(DailyMatch.round.is_(None), DailyMatch.round.notin_(("SF", "F")))).order_by(DailyMatch.start_time)
    return [m for m in rows if frozenset((m.player1_id, m.player2_id)) in known]


def first_match_at(db: Session, t: Tournament, now: datetime) -> Optional[datetime]:
    pairs = _first_round(db, t)
    daily = _daily(db, t, pairs)
    when = _from_schedule(db, t, pairs)
    no_file = not tour_files.schedule_file(t.schedule_url) or t.schedule_error not in (None, NOT_OUT)
    if when is None and no_file and daily:
        when = MSK.localize(daily[0].start_time).astimezone(timezone.utc)
    if any(m.status != "PLANNED" for m in daily) and (when is None or when > now):
        when = now.replace(second=0, microsecond=0)
    return when


def update(db: Session, t: Tournament, now: datetime) -> bool:
    old = t.picks_close_at
    if old is not None and (not t.picks_close_auto or old <= now):
        return False
    when = first_match_at(db, t, now)
    if when is None or when == old:
        return False
    t.picks_close_at, t.picks_close_auto = when, True
    cache.mark(db, "tournaments")
    logger.info(f"[T{t.id}] приём сеток до {when.isoformat()} (было {old.isoformat() if old else 'не задано'})")
    return True


def run_picks_close(now: Optional[datetime] = None) -> None:
    from database.db import SessionLocal

    now = now or datetime.now(timezone.utc)
    with SessionLocal() as db:
        ids = [i for (i,) in db.query(Tournament.id).filter(
            Tournament.bracket_mode == "v2", Tournament.draw_size.isnot(None),
            Tournament.status.in_((TournamentStatus.PLANNED, TournamentStatus.ACTIVE)),
            Tournament.start_date <= now.date() + START_BEFORE,
            or_(Tournament.end_date.is_(None), Tournament.end_date >= now.date() - timedelta(days=1)),
            or_(Tournament.picks_close_at.is_(None), Tournament.picks_close_auto)).order_by(Tournament.id)]
        for tid in ids:
            try:
                # Замок на строку: админ мог в эту же секунду поставить своё время
                t = db.get(Tournament, tid, with_for_update=True, populate_existing=True)
                if t is not None and not is_team_event(t):  # в United Cup каждый матч закрывается сам
                    update(db, t, now)
                db.commit()
            except Exception as e:  # один турнир не должен останавливать остальные
                db.rollback()
                logger.error(f"[T{tid}] picks close: {type(e).__name__}: {e}")
