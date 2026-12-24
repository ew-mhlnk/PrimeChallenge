"""Карточка предсказаний сразу картинкой: сообщение, которое игрок отправляет друзьям из мини-аппа.

Обычную ссылку Telegram показывает с превью, только если сам достаёт до сайта, а до основного домена он сейчас
не достаёт. Поэтому картинку отдаём ему с IMAGE_ORIGIN (тот же сайт напрямую, без прокси). Людям эту ссылку
не показываем: в России она может не открыться без VPN, в подписи стоит основной домен.
"""
from __future__ import annotations

import json
import logging
import os

import requests

from utils.site_auth import bot_username

logger = logging.getLogger(__name__)

SITE = "https://tennischallenge.online"
IMAGE_ORIGIN = os.getenv("SHARE_IMAGE_ORIGIN", "https://origin.tennischallenge.online").rstrip("/")

TEXT = {
    "ru": {"caption": "Мои предсказания на {year} год в Теннисном челлендже. Сделай свои, в конце года сверим",
           "button": "Сделать свои предсказания", "closed": "Открыть Теннисный челлендж"},
    "en": {"caption": "My tennis predictions for {year} on Tennis Challenge. Make yours and we’ll check them at the end of the year",
           "button": "Make your predictions", "closed": "Open Tennis Challenge"},
}


class ShareError(Exception):
    pass


def _call(method: str, data: dict, files: dict | None = None):
    try:
        r = requests.post(f"https://api.telegram.org/bot{os.environ['TELEGRAM_BOT_TOKEN']}/{method}", data=data, files=files, timeout=20)
        body = r.json()
    except (requests.RequestException, ValueError) as e:
        # Текст ошибки requests содержит адрес с токеном, поэтому пишем только её тип
        raise ShareError(f"{method}: {type(e).__name__}") from None
    if not body.get("ok"):
        raise ShareError(f"{method}: {body.get('description')}")
    return body["result"]


def _load_image(path: str) -> bytes | None:
    """Картинка нужна, чтобы бот мог загрузить её сам. Заодно сайт запоминает её и сразу отдаёт Telegram"""
    for base in (IMAGE_ORIGIN, SITE):
        try:
            r = requests.get(base + path, timeout=15)
            if r.ok and r.headers.get("content-type", "").startswith("image/jpeg"):
                return r.content
            logger.warning(f"share image {base}: {r.status_code}")
        except requests.RequestException as e:
            logger.warning(f"share image {base}: {type(e).__name__}")
    return None


def share_card(user_id: int, code: str, version: int, season: int, lang: str, is_open: bool, prepared: bool) -> dict:
    """{"message_id": ...} — готовое сообщение, чат игрок выбирает сам (WebApp.shareMessage).
    {"sent": true} — бот прислал картинку игроку в чат, её можно переслать. Так на старых версиях Telegram
    и когда готовое сообщение создать не вышло."""
    t = TEXT[lang]
    path = f"/predictions/{code}/image?format=photo&v={version}" + ("&lang=en" if lang == "en" else "")
    bot = bot_username()
    message = {"caption": f"{t['caption'].format(year=season)}\n\n{SITE}/predictions"}
    if bot:
        button = {"text": t["button"] if is_open else t["closed"], "url": f"https://t.me/{bot}?startapp=predictions"}
        message["reply_markup"] = {"inline_keyboard": [[button]]}
    image = _load_image(path)

    if prepared:
        photo = {"type": "photo", "id": f"{code}-{version}"[:64], "photo_url": IMAGE_ORIGIN + path, "thumbnail_url": IMAGE_ORIGIN + path,
                 "photo_width": 1080, "photo_height": 1920, **message}
        try:
            result = _call("savePreparedInlineMessage", {
                "user_id": user_id, "result": json.dumps(photo), "allow_user_chats": True, "allow_group_chats": True,
                "allow_channel_chats": True})
            return {"message_id": result["id"]}
        except ShareError as e:
            logger.warning(f"prepared share failed: {e}")
    if image is None:
        raise ShareError("нет картинки")
    data = {"chat_id": user_id, "caption": message["caption"]}
    if bot:
        data["reply_markup"] = json.dumps(message["reply_markup"])
    _call("sendPhoto", data, {"photo": ("predictions.jpg", image, "image/jpeg")})
    return {"sent": True}
