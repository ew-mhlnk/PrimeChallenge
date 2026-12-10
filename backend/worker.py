"""
Фоновые задачи без API. Запускается отдельным сервисом (Dockerfile.worker). У API ENABLE_SCHEDULER=false.

С REDIS_URL — очередь Celery (tasks/celery_app.py): задачи по событию плюс расписание (beat) в этом же процессе.
Без REDIS_URL — по-старому, APScheduler с синками по таймеру.
"""
import asyncio
import logging
import os

from database.db import init_db

logger = logging.getLogger("worker")


def run_celery() -> None:
    concurrency = os.getenv("WORKER_CONCURRENCY", "2")
    here = os.path.dirname(os.path.abspath(__file__))
    os.environ["PYTHONPATH"] = here + (os.pathsep + os.environ["PYTHONPATH"] if os.environ.get("PYTHONPATH") else "")
    os.chdir(here)
    os.execvp("celery", ["celery", "-A", "tasks.celery_app", "worker", "--beat",
                         "--concurrency", concurrency, "--loglevel", "INFO",
                         "--schedule", "/tmp/celerybeat-schedule"])


async def run_apscheduler() -> None:
    from apscheduler.schedulers.asyncio import AsyncIOScheduler

    from main import add_sync_jobs
    from services.tennis_service import load_dictionary_from_sheets

    try:
        load_dictionary_from_sheets()
    except Exception as e:
        logger.error(f"Failed to load dictionary: {e}")
    scheduler = AsyncIOScheduler()
    add_sync_jobs(scheduler)
    scheduler.start()
    logger.info("Worker started (APScheduler, no REDIS_URL): Daily Sync(2min) + Bracket(5min) + Finals(1min).")
    await asyncio.Event().wait()


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO)
    init_db()  # миграции до старта задач
    if os.getenv("REDIS_URL", "").strip():
        run_celery()
    else:
        asyncio.run(run_apscheduler())
