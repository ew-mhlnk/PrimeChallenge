"""
Фоновые задачи без API: синхронизация Google Таблицы с базой и пересчет очков.
Запускается отдельным сервисом (Dockerfile.worker). У API при этом ENABLE_SCHEDULER=false,
иначе задачи пойдут дважды.
"""
import asyncio
import logging

from apscheduler.schedulers.asyncio import AsyncIOScheduler

from database.db import init_db
from main import add_sync_jobs
from services.tennis_service import load_dictionary_from_sheets

logger = logging.getLogger("worker")


async def run() -> None:
    init_db()
    try:
        load_dictionary_from_sheets()
    except Exception as e:
        logger.error(f"Failed to load dictionary: {e}")

    scheduler = AsyncIOScheduler()
    add_sync_jobs(scheduler)
    scheduler.start()
    logger.info("Worker started: Daily Sync(2min) + Bracket(5min) + Finals(1min).")
    await asyncio.Event().wait()


if __name__ == "__main__":
    asyncio.run(run())
