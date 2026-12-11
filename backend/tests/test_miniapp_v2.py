"""Турнир из админки проходится в мини-аппе целиком: сетка, прогнозы по ID, результаты, очки, лидерборд."""
from datetime import datetime, timedelta, timezone

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from database.db import SessionLocal
from database.models import BracketPick, Leaderboard, User, UserScore

USER = {"id": 500, "first_name": "Ann", "last_name": "", "username": "ann"}
OTHER = {"id": 501, "first_name": "Bob", "last_name": "", "username": "bob"}


@pytest.fixture()
def apps(client):
    from routers import picks, tournaments, leaderboard
    from utils.auth import get_current_user, get_optional_user
    current = {"u": USER}
    app = FastAPI()
    app.include_router(tournaments.router)
    app.include_router(picks.router, prefix="/picks")
    app.include_router(leaderboard.router, prefix="/leaderboard")
    app.dependency_overrides[get_current_user] = lambda: current["u"]
    app.dependency_overrides[get_optional_user] = lambda: current["u"]
    with SessionLocal() as db:
        db.add_all([User(user_id=500, first_name="Ann", username="ann"), User(user_id=501, first_name="Bob", username="bob")])
        db.commit()
    return client, TestClient(app), current


def _setup(admin, h, close_in=timedelta(days=1)):
    names = [("Jannik Sinner", "Синнер"), ("Carlos Alcaraz", "Алькарас"), ("Alexander Zverev", "Зверев"),
             ("Taylor Fritz", "Фриц"), ("Casper Ruud", "Рууд"), ("Daniil Medvedev", "Медведев"),
             ("Alex de Minaur", None), ("Holger Rune", "Руне")]
    ids = [admin.post("/admin/players", json={"name_en": en, "name_ru": ru}, headers=h).json()["id"] for en, ru in names]
    close = (datetime.now(timezone.utc) + close_in).isoformat()
    t = admin.post("/admin/tournaments", json={"name": "Test Open", "draw_size": 8, "type": "ATP 250",
                                               "picks_close_at": close}, headers=h).json()
    draw = admin.get(f"/admin/tournaments/{t['id']}/draw", headers=h).json()
    qf = draw["rounds"][0]["matches"]
    for i, m in enumerate(qf):
        admin.patch(f"/admin/matches/{m['id']}", json={"player1_id": ids[2 * i], "player2_id": ids[2 * i + 1]}, headers=h)
    admin.patch(f"/admin/tournaments/{t['id']}", json={"status": "ACTIVE"}, headers=h)
    return t["id"], ids, qf


