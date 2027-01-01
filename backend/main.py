import asyncio
import os
from datetime import datetime
from fastapi import Depends, FastAPI, Request
from fastapi.concurrency import run_in_threadpool
from fastapi.middleware.cors import CORSMiddleware
import logging
from apscheduler.schedulers.asyncio import AsyncIOScheduler

# Импорты базы данных
from database.db import init_db, engine

# Импорты Роутеров
from routers import auth, english, tournaments, picks, users, leaderboard, daily, finals, admin, h2h, images, predictions, rooms, updates

# Импорты Сервисов Синхронизации
# 1. Читают из Гугл Таблицы в БД (Bracket + Daily)
from services.sync_service import sync_google_sheets_with_db, sync_daily_challenge
from services.finals_service import sync_finals

# 2. Пишут В Гугл Таблицу из API (Парсер + Словарь)
from services.tennis_service import update_google_sheet_from_api, load_dictionary_from_sheets
from utils.admin_auth import require_admin

# Настройка логирования
logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s - %(name)s - %(levelname)s - %(message)s",
)
logger = logging.getLogger(__name__)

app = FastAPI()

# === CORS ===
# Список адресов фронта можно задать через CORS_ORIGINS (через запятую).
_default_origins = [
    "http://localhost:3000",
    "https://prime-challenge.vercel.app",
    "https://primechallenge.onrender.com",
]
_env_origins = [o.strip().rstrip("/") for o in os.getenv("CORS_ORIGINS", "").split(",") if o.strip()]
origins = _env_origins or _default_origins

