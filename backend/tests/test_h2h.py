"""Личные встречи: разбор ответа API, очередь загрузки, суточный лимит и выдача из базы."""
from datetime import datetime, timedelta, timezone

import pytest
import pytz
from sqlalchemy import text

from database.db import SessionLocal
from database.models import H2H, BracketMatch, BracketPick, DailyMatch, Player, Tournament, User
from services import h2h, tennis_service
from services.bracket_v2 import create_empty_draw, set_result

NOW = datetime.now(timezone.utc)
SOON = datetime.now(pytz.timezone("Europe/Moscow")).replace(tzinfo=None) + timedelta(hours=2)


def _met(key, k1, k2, won="First Player", date="2025-01-20", kind="Atp Singles", status="Finished", **extra):
    return {"event_key": key, "event_date": date, "first_player_key": k1, "second_player_key": k2,
            "event_final_result": "2 - 1" if won == "First Player" else "0 - 2", "event_winner": won,
            "event_status": status, "event_type_type": kind, "tournament_name": "Rome",
            "tournament_round": "ATP Rome - Semi-finals", **extra}


def test_parse_orients_and_filters():
    res = h2h.parse_h2h([
        _met(1, 9, 11, date="2024-05-01", scores=[{"score_first": "7.7", "score_second": "6.5"},
                                                  {"score_first": "6", "score_second": "2"}]),
        _met(2, "11", "9", date="2026-05-01"),
        _met(2, "11", "9", date="2026-05-01"),                       # повтор
        _met(3, 11, 9, kind="Atp Doubles"), _met(4, 11, 9, kind="Boys Singles"),
        _met(5, 11, 9, status="Walk Over"), _met(6, 11, 9, won=None),  # соперник не вышел, матч ещё не сыгран
        _met(7, 11, 77),
    ], ("11", "9"))
    assert (res["wins1"], res["wins2"]) == (1, 1)
    new, old = res["matches"]
    assert new == {"date": "2026-05-01", "tournament": "Rome", "round": "SF", "winner": 1, "sets": None, "result": [2, 1]}
    assert old["winner"] == 2 and old["sets"] == [["6(5)", "7(7)"], ["2", "6"]] and old["result"] == [1, 2]


def test_api_answer_shapes(monkeypatch):
    monkeypatch.setattr(tennis_service, "TENNIS_API_KEY", "k")
    answer = {}
    monkeypatch.setattr(tennis_service.requests, "get", lambda *a, **k: type("R", (), {"json": lambda s: answer["v"]})())
    answer["v"] = {"success": 1, "result": {"H2H": [{"a": 1}], "firstPlayerResults": []}}
    assert tennis_service.fetch_h2h("1", "2") == [{"a": 1}]
    answer["v"] = {"success": 1, "result": []}
    assert tennis_service.fetch_h2h("1", "2") == []
    for bad in ([], {"error": "1", "result": [{"msg": "limit"}]}):
        answer["v"] = bad
        with pytest.raises(tennis_service.ApiTennisError):
            tennis_service.fetch_h2h("1", "2")


def test_not_json_is_explained_without_key(monkeypatch):
    monkeypatch.setattr(tennis_service, "TENNIS_API_KEY", "secret")

    class Page:
        status_code, text = 500, "<b>Fatal</b>\n APIkey=secret"

        def json(self): raise ValueError
    monkeypatch.setattr(tennis_service.requests, "get", lambda *a, **k: Page())
    with pytest.raises(tennis_service.ApiTennisError) as e:
        tennis_service.fetch_h2h("1", "2")
    assert "500" in str(e.value) and "Fatal" in str(e.value) and "secret" not in str(e.value)


@pytest.fixture()
def draw(client):
    """Сетка на 8: игроки 1..8 с ключами API 101..108, у восьмого ключа нет. В Дейли матч 7 против 1."""
    with SessionLocal() as db:
        db.execute(text("TRUNCATE h2h"))
        db.add_all([Player(id=i, name_en=f"P{i}", name_ru=f"И{i}", external_key=f"apitennis:10{i}" if i < 8 else None)
                    for i in range(1, 9)])
        db.add_all([User(user_id=u, first_name="U") for u in (1, 2)])
        t = Tournament(name="T", status="ACTIVE")
        db.add(t)
        db.flush()
        for m in create_empty_draw(db, t, 8):
            if m.round_no == 1:
                m.player1_id, m.player2_id = m.position * 2 - 1, m.position * 2
        db.add(DailyMatch(id="d1", tournament="T", status="PLANNED", start_time=SOON, player1="И7", player2="И1",
                          player1_id=7, player2_id=1))
        for u in (1, 2):
            db.add_all([BracketPick(user_id=u, tournament_id=t.id, round_no=1, position=p, player_id=pid)
                        for p, pid in ((1, 2), (2, 3), (3, u + 4), (4, 7))])
        db.commit()
        yield db, t


