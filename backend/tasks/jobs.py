"""Задачи очереди. Каждая сама открывает и закрывает сессию базы."""
import logging
from contextlib import contextmanager

from celery.signals import worker_process_init

from tasks.celery_app import REDIS_URL, app

logger = logging.getLogger(__name__)


@contextmanager
def single(name: str, ttl: int):
    """Задача по расписанию не запускается второй раз, пока не закончилась первая (на всех воркерах)."""
    if not REDIS_URL:
        yield True
        return
    from utils.cache import _client
    r = _client()
    key = f"pc:job:{name}"
    got = r is None or bool(r.set(key, "1", nx=True, ex=ttl))
    try:
        yield got
    finally:
        if got and r is not None:
            r.delete(key)


@worker_process_init.connect
def _init(**_):
    try:
        from services.tennis_service import load_dictionary_from_sheets
        load_dictionary_from_sheets()
    except Exception as e:
        logger.error(f"Failed to load dictionary: {e}")


# ---------- по событию ----------

@app.task(name="tasks.jobs.recalc_tournament", autoretry_for=(Exception,), retry_backoff=5, max_retries=3)
def recalc_tournament(tournament_id: int) -> None:
    """Пересчитать очки одного турнира (v2 по ID, старый — по именам)."""
    from database.db import SessionLocal
    from database.models import Tournament
    from services import bracket_v2_public
    from utils.score_calculator import update_tournament_leaderboard

    with SessionLocal() as db:
        t = db.get(Tournament, tournament_id)
        if t is None:
            return
        if bracket_v2_public.is_v2(t):
            bracket_v2_public.recalc_scores(db, t)
            db.commit()
        else:
            update_tournament_leaderboard(tournament_id, db)


@app.task(name="tasks.jobs.scores_changed")
def scores_changed(tournament_id: int) -> None:
    """Очки турнира изменились. Кэш уже сброшен. Сюда подключаются следующие шаги цепочки:
    личная статистика игроков, достижения, рейтинги комнат."""
    logger.info(f"[T{tournament_id}] scores changed")


# ---------- по расписанию ----------

@app.task(name="tasks.jobs.recalc_live")
def recalc_live() -> None:
    from database.db import SessionLocal
    from services.bracket_v2_public import recalc_all

    with single("recalc_live", 900) as ok:
        if ok:
            with SessionLocal() as db:
                recalc_all(db)


@app.task(name="tasks.jobs.finals_sync")
def finals_sync() -> None:
    from services.finals_service import _sync_finals_logic

    with single("finals_sync", 300) as ok:
        if ok:
            _sync_finals_logic()


@app.task(name="tasks.jobs.daily_feed")
def daily_feed() -> None:
    from services.daily_feed import run_daily_feed

    with single("daily_feed", 600) as ok:
        if ok:
            run_daily_feed()


@app.task(name="tasks.jobs.daily_today")
def daily_today() -> None:
    from services.daily_feed import run_daily_today

    with single("daily_today", 120) as ok:
        if ok:
            run_daily_today()


@app.task(name="tasks.jobs.daily_live")
def daily_live() -> None:
    from services.daily_feed import run_daily_live

    with single("daily_live", 60) as ok:
        if ok:
            run_daily_live()


@app.task(name="tasks.jobs.h2h")
def h2h() -> None:
    from services.h2h import run_h2h

    with single("h2h", 120) as ok:
        if ok:
            run_h2h()


@app.task(name="tasks.jobs.daily_sheet_sync")
def daily_sheet_sync() -> None:
    from database.db import engine
    from services.sync_service import _sync_daily_logic

    with single("daily_sheet_sync", 600) as ok:
        if ok:
            _sync_daily_logic(engine)


@app.task(name="tasks.jobs.legacy_sheet_sync")
def legacy_sheet_sync() -> None:
    from database.db import engine
    from services.sync_service import _sync_tournaments_logic

    with single("legacy_sheet_sync", 900) as ok:
        if ok:
            _sync_tournaments_logic(engine)


@app.task(name="tasks.jobs.site_schedule")
def site_schedule() -> None:
    from services.site_schedule import run_site_schedule

    with single("site_schedule", 600) as ok:
        if ok:
            run_site_schedule()


@app.task(name="tasks.jobs.picks_close")
def picks_close() -> None:
    from services.picks_close import run_picks_close

    with single("picks_close", 120) as ok:
        if ok:
            run_picks_close()


@app.task(name="tasks.jobs.draw_feed")
def draw_feed() -> None:
    from services.draw_feed import run_draw_feed

    with single("draw_feed", 600) as ok:
        if ok:
            run_draw_feed()
