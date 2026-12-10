"""Общий кэш для горячих ответов (лидерборды, списки турниров).

С REDIS_URL кэш общий для всех процессов API и воркера: воркер пересчитал очки,
сбросил кэш, и все процессы API сразу отдают новые цифры. Без REDIS_URL (или если Redis
недоступен) работает кэш в памяти процесса, как раньше, и всё продолжает работать из базы.

Сброс сделан через «поколения»: в ключ входит номер поколения группы (например, лидербордов),
bump() увеличивает номер, и старые ключи просто перестают читаться и истекают по TTL.
"""
import json
import logging
import os
import threading
import time
from typing import Any, Callable

logger = logging.getLogger(__name__)

REDIS_URL = os.getenv("REDIS_URL", "").strip()
PREFIX = "pc:"
# После ошибки Redis не дёргаем его какое-то время, чтобы запросы не ждали таймаутов
_RETRY_AFTER = 30.0

_local: dict[str, tuple[float, Any]] = {}
_local_gen: dict[str, int] = {}
_lock = threading.Lock()
_redis = None
_redis_down_until = 0.0
# Защита от «толпы»: если ключа нет, считает только один поток процесса, остальные ждут его
_key_locks: dict[str, threading.Lock] = {}


def _client():
    global _redis
    if not REDIS_URL or time.monotonic() < _redis_down_until:
        return None
    if _redis is None:
        import redis
        _redis = redis.Redis.from_url(REDIS_URL, socket_timeout=0.5, socket_connect_timeout=0.5,
                                      health_check_interval=30)
    return _redis


def _redis_failed(e: Exception) -> None:
    global _redis_down_until
    _redis_down_until = time.monotonic() + _RETRY_AFTER
    logger.warning(f"Redis unavailable, using in-process cache for {_RETRY_AFTER:.0f}s: {e}")


def generation(group: str) -> int:
    r = _client()
    if r is not None:
        try:
            return int(r.get(PREFIX + "gen:" + group) or 0)
        except Exception as e:
            _redis_failed(e)
    return _local_gen.get(group, 0)


def bump(*groups: str) -> None:
    """Сбросить кэш групп. Вызывать после коммита изменений в базе."""
    for group in groups:
        with _lock:
            _local_gen[group] = _local_gen.get(group, 0) + 1
        r = _client()
        if r is not None:
            try:
                r.incr(PREFIX + "gen:" + group)
            except Exception as e:
                _redis_failed(e)


# Сначала смотрим в память процесса (там лежит уже разобранное значение), потом в Redis.
# В ключ входит поколение группы, поэтому после bump() из памяти старое не читается.
LOCAL_TTL = 15
NO_REDIS_MAX_TTL = 60


def _get(key: str):
    hit = _local.get(key)
    if hit and hit[0] > time.monotonic():
        return hit[1]
    r = _client()
    if r is not None:
        try:
            raw = r.get(PREFIX + key)
            if raw is not None:
                value = json.loads(raw)
                _remember(key, value, LOCAL_TTL)
                return value
        except Exception as e:
            _redis_failed(e)
    return None


def _remember(key: str, value: Any, ttl: int) -> None:
    with _lock:
        if len(_local) > 2000:  # кэш в памяти не должен расти бесконечно
            now = time.monotonic()
            for k in [k for k, (exp, _) in _local.items() if exp <= now] or list(_local)[:1000]:
                _local.pop(k, None)
        _local[key] = (time.monotonic() + ttl, value)


def _set(key: str, value: Any, ttl: int) -> None:
    _remember(key, value, min(ttl, LOCAL_TTL) if _client() is not None else ttl)
    r = _client()
    if r is not None:
        try:
            r.set(PREFIX + key, json.dumps(value, ensure_ascii=False), ex=ttl)
        except Exception as e:
            _redis_failed(e)


def cached(group: str, key: str, ttl: int, compute: Callable[[], Any]) -> Any:
    """Вернуть значение из кэша или посчитать compute() и положить в кэш на ttl секунд."""
    if not REDIS_URL:
        # Без Redis сброс из воркера и из другого процесса API сюда не доходит: держим не дольше минуты, как раньше
        ttl = min(ttl, NO_REDIS_MAX_TTL)
    full = f"{group}:{generation(group)}:{key}"
    value = _get(full)
    if value is not None:
        return value
    with _lock:
        key_lock = _key_locks.setdefault(full, threading.Lock())
    with key_lock:
        value = _get(full)
        if value is not None:
            return value
        value = compute()
        # Через JSON, чтобы из памяти и из Redis приходило одно и то же (даты строкой и т.п.)
        from utils.fastjson import dumps
        value = json.loads(dumps(value))
        _set(full, value, ttl)
    with _lock:
        if len(_key_locks) > 5000:
            _key_locks.clear()
    return value


_gz_memo: dict[str, bytes] = {}


def _gzip(body: str) -> bytes:
    # Ключ — сама строка из кэша: это один и тот же объект, Python помнит его хэш, поиск мгновенный
    gz = _gz_memo.get(body)
    if gz is None:
        import gzip
        gz = gzip.compress(body.encode("utf-8"), compresslevel=6)
        with _lock:
            if len(_gz_memo) > 50:
                _gz_memo.clear()
            _gz_memo[body] = gz
    return gz


def cached_json(group: str, key: str, ttl: int, compute: Callable[[], Any], request=None):
    """То же, но сразу готовый HTTP-ответ: без повторной проверки и сериализации тысяч строк на каждый запрос.
    С request отдаёт сжатый gzip, если клиент его принимает (лидерборд на 5000 человек: 730 КБ -> ~70 КБ)."""
    from fastapi.responses import Response
    from utils.fastjson import dumps

    body = cached(group, key + ":raw", ttl, lambda: dumps(compute()))
    if request is not None and len(body) > 1000 and "gzip" in request.headers.get("accept-encoding", ""):
        return Response(content=_gzip(body), media_type="application/json",
                        headers={"Content-Encoding": "gzip", "Vary": "Accept-Encoding"})
    return Response(content=body.encode("utf-8"), media_type="application/json")


def clear_local() -> None:
    """Для тестов."""
    with _lock:
        _local.clear()
        _local_gen.clear()


def mark(db, *groups: str) -> None:
    """Сбросить кэш групп, когда сессия db закоммитит изменения (откат — не сбрасывать)."""
    db.info.setdefault("cache_bump", set()).update(groups)


def _install_session_hooks() -> None:
    from sqlalchemy import event
    from sqlalchemy.orm import Session

    @event.listens_for(Session, "after_commit")
    def _after_commit(session):
        groups = session.info.pop("cache_bump", None)
        if groups:
            bump(*groups)

    @event.listens_for(Session, "after_rollback")
    def _after_rollback(session):
        session.info.pop("cache_bump", None)


_install_session_hooks()
