import os
import asyncio
import logging
import json
from datetime import datetime, timedelta
import pytz

import gspread
from oauth2client.service_account import ServiceAccountCredentials

from aiogram import Bot, Dispatcher, types, F
from aiogram.types import WebAppInfo, InlineKeyboardMarkup, InlineKeyboardButton, ReplyKeyboardMarkup, KeyboardButton, ReplyKeyboardRemove
from aiogram.filters import Command
from aiogram.fsm.context import FSMContext
from aiogram.fsm.state import State, StatesGroup
from aiogram.fsm.storage.memory import MemoryStorage
from aiogram.client.default import DefaultBotProperties
from aiogram.enums import ParseMode

from sqlalchemy import create_engine, text
from dotenv import load_dotenv
from apscheduler.schedulers.asyncio import AsyncIOScheduler
from html import escape

import draw_publish
import v2_replace

load_dotenv()

# --- КОНФИГУРАЦИЯ ---
TOKEN = os.getenv("TELEGRAM_BOT_TOKEN")
DATABASE_URL = os.getenv("DATABASE_URL")
MINI_APP_URL = os.getenv("MINI_APP_URL") or "https://tennischallenge.online"
TIMEZONE = pytz.timezone('Europe/Moscow')

GOOGLE_SHEET_ID = os.getenv("GOOGLE_SHEET_ID")
GOOGLE_CREDENTIALS = os.getenv("GOOGLE_SHEETS_CREDENTIALS") or os.getenv("GOOGLE_CREDENTIALS")

admin_env = os.getenv("ADMIN_ID", "360269274,5159283334")
try:
    ADMIN_IDS = [int(x.strip()) for x in admin_env.split(",")]
except ValueError:
    ADMIN_IDS = [360269274]

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)

# Драйвер указываем явно: с SQLAlchemy 2.1 адрес postgresql:// без драйвера ищет psycopg 3, а у нас psycopg2
for prefix in ("postgres://", "postgresql://"):
    if DATABASE_URL and DATABASE_URL.startswith(prefix):
        DATABASE_URL = "postgresql+psycopg2://" + DATABASE_URL[len(prefix):]

try:
    engine = create_engine(DATABASE_URL, pool_pre_ping=True) if DATABASE_URL else None
    if engine is None:
        logger.error("DATABASE_URL не задан: бот работает без базы")
except Exception:
    logger.exception("Не удалось создать подключение к базе")
    engine = None

bot = Bot(token=TOKEN, default=DefaultBotProperties(parse_mode=ParseMode.HTML))
storage = MemoryStorage()
dp = Dispatcher(storage=storage)
scheduler = AsyncIOScheduler(timezone=TIMEZONE)

draw_publish.register(dp, lambda: bot, lambda: engine, lambda: ADMIN_IDS)

# --- СОСТОЯНИЯ ---
class BroadcastState(StatesGroup):
    waiting_for_content = State()
    waiting_for_confirm = State()
    waiting_for_time = State()

class EditPickState(StatesGroup):
    waiting_for_tour_id = State()
    waiting_for_user_id = State()
    waiting_for_round = State()
    waiting_for_old_name = State()
    waiting_for_new_name = State()
    waiting_for_final_confirm = State()

class ReplaceSimpleState(StatesGroup):
    waiting_for_tour_id = State()
    waiting_for_old_name = State()
    waiting_for_new_name = State()
    waiting_for_confirm = State()

class ReplaceOpponentState(StatesGroup):
    waiting_for_tour_id = State()
    waiting_for_old_name = State()
    waiting_for_opponent = State()
    waiting_for_new_name = State()
    waiting_for_confirm = State()

class EditDailyPickState(StatesGroup):
    waiting_for_match_id = State()
    waiting_for_user_id = State()
    waiting_for_winner = State()

class StatsState(StatesGroup):
    waiting_for_match_id = State()

# --- ХЕЛПЕРЫ ---

