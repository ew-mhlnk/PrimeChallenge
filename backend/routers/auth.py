from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
import logging
from database.db import get_db
from database.models import User
from schemas import UserBase
from typing import Literal
from utils.auth import verify_telegram_data
from pydantic import BaseModel

# ВОТ ЭТА СТРОКА ОБЯЗАТЕЛЬНА, её не было:
router = APIRouter()
logger = logging.getLogger(__name__)

class AuthRequest(BaseModel):
    initData: str
    lang: Literal["ru", "en"] | None = None  # язык интерфейса: пригодится для сообщений бота

@router.post("/", response_model=UserBase)
def auth(auth_data: AuthRequest, db: Session = Depends(get_db)):
    init_data_raw = auth_data.initData
    if not init_data_raw:
        raise HTTPException(status_code=400, detail="No initData provided")

    try:
        user_data = verify_telegram_data(init_data_raw)
    except Exception as e:
        logger.error(f"Validation error: {e}")
        raise HTTPException(status_code=403, detail="Invalid Telegram auth")

    if not user_data:
        raise HTTPException(status_code=403, detail="Invalid Telegram auth")

    try:
        user_id = user_data.get("id")
        first_name = user_data.get("first_name", "Unknown")
        last_name = user_data.get("last_name", "")
        username = user_data.get("username", "")
        
        existing = db.query(User).filter(User.user_id == user_id).first()
        
        if not existing:
            db_user = User(
                user_id=user_id,
                first_name=first_name,
                last_name=last_name,
                username=username,
                lang=auth_data.lang
            )
            db.add(db_user)
            db.commit()
            db.refresh(db_user)
        else:
            if existing.first_name != first_name or existing.last_name != last_name or existing.username != username:
                existing.first_name = first_name
                existing.last_name = last_name
                existing.username = username
                db.commit()
                db.refresh(existing)
            if auth_data.lang and existing.lang != auth_data.lang:
                existing.lang = auth_data.lang
                db.commit()
                db.refresh(existing)
            db_user = existing

        return db_user

    except Exception as e:
        logger.error(f"Database error in auth: {e}")
        raise HTTPException(status_code=500, detail="Database error")

# ---------- вход на сайте ----------

from fastapi import Request  # noqa: E402
from typing import Optional  # noqa: E402

from utils import site_auth  # noqa: E402
from utils.admin_auth import verify_login_widget  # noqa: E402
from utils.auth import get_current_user  # noqa: E402


@router.get("/config")
def site_auth_config():
    """Что нужно странице входа: имя бота для виджета и client_id Яндекса (секретов тут нет)."""
    yandex_id, _ = site_auth.yandex_config()
    return {
        "telegram_bot": site_auth.bot_username(),
        "telegram_bot_id": site_auth.bot_id(),
        "yandex_client_id": yandex_id,
    }


class TelegramWidgetLogin(BaseModel):
    id: int
    first_name: Optional[str] = None
    last_name: Optional[str] = None
    username: Optional[str] = None
    photo_url: Optional[str] = None
    auth_date: int
    hash: str


@router.post("/telegram")
def site_login_telegram(body: TelegramWidgetLogin, db: Session = Depends(get_db)):
    data = verify_login_widget(body.model_dump())
    if not data:
        raise HTTPException(status_code=403, detail="Telegram не подтвердил вход, попробуй ещё раз")
    user = site_auth.login_telegram(db, data)
    db.commit()
    return {"token": site_auth.issue_token(user), "user": site_auth.user_out(user, data.get("photo_url"))}


class YandexLogin(BaseModel):
    code: str


@router.post("/yandex")
def site_login_yandex(body: YandexLogin, db: Session = Depends(get_db)):
    try:
        profile = site_auth.yandex_profile(body.code)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
    user, avatar = site_auth.login_yandex(db, profile)
    db.commit()
    return {"token": site_auth.issue_token(user), "user": site_auth.user_out(user, avatar)}


@router.get("/me")
def site_me(user: dict = Depends(get_current_user)):
    return user
