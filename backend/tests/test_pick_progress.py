"""Автосохранение сетки и прогресс на главной: выбор заменяется целиком, Bye в счёт не идёт."""
from database.db import SessionLocal
from database.models import Tournament, TrueDraw, UserPick
from tests.test_miniapp_v2 import OTHER, _setup, apps  # noqa: F401


def _picks(tid, rows):
    return [{"tournament_id": tid, "round": r, "match_number": n, "predicted_winner": w} for r, n, w in rows]


def test_progress_v2(apps, admin_headers):  # noqa: F811
    admin, app, current = apps
    tid, _, _ = _setup(admin, admin_headers)
    assert app.get("/tournaments/progress").json() == {str(tid): {"picked": 0, "total": 7}}
    app.post("/picks/bulk", json=_picks(tid, [("QF", 1, "Синнер"), ("QF", 2, "Фриц"), ("SF", 1, "Синнер")]))
    assert app.get("/tournaments/progress").json()[str(tid)]["picked"] == 3
    current["u"] = OTHER  # чужие прогнозы не видны
    assert app.get("/tournaments/progress").json()[str(tid)]["picked"] == 0


def test_legacy_save_drops_cleared_picks(apps):  # noqa: F811
    _, app, _ = apps
    with SessionLocal() as db:
        db.add(Tournament(id=300, name="Old", starting_round="SF", bracket_mode="legacy", status="ACTIVE"))
        db.flush()
        db.add_all([TrueDraw(tournament_id=300, round="SF", match_number=1, player1="A", player2="B"),
                    TrueDraw(tournament_id=300, round="SF", match_number=2, player1="C", player2="Bye")])
        db.commit()
    full = [("SF", 1, "A"), ("SF", 2, "C"), ("F", 1, "A"), ("Champion", 1, "A")]
    assert app.post("/picks/bulk", json=_picks(300, full)).status_code == 200
    assert app.get("/tournaments/progress").json()["300"] == {"picked": 2, "total": 2}

    # Передумал в полуфинале: финал и чемпион сбросились, старые прогнозы на A не должны остаться
    assert app.post("/picks/bulk", json=_picks(300, [("SF", 1, "B"), ("SF", 2, "C")])).status_code == 200
    with SessionLocal() as db:
        assert {(p.round, p.match_number, p.predicted_winner) for p in db.query(UserPick).filter_by(tournament_id=300)} \
            == {("SF", 1, "B"), ("SF", 2, "C")}
    assert app.get("/tournaments/progress").json()["300"] == {"picked": 1, "total": 2}
