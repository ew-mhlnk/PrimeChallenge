"""Очередь фоновых задач: Celery, брокер — Redis (REDIS_URL).

Запуск (Dockerfile.worker делает это сам): celery -A tasks.celery_app worker --beat
Без REDIS_URL воркер работает по-старому, на APScheduler (worker.py), чтобы деплой не ломался.

Как устроено:
- по событию: результат матча -> пересчёт турнира -> событие «очки изменились» -> дальше по цепочке
  (личная статистика, достижения, комнаты — сюда будут добавляться задачи);
- по расписанию: только то, чему нужен таймер (опрос внешних источников).
"""
import os

from celery import Celery
from celery.schedules import crontab  # noqa: F401  (для будущих задач по времени суток)

REDIS_URL = os.getenv("REDIS_URL", "").strip()


def _flag(name: str, default: bool = True) -> bool:
    raw = os.getenv(name)
    if raw is None or not raw.strip():
        return default
    return raw.strip().lower() not in ("false", "0", "no", "off")


app = Celery("primechallenge", broker=REDIS_URL or "memory://", include=["tasks.jobs"])
app.conf.update(
    task_ignore_result=True,          # результаты задач не храним: всё пишется в базу
    task_acks_late=True,              # упал воркер посреди задачи — задача выполнится заново
    task_reject_on_worker_lost=True,
    worker_prefetch_multiplier=1,     # длинная задача не держит за собой очередь коротких
    task_time_limit=600,
    task_soft_time_limit=540,
    broker_connection_retry_on_startup=True,
    # Redis недоступен — не держим запрос API: постановка задачи быстро сдаётся, страховочный пересчёт догонит
    broker_transport_options={"visibility_timeout": 900, "socket_connect_timeout": 1, "socket_timeout": 2},
    timezone="Europe/Moscow",
    task_always_eager=not REDIS_URL,  # без Redis задача выполняется сразу на месте (тесты, локально)
)


def beat_schedule() -> dict:
    s = {
        # Итоговые турниры (WTA/ATP Finals) из таблицы
        "finals-sync": {"task": "tasks.jobs.finals_sync", "schedule": 60.0},
        # Страховка: пересчитать идущие турниры, если какое-то событие потерялось
        "recalc-live": {"task": "tasks.jobs.recalc_live", "schedule": 600.0},
        # Расписание по кортам с unitedcup.com и wtatennis.com для турниров, у которых в админке есть ссылка
        "site-schedule": {"task": "tasks.jobs.site_schedule", "schedule": 120.0},
        # Сетки из API-Tennis: результаты из матчей Daily каждую минуту (без запросов к API), сама сетка раз в 30-60 минут
        "draw-feed": {"task": "tasks.jobs.draw_feed", "schedule": 60.0, "options": {"expires": 50}},
        # Закрытие приёма сеток к первому матчу основной сетки, только по базе
        "picks-close": {"task": "tasks.jobs.picks_close", "schedule": 60.0, "options": {"expires": 50}},
    }
    if _flag("DAILY_API_SYNC", default=False):
        # Шаг подобран под лимит API-Tennis, расчёт в services/daily_feed.py.
        # expires: если воркер был занят, просроченные запуски не выполняются пачкой
        s["daily-live"] = {"task": "tasks.jobs.daily_live", "schedule": 20.0, "options": {"expires": 15}}
        s["daily-today"] = {"task": "tasks.jobs.daily_today", "schedule": 60.0, "options": {"expires": 50}}
        s["daily-feed"] = {"task": "tasks.jobs.daily_feed", "schedule": 600.0}
        # Личные встречи впрок, в пределах H2H_DAILY_LIMIT запросов в сутки (services/h2h.py)
        s["h2h"] = {"task": "tasks.jobs.h2h", "schedule": 60.0, "options": {"expires": 50}}
    elif _flag("DAILY_SHEET_SYNC"):
        s["daily-sheet"] = {"task": "tasks.jobs.daily_sheet_sync", "schedule": 120.0}
    if _flag("LEGACY_SHEET_SYNC"):
        s["legacy-sheet"] = {"task": "tasks.jobs.legacy_sheet_sync", "schedule": 300.0}
    return s


app.conf.beat_schedule = beat_schedule()

import tasks.jobs  # noqa: E402,F401  (регистрирует задачи и для API, и для воркера)
