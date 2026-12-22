"""Админ видит, кто сделал прогноз на турнир, и открывает прогноз любого участника."""
from database.db import SessionLocal
from database.models import (
    BracketPick, FinalsDraw, FinalsPick, Leaderboard, Tournament, TrueDraw, User, UserPick,
)


def _users(db):
    db.add_all([User(user_id=11, first_name="Аня", last_name="К", username="anya"), User(user_id=12, username="bob"),
                User(user_id=13, first_name="Без прогноза")])
    db.flush()


def test_v2_picks(client, admin_headers):
    h = admin_headers
    ids = [client.post("/admin/players", json={"name_en": f"P{i}", "name_ru": f"Игрок {i}"}, headers=h).json()["id"]
           for i in range(1, 9)]
    tid = client.post("/admin/tournaments", json={"name": "T", "draw_size": 8, "type": "ATP 250"}, headers=h).json()["id"]
    qf = client.get(f"/admin/tournaments/{tid}/draw", headers=h).json()["rounds"][0]["matches"]
    for i, m in enumerate(qf):
        client.patch(f"/admin/matches/{m['id']}", json={"player1_id": ids[2 * i], "player2_id": ids[2 * i + 1]}, headers=h)
    # прогнозы видны, пока турнир открыт
    client.patch(f"/admin/tournaments/{tid}", json={"status": "ACTIVE"}, headers=h)
    with SessionLocal() as db:
        _users(db)
        for r, p, i in [(1, 1, 0), (1, 2, 2), (1, 3, 4), (1, 4, 6), (2, 1, 0), (2, 2, 4), (3, 1, 0)]:
            db.add(BracketPick(user_id=11, tournament_id=tid, round_no=r, position=p, player_id=ids[i]))
        db.add(BracketPick(user_id=12, tournament_id=tid, round_no=1, position=1, player_id=ids[1]))
        db.commit()

    lst = client.get(f"/admin/tournaments/{tid}/picks", headers=h).json()
    assert lst["total"] == 7 and [u["user_id"] for u in lst["users"]] == [12, 11]  # без мест — по имени
    anya = lst["users"][1]
    assert anya["name"] == "Аня К" and anya["picks"] == 7 and anya["champion"] == "Игрок 1" and anya["rank"] is None
    assert lst["users"][0]["name"] == "@bob" and lst["users"][0]["champion"] is None

    # Игрок 1 выиграл, Игрок 5 проиграл
    client.post(f"/admin/matches/{qf[0]['id']}/result", json={"winner_id": ids[0], "score": "6-4 6-4"}, headers=h)
    client.post(f"/admin/matches/{qf[2]['id']}/result", json={"winner_id": ids[5]}, headers=h)
    d = client.get(f"/admin/tournaments/{tid}/picks/11", headers=h).json()
    assert [r["label"] for r in d["rounds"]] == ["QF", "SF", "F"]
    q, s, f = (r["matches"] for r in d["rounds"])
    assert [m["state"] for m in q] == ["hit", "pending", "miss", "pending"]
    assert q[2]["winner"] == "Игрок 6" and q[2]["pick"] == "Игрок 5"
    assert [m["state"] for m in s] == ["pending", "out"]  # Игрок 5 уже вылетел
    assert (s[0]["player1"], s[0]["player2"]) == ("Игрок 1", "Игрок 3")
    assert (f[0]["player1"], f[0]["player2"], f[0]["pick"]) == ("Игрок 1", "Игрок 5", "Игрок 1")
    # очки сходятся с лидербордом
    assert d["rank"] == 1 and d["score"] == sum(m["points"] for r in d["rounds"] for m in r["matches"]) == 3
    assert client.get(f"/admin/tournaments/{tid}/picks", headers=h).json()["users"][0]["user_id"] == 11

    # участника заменили в сетке: старый выбор всё равно видно
    new = client.post("/admin/players", json={"name_en": "New", "name_ru": "Новый"}, headers=h).json()["id"]
    client.patch(f"/admin/matches/{qf[1]['id']}", json={"player1_id": new, "player2_id": ids[3]}, headers=h)
    m = client.get(f"/admin/tournaments/{tid}/picks/11", headers=h).json()["rounds"][0]["matches"][1]
    assert m["pick"] == "Игрок 3" and "Игрок 3" in (m["player1"], m["player2"])

    b = client.get(f"/admin/tournaments/{tid}/picks/12", headers=h).json()["rounds"]
    assert b[0]["matches"][0]["state"] == "miss" and b[0]["matches"][1]["state"] == "none"


