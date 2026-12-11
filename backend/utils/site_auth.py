"""Вход на сайте (не в мини-аппе): Telegram Login Widget или Яндекс ID -> наш токен (JWT) на 30 дней.

Дальше сайт шлёт `Authorization: Bearer <token>`, а мини-апп по-прежнему initData.
Telegram-вход на сайте попадает в тот же аккаунт, что и в боте (user_id = Telegram ID).
Яндекс без Telegram получает свой аккаунт с отрицательным user_id (см. миграцию 0011).
"""
from __future__ import annotations

import hashlib
import logging
import os
import time
from functools import lru_cache
from typing import Optional

import jwt
import requests
from sqlalchemy import text
from sqlalchemy.orm import Session

from database.models import User, UserIdentity

logger = logging.getLogger(__name__)

TOKEN_TTL_SECONDS = 30 * 24 * 3600
SCOPE = "site"


def _secret() -> str:
    explicit = os.getenv("SITE_JWT_SECRET")
    if explicit:
        return explicit
    return hashlib.sha256(("site-jwt:" + os.environ["TELEGRAM_BOT_TOKEN"]).encode()).hexdigest()


def issue_token(user: User) -> str:
    now = int(time.time())
    payload = {"sub": str(user.user_id), "iat": now, "exp": now + TOKEN_TTL_SECONDS, "scope": SCOPE,
               "fn": user.first_name or "", "ln": user.last_name or "", "un": user.username or ""}
    return jwt.encode(payload, _secret(), algorithm="HS256")


def user_from_token(token: str) -> Optional[dict]:
    """Тот же формат, что у verify_telegram_data, чтобы ручки не различали сайт и мини-апп."""
    try:
        p = jwt.decode(token, _secret(), algorithms=["HS256"])
    except jwt.PyJWTError:
        return None
    if p.get("scope") != SCOPE:
        return None
    return {"id": int(p["sub"]), "first_name": p.get("fn") or "", "last_name": p.get("ln") or "",
            "username": p.get("un") or "", "photo_url": ""}


def user_out(user: User, avatar: Optional[str] = None) -> dict:
    return {"id": user.user_id, "first_name": user.first_name or "", "last_name": user.last_name or "",
            "username": user.username or "", "photo_url": avatar or ""}


def _touch_identity(db: Session, user_id: int, provider: str, uid: str, email=None, avatar=None) -> None:
    ident = db.query(UserIdentity).filter_by(provider=provider, provider_uid=uid).one_or_none()
    if ident is None:
        db.add(UserIdentity(user_id=user_id, provider=provider, provider_uid=uid, email=email, avatar_url=avatar))
    else:
        ident.last_login_at = text("now()")
        if email:
            ident.email = email
        if avatar:
            ident.avatar_url = avatar


def login_telegram(db: Session, data: dict) -> User:
    """data — проверенные поля виджета: id, first_name, last_name, username, photo_url."""
    uid = int(data["id"])
    user = db.get(User, uid)
    if user is None:
        user = User(user_id=uid, first_name=data.get("first_name") or "", last_name=data.get("last_name") or "",
                    username=data.get("username") or "")
        db.add(user)
        db.flush()
    else:  # имя могло поменяться в Telegram
        user.first_name = data.get("first_name") or user.first_name
        user.last_name = data.get("last_name") or user.last_name
        user.username = data.get("username") or user.username
    _touch_identity(db, uid, "telegram", str(uid), avatar=data.get("photo_url"))
    return user


def yandex_config() -> tuple[str, str]:
    return os.getenv("YANDEX_CLIENT_ID", "").strip(), os.getenv("YANDEX_CLIENT_SECRET", "").strip()


def yandex_profile(code: str) -> dict:
    """Обменять код из редиректа Яндекса на профиль. Ошибка -> ValueError с понятным текстом."""
    client_id, client_secret = yandex_config()
    if not client_id or not client_secret:
        raise ValueError("Вход через Яндекс ещё не настроен")
    r = requests.post("https://oauth.yandex.ru/token", timeout=10, data={
        "grant_type": "authorization_code", "code": code, "client_id": client_id, "client_secret": client_secret})
    if r.status_code != 200:
        logger.warning(f"Yandex token exchange failed: {r.status_code} {r.text[:200]}")
        raise ValueError("Яндекс не подтвердил вход, попробуй ещё раз")
    token = r.json().get("access_token")
    info = requests.get("https://login.yandex.ru/info", params={"format": "json"}, timeout=10,
                        headers={"Authorization": f"OAuth {token}"})
    if info.status_code != 200:
        raise ValueError("Не удалось получить профиль Яндекса")
    return info.json()


def login_yandex(db: Session, profile: dict) -> tuple[User, Optional[str]]:
    uid = str(profile["id"])
    avatar = None
    if profile.get("default_avatar_id") and not profile.get("is_avatar_empty"):
        avatar = f"https://avatars.yandex.net/get-yapic/{profile['default_avatar_id']}/islands-200"
    first = profile.get("first_name") or profile.get("display_name") or profile.get("login") or "Игрок"
    last = profile.get("last_name") or ""
    ident = db.query(UserIdentity).filter_by(provider="yandex", provider_uid=uid).one_or_none()
    if ident:
        user = db.get(User, ident.user_id)
    else:
        new_id = db.execute(text("SELECT nextval('site_user_id_seq')")).scalar()
        user = User(user_id=new_id, first_name=first, last_name=last, username=None)
        db.add(user)
        db.flush()
    _touch_identity(db, user.user_id, "yandex", uid, email=profile.get("default_email"), avatar=avatar)
    return user, avatar


@lru_cache(maxsize=1)
def _bot_username_from_api() -> str:
    try:
        r = requests.get(f"https://api.telegram.org/bot{os.environ['TELEGRAM_BOT_TOKEN']}/getMe", timeout=5)
        return r.json().get("result", {}).get("username", "") or ""
    except Exception as e:
        logger.warning(f"getMe failed: {e}")
        return ""


def bot_id() -> str:
    """Числовой id бота: часть токена до двоеточия, она публичная (секрет после двоеточия)."""
    head = (os.getenv("TELEGRAM_BOT_TOKEN") or "").split(":", 1)[0].strip()
    return head if head.isdigit() else ""


def bot_username() -> str:
    return os.getenv("TELEGRAM_BOT_USERNAME", "").strip().lstrip("@") or _bot_username_from_api()
