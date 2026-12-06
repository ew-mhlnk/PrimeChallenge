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

# client_encoding='utf8' гарантирует, что смайлики не превратятся в ???
engine = create_engine(
    SQLALCHEMY_DATABASE_URL,
    connect_args={"client_encoding": "utf8"},
    pool_pre_ping=True,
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


def get_db():
    """Предоставляет сессию базы данных."""
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
