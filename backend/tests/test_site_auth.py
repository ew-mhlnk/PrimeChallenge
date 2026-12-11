"""Вход на сайте: Telegram-виджет попадает в тот же аккаунт, Яндекс — в свой; токен работает как initData."""
import hashlib
import hmac
import time

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from database.db import SessionLocal
from database.models import User, UserIdentity
from utils import site_auth


@pytest.fixture()
def site(client):
    from routers import auth, users
    app = FastAPI()
    app.include_router(auth.router, prefix="/auth")
    app.include_router(users.router, prefix="/users")
    return TestClient(app)


def _widget(**fields):
    data = {"auth_date": int(time.time()), **fields}
    check = "\n".join(f"{k}={data[k]}" for k in sorted(data))
    secret = hashlib.sha256(b"123456:TEST").digest()
    data["hash"] = hmac.new(secret, check.encode(), hashlib.sha256).hexdigest()
    return data


def test_telegram_login_same_account_as_bot(site):
    with SessionLocal() as db:  # уже играл в боте
        db.add(User(user_id=777, first_name="Old", username="ann"))
        db.commit()
    r = site.post("/auth/telegram", json=_widget(id=777, first_name="Ann", username="ann"))
    assert r.status_code == 200, r.text
    token = r.json()["token"]
    me = site.get("/auth/me", headers={"Authorization": f"Bearer {token}"}).json()
    assert me["id"] == 777 and me["first_name"] == "Ann"
    with SessionLocal() as db:
        assert db.query(User).count() == 1 and db.get(User, 777).first_name == "Ann"
        assert db.query(UserIdentity).filter_by(provider="telegram", provider_uid="777").count() == 1
    # тот же токен открывает обычные ручки мини-аппа
    assert site.get("/users/profile/stats", headers={"Authorization": f"Bearer {token}"}).status_code == 200


def test_telegram_login_rejects_bad_hash(site):
    data = _widget(id=1, first_name="X")
    data["first_name"] = "Hacker"
    assert site.post("/auth/telegram", json=data).status_code == 403


def test_bad_tokens_rejected(site):
    assert site.get("/auth/me", headers={"Authorization": "Bearer nope"}).status_code == 403
    from utils.admin_auth import issue_token as admin_token
    # токен админки не пускает как обычного пользователя сайта и наоборот
    assert site.get("/auth/me", headers={"Authorization": f"Bearer {admin_token(1)}"}).status_code == 403


def test_yandex_login_creates_and_reuses_account(site, monkeypatch):
    profile = {"id": "1130000001", "login": "ivan", "first_name": "Иван", "last_name": "Петров",
               "default_avatar_id": "abc", "is_avatar_empty": False, "default_email": "i@ya.ru"}
    monkeypatch.setattr(site_auth, "yandex_profile", lambda code: profile)
    r1 = site.post("/auth/yandex", json={"code": "x"}).json()
    r2 = site.post("/auth/yandex", json={"code": "y"}).json()
    assert r1["user"]["id"] == r2["user"]["id"] < 0  # отрицательный id, с Telegram не пересечётся
    assert r1["user"]["photo_url"].endswith("/abc/islands-200")
    me = site.get("/auth/me", headers={"Authorization": f"Bearer {r1['token']}"}).json()
    assert me["first_name"] == "Иван"


def test_yandex_not_configured(site, monkeypatch):
    monkeypatch.delenv("YANDEX_CLIENT_ID", raising=False)
    r = site.post("/auth/yandex", json={"code": "x"})
    assert r.status_code == 400 and "не настроен" in r.json()["detail"]
    monkeypatch.setenv("TELEGRAM_BOT_USERNAME", "@prime_bot")
    assert site.get("/auth/config").json() == {"telegram_bot": "prime_bot", "telegram_bot_id": "123456", "yandex_client_id": ""}
