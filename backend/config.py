import os
from dotenv import load_dotenv

load_dotenv()

DATABASE_URL = os.getenv("DATABASE_URL")
GOOGLE_SHEET_ID = os.getenv("GOOGLE_SHEET_ID")

# === ВАЖНЫЙ ФИКС ===
# Пытаемся прочитать под разными именами, чтобы не падало
GOOGLE_CREDENTIALS = os.getenv("GOOGLE_SHEETS_CREDENTIALS") or os.getenv("GOOGLE_CREDENTIALS")

TELEGRAM_BOT_TOKEN = os.getenv("TELEGRAM_BOT_TOKEN")
TENNIS_API_KEY = os.getenv("TENNIS_API_KEY")

if not TELEGRAM_BOT_TOKEN:
    raise RuntimeError("TELEGRAM_BOT_TOKEN is required")
# Google-таблица больше не обязательна: Daily может идти из API (DAILY_API_SYNC), турниры ведутся в админке.
# Без этих переменных просто не работают старые синки из таблицы.