async def _try_v2(callback: types.CallbackQuery, state: FSMContext, action) -> bool:
    """Если турнир новой системы (v2), делает замену по ID игроков и отвечает админу.
    Возвращает False для старых турниров: тогда работает прежняя замена по именам в user_picks."""
    data = await state.get_data()
    try:
        with engine.connect() as conn:
            if not v2_replace.is_v2(conn, data['tour_id']):
                return False
            msg = action(conn)
            conn.commit()
        await callback.message.edit_text(f"✅ {escape(msg)}\nОчки пересчитаются в течение нескольких минут.")
    except v2_replace.ReplaceError as e:
        await callback.message.edit_text(f"❌ {escape(str(e))}")
    except Exception as e:
        await callback.message.edit_text(f"❌ Ошибка: {escape(str(e))}")
    await state.clear()
    return True

def get_all_user_ids():
    """Кому слать рассылку. Ошибку базы не прячет: иначе она выглядит как «0 получателей»."""
    if not engine:
        raise RuntimeError("нет подключения к базе данных")
    with engine.connect() as conn:
        # Отрицательные user_id у вошедших через Яндекс: Telegram у них нет, написать им нельзя
        return [row[0] for row in conn.execute(text("SELECT user_id FROM users WHERE user_id > 0"))]

def get_google_client():
    try:
        scope = ["https://spreadsheets.google.com/feeds", "https://www.googleapis.com/auth/drive"]
        if not GOOGLE_CREDENTIALS: return None
        creds_dict = json.loads(GOOGLE_CREDENTIALS) if isinstance(GOOGLE_CREDENTIALS, str) else GOOGLE_CREDENTIALS
        return gspread.authorize(ServiceAccountCredentials.from_json_keyfile_dict(creds_dict, scope))
    except Exception as e:
        logger.error(f"Google Auth Error: {e}")
        return None

async def run_broadcast(chat_id: int, message_id: int):
    try:
        users = get_all_user_ids()
    except Exception as e:
        logger.exception("Рассылка не запустилась")
        for admin in ADMIN_IDS:
            try: await bot.send_message(admin, f"❌ Рассылка не запустилась, никому не отправлено: {escape(str(e)[:500])}")
            except: pass
        return

    for admin in ADMIN_IDS:
        try: await bot.send_message(admin, f"🚀 Рассылка началась ({len(users)} чел.)...")
        except: pass

    count_ok = 0
    kb = InlineKeyboardMarkup(inline_keyboard=[[InlineKeyboardButton(text="👉 Войти в игру", web_app=WebAppInfo(url=MINI_APP_URL))]])
    for uid in users:
        try:
            await bot.copy_message(chat_id=uid, from_chat_id=chat_id, message_id=message_id, reply_markup=kb)
            count_ok += 1
            await asyncio.sleep(0.05)
        except Exception:
            pass

    for admin in ADMIN_IDS:
        try: await bot.send_message(admin, f"✅ Рассылка завершена. Дошло: {count_ok} из {len(users)}")
        except: pass

# Те же языки, что и на сайте (frontend/src/lib/lang.ts): им показываем русский, остальным английский
RU_LANGS = {"ru", "be", "uk", "kk", "ky", "uz", "tg", "hy", "az"}

def speaks_russian(language_code: str | None) -> bool:
    return not language_code or language_code.lower().split("-")[0] in RU_LANGS

# --- ХАНДЛЕРЫ ---

@dp.message(Command("start"))
async def cmd_start(message: types.Message):
    ru = speaks_russian(message.from_user.language_code)
    name = escape(message.from_user.first_name)
    kb = InlineKeyboardMarkup(inline_keyboard=[[InlineKeyboardButton(text="🎾 Играть" if ru else "🎾 Play", web_app=WebAppInfo(url=MINI_APP_URL))]])
    await message.answer(
        f"Привет, <b>{name}</b>! 👋\n\n"
        "🎾 Tennis Challenge в самом разгаре!\n"
        "Жми кнопку ниже, чтобы войти 👇" if ru else
        f"Hi, <b>{name}</b>! 👋\n\n"
        "🎾 Tennis Challenge is in full swing!\n"
        "Tap the button below to start playing 👇",
        reply_markup=kb
    )

