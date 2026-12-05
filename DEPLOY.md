# Деплой в Coolify

Сервер: Contabo, Ubuntu 24.04, Coolify. Домен: `tennischallenge.online` (A-записи `@`, `www`, `api`, `coolify` смотрят на IP сервера).

Все сервисы создаются в одном проекте Coolify как **Application → Public Repository** (`https://github.com/ew-mhlnk/PrimeChallenge`, ветка `main`), Build Pack **Dockerfile**.

## Сервисы

| Сервис | Base Directory | Dockerfile | Порт | Домен |
| --- | --- | --- | --- | --- |
| postgres | — (Database → PostgreSQL, та же версия, что на Render) | — | — | нет, наружу не открывать |
| backend | `/backend` | `/Dockerfile` | 8000 | `https://api.tennischallenge.online` |
| worker | `/backend` | `/Dockerfile.worker` | — | нет |
| bot | `/backend/bot` | `/Dockerfile` | — | нет |
| parser | `/parser_service` | `/Dockerfile` | — | нет |
| frontend | `/frontend` | `/Dockerfile` | 3000 | `https://tennischallenge.online`, `https://www.tennischallenge.online` |

## Переменные окружения

`DATABASE_URL` берется из карточки Postgres в Coolify (Postgres URL **internal**).

**backend**
- `DATABASE_URL`
- `TELEGRAM_BOT_TOKEN`
- `GOOGLE_SHEET_ID`
- `GOOGLE_CREDENTIALS` — JSON сервисного аккаунта целиком
- `TENNIS_API_KEY`
- `CORS_ORIGINS=https://tennischallenge.online,https://www.tennischallenge.online`
- `ENABLE_SCHEDULER=false` — синки выполняет worker

**worker** — те же, что у backend, кроме `CORS_ORIGINS` и `ENABLE_SCHEDULER`.

**bot**
- `TELEGRAM_BOT_TOKEN`, `DATABASE_URL`, `GOOGLE_SHEET_ID`, `GOOGLE_CREDENTIALS`
- `ADMIN_ID` — ID админов через запятую
- `MINI_APP_URL=https://tennischallenge.online`

**parser**
- `TENNIS_API_KEY`, `GOOGLE_SHEET_ID`, `GOOGLE_CREDENTIALS`

**frontend** (обе отметить как **Build Variable**: они вшиваются при сборке)
- `API_URL=https://api.tennischallenge.online`
- `NEXT_PUBLIC_YANDEX_METRICA_ID`

## Порядок переезда

1. Создать Postgres, восстановить в него дамп с Render (`pg_dump -Fc` → `pg_restore`).
2. **Репетиция с тестовым ботом.** Создать в BotFather отдельного бота, его токен поставить в `TELEGRAM_BOT_TOKEN` у backend, worker и bot, а Mini App URL тестового бота направить на `https://tennischallenge.online`. Parser на репетиции не запускать: он пишет в ту же Google Таблицу, что и парсер на Render.
3. **Переключение.** Остановить на Render бота, парсер и бэкенд. Снять свежий дамп и восстановить его заново. Поменять `TELEGRAM_BOT_TOKEN` на боевой у backend, worker и bot, запустить parser. В BotFather у боевого бота поменять URL Mini App и кнопки меню на `https://tennischallenge.online`.
4. Проверить вход, сохранение прогноза, Daily, лидерборды, профиль, команды бота.
5. Включить бэкапы Postgres по расписанию в Coolify. Render и Vercel неделю держать выключенными, потом удалить.

Два бота с одним токеном одновременно работать не могут: Telegram отдает обновления только одному процессу.
