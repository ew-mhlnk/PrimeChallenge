"""Живой счёт Daily через WebSocket API-Tennis: сервер сам присылает матч после каждого розыгрыша.

Работает рядом с опросом раз в 20 секунд (services/daily_feed.py), а не вместо него. Матч, который недавно обновил
сокет, опрос не трогает: его ответ может отстать на несколько секунд и откатить счёт. Если сокет молчит, матч снова
ведёт опрос. Сокет есть только в тарифах Business и Ultra: на остальных API отвечает отказом, и мы просто
проверяем раз в 10 минут, не появился ли доступ.

Запускает воркер (worker.py). Выключатель: DAILY_LIVE_SOCKET=false.
"""
from __future__ import annotations

import json
import logging
import time
from typing import Optional

logger = logging.getLogger(__name__)

URL = "wss://wss.api-tennis.com/live"
FLUSH_SECONDS = 1.0     # пишем в базу не чаще раза в секунду, даже если матчей идёт много
FRESH_SECONDS = 90      # столько после обновления из сокета опрос не трогает матч
SILENCE_SECONDS = 120   # ничего не пришло: соединение могло умереть, подключаемся заново
RETRY_SECONDS = (2, 5, 15, 30, 60)
REFUSED_SECONDS = 600

_fresh: dict[str, float] = {}


class SocketRefused(Exception):
    """API ответил текстом вместо матчей: «Your plan is expired or you don't have access to websocket!»"""


def mark_fresh(ids: list[str]) -> None:
    from utils.cache import _client
    until = time.time() + FRESH_SECONDS
    for k in [k for k, t in _fresh.items() if t < time.time()]:
        _fresh.pop(k, None)
    _fresh.update({i: until for i in ids})
    r = _client()
    if r is not None:
        try:
            with r.pipeline() as p:
                for i in ids:
                    p.set(f"pc:socket:{i}", "1", ex=FRESH_SECONDS)
                p.execute()
        except Exception as e:
            logger.warning(f"Live socket: Redis недоступен ({type(e).__name__})")


def fresh_ids(ids: list[str]) -> set[str]:
    """Какие из матчей сейчас ведёт сокет. Сокет живёт в отдельном процессе, поэтому спрашиваем Redis."""
    from utils.cache import _client
    now = time.time()
    out = {i for i in ids if _fresh.get(i, 0) > now}
    r = _client()
    if r is not None and ids:
        try:
            out |= {i for i, v in zip(ids, r.mget([f"pc:socket:{i}" for i in ids])) if v}
        except Exception as e:
            logger.warning(f"Live socket: Redis недоступен ({type(e).__name__})")
    return out


def parse(message) -> list[dict]:
    """Сообщение сокета -> наши матчи. Приходит один матч или список, вместе с парами, ITF и челленджерами."""
    from services.tennis_service import normalize_match
    try:
        data = json.loads(message)
    except (TypeError, ValueError):
        data = message
    if isinstance(data, (str, bytes)):
        if not data.strip():
            return []
        raise SocketRefused(str(data)[:200])
    if isinstance(data, dict):
        if str(data.get("error") or "0") != "0":
            raise SocketRefused("API-Tennis отказал")
        data = [data]
    if not isinstance(data, list):
        return []
    items = (normalize_match(m) for m in data if isinstance(m, dict) and m.get("event_key"))
    return [{**it, "from_live": True} for it in items if it]


def save(items: list[dict]) -> None:
    from services.daily_feed import save_live
    if save_live(items) is not None:
        mark_fresh([it["id"] for it in items])


def listen() -> None:
    """Одно соединение, до обрыва."""
    import websocket

    from services.tennis_service import TENNIS_API_KEY

    ws = websocket.create_connection(f"{URL}?APIkey={TENNIS_API_KEY}&timezone=%2B03:00", timeout=15)
    try:
        ws.settimeout(FLUSH_SECONDS)
        pending: dict[str, dict] = {}
        heard = flushed = time.monotonic()
        greeted = False
        while True:
            try:
                message = ws.recv()
                if not message:
                    raise ConnectionError("соединение закрыто")
                heard = time.monotonic()
                for it in parse(message):
                    pending[it["id"]] = it  # важен только последний счёт
                if not greeted:
                    greeted = True
                    logger.info("Live socket: подключён, матчи приходят")
            except websocket.WebSocketTimeoutException:
                pass
            now = time.monotonic()
            if pending and now - flushed >= FLUSH_SECONDS:
                save(list(pending.values()))
                pending, flushed = {}, now
            if now - heard > SILENCE_SECONDS:
                raise ConnectionError(f"тишина {SILENCE_SECONDS} секунд")
    finally:
        ws.close()


def run_forever(stop: Optional[callable] = None) -> None:
    from services.tennis_service import TENNIS_API_KEY
    if not TENNIS_API_KEY:
        logger.warning("Live socket: нет TENNIS_API_KEY, работает только опрос")
        return
    failures = 0
    while not (stop and stop()):
        started = time.monotonic()
        try:
            listen()
        except SocketRefused as e:
            logger.warning(f"Live socket: {str(e).replace(TENNIS_API_KEY, '***')} Счёт ведёт опрос.")
            time.sleep(REFUSED_SECONDS)
            continue
        except Exception as e:
            # Только тип: в тексте ошибки может быть адрес вместе с ключом
            logger.warning(f"Live socket: обрыв ({type(e).__name__}), переподключаюсь")
        failures = 0 if time.monotonic() - started > 60 else failures + 1
        time.sleep(RETRY_SECONDS[min(failures, len(RETRY_SECONDS) - 1)])


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO)
    run_forever()
