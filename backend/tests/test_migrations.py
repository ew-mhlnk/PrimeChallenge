from sqlalchemy import inspect, text

from database.db import engine, init_db
from tests.conftest import reset_schema


def test_fresh_db_gets_all_tables():
    reset_schema()
    init_db()
    tables = set(inspect(engine).get_table_names())
    assert {"tournaments", "user_picks", "players", "bracket_matches", "bracket_picks",
            "admin_audit_log", "alembic_version"} <= tables


def test_legacy_db_is_stamped_then_upgraded():
    """Как прод: таблицы есть (create_all), alembic_version нет, данные должны остаться."""
    from alembic import command
    from alembic.config import Config
    from database.db import _ALEMBIC_INI

    reset_schema()
    cfg = Config(_ALEMBIC_INI)
    with engine.begin() as conn:
        cfg.attributes["connection"] = conn
        command.upgrade(cfg, "0001_baseline")
        conn.execute(text("DROP TABLE alembic_version"))
        conn.execute(text("INSERT INTO tournaments (id, name) VALUES (7, 'Old')"))
        conn.execute(text("INSERT INTO users (user_id, first_name) VALUES (5, 'U')"))

    init_db()
    init_db()  # повторный старт ничего не ломает

    with engine.connect() as conn:
        assert conn.execute(text("SELECT bracket_mode FROM tournaments WHERE id=7")).scalar() == "legacy"
        assert conn.execute(text("SELECT role FROM users WHERE user_id=5")).scalar() == "user"
        assert conn.execute(text("SELECT version_num FROM alembic_version")).scalar() == "0015_season_predictions"
