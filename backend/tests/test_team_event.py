"""United Cup: страны, сетка на 8 мест, у каждого четвертьфинала своё закрытие."""
from datetime import datetime, timedelta, timezone

from database.db import SessionLocal
from database.models import Leaderboard
from tests.test_miniapp_v2 import OTHER, USER, apps  # noqa: F401


def _iso(**delta):
    return (datetime.now(timezone.utc) + timedelta(**delta)).isoformat()


def _setup(admin, h):
    teams = {p["name_en"]: p for p in admin.get("/admin/players?tour=TEAM&limit=50", headers=h).json()["items"]}
    t = admin.post("/admin/tournaments", json={"name": "United Cup", "type": "United Cup", "draw_size": 8,
                                               "picks_close_at": _iso(days=2)}, headers=h).json()
    qf = admin.get(f"/admin/tournaments/{t['id']}/draw", headers=h).json()["rounds"][0]["matches"]
    # Перт (матчи 1 и 3) уже известен, Сидней ещё играет группы
    for m, a, b, at in ((qf[0], "Italy", "Poland", _iso(hours=8)), (qf[2], "USA", "Germany", _iso(hours=1))):
        r = admin.patch(f"/admin/matches/{m['id']}", headers=h, json={
            "player1_id": teams[a]["id"], "player2_id": teams[b]["id"], "scheduled_at": at})
        assert r.status_code == 200
    admin.patch(f"/admin/tournaments/{t['id']}", json={"status": "ACTIVE"}, headers=h)
    return t["id"], teams, qf


def _save(app, tid, *picks):
    r = app.post("/picks/bulk", json=[{"tournament_id": tid, "round": r, "match_number": n, "predicted_winner": w}
                                      for r, n, w in picks])
    assert r.status_code == 200, r.text
    return {(p["round"], p["match_number"]): p["predicted_winner"] for p in r.json()}


US, DE, IT, PL, AU, FR = "🇺🇸 США", "🇩🇪 Германия", "🇮🇹 Италия", "🇵🇱 Польша", "🇦🇺 Австралия", "🇫🇷 Франция"


def test_countries_are_not_players(client, admin_headers):
    h = admin_headers
    for _ in range(2):  # повторный запрос не создаёт дублей
        assert client.get("/admin/players?tour=TEAM", headers=h).json()["total"] == 18
    assert client.get("/admin/players", headers=h).json()["total"] == 0
    facets = client.get("/admin/players/facets", headers=h).json()
    assert facets["total"] == 0 and facets["countries"] == []
    from services.english import player_names
    from services.player_directory import directory
    with SessionLocal() as db:
        assert not any(r["en"] == "Poland" for side in directory(db)["players"].values() for r in side)
        assert player_names(db)["великобритания"] == "Great Britain"


def test_match_closes_at_its_own_start(apps, admin_headers):  # noqa: F811
    admin, app, _ = apps
    tid, teams, qf = _setup(admin, admin_headers)
    bracket = app.get(f"/tournament/{tid}").json()["bracket"]
    assert bracket["QF"][2]["closes_at"] and bracket["QF"][1]["player1"]["name"] == "TBD"

    _save(app, tid, ("QF", 3, US), ("QF", 1, IT), ("SF", 2, US))
    # матч начался: выбор в нём не меняется и не пропадает, остальное сохраняется
    admin.patch(f"/admin/matches/{qf[2]['id']}", json={"scheduled_at": _iso(minutes=-1)}, headers=admin_headers)
    saved = _save(app, tid, ("QF", 3, DE), ("QF", 1, PL))
    assert saved == {("QF", 3): US, ("QF", 1): PL}
    assert _save(app, tid, ("QF", 1, IT)) == {("QF", 3): US, ("QF", 1): IT}


def test_started_match_without_pick_leaves_progress(apps, admin_headers):  # noqa: F811
    admin, app, _ = apps
    tid, _, qf = _setup(admin, admin_headers)
    assert app.get("/tournaments/progress").json()[str(tid)] == {"picked": 0, "total": 7}
    admin.patch(f"/admin/matches/{qf[2]['id']}", json={"scheduled_at": _iso(minutes=-1)}, headers=admin_headers)
    assert _save(app, tid, ("QF", 3, US), ("QF", 1, IT)) == {("QF", 1): IT}
    assert app.get("/tournaments/progress").json()[str(tid)] == {"picked": 1, "total": 6}


def test_repick_after_result_and_points(apps, admin_headers):  # noqa: F811
    admin, app, current = apps
    h = admin_headers
    tid, teams, qf = _setup(admin, h)
    _save(app, tid, ("QF", 3, DE), ("SF", 2, DE))
    current["u"] = OTHER
    _save(app, tid, ("QF", 3, US))
    admin.post(f"/admin/matches/{qf[2]['id']}/result", json={"winner_id": teams["USA"]["id"], "score": "2-1"}, headers=h)
    admin.patch(f"/admin/matches/{qf[3]['id']}", headers=h, json={
        "player1_id": teams["Australia"]["id"], "player2_id": teams["France"]["id"]})
    # Германия вылетела: в полуфинале можно выбрать США, четвертьфинал остаётся неугаданным
    current["u"] = USER
    saved = _save(app, tid, ("QF", 3, US), ("QF", 4, AU), ("SF", 2, US), ("F", 1, US), ("Champion", 1, US))
    assert saved[("QF", 3)] == DE and saved[("SF", 2)] == US

    admin.post(f"/admin/matches/{qf[3]['id']}/result", json={"winner_id": teams["Australia"]["id"]}, headers=h)
    sf = admin.get(f"/admin/tournaments/{tid}/draw", headers=h).json()["rounds"][1]["matches"][1]
    admin.post(f"/admin/matches/{sf['id']}/result", json={"winner_id": teams["USA"]["id"]}, headers=h)
    with SessionLocal() as db:
        scores = {r.user_id: (r.score, r.correct_picks) for r in db.query(Leaderboard).filter_by(tournament_id=tid)}
    assert scores == {500: (4 + 8, 2), 501: (4, 1)}

    admin.patch(f"/admin/tournaments/{tid}", json={"status": "CLOSED"}, headers=h)
    b = app.get(f"/tournament/{tid}").json()["bracket"]
    assert b["QF"][2]["status"] == "INCORRECT"
    assert (b["SF"][1]["player1"]["name"], b["SF"][1]["status"]) == (US, "CORRECT")
    assert b["F"][0]["player2"]["name"] == US


def test_no_match_stays_open_longer_than_tournament(apps, admin_headers):  # noqa: F811
    admin, app, _ = apps
    tid, _, qf = _setup(admin, admin_headers)
    admin.patch(f"/admin/matches/{qf[3]['id']}", json={"scheduled_at": _iso(days=5)}, headers=admin_headers)
    b = app.get(f"/tournament/{tid}").json()["bracket"]
    # матч позже закрытия турнира и матч без времени закрываются вместе с турниром
    assert b["QF"][3]["closes_at"] == b["SF"][0]["closes_at"] < _iso(days=3)