@dp.message(Command("admin"))
async def cmd_admin(message: types.Message):
    if message.from_user.id not in ADMIN_IDS: return

    kb = ReplyKeyboardMarkup(keyboard=[
        [KeyboardButton(text="📢 Новая рассылка"), KeyboardButton(text="📊 Статистика матча")],
        [KeyboardButton(text="🔁 Замена (Простая)"), KeyboardButton(text="🤺 Замена (С соперником)")],
        [KeyboardButton(text="✏️ Изменить 1 прогноз"), KeyboardButton(text="🎲 Daily: Изменить")],
        [KeyboardButton(text="❌ Отмена")]
    ], resize_keyboard=True)

    await message.answer(
        f"Админ-панель открыта.\n\n"
        f"Управление матчами (Daily):\n"
        f"`/block ID` - скрыть матч из игры\n"
        f"`/manual ID` - ручной режим (правка в админке)\n"
        f"`/unblock ID` - вернуть в игру и парсеру",
        reply_markup=kb
    )

# ==========================================
# УПРАВЛЕНИЕ МАТЧАМИ DAILY (прямо в базе)
# ==========================================
# /block   скрыть матч из игры (прогнозы сохраняются, в очки не идут)
# /manual  ручной режим: парсер матч больше не обновляет, правится в админке
# /unblock вернуть матч в игру и парсеру

DAILY_ACTIONS = {
    "X": ("UPDATE daily_matches SET hidden = true WHERE id = :id", "❌", "скрыт из игры"),
    "M": ("UPDATE daily_matches SET source = 'admin' WHERE id = :id", "🛠", "в ручном режиме, парсер его не трогает"),
    "": ("UPDATE daily_matches SET hidden = false, source = 'api' WHERE id = :id", "✅", "снова в игре и у парсера"),
}

# Та же формула, что services/daily_admin.recalc_daily (бот собирается отдельно и backend не импортирует)
RECALC_DAILY_LEADERBOARD = [
    "DELETE FROM daily_leaderboard",
    """INSERT INTO daily_leaderboard (user_id, total_points, correct_picks, total_picks)
       SELECT dp.user_id, COALESCE(SUM(dp.points), 0), COUNT(CASE WHEN dp.is_correct THEN 1 END), COUNT(*)
       FROM daily_picks dp JOIN daily_matches dm ON dm.id = dp.match_id
       WHERE NOT dm.hidden
       GROUP BY dp.user_id""",
]


async def update_sheet_block(message: types.Message, block_type: str, icon: str):
    if message.from_user.id not in ADMIN_IDS: return
    parts = message.text.split(maxsplit=1)
    if len(parts) < 2:
        await message.answer("⚠️ Формат: `/block ID_МАТЧА`")
        return
    if not engine:
        await message.answer("❌ Нет подключения к базе.")
        return

    m_id = parts[1].strip()
    sql, icon, label = DAILY_ACTIONS[block_type]
    try:
        with engine.begin() as conn:
            row = conn.execute(text("SELECT player1, player2 FROM daily_matches WHERE id = :id"), {"id": m_id}).first()
            if not row:
                await message.answer(f"❌ Матч `{m_id}` не найден.")
                return
            conn.execute(text(sql), {"id": m_id})
            for q in RECALC_DAILY_LEADERBOARD:
                conn.execute(text(q))
        await message.answer(f"{icon} {row[0]} — {row[1]} (`{m_id}`): {label}.")
    except Exception as e:
        await message.answer(f"❌ Ошибка: {e}")

@dp.message(Command("block"))
async def cmd_block(message: types.Message):
    await update_sheet_block(message, "X", "❌")

@dp.message(Command("manual"))
async def cmd_manual(message: types.Message):
    await update_sheet_block(message, "M", "🛠")

@dp.message(Command("unblock"))
async def cmd_unblock(message: types.Message):
    await update_sheet_block(message, "", "✅")


# ==========================================
# МАССОВАЯ ЗАМЕНА (ПРОСТАЯ - БЕЗ СОПЕРНИКА)
# ==========================================

@dp.message(F.text == "🔁 Замена (Простая)")
async def start_simple_replace(message: types.Message, state: FSMContext):
    if message.from_user.id not in ADMIN_IDS: return
    await message.answer("Введите **ID Турнира**:", reply_markup=ReplyKeyboardRemove())
    await state.set_state(ReplaceSimpleState.waiting_for_tour_id)