app.add_middleware(
    CORSMiddleware,
    allow_origins=origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Сжатие больших ответов (сетка турнира ~100 КБ -> ~10 КБ). Кэшированные лидерборды уже сжаты заранее.
from fastapi.middleware.gzip import GZipMiddleware


class JsonGZipMiddleware(GZipMiddleware):
    """Картинки (/images) уже сжаты, жать их ещё раз — только тратить процессор."""
    async def __call__(self, scope, receive, send):
        if scope["type"] == "http" and scope["path"].startswith("/images"):
            await self.app(scope, receive, send)
            return
        await super().__call__(scope, receive, send)


app.add_middleware(JsonGZipMiddleware, minimum_size=2000, compresslevel=5)

# === MIDDLEWARE (Логирование запросов) ===
@app.middleware("http")
async def log_requests(request: Request, call_next):
    try:
        response = await call_next(request)
        return response
    except Exception as e:
        logger.error(f"Request failed: {e}")
        raise

# === ОСНОВНЫЕ РОУТЫ ===
@app.get("/")
async def root():
    return {"status": "ok", "service": "Tennis Challenge Backend"}

@app.get("/ping")
async def ping():
    return {"message": "pong"}

# Ручной запуск синхронизации (Аварийная кнопка)
# Если внешний парсер упал, можно дернуть этот ручку, 
# и бэкенд сам обновит таблицу через update_google_sheet_from_api
# Только для админов (токен админки или initData админа), иначе любой мог дёргать синхронизацию.
@app.get("/sync")
async def manual_sync(_admin: int = Depends(require_admin)):
    logger.info("Manual Sync Triggered")
    # 1. API -> Sheet: синхронная функция, уводим в отдельный поток, чтобы не блокировать event loop
    await run_in_threadpool(update_google_sheet_from_api)
    # 2. Sheet -> DB (Daily) - теперь асинхронно
    await sync_daily_challenge(engine)
    # 3. Sheet -> DB (Bracket) - теперь асинхронно
    await sync_google_sheets_with_db(engine)
    return {"message": "Sync started (Check Google Sheet & DB Logs)"}

# === ПОДКЛЮЧЕНИЕ РОУТЕРОВ ===
app.include_router(auth.router, prefix="/auth", tags=["auth"])
app.include_router(tournaments.router, prefix="", tags=["tournaments"])
app.include_router(picks.router, prefix="/picks", tags=["picks"])
app.include_router(users.router, prefix="/users", tags=["users"])
app.include_router(leaderboard.router, prefix="/leaderboard", tags=["leaderboard"])
app.include_router(daily.router, prefix="/daily", tags=["daily"])
app.include_router(h2h.router, prefix="/h2h", tags=["h2h"])
app.include_router(finals.router, prefix="/finals", tags=["finals"])
app.include_router(admin.router, prefix="/admin", tags=["admin"])
app.include_router(images.router, prefix="/images", tags=["images"])
app.include_router(rooms.router, prefix="/rooms", tags=["rooms"])
app.include_router(predictions.router, prefix="/predictions", tags=["predictions"])
app.include_router(english.router, prefix="/english", tags=["english"])
app.include_router(updates.router, prefix="/updates", tags=["updates"])
app.include_router(rooms.admin_router, prefix="/admin/rooms", tags=["admin"])

# === ПЛАНИРОВЩИК (SCHEDULER) ===
# На Render планировщик работал внутри API. В Coolify он запускается отдельным
# сервисом (worker.py), а у API ставится ENABLE_SCHEDULER=false.
ENABLE_SCHEDULER = os.getenv("ENABLE_SCHEDULER", "true").lower() not in ("0", "false", "no")


async def recalc_v2_scores() -> None:
    from database.db import SessionLocal
    from services.bracket_v2_public import recalc_all

    def run():
        with SessionLocal() as db:
            recalc_all(db)

    await asyncio.get_running_loop().run_in_executor(None, run)


def _flag(name: str, default: bool = True) -> bool:
    """Переменная окружения-выключатель: false/0/no/off выключает, true/1/yes/on включает."""
    raw = os.getenv(name)
    if raw is None or not raw.strip():
        return default
    return raw.strip().lower() not in ("false", "0", "no", "off")


def add_sync_jobs(scheduler: AsyncIOScheduler) -> None:
    from services.draw_feed import run_draw_feed
    from services.picks_close import run_picks_close
    from services.site_schedule import run_site_schedule
    # Daily: DAILY_API_SYNC=true берёт матчи из API прямо в базу (таблица не нужна, отдельный parser_service тоже).
    # Тогда синк из таблицы выключается сам. Иначе по-старому: таблица -> база, пока DAILY_SHEET_SYNC не false.
    if _flag("DAILY_API_SYNC", default=False):
        from services.daily_feed import sync_daily_feed, sync_daily_live, sync_daily_today
        scheduler.add_job(sync_daily_feed, "interval", minutes=10, max_instances=1,
                          next_run_time=datetime.now())
        scheduler.add_job(sync_daily_today, "interval", minutes=1, max_instances=1)
        scheduler.add_job(sync_daily_live, "interval", seconds=20, max_instances=1)
        from services.h2h import run_h2h
        scheduler.add_job(run_h2h, "interval", minutes=1, max_instances=1)
    elif _flag("DAILY_SHEET_SYNC"):
        scheduler.add_job(sync_daily_challenge, "interval", minutes=2, args=[engine])
    # Bracket Sync (архивные турниры из таблицы) раз в 5 минут. LEGACY_SHEET_SYNC=false выключает:
    # архив уже лежит в базе, новые турниры ведутся в админке.
    if _flag("LEGACY_SHEET_SYNC"):
        scheduler.add_job(sync_google_sheets_with_db, "interval", minutes=5, args=[engine])
    # Турниры из админки: очки и так пересчитываются сразу после правки; это страховка раз в 10 минут
    scheduler.add_job(recalc_v2_scores, "interval", minutes=10, max_instances=1)
    # Итоговые турниры (WTA/ATP Finals): свой лист и свой подсчет очков
    scheduler.add_job(sync_finals, "interval", minutes=1, max_instances=1)
    # Расписание по кортам с сайтов туров для вкладки «Расписание» в админке
    scheduler.add_job(run_site_schedule, "interval", minutes=2, max_instances=1)
    # Сетки и результаты турниров из API-Tennis
    scheduler.add_job(run_draw_feed, "interval", minutes=1, max_instances=1)
    # Закрытие приёма сеток к первому матчу основной сетки
    scheduler.add_job(run_picks_close, "interval", minutes=1, max_instances=1)
    # Старый парсер (API -> Google Sheet) работает отдельным сервисом parser_service; с DAILY_API_SYNC он не нужен.


scheduler = AsyncIOScheduler()

@app.on_event("startup")
async def startup_event():
    logger.info("Application startup")

    # Потоков для обычных (def) ручек не больше, чем соединений в пуле БД: см. database/db.py
    import anyio
    from database.db import DB_MAX_OVERFLOW, DB_POOL_SIZE
    threads = int(os.getenv("API_THREADS", str(DB_POOL_SIZE + DB_MAX_OVERFLOW)))
    anyio.to_thread.current_default_thread_limiter().total_tokens = threads

    # 1. Инициализация таблиц БД
    init_db()

    # 2. Загружаем словарь имен при старте (для корректной работы ручного синка)
    try:
        load_dictionary_from_sheets()
    except Exception as e:
        logger.error(f"Failed to load dictionary: {e}")

    if not ENABLE_SCHEDULER:
        logger.info("Scheduler disabled in API (ENABLE_SCHEDULER=false), sync runs in worker.")
        return

    add_sync_jobs(scheduler)
    scheduler.start()
    logger.info("Scheduler started: Daily Sync(2min) + Bracket(5min) + Finals(1min). Parser disabled (external).")