def test_full_tournament_in_miniapp(apps, admin_headers):
    admin, app, current = apps
    tid, ids, qf = _setup(admin, admin_headers)

    # карточка в списке
    card = next(x for x in app.get("/tournaments").json() if x["id"] == tid)
    assert card["status"] == "ACTIVE" and card["close"]

    # сетка в формате мини-аппа
    data = app.get(f"/tournament/{tid}").json()
    assert data["rounds"] == ["QF", "SF", "F", "Champion"] and data["starting_round"] == "QF"
    assert data["bracket"]["QF"][0]["player1"]["name"] == "Синнер"
    assert data["bracket"]["QF"][3]["player1"]["name"] == "Alex de Minaur"  # без русского имени — английское

    # прогноз: Синнер выигрывает всё
    picks = [{"tournament_id": tid, "round": r, "match_number": n, "predicted_winner": w} for r, n, w in [
        ("QF", 1, "Синнер"), ("QF", 2, "Фриц"), ("QF", 3, "Рууд"), ("QF", 4, "Руне"),
        ("SF", 1, "Синнер"), ("SF", 2, "Руне"), ("F", 1, "Синнер"), ("Champion", 1, "Синнер")]]
    assert app.post("/picks/bulk", json=picks).status_code == 200
    with SessionLocal() as db:
        assert db.query(BracketPick).filter_by(user_id=500).count() == 7  # Champion не хранится отдельно
    data = app.get(f"/tournament/{tid}").json()
    assert data["has_picks"] and data["bracket"]["F"][0]["predicted_winner"] == "Синнер"

    # пересохранение заменяет, а не дописывает
    assert app.post("/picks/bulk", json=picks[:4]).status_code == 200
    with SessionLocal() as db:
        assert db.query(BracketPick).filter_by(user_id=500).count() == 4
    app.post("/picks/bulk", json=picks)

    # второй игрок ставит наоборот
    current["u"] = OTHER
    other = [dict(p, predicted_winner={"Синнер": "Алькарас"}.get(p["predicted_winner"], p["predicted_winner"]))
             for p in picks]
    other = [p for p in other if p["round"] == "QF"]
    assert app.post("/picks/bulk", json=other).status_code == 200
    # чужого игрока в сетке нет
    bad = [{"tournament_id": tid, "round": "QF", "match_number": 1, "predicted_winner": "Федерер"}]
    assert app.post("/picks/bulk", json=bad).status_code == 400

    # результат в админке -> очки сразу
    admin.post(f"/admin/matches/{qf[0]['id']}/result", json={"winner_id": ids[0], "score": "6-4 6-4"},
               headers=admin_headers)
    with SessionLocal() as db:
        s = {u.user_id: (u.score, u.correct_picks) for u in db.query(UserScore).filter_by(tournament_id=tid)}
        lb = {r.user_id: r.rank for r in db.query(Leaderboard).filter_by(tournament_id=tid)}
    assert s == {500: (3, 1), 501: (0, 0)}  # ATP 250: четвертьфинал = 3 очка
    assert lb == {500: 1, 501: 2}
    # лидерборд попадает в кэш...
    assert [r["user_id"] for r in app.get(f"/leaderboard/tournament/{tid}").json()][:2] == [500, 501]

    # исправили победителя -> очки переходят
    admin.post(f"/admin/matches/{qf[0]['id']}/result", json={"winner_id": ids[1]}, headers=admin_headers)
    with SessionLocal() as db:
        s = {u.user_id: u.score for u in db.query(UserScore).filter_by(tournament_id=tid)}
    assert s[501] > 0 and s[500] == 0

    # ...и правка результата сбрасывает кэш: новые места видны сразу, без ожидания TTL
    rows = app.get(f"/leaderboard/tournament/{tid}").json()
    assert [r["user_id"] for r in rows][:2] == [501, 500]

    # закрыли прогнозы -> сохранить нельзя, статус CLOSED, чужую сетку видно
    admin.patch(f"/admin/tournaments/{tid}", json={"picks_close_at": (datetime.now(timezone.utc) - timedelta(minutes=1)).isoformat()},
                headers=admin_headers)
    assert app.post("/picks/bulk", json=other).status_code == 403
    assert app.get(f"/tournament/{tid}").json()["status"] == "CLOSED"
    view = app.get(f"/tournament/{tid}/user/500").json()
    assert view["bracket"]["QF"][0]["predicted_winner"] == "Синнер"


def test_replace_withdrawn_player(apps, admin_headers):
    admin, app, current = apps
    h = admin_headers
    tid, ids, qf = _setup(admin, h)
    # Ann ставит на Синнера до финала, Bob на Алькараса в первом матче
    picks = [{"tournament_id": tid, "round": r, "match_number": n, "predicted_winner": w} for r, n, w in [
        ("QF", 1, "Синнер"), ("SF", 1, "Синнер"), ("F", 1, "Синнер")]]
    app.post("/picks/bulk", json=picks)
    current["u"] = OTHER
    app.post("/picks/bulk", json=[{"tournament_id": tid, "round": "QF", "match_number": 1, "predicted_winner": "Алькарас"}])

    ll = admin.post("/admin/players", json={"name_en": "Lucky Loser", "name_ru": "Лаки"}, headers=h).json()["id"]
    # в сетке уже есть — нельзя; пустая сторона — нельзя
    assert admin.post(f"/admin/matches/{qf[0]['id']}/replace", json={"side": 1, "new_player_id": ids[2]},
                      headers=h).status_code == 409
    r = admin.post(f"/admin/matches/{qf[0]['id']}/replace", json={"side": 1, "new_player_id": ll, "seed": "LL"},
                   headers=h)
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["replaced"] == {"slots": 1, "picks_moved": 3}
    m = body["rounds"][0]["matches"][0]
    assert m["player1"]["id"] == ll and m["seed1"] == "LL"
    with SessionLocal() as db:
        assert db.query(BracketPick).filter_by(user_id=500, player_id=ll).count() == 3
        assert db.query(BracketPick).filter_by(user_id=501, player_id=ids[1]).count() == 1
    # LL выигрывает — очки получает тот, кто ставил на снявшегося
    admin.post(f"/admin/matches/{qf[0]['id']}/result", json={"winner_id": ll}, headers=h)
    with SessionLocal() as db:
        s = {u.user_id: u.score for u in db.query(UserScore).filter_by(tournament_id=tid)}
    assert s[500] == 3 and s[501] == 0
    current["u"] = USER
    assert app.get(f"/tournament/{tid}").json()["bracket"]["QF"][0]["player1"]["name"] == "Лаки"
