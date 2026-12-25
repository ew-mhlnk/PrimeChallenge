"""Рассылка бота: список получателей и понятная ошибка вместо «0 чел.»."""
import asyncio
import os
import sys
from types import SimpleNamespace
from unittest.mock import AsyncMock

import pytest

from database.db import SessionLocal
from database import models as m

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "bot"))


@pytest.fixture
def bot_module(client, monkeypatch):
    monkeypatch.setenv("TELEGRAM_BOT_TOKEN", "1:test")
    import bot
    monkeypatch.setattr(bot, "ADMIN_IDS", [1])
    monkeypatch.setattr(bot, "bot", SimpleNamespace(send_message=AsyncMock(), copy_message=AsyncMock()))
    return bot


def _admin_texts(bot):
    return [c.args[1] for c in bot.bot.send_message.await_args_list]


def test_sends_to_telegram_users_only(bot_module):
    with SessionLocal() as db:
        db.add_all([m.User(user_id=700, first_name="Ann"), m.User(user_id=701, first_name="Bob"),
                    m.User(user_id=-1, first_name="Yandex")])
        db.commit()
    asyncio.run(bot_module.run_broadcast(5, 6))
    assert sorted(c.kwargs["chat_id"] for c in bot_module.bot.copy_message.await_args_list) == [700, 701]
    assert "2 чел." in _admin_texts(bot_module)[0]
    assert "Дошло: 2 из 2" in _admin_texts(bot_module)[1]


def test_no_database_is_reported(bot_module, monkeypatch):
    monkeypatch.setattr(bot_module, "engine", None)
    asyncio.run(bot_module.run_broadcast(5, 6))
    assert not bot_module.bot.copy_message.await_count
    assert len(_admin_texts(bot_module)) == 1 and "не запустилась" in _admin_texts(bot_module)[0]


def test_driver_is_explicit(bot_module):
    assert bot_module.engine.url.drivername == "postgresql+psycopg2"
