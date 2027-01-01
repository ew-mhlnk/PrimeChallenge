"""Тесты гоняются на настоящем Postgres: TEST_DATABASE_URL (пустая база, будет очищена)."""
import os
import sys

import pytest

TEST_DB = os.getenv("TEST_DATABASE_URL")
if not TEST_DB:
    pytest.skip("TEST_DATABASE_URL is not set", allow_module_level=True)

os.environ["DATABASE_URL"] = TEST_DB
os.environ.setdefault("TELEGRAM_BOT_TOKEN", "123456:TEST")
os.environ["ADMIN_IDS"] = "1"
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from sqlalchemy import text  # noqa: E402

from database.db import engine  # noqa: E402


def reset_schema():
    with engine.begin() as conn:
        conn.execute(text("DROP SCHEMA public CASCADE; CREATE SCHEMA public;"))


@pytest.fixture(scope="session")
def migrated():
    from database.db import init_db
    reset_schema()
    init_db()
    yield


@pytest.fixture()
def client(migrated):
    from fastapi import FastAPI
    from fastapi.testclient import TestClient

    from routers import admin

    with engine.begin() as conn:
        conn.execute(text("TRUNCATE bracket_picks, bracket_matches, players, admin_audit_log, "
                          "leaderboard, user_scores, user_picks, true_draw, images, daily_picks, daily_leaderboard, daily_matches, tournaments, schedule_terms, schedule_sheet, draw_post_settings, users RESTART IDENTITY CASCADE"))
    from utils import cache
    cache.clear_local()  # id турниров начинаются заново, кэш прошлого теста не должен мешать
    app = FastAPI()
    app.include_router(admin.router, prefix="/admin")
    return TestClient(app)


@pytest.fixture()
def admin_headers():
    from utils.admin_auth import issue_token
    return {"Authorization": f"Bearer {issue_token(1)}"}
