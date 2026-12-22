"""Версии данных: меняются от любой правки, видимой на экране, и стоят на месте, когда ничего не менялось."""
from datetime import datetime, timedelta, timezone

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import text

from database.db import SessionLocal, engine
from database.models import DailyMatch, TrueDraw
from utils import cache

DAY = "2026-08-31"


@pytest.fixture()
def versions(client):
    from routers import updates
    app = FastAPI()
    app.include_router(updates.router, prefix="/updates")
    http = TestClient(app)

    def get(topics):
        cache.clear_local()  # не ждём 10 секунд, пока версия в кэше устареет
        r = http.get("/updates", params={"topics": topics})
        assert r.status_code == 200
        return r.json()
    return get


def _match(mid="m1", **kw):
    fields = {"tournament": "US Open", "status": "PLANNED", "start_time": datetime(2026, 8, 31, 18), "player1": "A", "player2": "B"}
    with SessionLocal() as db:
        db.add(DailyMatch(id=mid, **{**fields, **kw}))
        db.commit()


def test_new_tournament_and_draw_change_versions(client, versions, admin_headers):
    h = admin_headers
    empty = versions("tournaments")
    t = client.post("/admin/tournaments", json={"name": "Test Open", "draw_size": 16, "type": "ATP 250"}, headers=h).json()
    topics = f"tournaments,t{t['id']}"
    before = versions(topics)
    assert before["tournaments"] != empty["tournaments"]
    assert versions(topics) == before  # ничего не менялось

    p1, p2 = (client.post("/admin/players", json={"name_en": n}, headers=h).json()["id"] for n in ("Jannik Sinner", "Carlos Alcaraz"))
    mid = client.get(f"/admin/tournaments/{t['id']}/draw", headers=h).json()["rounds"][0]["matches"][0]["id"]
    client.patch(f"/admin/matches/{mid}", json={"player1_id": p1, "player2_id": p2}, headers=h)
    drawn = versions(topics)
    assert drawn[f"t{t['id']}"] != before[f"t{t['id']}"]
    assert drawn["tournaments"] == before["tournaments"]  # карточка та же, список зря не тянем

    client.patch(f"/admin/players/{p1}", json={"name_ru": "Синнер"}, headers=h)
    renamed = versions(topics)
    assert renamed[f"t{t['id']}"] != drawn[f"t{t['id']}"]


def test_closing_by_time_changes_version(client, versions, admin_headers):
    close = (datetime.now(timezone.utc) + timedelta(hours=1)).isoformat()
    t = client.post("/admin/tournaments", json={"name": "Test Open", "draw_size": 16, "picks_close_at": close}, headers=admin_headers).json()
    client.patch(f"/admin/tournaments/{t['id']}", json={"status": "ACTIVE"}, headers=admin_headers)
    before = versions(f"tournaments,t{t['id']}")
    from unittest.mock import patch
    from services import bracket_v2_public
    with patch.object(bracket_v2_public, "datetime", wraps=datetime) as clock:
        clock.now.side_effect = lambda tz=None: datetime.now(tz) + timedelta(hours=2)
        after = versions(f"tournaments,t{t['id']}")
    assert all(after[k] != before[k] for k in before)


def test_legacy_draw_written_by_sheet_sync(client, versions):
    with engine.begin() as conn:
        conn.execute(text("INSERT INTO tournaments (id, name, status) VALUES (77, 'Old', 'ACTIVE')"))
    before = versions("t77")
    with SessionLocal() as db:
        db.add(TrueDraw(tournament_id=77, round="R32", match_number=1, player1="A", player2="B"))
        db.commit()
    assert versions("t77") != before


def test_daily_day(versions):
    before = versions(f"d{DAY},d2026-09-01")
    _match()
    added = versions(f"d{DAY},d2026-09-01")
    assert added[f"d{DAY}"] != before[f"d{DAY}"]
    assert added["d2026-09-01"] == before["d2026-09-01"]  # другой день не трогаем
    _match("m2", hidden=True)
    assert versions(f"d{DAY}")[f"d{DAY}"] == added[f"d{DAY}"]  # скрытый матч игроки не видят
    with SessionLocal() as db:
        db.get(DailyMatch, "m1").score = "6-4"
        db.commit()
    assert versions(f"d{DAY}")[f"d{DAY}"] != added[f"d{DAY}"]


def test_scores(versions):
    from utils.score_calculator import replace_scores
    with engine.begin() as conn:
        conn.execute(text("INSERT INTO tournaments (id, name) VALUES (77, 'Old')"))
        conn.execute(text("INSERT INTO users (user_id, first_name) VALUES (500, 'Ann')"))
    before = versions("scores,t77")

    def write(score):
        row = {"tournament_id": 77, "user_id": 500, "score": score, "correct_picks": 1}
        with SessionLocal() as db:
            replace_scores(db, 77, [{**row, "rank": 1}], [row])
            db.commit()
    write(4)
    first = versions("scores,t77")
    assert all(first[k] != before[k] for k in before)
    write(4)
    assert versions("scores,t77") == first  # пересчёт без новых очков
    write(8)
    assert versions("scores,t77")["scores"] != first["scores"]


def test_unknown_topics_are_skipped(versions):
    assert versions("") == {}
    assert set(versions("x,t,t1;drop,d2026-99-99,t5,scores,scores")) == {"t5", "scores"}
    assert len(versions(",".join(f"t{i}" for i in range(50)))) == 10
