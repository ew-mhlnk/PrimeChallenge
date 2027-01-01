"""Пост с основной сеткой: админ проверил его в чате с ботом и нажал кнопку, только тогда пост уходит в канал.

Сам пост собирает и присылает сервер (services/draw_post.py), здесь кнопки под ним и правка текста ответом.
В канал копируем сообщения из чата админа, поэтому там ровно то, что он видел.
"""
import logging
from html import escape

from aiogram import F, types
from aiogram.exceptions import TelegramBadRequest, TelegramForbiddenError
from sqlalchemy import text

logger = logging.getLogger(__name__)


def _find(engine, message: types.Message):
    """Пост, на сообщение которого ответили: (tournament_id, id сообщения с текстом)."""
    if not engine:
        return None
    with engine.connect() as conn:
        rows = conn.execute(text("SELECT tournament_id, CAST(drafts AS jsonb) -> :uid FROM draw_posts "
                                 "WHERE CAST(drafts AS jsonb) -> :uid @> CAST(:mid AS jsonb)"),
                            {"uid": str(message.chat.id), "mid": str(message.reply_to_message.message_id)}).first()
    return (rows[0], min(rows[1])) if rows else None


def register(dp, get_bot, get_engine, admin_ids) -> None:
    """Подключается раньше остальных обработчиков: некоторые из них в своём состоянии принимают любую кнопку."""

    async def _done(callback: types.CallbackQuery, line: str) -> None:
        """Убрать кнопки и дописать итог. Старое сообщение Telegram может не дать изменить, это не ошибка."""
        try:
            await callback.message.edit_text(f"{callback.message.html_text}\n\n{line}", reply_markup=None, disable_web_page_preview=True)
        except Exception as e:
            logger.warning(f"draw control: {type(e).__name__}")

    @dp.callback_query(F.data.startswith("draw:"))
    async def on_button(callback: types.CallbackQuery):
        uid, engine = callback.from_user.id, get_engine()
        if uid not in admin_ids():
            return await callback.answer("Только для админов", show_alert=True)
        if not engine:
            return await callback.answer("Нет подключения к базе, попробуй позже", show_alert=True)
        _, action, tid, token = callback.data.split(":")
        key = {"tid": int(tid), "token": token}
        with engine.begin() as conn:
            row = conn.execute(text("SELECT token, state, drafts FROM draw_posts WHERE tournament_id = :tid FOR UPDATE"), key).first()
            channel = conn.execute(text("SELECT channel FROM draw_post_settings WHERE id = 1")).scalar()
            fresh = row is not None and row[0] == token
            ids = sorted((row[2] or {}).get(str(uid), [])) if fresh else []
            free = fresh and row[1] != "published"
            if free and action == "skip":
                conn.execute(text("UPDATE draw_posts SET state = 'skipped' WHERE tournament_id = :tid"), key)
            # Занимаем пост до отправки: второе нажатие или второй админ уже не опубликуют его ещё раз
            if free and action == "pub" and channel and ids:
                conn.execute(text("UPDATE draw_posts SET state = 'published', published_at = now(), published_by = :uid "
                                  "WHERE tournament_id = :tid"), {**key, "uid": uid})
        if not fresh:
            await callback.answer("Это старая версия поста, сетка с тех пор изменилась. Свежий пост ниже или придёт в течение 10 минут.", show_alert=True)
            return await _done(callback, "⌛ Устарело")
        if not free:
            await callback.answer("Этот пост уже опубликован", show_alert=True)
            return await _done(callback, "✅ Уже опубликовано")
        if action == "skip":
            await callback.answer("Не публикую")
            return await _done(callback, "Не опубликовано. Новый пост можно запросить в админке, в настройках турнира.")
        if not channel:
            return await callback.answer("Канал не указан в админке", show_alert=True)
        if not ids:
            return await callback.answer("Пост ещё отправляется, нажми через несколько секунд", show_alert=True)
        try:
            sent = await get_bot().copy_messages(chat_id=channel, from_chat_id=callback.message.chat.id, message_ids=ids)
            if len(sent) != len(ids):
                raise RuntimeError(f"Telegram скопировал {len(sent)} из {len(ids)}")
        except (TelegramBadRequest, TelegramForbiddenError) as e:  # точно не ушло: пусть нажмёт ещё раз
            with engine.begin() as conn:
                conn.execute(text("UPDATE draw_posts SET state = 'sent', published_at = NULL, published_by = NULL "
                                  "WHERE tournament_id = :tid AND token = :token"), key)
            return await callback.message.answer(f"❌ Не опубликовано: {escape(str(e)[:300])}\n\nПроверь, что бот в администраторах канала, и нажми кнопку ещё раз.")
        except Exception as e:  # обрыв связи: пост мог уйти, повторять вслепую нельзя
            logger.exception("draw publish")
            await _done(callback, "⚠️ Ответ Telegram не дошёл")
            return await callback.message.answer(f"⚠️ Не знаю, ушёл ли пост: {escape(type(e).__name__)}. Проверь канал. Если поста там нет, "
                                                 "запроси его ещё раз в админке, в настройках турнира.")
        await callback.answer("Опубликовано")
        link = f' · <a href="https://t.me/{channel[1:]}/{sent[0].message_id}">открыть пост</a>' if channel.startswith("@") else ""
        await _done(callback, f"✅ Опубликовано{link}")

    async def is_draft_reply(message: types.Message):
        if message.chat.type != "private" or message.from_user.id not in admin_ids():
            return False
        found = _find(get_engine(), message)
        return {"draft": found} if found else False

    @dp.message(F.reply_to_message, F.text, is_draft_reply)
    async def on_new_text(message: types.Message, draft: tuple):
        try:
            await get_bot().edit_message_caption(chat_id=message.chat.id, message_id=draft[1], caption=message.html_text)
        except TelegramBadRequest as e:
            return await message.reply(f"❌ Текст не поменял: {escape(str(e)[:300])}")
        await message.reply("Текст поста поменял. Проверь и нажми «Опубликовать» под постом.")
