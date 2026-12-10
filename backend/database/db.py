import logging
import os

from sqlalchemy import create_engine, inspect, text
from sqlalchemy.orm import declarative_base, sessionmaker

logger = logging.getLogger(__name__)


def normalize_db_url(url: str) -> str:
    """Coolify/Render отдают postgres://, а SQLAlchemy понимает только postgresql://."""
    if url and url.startswith("postgres://"):
        return "postgresql://" + url[len("postgres://"):]
    return url


SQLALCHEMY_DATABASE_URL = normalize_db_url(os.getenv("DATABASE_URL", ""))

# Пул соединений одного процесса. Он должен быть не меньше числа потоков API (API_THREADS в main.py):
# иначе под наплывом потоки ждут соединение, и весь API зависает на 30 секунд (проверено нагрузочным тестом).
DB_POOL_SIZE = int(os.getenv("DB_POOL_SIZE", "10"))
DB_MAX_OVERFLOW = int(os.getenv("DB_MAX_OVERFLOW", "15"))

# client_encoding='utf8' гарантирует, что смайлики не превратятся в ???
engine = create_engine(
    SQLALCHEMY_DATABASE_URL,
    connect_args={"client_encoding": "utf8"},
    pool_pre_ping=True,
    pool_size=DB_POOL_SIZE,
    max_overflow=DB_MAX_OVERFLOW,
    pool_timeout=10,
)

SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)

Base = declarative_base()

BASELINE_REVISION = "0001_baseline"
_ALEMBIC_INI = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "alembic.ini")


def init_db():
    """Приводит схему БД к последней версии через Alembic.

    Старая база создавалась через create_all, поэтому в ней нет таблицы
    alembic_version. Такую базу один раз помечаем как baseline (таблицы уже
    есть, создавать их не надо), дальше обычный upgrade head.
    """
    from alembic import command
    from alembic.config import Config

    from database import models  # noqa: F401

    cfg = Config(_ALEMBIC_INI)
    with engine.begin() as conn:
        # backend и worker стартуют одновременно: миграции гоняет только один.
        conn.execute(text("SELECT pg_advisory_xact_lock(724501)"))
        cfg.attributes["connection"] = conn
        tables = set(inspect(conn).get_table_names())
        if "alembic_version" not in tables and "tournaments" in tables:
            logger.info("Existing DB without alembic_version: stamping %s", BASELINE_REVISION)
            command.stamp(cfg, BASELINE_REVISION)
        command.upgrade(cfg, "head")


async def get_db():
    """Предоставляет сессию базы данных.

    Асинхронная намеренно: тогда закрытие сессии (возврат соединения в пул) идёт сразу в цикле событий,
    а не ждёт свободный поток. С обычной def под наплывом все потоки ждали соединения, а соединения
    ждали поток для закрытия, и API зависал на 30 секунд (нагрузочный тест, 200 одновременных).
    """
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def releases_db(endpoint):
    """Для горячих ручек: вернуть соединение в пул сразу, как ручка посчитала ответ.

    Иначе соединение висит «idle in transaction», пока FastAPI проверяет и сериализует большой ответ
    (сетка на 128 — сотни килобайт), а под наплывом на это не хватает потоков, и пул кончается.
    Ручка должна возвращать уже готовые данные (dict/list), без ленивых обращений к базе.
    """
    import functools

    @functools.wraps(endpoint)
    def wrapper(*args, **kwargs):
        try:
            return endpoint(*args, **kwargs)
        finally:
            db = kwargs.get("db")
            if db is not None:
                db.close()

    return wrapper