@dp.message(ReplaceSimpleState.waiting_for_tour_id)
async def simple_tour_id(message: types.Message, state: FSMContext):
    if not message.text.isdigit(): return await message.answer("❌ Цифрами.")
    await state.update_data(tour_id=int(message.text))
    await message.answer("Введите **СТАРОЕ имя** (ищем по частичному совпадению, например `Q / LL`):")
    await state.set_state(ReplaceSimpleState.waiting_for_old_name)

@dp.message(ReplaceSimpleState.waiting_for_old_name)
async def simple_old_name(message: types.Message, state: FSMContext):
    await state.update_data(old_name=message.text.strip())
    await message.answer("Введите **НОВОЕ имя** (точное):")
    await state.set_state(ReplaceSimpleState.waiting_for_new_name)

@dp.message(ReplaceSimpleState.waiting_for_new_name)
async def simple_new_name(message: types.Message, state: FSMContext):
    await state.update_data(new_name=message.text.strip())
    data = await state.get_data()

    kb = InlineKeyboardMarkup(inline_keyboard=[
        [InlineKeyboardButton(text="🚀 ВЫПОЛНИТЬ", callback_data="exec_replace_simple")],
        [InlineKeyboardButton(text="❌ Отмена", callback_data="cancel_replace")]
    ])
    await message.answer(
        f"⚠️ **ПРОСТАЯ ЗАМЕНА**\nТурнир: `{data['tour_id']}`\nИщем: `% {data['old_name']} %`\nМеняем: `{data['new_name']}`",
        reply_markup=kb
    )
    await state.set_state(ReplaceSimpleState.waiting_for_confirm)

@dp.callback_query(ReplaceSimpleState.waiting_for_confirm)
async def execute_simple_replace(callback: types.CallbackQuery, state: FSMContext):
    if callback.data == "cancel_replace":
        await state.clear()
        return await callback.message.edit_text("❌ Отменено.")

    data = await state.get_data()
    if await _try_v2(callback, state, lambda conn: v2_replace.replace_simple(conn, data['tour_id'], data['old_name'], data['new_name'])):
        return
    try:
        with engine.connect() as conn:
            query = text("""
                UPDATE user_picks 
                SET 
                    predicted_winner = CASE WHEN predicted_winner ILIKE :old_pattern THEN :new_name ELSE predicted_winner END,
                    player1 = CASE WHEN player1 ILIKE :old_pattern THEN :new_name ELSE player1 END,
                    player2 = CASE WHEN player2 ILIKE :old_pattern THEN :new_name ELSE player2 END
                WHERE tournament_id = :tid 
                  AND (predicted_winner ILIKE :old_pattern OR player1 ILIKE :old_pattern OR player2 ILIKE :old_pattern)
            """)
            result = conn.execute(query, {
                "new_name": data['new_name'],
                "tid": data['tour_id'],
                "old_pattern": f"%{data['old_name']}%"
            })
            conn.commit()
            await callback.message.edit_text(f"✅ Готово! Замен по всей сетке: **{result.rowcount}**")
    except Exception as e:
        await callback.message.edit_text(f"❌ Ошибка: {e}")
    await state.clear()


# ==========================================
# МАССОВАЯ ЗАМЕНА (СЛОЖНАЯ - С СОПЕРНИКОМ)
# ==========================================

@dp.message(F.text == "🤺 Замена (С соперником)")
async def start_opp_replace(message: types.Message, state: FSMContext):
    if message.from_user.id not in ADMIN_IDS: return
    await message.answer("Введите **ID Турнира**:", reply_markup=ReplyKeyboardRemove())
    await state.set_state(ReplaceOpponentState.waiting_for_tour_id)

@dp.message(ReplaceOpponentState.waiting_for_tour_id)
async def opp_tour_id(message: types.Message, state: FSMContext):
    if not message.text.isdigit(): return await message.answer("❌ Цифрами.")
    await state.update_data(tour_id=int(message.text))
    await message.answer("Введите **СТАРОЕ имя** (например `Q / LL`):")
    await state.set_state(ReplaceOpponentState.waiting_for_old_name)

