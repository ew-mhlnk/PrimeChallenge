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
- `ADMIN_IDS` — Telegram ID админов через запятую (вход в админку)
- `ADMIN_JWT_SECRET` — необязательно; секрет токенов админки (по умолчанию выводится из токена бота)

**worker** — те же, что у backend, кроме `CORS_ORIGINS` и `ENABLE_SCHEDULER`, и ещё:
- `DAILY_API_SYNC=true` — матчи Daily идут из API-Tennis прямо в базу: счёт раз в 20 секунд, сегодняшние матчи раз в минуту, остальные дни раз в 10 минут. Обычно до ~6300 запросов в сутки, хватает тарифа на 8000. Живой счёт ещё приходит через WebSocket, если он есть в тарифе (Business, Ultra); выключить: `DAILY_LIVE_SOCKET=false`. Таблица для Daily и сервис parser тогда не нужны.
- Сетки ATP и WTA worker берёт сам из официальных PDF (protennislive.com, wtafiles.wtatennis.com): раз в 5 минут с 4 дней до старта, скачивает только изменившийся файл. Запасной источник — API-Tennis (нужен `TENNIS_API_KEY` у backend и worker): турнир API выбирается в админке, «Настройки» → «Загрузка сетки», до 48 запросов в сутки на турнир (до 96, если счёт сыгранных матчей не попал в Daily) и только пока сетки из PDF нет. Выключить обновление одного турнира можно там же.

Необязательно для worker: `H2H_DAILY_LIMIT` — сколько запросов в сутки можно тратить на личные встречи, по умолчанию 150 (это помещается в тариф на 8000). На триале или тарифе Business можно поставить 5000: тогда все возможные пары мужской и женской сеток шлема загрузятся за 3–4 дня. `0` выключает загрузку, уже загруженное остаётся на сайте.

Посты с основными сетками для Telegram-канала тоже настраиваются в админке: «Турниры» → «Сетки в канал». Готовый пост админам присылает worker, в канал по кнопке публикует bot, поэтому бот должен быть администратором канала с правом публиковать.

Расписание в Google-таблице админов включается не переменными, а в админке: «Расписание» → «Google-таблица». Пишет туда worker под тем же `GOOGLE_CREDENTIALS`. Ссылку на таблицу в репозиторий не добавляем: он открытый.

**bot**
- `TELEGRAM_BOT_TOKEN`, `DATABASE_URL`, `GOOGLE_SHEET_ID`, `GOOGLE_CREDENTIALS`
- `ADMIN_ID` — ID админов через запятую
- `MINI_APP_URL=https://tennischallenge.online`

**parser**
- `TENNIS_API_KEY`, `GOOGLE_SHEET_ID`, `GOOGLE_CREDENTIALS`

**frontend** (обе отметить как **Build Variable**: они вшиваются при сборке)
- `API_URL=https://api.tennischallenge.online`
- `NEXT_PUBLIC_YANDEX_METRICA_ID`

## Выкатка без перерыва

Coolify поднимает новую версию рядом со старой, ждёт, пока она ответит на проверку, и только потом выключает старую.
Проверка (`HEALTHCHECK`) записана в Dockerfile у backend и frontend. Новая версия не запустилась — на сайте остаётся старая.

Что для этого нужно в Coolify, у backend и frontend:
- **Healthcheck** в дашборде выключен: включённый заменяет проверку из Dockerfile, а ей нужен curl, которого в образе backend нет.
- **Ports Mappings** пусто, **Consistent Container Names** выключено: иначе Coolify сначала останавливает старую версию.

В логе выкатки должно быть `Rolling update started` и `New container is healthy`.

Правила для кода:
- Несколько секунд работают обе версии, а у игроков остаётся открытой старая страница. Поэтому миграция только добавляет; удалять и переименовывать колонки, поля ответов и адреса API можно следующей выкаткой, когда ими уже никто не пользуется.
- Сохранение, которое можно отправить дважды, вызываем с `resend` (`frontend/src/lib/api.ts`): оно само повторится, если сервер на секунды пропал.
- Отложенная рассылка бота живёт в памяти: перезапуск бота её стирает. Не мержим правки в `backend/bot`, пока рассылка ждёт своего времени.

## Порядок переезда

1. Создать Postgres, восстановить в него дамп с Render (`pg_dump -Fc` → `pg_restore`).
2. **Репетиция с тестовым ботом.** Создать в BotFather отдельного бота, его токен поставить в `TELEGRAM_BOT_TOKEN` у backend, worker и bot, а Mini App URL тестового бота направить на `https://tennischallenge.online`. Parser на репетиции не запускать: он пишет в ту же Google Таблицу, что и парсер на Render.
3. **Переключение.** Остановить на Render бота, парсер и бэкенд. Снять свежий дамп и восстановить его заново. Поменять `TELEGRAM_BOT_TOKEN` на боевой у backend, worker и bot, запустить parser. В BotFather у боевого бота поменять URL Mini App и кнопки меню на `https://tennischallenge.online`.
4. Проверить вход, сохранение прогноза, Daily, лидерборды, профиль, команды бота.
5. Включить бэкапы Postgres по расписанию в Coolify. Render и Vercel неделю держать выключенными, потом удалить.

Два бота с одним токеном одновременно работать не могут: Telegram отдает обновления только одному процессу.

## Миграции БД (Alembic)

Схема БД теперь меняется миграциями из `backend/migrations/versions`.
Backend и worker при старте сами выполняют `alembic upgrade head` (под advisory lock, чтобы не мешать друг другу).
Старая база без таблицы `alembic_version` при первом старте помечается как `0001_baseline`: существующие таблицы не пересоздаются, данные не трогаются.

Новая миграция после изменения `database/models.py`:

```
cd backend
DATABASE_URL=... alembic revision --autogenerate -m "что поменяли"
```

Тесты (нужна пустая тестовая база Postgres, она очищается):

```
cd backend
pip install -r requirements-dev.txt
TEST_DATABASE_URL=postgresql://... python -m pytest tests
```
