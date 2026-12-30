"""Очередь задач: событие «очки изменились» уходит только после коммита и только если очки правда изменились."""
from sqlalchemy import text

from database.db import SessionLocal
from database.models import Tournament, User
from utils import events
from utils.score_calculator import lock_scores, replace_scores


def _rows(tid, scores):
    lb = [{"tournament_id": tid, "user_id": uid, "rank": i + 1, "score": s, "correct_picks": s}
          for i, (uid, s) in enumerate(scores)]
    us = [{"tournament_id": tid, "user_id": uid, "score": s, "correct_picks": s} for uid, s in scores]
    return lb, us


def test_scores_changed_event(client, monkeypatch):
    sent = []
    monkeypatch.setattr(events, "send", lambda name, *args: sent.append((name, args)))
    with SessionLocal() as db:
        db.add_all([User(user_id=1, first_name="A"), User(user_id=2, first_name="B")])
        t = Tournament(name="T", status="ACTIVE")
        db.add(t)
        db.commit()
        tid = t.id

    with SessionLocal() as db:  # первые очки -> событие после коммита
        lock_scores(db, tid)
        assert replace_scores(db, tid, *_rows(tid, [(1, 5), (2, 3)]))
        assert sent == []  # до коммита ничего не уходит
        db.commit()
    assert sent == [("tasks.jobs.scores_changed", (tid,))]

    sent.clear()
    with SessionLocal() as db:  # то же самое -> база не трогается, события нет
        lock_scores(db, tid)
        assert not replace_scores(db, tid, *_rows(tid, [(1, 5), (2, 3)]))
        db.commit()
    assert sent == []

    with SessionLocal() as db:  # изменилось, но откатили -> события нет, очки прежние
        lock_scores(db, tid)
        assert replace_scores(db, tid, *_rows(tid, [(2, 9), (1, 5)]))
        db.rollback()
    assert sent == []
    with SessionLocal() as db:
        top = db.execute(text("SELECT user_id FROM leaderboard WHERE tournament_id=:t AND rank=1"), {"t": tid}).scalar()
    assert top == 1


def test_beat_schedule_follows_flags(monkeypatch):
    from tasks import celery_app
    monkeypatch.setenv("DAILY_API_SYNC", "true")
    monkeypatch.setenv("LEGACY_SHEET_SYNC", "false")
    s = celery_app.beat_schedule()
    assert {"daily-live", "daily-today", "daily-feed", "h2h", "finals-sync", "recalc-live"} <= set(s) and "legacy-sheet" not in s
    assert all(v["task"] in celery_app.app.tasks for v in s.values())