@dp.message(ReplaceOpponentState.waiting_for_old_name)
async def opp_old_name(message: types.Message, state: FSMContext):
    await state.update_data(old_name=message.text.strip())
    await message.answer("Введите **ФАМИЛИЮ СОПЕРНИКА** (например `Синнер`):")
    await state.set_state(ReplaceOpponentState.waiting_for_opponent)

@dp.message(ReplaceOpponentState.waiting_for_opponent)
async def opp_opponent_name(message: types.Message, state: FSMContext):
    await state.update_data(opponent=message.text.strip())
    await message.answer("Введите **НОВОЕ имя** (точное):")
    await state.set_state(ReplaceOpponentState.waiting_for_new_name)

@dp.message(ReplaceOpponentState.waiting_for_new_name)
async def opp_new_name(message: types.Message, state: FSMContext):
    await state.update_data(new_name=message.text.strip())
    data = await state.get_data()

    kb = InlineKeyboardMarkup(inline_keyboard=[
        [InlineKeyboardButton(text="🚀 ВЫПОЛНИТЬ", callback_data="exec_replace_opp")],
        [InlineKeyboardButton(text="❌ Отмена", callback_data="cancel_replace")]
    ])
    await message.answer(
        f"⚠️ **ЗАМЕНА С СОПЕРНИКОМ**\nТурнир: `{data['tour_id']}`\nИщем: `{data['old_name']}`\nСоперник: `{data['opponent']}`\nМеняем: `{data['new_name']}`",
        reply_markup=kb
    )
    await state.set_state(ReplaceOpponentState.waiting_for_confirm)

@dp.callback_query(ReplaceOpponentState.waiting_for_confirm)
async def execute_opp_replace(callback: types.CallbackQuery, state: FSMContext):
    if callback.data == "cancel_replace":
        await state.clear()
        return await callback.message.edit_text("❌ Отменено.")

    data = await state.get_data()
    if await _try_v2(callback, state, lambda conn: v2_replace.replace_with_opponent(conn, data['tour_id'], data['old_name'], data['opponent'], data['new_name'])):
        return
    try:
        with engine.connect() as conn:
            query = text("""
                UPDATE user_picks 
                SET 
                    predicted_winner = CASE WHEN predicted_winner ILIKE :old_pattern THEN :new_name ELSE predicted_winner END,
                    player1 = CASE WHEN player1 ILIKE :old_pattern THEN :new_name ELSE player1 END,
                    player2 = CASE WHEN player2 ILIKE :old_pattern THEN :new_name ELSE player2 END
                WHERE tournament_id = :tid 
                  AND (predicted_winner ILIKE :old_pattern OR player1 ILIKE :old_pattern OR player2 ILIKE :old_pattern)
                  AND (player1 ILIKE :opp OR player2 ILIKE :opp)
            """)
            result = conn.execute(query, {
                "new_name": data['new_name'],
                "tid": data['tour_id'],
                "old_pattern": f"%{data['old_name']}%",
                "opp": f"%{data['opponent']}%"
            })
            conn.commit()
            await callback.message.edit_text(f"✅ Готово! Замен по всей сетке: **{result.rowcount}**")
    except Exception as e:
        await callback.message.edit_text(f"❌ Ошибка: {e}")
    await state.clear()


# ==========================================
# DAILY CHALLENGE: ИЗМЕНЕНИЕ ПРОГНОЗА
# ==========================================

@dp.message(F.text == "🎲 Daily: Изменить")
async def start_edit_daily(message: types.Message, state: FSMContext):
    if message.from_user.id not in ADMIN_IDS: return
    await message.answer("Введите **ID матча** (например: `12104107`).", reply_markup=ReplyKeyboardRemove())
    await state.set_state(EditDailyPickState.waiting_for_match_id)

@dp.message(EditDailyPickState.waiting_for_match_id)
async def process_daily_match_id(message: types.Message, state: FSMContext):
    await state.update_data(match_id=message.text.strip())
    await message.answer("Введите **ID Юзера**:")
    await state.set_state(EditDailyPickState.waiting_for_user_id)

