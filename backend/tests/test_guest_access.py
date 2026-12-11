"""Гость без входа видит турниры, сетки, матчи дня и лидерборды, но сделать прогноз не может."""
from fastapi import FastAPI
from fastapi.testclient import TestClient

from tests.test_miniapp_v2 import _setup


def test_guest_can_view_but_not_pick(client, admin_headers):
    from routers import daily, leaderboard, picks, tournaments
    tid = _setup(client, admin_headers)[0]
    app = FastAPI()
    app.include_router(tournaments.router)
    app.include_router(picks.router, prefix="/picks")
    app.include_router(leaderboard.router, prefix="/leaderboard")
    app.include_router(daily.router, prefix="/daily")
    guest = TestClient(app)

    r = guest.get(f"/tournament/{tid}")
    assert r.status_code == 200, r.text
    data = r.json()
    assert data["has_picks"] is False and data["user_picks"] == [] and data["bracket"]
    assert guest.get("/leaderboard/list").status_code == 200
    assert guest.get("/daily/matches").status_code == 200
    # прогноз без входа нельзя
    assert guest.post("/picks/bulk", json=[]).status_code == 401
    # битый вход не превращается в гостя
    assert guest.get(f"/tournament/{tid}", headers={"Authorization": "Bearer nope"}).status_code == 403