def test_queue_order_and_freshness(draw):
    db, t = draw
    q = h2h.pick_queue(db, 100)
    assert q[:4] == [("101", "107"), ("101", "102"), ("103", "104"), ("105", "106")]  # Дейли, потом известные пары
    assert q[4] == ("102", "103")  # так сошлось у двоих
    assert set(q[5:7]) == {("105", "107"), ("106", "107")}
    assert len(q) == len(set(q)) == 21 and not any("8" in k[2] for p in q for k in p)  # все пары семи игроков с ключами
    assert h2h.pick_queue(db, 2) == q[:2]

    old = NOW - timedelta(days=8)
    db.add_all([H2H(key1="101", key2="107", fetched_at=old), H2H(key1="101", key2="102", fetched_at=NOW),
                H2H(key1="103", key2="104", failed_at=NOW), H2H(key1="102", key2="103", fetched_at=old)])
    db.commit()
    q = h2h.pick_queue(db, 100)
    assert q[:2] == [("101", "107"), ("105", "106")]  # старое у ближайших матчей обновляем, свежее ждёт
    assert q[-1] == ("103", "104")  # недавний отказ пробуем последним
    assert ("102", "103") not in q  # возможной паре хватает и такого

    db.query(H2H).filter_by(key1="101", key2="107").update({"fetched_at": NOW - timedelta(days=2)})
    db.add(DailyMatch(id="d0", status="COMPLETED", start_time=SOON - timedelta(days=1), player1_id=1, player2_id=7))
    db.commit()
    assert h2h.pick_queue(db, 1) == [("101", "107")]  # сыграли после загрузки — счёт устарел

    m = db.query(BracketMatch).filter_by(tournament_id=t.id, round_no=1, position=1).one()
    set_result(db, m, 1)
    db.commit()
    pairs = h2h.possible_pairs(db.query(BracketMatch).filter_by(tournament_id=t.id).all())
    assert (1, 2) not in pairs[1] and pairs[2][:2] == [(1, 3), (1, 4)]  # выбывший дальше не идёт


def test_run_respects_limit_and_failure(draw, monkeypatch):
    db, _ = draw
    asked = []
    monkeypatch.setattr(tennis_service, "TENNIS_API_KEY", "k")
    monkeypatch.setattr(h2h, "PAUSE", 0)
    monkeypatch.setattr(tennis_service, "fetch_h2h", lambda a, b: asked.append((a, b)) or [_met(1, a, b)])
    monkeypatch.setenv("H2H_DAILY_LIMIT", "0")
    assert h2h.run_h2h() == 0
    monkeypatch.setenv("H2H_DAILY_LIMIT", "3")
    assert h2h.run_h2h() == 3 and len(asked) == 3
    assert h2h.run_h2h() == 0 and len(asked) == 3  # суточный запас кончился

    def refuse(a, b):
        asked.append((a, b))
        raise tennis_service.ApiTennisError("limit")
    monkeypatch.setattr(tennis_service, "fetch_h2h", refuse)
    monkeypatch.setenv("H2H_DAILY_LIMIT", "50")
    assert h2h.run_h2h() == 0 and len(asked) == 4  # после отказа не продолжаем
    assert h2h.run_h2h() == 0 and len(asked) == 4  # и десять минут не пробуем
    db.execute(text("UPDATE h2h SET failed_at = now() - interval '11 minutes' WHERE failed_at IS NOT NULL"))
    db.commit()
    assert h2h.run_h2h() == 0 and asked[4] != asked[3]  # сломанная пара не держит очередь


def test_last_error_is_visible(draw, monkeypatch):
    db, _ = draw

    def refuse(a, b):
        raise tennis_service.ApiTennisError("API-Tennis не ответил (ReadTimeout)")
    monkeypatch.setattr(tennis_service, "TENNIS_API_KEY", "k")
    monkeypatch.setattr(h2h, "PAUSE", 0)
    monkeypatch.setattr(tennis_service, "fetch_h2h", refuse)
    h2h.run_h2h()
    assert h2h.status(db)["last_error"] == "API-Tennis не ответил (ReadTimeout)"
    db.execute(text("UPDATE h2h SET failed_at = now() - interval '2 hours'"))
    db.commit()
    monkeypatch.setattr(tennis_service, "fetch_h2h", lambda a, b: [])
    assert h2h.run_h2h() and h2h.status(db)["last_error"] is None


def test_site_answers(draw, monkeypatch):
    from fastapi import FastAPI
    from fastapi.testclient import TestClient

    from routers import daily
    from routers import h2h as h2h_router

    db, t = draw
    monkeypatch.setattr(tennis_service, "fetch_h2h", lambda *a: pytest.fail("сайт не должен ходить в API"))
    db.add_all([
        H2H(key1="101", key2="107", wins1=2, wins2=1, fetched_at=NOW,
            matches=[{"date": "2026-05-01", "tournament": "Rome", "round": "SF", "winner": 1,
                      "sets": [["6", "4"], ["7(7)", "6(5)"], ["0", "0"]], "result": [2, 0]}]),
        H2H(key1="101", key2="102", fetched_at=NOW, matches=[]),
    ])
    db.commit()
    app = FastAPI()
    app.include_router(daily.router, prefix="/daily")
    app.include_router(h2h_router.router, prefix="/h2h")
    c = TestClient(app)

    row = next(m for m in c.get(f"/daily/matches?target_date={SOON:%Y-%m-%d}").json() if m["id"] == "d1")
    assert row["h2h"] == {"p1": 7, "p2": 1, "wins": [1, 2]}  # со стороны первого игрока матча
    body = c.get(f"/h2h/tournament/{t.id}").json()
    assert body["players"][0] == [1, "И1"] and len(body["players"]) == 7
    assert [[body["players"][a][1], body["players"][b][1], x, y] for a, b, x, y in body["pairs"]] == [["И1", "И7", 2, 1]]
    one = c.get("/h2h?p1=7&p2=1").json()
    assert one["wins"] == [1, 2]
    assert one["matches"][0]["winner"] == 2 and one["matches"][0]["sets"] == [["4", "6"], ["6(5)", "7(7)"]]
    assert one["matches"][0]["result"] == [0, 2]
    assert c.get("/h2h?p1=7&p2=8").json() == {"wins": [0, 0], "matches": []}
    assert c.get("/h2h/tournament/99999").status_code == 404
    s = c.get("/h2h/status").json()
    assert (s["loaded"], s["met"], s["daily_pairs"], s["daily_pairs_with_keys"]) == (2, 1, 1, 1)
    assert s["last_ok"] and s["last_failed"] is None
