"""Кэш лидербордов сбрасывается только закоммиченным пересчётом; пересчёт очков не накладывается сам на себя."""
import threading

from database.db import SessionLocal
from utils import cache


def test_cache_generation_bumps_only_on_commit(migrated):
    cache.clear_local()
    calls = []

    def compute():
        calls.append(1)
        return {"n": len(calls)}

    assert cache.cached("lb", "x", 60, compute) == {"n": 1}
    assert cache.cached("lb", "x", 60, compute) == {"n": 1}  # из кэша

    with SessionLocal() as db:  # откат — кэш остаётся
        cache.mark(db, "lb")
        db.rollback()
    assert cache.cached("lb", "x", 60, compute) == {"n": 1}

    with SessionLocal() as db:  # коммит — сброс
        cache.mark(db, "lb")
        db.commit()
    assert cache.cached("lb", "x", 60, compute) == {"n": 2}


def test_cache_computes_once_under_concurrency(migrated):
    cache.clear_local()
    calls = []
    gate = threading.Event()

    def compute():
        calls.append(1)
        gate.wait(1)
        return [1, 2, 3]

    out = []
    threads = [threading.Thread(target=lambda: out.append(cache.cached("lb", "crowd", 60, compute))) for _ in range(8)]
    for t in threads:
        t.start()
    gate.set()
    for t in threads:
        t.join()
    assert out == [[1, 2, 3]] * 8 and len(calls) == 1  # толпа не считает одно и то же восемь раз


def test_recalc_is_serialized(migrated):
    """Второй пересчёт того же турнира ждёт, пока первый закоммитит."""
    from utils.score_calculator import lock_scores

    first, second = SessionLocal(), SessionLocal()
    try:
        lock_scores(first, 999)
        got = threading.Event()

        def other():
            lock_scores(second, 999)
            got.set()

        t = threading.Thread(target=other)
        t.start()
        assert not got.wait(0.5)  # ждёт
        first.commit()
        assert got.wait(5)  # дождался
        t.join()
        second.commit()
    finally:
        first.close()
        second.close()


def test_cached_json_gzip(migrated):
    import gzip
    import json

    from starlette.requests import Request

    cache.clear_local()
    data = [{"user_id": i, "username": "Имя"} for i in range(500)]
    req = Request({"type": "http", "headers": [(b"accept-encoding", b"gzip, br")]})
    resp = cache.cached_json("lb", "gz", 60, lambda: data, request=req)
    assert resp.headers["content-encoding"] == "gzip"
    assert json.loads(gzip.decompress(resp.body)) == data
    plain = cache.cached_json("lb", "gz", 60, lambda: data)
    assert json.loads(plain.body) == data