@dp.message(EditDailyPickState.waiting_for_user_id)
async def process_daily_user_id(message: types.Message, state: FSMContext):
    if not message.text.isdigit():
        await message.answer("❌ ID Юзера должен быть числом.")
        return
    await state.update_data(user_id=int(message.text))

    kb = ReplyKeyboardMarkup(keyboard=[
        [KeyboardButton(text="1"), KeyboardButton(text="2")],
        [KeyboardButton(text="❌ Отмена")]
    ], resize_keyboard=True)

    await message.answer("Выберите победителя (**1** или **2**):", reply_markup=kb)
    await state.set_state(EditDailyPickState.waiting_for_winner)

@dp.message(EditDailyPickState.waiting_for_winner)
async def execute_daily_change(message: types.Message, state: FSMContext):
    if message.text == "❌ Отмена":
        await message.answer("Отменено.", reply_markup=ReplyKeyboardRemove())
        await state.clear()
        return

    if message.text not in ["1", "2"]:
        await message.answer("❌ Выберите 1 или 2.")
        return

    new_pick = int(message.text)
    data = await state.get_data()

    try:
        with engine.connect() as conn:
            update_query = text("""
                UPDATE daily_picks SET predicted_winner = :pick
                WHERE user_id = :uid AND match_id = :mid
            """)
            result = conn.execute(update_query, {"pick": new_pick, "uid": data['user_id'], "mid": data['match_id']})
            action = "Обновлено"

            if result.rowcount == 0:
                insert_query = text("""
                    INSERT INTO daily_picks (user_id, match_id, predicted_winner, created_at)
                    VALUES (:uid, :mid, :pick, NOW())
                """)
                conn.execute(insert_query, {"pick": new_pick, "uid": data['user_id'], "mid": data['match_id']})
                action = "🆕 Создано"

            conn.commit()
            await message.answer(
                f"✅ **Успешно!** {action}\nМатч: `{data['match_id']}`\nЮзер: `{data['user_id']}`\nВыбор: **{new_pick}**",
                reply_markup=ReplyKeyboardRemove()
            )

    except Exception as e:
        await message.answer(f"❌ Ошибка БД: {e}")

    await state.clear()


# ==========================================
# ИЗМЕНЕНИЕ ОДНОГО ПРОГНОЗА (BRACKET)
# ==========================================

@dp.message(F.text == "✏️ Изменить 1 прогноз")
async def start_edit_pick(message: types.Message, state: FSMContext):
    if message.from_user.id not in ADMIN_IDS: return
    await message.answer("Введите **ID Турнира**:", reply_markup=ReplyKeyboardRemove())
    await state.set_state(EditPickState.waiting_for_tour_id)

@dp.message(EditPickState.waiting_for_tour_id)
async def process_tour_id(message: types.Message, state: FSMContext):
    if not message.text.isdigit(): return
    await state.update_data(tour_id=int(message.text))
    await message.answer("Введите **ID Пользователя**:")
    await state.set_state(EditPickState.waiting_for_user_id)

@dp.message(EditPickState.waiting_for_user_id)
async def process_user_id(message: types.Message, state: FSMContext):
    if not message.text.isdigit(): return
    await state.update_data(user_id=int(message.text))
    kb = ReplyKeyboardMarkup(keyboard=[
        [KeyboardButton(text="R128"), KeyboardButton(text="R64"), KeyboardButton(text="R32")],
        [KeyboardButton(text="R16"), KeyboardButton(text="QF"), KeyboardButton(text="SF")],
        [KeyboardButton(text="F"), KeyboardButton(text="Champion"), KeyboardButton(text="❌ Отмена")]
    ], resize_keyboard=True)
    await message.answer("Выберите **Раунд**:", reply_markup=kb)
    await state.set_state(EditPickState.waiting_for_round)

@dp.message(EditPickState.waiting_for_round)
async def process_round(message: types.Message, state: FSMContext):
    if message.text == "❌ Отмена":
        await state.clear()
        return await message.answer("Отменено.", reply_markup=ReplyKeyboardRemove())
    await state.update_data(round_name=message.text)
    await message.answer("Введите **СТАРОЕ имя** (точное):", reply_markup=ReplyKeyboardRemove())
    await state.set_state(EditPickState.waiting_for_old_name)

