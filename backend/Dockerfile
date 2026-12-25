# Используем легкий Python 3.11
FROM python:3.11-slim

# Отключаем создание .pyc файлов и буферизацию
ENV PYTHONDONTWRITEBYTECODE=1
ENV PYTHONUNBUFFERED=1

# Рабочая папка
WORKDIR /app

# === ИСПРАВЛЕНИЕ: Устанавливаем Git ===
RUN apt-get update && apt-get install -y git && rm -rf /var/lib/apt/lists/*

# Копируем зависимости
COPY requirements.txt .

# Устанавливаем библиотеки
RUN pip install --no-cache-dir -r requirements.txt

# Копируем код
COPY . .

# Открываем порт
EXPOSE 8000

# Coolify переводит игроков на новую версию, только когда API начал отвечать, а старую до этого не выключает.
# Одной строкой: так её читает Coolify. В образе нет curl, поэтому проверяем питоном.
HEALTHCHECK --interval=3s --timeout=5s --start-period=60s --retries=5 CMD python -c "import urllib.request as u; u.urlopen('http://127.0.0.1:8000/ping', timeout=4)"

# Запуск
# WEB_CONCURRENCY — число процессов API (по умолчанию 2). Каждый держит до 25 соединений с базой.
CMD ["sh", "-c", "exec uvicorn main:app --host 0.0.0.0 --port 8000 --workers ${WEB_CONCURRENCY:-2}"]