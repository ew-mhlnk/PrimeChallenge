from database.db import SessionLocal
from database.models import DailyMatch, DailyPick, User


def _user(db, uid):
    db.add(User(user_id=uid, username=f"u{uid}"))


def test_create_bulk_filters_and_result_scoring(client, admin_headers):
    h = admin_headers
    sinner = client.post("/admin/players", json={"name_en": "Jannik Sinner", "name_ru": "Синнер"}, headers=h).json()
    # одиночное создание по id игрока и по имени
    m = client.post("/admin/daily/matches", json={"tournament": "AO", "round": "R32", "start_time": "2027-01-20T12:30",
                                                  "player1_id": sinner["id"], "player2": "Kokkinakis"}, headers=h).json()
    assert m["player1"] == "Синнер" and m["player1_id"] == sinner["id"] and m["player2_id"] is None
    assert m["source"] == "admin" and m["start_time"] == "2027-01-20T12:30"

    # списком: сначала предпросмотр, потом создание
    text = "10:00 синнер - Fritz\n14:15 Alcaraz — Ruud\nмусор"
    r = client.post("/admin/daily/matches/bulk", json={"tournament": "AO", "day": "2027-01-21", "text": text},
                    headers=h).json()
    assert r["created"] == [] and r["errors"][0]["line"] == 3
    text = "10:00 синнер - Fritz\n14:15 Alcaraz — Ruud"
    r = client.post("/admin/daily/matches/bulk", json={"tournament": "AO", "day": "2027-01-21", "text": text,
                                                       "dry_run": True}, headers=h).json()
    assert r["created"] == [] and r["preview"][0]["player1_id"] == sinner["id"]
    # по фамилии латиницей тоже находит
    r2 = client.post("/admin/daily/matches/bulk", json={"tournament": "AO", "day": "2027-01-21", "text": "Sinner - X",
                                                        "dry_run": True}, headers=h).json()
    assert r2["preview"][0]["player1_id"] == sinner["id"] and r2["preview"][0]["player1"] == "Синнер"
    r = client.post("/admin/daily/matches/bulk", json={"tournament": "AO", "day": "2027-01-21", "text": text},
                    headers=h).json()
    assert len(r["created"]) == 2

    assert len(client.get("/admin/daily/matches?day=2027-01-21", headers=h).json()) == 2
    assert len(client.get("/admin/daily/matches?tournament=AO&year=2027", headers=h).json()) == 3
    assert client.get("/admin/daily/matches?q=Ruud", headers=h).json()[0]["player2"] == "Ruud"
    s = client.get("/admin/daily/summary", headers=h).json()
    assert s["years"] == [2027] and s["tournaments"][0]["count"] == 3
    assert [d["day"] for d in s["days"]] == ["2027-01-20", "2027-01-21"]

    # результат -> прогнозы и таблица пересчитываются
    with SessionLocal() as db:
        _user(db, 10); _user(db, 11)
        db.flush()
        db.add_all([DailyPick(user_id=10, match_id=m["id"], predicted_winner=1),
                    DailyPick(user_id=11, match_id=m["id"], predicted_winner=2)])
        db.commit()
    out = client.patch(f"/admin/daily/matches/{m['id']}", json={"winner": 1, "score": "6-3 6-4 6-2"}, headers=h).json()
    assert out["status"] == "COMPLETED" and out["picks"] == 2
    with SessionLocal() as db:
        pts = {p.user_id: p.points for p in db.query(DailyPick).all()}
        lb = dict(db.execute(__import__("sqlalchemy").text("SELECT user_id, total_points FROM daily_leaderboard")).all())
    assert pts == {10: 1, 11: 0} and lb == {10: 1, 11: 0}

    # исправили победителя
    client.patch(f"/admin/daily/matches/{m['id']}", json={"winner": 2}, headers=h)
    with SessionLocal() as db:
        assert {p.user_id: p.points for p in db.query(DailyPick).all()} == {10: 0, 11: 1}
    # сняли победителя -> матч снова запланирован, очков нет
    out = client.patch(f"/admin/daily/matches/{m['id']}", json={"winner": 0}, headers=h).json()
    assert out["status"] == "PLANNED" and out["winner"] is None
    with SessionLocal() as db:
        assert all(p.is_correct is None and p.points == 0 for p in db.query(DailyPick).all())

    # удаление прячет матч и убирает прогнозы
    assert client.delete(f"/admin/daily/matches/{m['id']}", headers=h).json()["picks_removed"] == 2
    assert len(client.get("/admin/daily/matches?tournament=AO", headers=h).json()) == 2


def test_sheet_sync_does_not_touch_admin_matches(client, admin_headers, monkeypatch):
    from services import sync_service
    from database.db import engine
    with SessionLocal() as db:
        db.add_all([DailyMatch(id="s1", tournament="T", status="PLANNED", player1="A", player2="B", source="sheet"),
                    DailyMatch(id="s2", tournament="T", status="PLANNED", player1="C", player2="D", source="sheet"),
                    DailyMatch(id="adm-x", tournament="T", status="PLANNED", player1="E", player2="F", source="admin")])
        db.commit()
    client.patch("/admin/daily/matches/s1", json={"winner": 1}, headers=admin_headers)  # s1 стал "admin"

    rows = [["ID", "Tournament", "Status", "Round", "Time", "P1", "P2", "Score", "Winner", "Block"],
            ["s1", "T", "PLANNED", "", "", "A", "B", "", "", ""],
            ["s2", "T", "PLANNED", "", "", "C", "Dnew", "", "", ""]]

    class WS:
        def get_all_values(self):
            return rows

    class Sheet:
        def worksheet(self, _):
            return WS()

    class Client:
        def open_by_key(self, _):
            return Sheet()

    monkeypatch.setattr(sync_service, "get_google_sheets_client", lambda: Client())
    sync_service._sync_daily_logic(engine)
    with SessionLocal() as db:
        s1, s2, adm = db.get(DailyMatch, "s1"), db.get(DailyMatch, "s2"), db.get(DailyMatch, "adm-x")
        assert s1.winner == 1 and s1.status == "COMPLETED"  # правка из админки не откатилась
        assert s2.player2 == "Dnew"  # обычный матч из таблицы обновился
        assert adm is not None  # матч, которого нет в таблице, не удалён


def test_get_single_tournament(client, admin_headers):
    t = client.post("/admin/tournaments", json={"name": "X"}, headers=admin_headers).json()
    assert client.get(f"/admin/tournaments/{t['id']}", headers=admin_headers).json()["name"] == "X"
    assert client.get("/admin/tournaments/99999", headers=admin_headers).status_code == 404
