"""Вход в админку.

Два способа:
1. Сайт админки: Telegram Login Widget -> POST /admin/auth/telegram -> токен (JWT),
   дальше заголовок `Authorization: Bearer <token>`.
2. Мини-апп: тот же initData, что и у обычных запросов (заголовок Authorization без Bearer).

В обоих случаях пускаем только админов: users.role = 'admin' или ID из env ADMIN_IDS.
"""
from __future__ import annotations

import hashlib
import hmac
import os
import re
import time
from typing import Optional

import jwt
from fastapi import Depends, Header, HTTPException, status
from sqlalchemy.orm import Session

from database.db import get_db
from database.models import User
from utils.auth import verify_telegram_data

TOKEN_TTL_SECONDS = 7 * 24 * 3600
LOGIN_MAX_AGE_SECONDS = 24 * 3600


def _bot_token() -> str:
    token = os.getenv("TELEGRAM_BOT_TOKEN")
    if not token:
        raise RuntimeError("TELEGRAM_BOT_TOKEN is not set")
    return token


def _jwt_secret() -> str:
    # Отдельный секрет можно задать в ADMIN_JWT_SECRET; иначе выводим из токена бота.
    explicit = os.getenv("ADMIN_JWT_SECRET")
    if explicit:
        return explicit
    return hashlib.sha256(("admin-jwt:" + _bot_token()).encode()).hexdigest()


def env_admin_ids() -> set[int]:
    """ID админов из ADMIN_IDS или ADMIN_ID (так переменная называется у бота).

    Понимаем запятые, точки с запятой, пробелы и кавычки: "123, 456" или '123;456'.
    """
    raw = ",".join(os.getenv(name, "") for name in ("ADMIN_IDS", "ADMIN_ID"))
    return {int(x) for x in re.findall(r"-?\d+", raw)}


def is_admin(db: Session, user_id: int) -> bool:
    if user_id in env_admin_ids():
        return True
    user = db.query(User).filter(User.user_id == user_id).one_or_none()
    return bool(user and user.role == "admin")


def verify_login_widget(data: dict, now: Optional[float] = None) -> Optional[dict]:
    """Проверка подписи Telegram Login Widget (core.telegram.org/widgets/login#checking-authorization)."""
    data = {k: v for k, v in data.items() if v is not None}
    received_hash = data.pop("hash", None)
    if not received_hash or "id" not in data or "auth_date" not in data:
        return None
    check_string = "\n".join(f"{k}={data[k]}" for k in sorted(data))
    secret = hashlib.sha256(_bot_token().encode()).digest()
    expected = hmac.new(secret, check_string.encode(), hashlib.sha256).hexdigest()
    if not hmac.compare_digest(expected, str(received_hash)):
        return None
    now = time.time() if now is None else now
    if now - int(data["auth_date"]) > LOGIN_MAX_AGE_SECONDS:
        return None
    return data


def issue_token(user_id: int) -> str:
    now = int(time.time())
    return jwt.encode({"sub": str(user_id), "iat": now, "exp": now + TOKEN_TTL_SECONDS, "scope": "admin"},
                      _jwt_secret(), algorithm="HS256")


def _user_id_from_header(authorization: Optional[str]) -> Optional[int]:
    if not authorization:
        return None
    if authorization.startswith("Bearer "):
        try:
            payload = jwt.decode(authorization[7:], _jwt_secret(), algorithms=["HS256"])
        except jwt.PyJWTError:
            return None
        if payload.get("scope") != "admin":
            return None
        return int(payload["sub"])
    data = verify_telegram_data(authorization)
    return int(data["id"]) if data else None


def require_admin(authorization: str = Header(default=None), db: Session = Depends(get_db)) -> int:
    """FastAPI-зависимость: возвращает user_id админа или 401/403."""
    user_id = _user_id_from_header(authorization)
    if user_id is None:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Not authenticated")
    if not is_admin(db, user_id):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Admins only")
    return user_id