def test_legacy_picks_match_scoring(client, admin_headers):
    from utils.score_calculator import update_tournament_leaderboard
    with SessionLocal() as db:
        _users(db)
        t = Tournament(name="Архив", bracket_mode="legacy", status="CLOSED", type="ATP 500", starting_round="QF")
        db.add(t)
        db.flush()
        tid = t.id
        draw = [("QF", 1, "A", "Bye", "A"), ("QF", 2, "C", "D", "D"), ("QF", 3, "E (1)", "F", "E (1)"),
                ("QF", 4, "G", "H", None), ("SF", 1, "A", "D", "A"), ("SF", 2, "E (1)", "TBD", None)]
        db.add_all([TrueDraw(tournament_id=tid, round=r, match_number=n, player1=a, player2=b, winner=w)
                    for r, n, a, b, w in draw])
        picks = [("QF", 2, "C"), ("QF", 3, "E"), ("QF", 4, "G"), ("SF", 1, "A"), ("SF", 2, "E"), ("F", 1, "A"),
                 ("Champion", 1, "A")]
        db.add_all([UserPick(user_id=11, tournament_id=tid, round=r, match_number=n, predicted_winner=w)
                    for r, n, w in picks])
        db.commit()
        update_tournament_leaderboard(tid, db)
    lst = client.get(f"/admin/tournaments/{tid}/picks", headers=admin_headers).json()
    assert lst["total"] == 6 and len(lst["users"]) == 1
    assert lst["users"][0]["picks"] == 6 and lst["users"][0]["champion"] == "A" and lst["users"][0]["rank"] == 1
    d = client.get(f"/admin/tournaments/{tid}/picks/11", headers=admin_headers).json()
    assert [[m["state"] for m in r["matches"]] for r in d["rounds"]] == [
        ["bye", "miss", "hit", "pending"], ["hit", "pending"], ["pending"]]
    assert (d["rounds"][1]["matches"][0]["player1"], d["rounds"][1]["matches"][0]["player2"]) == ("A", "C")
    assert d["score"] == sum(m["points"] for r in d["rounds"] for m in r["matches"]) > 0
    assert d["correct_picks"] == 2


def test_finals_picks_and_access(client, admin_headers):
    with SessionLocal() as db:
        _users(db)
        t = Tournament(name="WTA FINALS", type="FINALS", status="CLOSED")
        db.add(t)
        db.flush()
        tid = t.id
        db.add_all([FinalsDraw(tournament_id=tid, stage="GROUP_A", title="Группа A", players=["A", "B", "C", "D"], winners=["A", "B"]),
                    FinalsDraw(tournament_id=tid, stage="GROUP_B", title="Группа B", players=["E", "F", "G", "H"], winners=["E"]),
                    FinalsDraw(tournament_id=tid, stage="SF", players=["A", "F", "E", "B"], winners=["F"]),
                    FinalsPick(user_id=11, tournament_id=tid, stage="GROUP_A", picks=["A", "C"]),
                    FinalsPick(user_id=11, tournament_id=tid, stage="GROUP_B", picks=["E", "G"]),
                    FinalsPick(user_id=11, tournament_id=tid, stage="SF", picks=["A", "E"]),
                    FinalsPick(user_id=11, tournament_id=tid, stage="F", picks=["E"]),
                    Leaderboard(tournament_id=tid, user_id=11, rank=1, score=16, correct_picks=2)])
        db.commit()
    u = client.get(f"/admin/tournaments/{tid}/picks", headers=admin_headers).json()
    assert u["total"] == 7 and u["users"][0]["picks"] == 7 and u["users"][0]["champion"] == "E"
    d = client.get(f"/admin/tournaments/{tid}/picks/11", headers=admin_headers).json()
    assert [[p["state"] for p in s["picks"]] for s in d["stages"]] == [
        ["hit", "miss"], ["hit", "pending"], ["miss", "pending"], ["pending"]]

    assert client.get(f"/admin/tournaments/{tid}/picks/999", headers=admin_headers).status_code == 404
    assert client.get("/admin/tournaments/99999/picks", headers=admin_headers).status_code == 404
    for path in ("picks", "picks/11"):
        assert client.get(f"/admin/tournaments/{tid}/{path}").status_code in (401, 403)