@dp.message(EditPickState.waiting_for_old_name)
async def process_old_name(message: types.Message, state: FSMContext):
    await state.update_data(old_name=message.text.strip())
    await message.answer("Введите **НОВОЕ имя**:")
    await state.set_state(EditPickState.waiting_for_new_name)

@dp.message(EditPickState.waiting_for_new_name)
async def process_new_name(message: types.Message, state: FSMContext):
    await state.update_data(new_name=message.text.strip())
    data = await state.get_data()
    kb = InlineKeyboardMarkup(inline_keyboard=[
        [InlineKeyboardButton(text="✅ Подтвердить", callback_data="confirm_edit_pick")],
        [InlineKeyboardButton(text="❌ Отмена", callback_data="cancel_edit_pick")]
    ])
    await message.answer("⚠️ **Подтвердить замену?**", reply_markup=kb)
    await state.set_state(EditPickState.waiting_for_final_confirm)

@dp.callback_query(EditPickState.waiting_for_final_confirm)
async def execute_edit_pick(callback: types.CallbackQuery, state: FSMContext):
    if callback.data == "cancel_edit_pick":
        await callback.message.edit_text("❌ Отменено.")
        await state.clear()
        return
    data = await state.get_data()
    if await _try_v2(callback, state, lambda conn: v2_replace.edit_one_pick(conn, data['tour_id'], data['user_id'], data['round_name'], data['old_name'], data['new_name'])):
        return
    try:
        with engine.connect() as conn:
            query = text("""
                UPDATE user_picks SET predicted_winner = :new_name
                WHERE tournament_id = :tid AND user_id = :uid AND round = :rnd AND predicted_winner = :old_name
            """)
            result = conn.execute(query, {
                "new_name": data['new_name'], "tid": data['tour_id'],
                "uid": data['user_id'], "rnd": data['round_name'], "old_name": data['old_name']
            })
            conn.commit()
            await callback.message.edit_text("✅ Данные обновлены." if result.rowcount > 0 else "❌ Запись не найдена.")
    except Exception as e:
        await callback.message.edit_text(f"❌ Ошибка БД: {e}")
    await state.clear()


# ==========================================
# СТАТИСТИКА МАТЧА ПО ID
# ==========================================
@dp.message(F.text == "📊 Статистика матча")
async def start_match_stats(message: types.Message, state: FSMContext):
    if message.from_user.id not in ADMIN_IDS: return
    await message.answer("Введите **ID матча** (например: `12158141`):", reply_markup=ReplyKeyboardRemove())
    await state.set_state(StatsState.waiting_for_match_id)

@dp.message(StatsState.waiting_for_match_id)
async def process_match_stats_id(message: types.Message, state: FSMContext):
    match_id = message.text.strip()
    await state.clear()
    
    if not engine:
        await message.answer("❌ Ошибка: нет подключения к базе данных.")
        return

    try:
        with engine.connect() as conn:
            # Запрос матча
            match_query = text("SELECT id, tournament, player1, player2, status, winner FROM daily_matches WHERE id = :mid")
            match = conn.execute(match_query, {"mid": match_id}).fetchone()
            
            if not match:
                await message.answer(f"❌ Матч с ID `{match_id}` не найден в таблице `daily_matches`.")
                return

            # Запрос голосов
            votes_query = text("""
                SELECT 
                    COUNT(p.id) as total,
                    SUM(CASE WHEN p.predicted_winner = 1 THEN 1 ELSE 0 END) as p1,
                    SUM(CASE WHEN p.predicted_winner = 2 THEN 1 ELSE 0 END) as p2
                FROM daily_picks p
                WHERE p.match_id = :mid
            """)
            stats = conn.execute(votes_query, {"mid": match_id}).fetchone()
            
            total = stats[0] or 0
            votes_1 = stats[1] or 0
            votes_2 = stats[2] or 0
            
            # Проценты
            pct_1 = round((votes_1 / total * 100) if total > 0 else 0, 1)
            pct_2 = round((votes_2 / total * 100) if total > 0 else 0, 1)

            text_resp = (
                f"📊 <b>Статистика матча:</b> <code>{match_id}</code>\n"
                f"🏆 <b>Турнир:</b> {match[1]}\n"
                f"📌 <b>Статус:</b> {match[4]}\n\n"
                f"1️⃣ <b>{match[2]}</b>: <b>{votes_1}</b> голосов ({pct_1}%)\n"
                f"2️⃣ <b>{match[3]}</b>: <b>{votes_2}</b> голосов ({pct_2}%)\n\n"
                f"👥 <b>Всего прогнозов:</b> {total}"
            )
            
            # Возвращаем клавиатуру админ-панели обратно
            kb = ReplyKeyboardMarkup(keyboard=[
                [KeyboardButton(text="📢 Новая рассылка"), KeyboardButton(text="📊 Статистика матча")],
                [KeyboardButton(text="🔁 Замена (Простая)"), KeyboardButton(text="🤺 Замена (С соперником)")],
                [KeyboardButton(text="✏️ Изменить 1 прогноз"), KeyboardButton(text="🎲 Daily: Изменить")],
                [KeyboardButton(text="❌ Отмена")]
            ], resize_keyboard=True)
            
            await message.answer(text_resp, reply_markup=kb)

    except Exception as e:
        await message.answer(f"❌ Ошибка при запросе к БД: {e}")


# ==========================================
# РАССЫЛКА
# ==========================================

@dp.message(F.text == "📢 Новая рассылка")
async def start_broadcast_flow(message: types.Message, state: FSMContext):
    if message.from_user.id not in ADMIN_IDS: return
    await message.answer("Отправь сообщение для рассылки.", reply_markup=ReplyKeyboardRemove())
    await state.set_state(BroadcastState.waiting_for_content)

@dp.message(BroadcastState.waiting_for_content)
async def process_content(message: types.Message, state: FSMContext):
    await state.update_data(msg_id=message.message_id, chat_id=message.chat.id)
    kb = InlineKeyboardMarkup(inline_keyboard=[
        [InlineKeyboardButton(text="🚀 СЕЙЧАС", callback_data="send_now"), InlineKeyboardButton(text="⏰ Отложить", callback_data="send_later")],
        [InlineKeyboardButton(text="❌ Отмена", callback_data="cancel_broad")]
    ])
    await message.copy_to(chat_id=message.chat.id)
    await message.answer("👆 Превью. Отправляем?", reply_markup=kb)
    await state.set_state(BroadcastState.waiting_for_confirm)

@dp.callback_query(BroadcastState.waiting_for_confirm)
async def process_confirm(callback: types.CallbackQuery, state: FSMContext):
    data = await state.get_data()
    action = callback.data
    if action == "cancel_broad":
        await callback.message.edit_text("Отменено.")
        await state.clear()
    elif action == "send_now":
        await callback.message.edit_text("Запускаю...")
        await run_broadcast(data['chat_id'], data['msg_id'])
        await state.clear()
    elif action == "send_later":
        await callback.message.edit_text("Введи время (ЧЧ:ММ по Москве):")
        await state.set_state(BroadcastState.waiting_for_time)

@dp.message(BroadcastState.waiting_for_time)
async def process_time(message: types.Message, state: FSMContext):
    try:
        hour, minute = map(int, message.text.split(':'))
        now = datetime.now(TIMEZONE)
        run_date = now.replace(hour=hour, minute=minute, second=0)
        if run_date < now: run_date += timedelta(days=1)
        data = await state.get_data()
        scheduler.add_job(run_broadcast, 'date', run_date=run_date, kwargs={'chat_id': data['chat_id'], 'message_id': data['msg_id']})
        await message.answer(f"✅ Запланировано на {run_date.strftime('%d.%m %H:%M')}")
        await state.clear()
    except:
        await message.answer("❌ Ошибка времени. Формат ЧЧ:ММ")

@dp.message(F.text == "❌ Отмена")
async def cancel_all(message: types.Message, state: FSMContext):
    await state.clear()
    await message.answer("Отменено.", reply_markup=ReplyKeyboardRemove())

async def main():
    print("Bot is running...")
    scheduler.start()
    await dp.start_polling(bot)

if __name__ == '__main__':
    asyncio.run(main())
