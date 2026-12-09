from database.db import SessionLocal
from database.models import Tournament, TrueDraw


class _WS:
    def __init__(self, rows):
        self.rows = rows

    def get_all_values(self):
        return self.rows


class _Sheet:
    def __init__(self, sheets):
        self.sheets = sheets

    def worksheet(self, name):
        if name not in self.sheets:
            raise Exception("WorksheetNotFound")
        return _WS(self.sheets[name])


def _draw32():
    from services.sync_service import get_match_rows
    rows = [["R32", "", "R16", "", "QF", "", "SF", "", "F", "", "Champion"]] + [[""] * 11 for _ in range(70)]
    for i, r in enumerate(get_match_rows("R32", 32)):
        rows[r][0], rows[r + 1][0] = f"Player {2 * i + 1}", f"Player {2 * i + 2}"
    for i, r in enumerate(get_match_rows("R16", 32)):
        rows[r][2], rows[r + 1][2] = f"Player {4 * i + 1}", f"Player {4 * i + 3}"
    rows[1][10] = "Player 1"
    return rows


def test_sync_all_legacy_draws(client, admin_headers, monkeypatch):
    import services.sync_service as ss
    db = SessionLocal()
    db.add_all([
        Tournament(id=101, name="Скрытый лист", sheet_name="Hidden", starting_round="R32", bracket_mode="legacy"),
        Tournament(id=102, name="Нет листа", sheet_name="Missing", starting_round="R32", bracket_mode="legacy"),
        Tournament(id=103, name="Без листа", sheet_name="", bracket_mode="legacy"),
        Tournament(id=104, name="Пустой", sheet_name="Tiny", starting_round="R32", bracket_mode="legacy"),
        Tournament(id=105, name="Уже есть", sheet_name="Hidden", starting_round="R32", bracket_mode="legacy"),
    ])
    db.flush()
    db.add(TrueDraw(tournament_id=105, round="F", match_number=1, player1="Old", player2="Archive", winner="Old"))
    db.commit()
    sheet = _Sheet({"Hidden": _draw32(), "Tiny": [["R32"], ["a"]]})
    monkeypatch.setattr(ss, "get_google_sheets_client", lambda: type("C", (), {"open_by_key": lambda self, k: sheet})())
    r = client.post("/admin/tournaments/legacy/sync-draws", headers=admin_headers).json()
    by_id = {x["id"]: x for x in r}
    assert by_id[101]["ok"] and by_id[101]["matches"] == 24
    assert "не найден" in by_id[102]["reason"]
    assert "не указан лист" in by_id[103]["reason"]
    assert "почти пустой" in by_id[104]["reason"]
    # сетка уже в базе — лист (возможно, уже с другим турниром) не читается
    assert by_id[105]["skipped"]
    assert db.query(TrueDraw).filter_by(tournament_id=105).count() == 1
    assert db.query(TrueDraw).filter_by(tournament_id=101, round="R32", match_number=1).one().winner == "Player 1"
    d = client.get("/admin/tournaments/101/legacy-draw", headers=admin_headers).json()
    assert d["champion"] == "Player 1" and d["rounds"][0]["label"] == "R32" and d["finals"] == []
    db.close()


def test_edit_archived_tournament_keeps_scores(client, admin_headers):
    from database.models import Leaderboard, User
    db = SessionLocal()
    db.add(Tournament(id=201, name="Индиан Уэллс Ж М", type="ATP 1000", tag="ATP", sheet_name="IW",
                      starting_round="R64", bracket_mode="legacy", status="COMPLETED"))
    db.add(User(user_id=7, username="u7"))
    db.flush()
    db.add(Leaderboard(tournament_id=201, user_id=7, rank=1, score=42))
    db.commit()
    h = admin_headers
    r = client.patch("/admin/tournaments/201", json={"name": "Indian Wells", "start_date": "2026-03-04",
                                                     "end_date": "2026-03-15", "description": "Пустыня"}, headers=h)
    assert r.status_code == 200, r.text
    assert r.json()["name"] == "Indian Wells" and r.json()["dates"]
    # категория, от которой зависят очки, не меняется
    assert client.patch("/admin/tournaments/201", json={"type": "ATP 250"}, headers=h).status_code == 409
    assert client.patch("/admin/tournaments/201", json={"tag": "ТБШ"}, headers=h).status_code == 409
    assert client.patch("/admin/tournaments/201", json={"tag": "WTA"}, headers=h).status_code == 200
    db.expire_all()
    t = db.get(Tournament, 201)
    assert t.card_locked and t.status.value == "COMPLETED"
    assert db.query(Leaderboard).filter_by(tournament_id=201).one().score == 42
    db.close()


def test_draw_gaps():
    from types import SimpleNamespace as R
    from services.legacy_check import draw_gaps
    rows = [R(round="SF", match_number=1, player1="A", player2="B", winner="A"),
            R(round="SF", match_number=2, player1="C", player2="D", winner=None),
            R(round="F", match_number=1, player1="A", player2="", winner=None)]
    issues = {(i["round"], i["match"], i["issue"]) for i in draw_gaps(rows)}
    assert issues == {("SF", 2, "no_winner"), ("F", 1, "half_empty"), ("F", 1, "no_champion")}
    assert draw_gaps([])[0]["issue"] == "no_draw"
    ok = [R(round="F", match_number=1, player1="A", player2="B", winner="A"),
          R(round="Champion", match_number=1, player1="A", player2=None, winner="A")]
    assert draw_gaps(ok) == []
    bad = [R(round="F", match_number=1, player1="A", player2="B", winner="Z")]
    assert draw_gaps(bad)[0]["issue"] == "winner_mismatch"


def test_gaps_endpoint(client, admin_headers):
    db = SessionLocal()
    db.add_all([Tournament(id=301, name="С пробелом", bracket_mode="legacy"),
                Tournament(id=302, name="Целый", bracket_mode="legacy"),
                Tournament(id=303, name="ATP Finals", type="FINALS", bracket_mode="legacy")])
    db.flush()
    db.add_all([TrueDraw(tournament_id=301, round="F", match_number=1, player1="A", player2="B"),
                TrueDraw(tournament_id=302, round="F", match_number=1, player1="A", player2="B", winner="A"),
                TrueDraw(tournament_id=302, round="Champion", match_number=1, player1="A", winner="A")])
    db.commit()
    r = client.get("/admin/tournaments/legacy/gaps", headers=admin_headers).json()
    assert [t["id"] for t in r] == [301]
    assert {i["issue"] for i in r[0]["issues"]} == {"no_winner", "no_champion"}
    db.close()


def test_edit_legacy_match_in_admin(client, admin_headers, monkeypatch):
    h = admin_headers
    db = SessionLocal()
    db.add(Tournament(id=401, name="Правим", bracket_mode="legacy", sheet_name="S"))
    db.flush()
    db.add_all([TrueDraw(tournament_id=401, round="SF", match_number=1, player1="A", player2="B"),
                TrueDraw(tournament_id=401, round="SF", match_number=2, player1="C", player2="D"),
                TrueDraw(tournament_id=401, round="F", match_number=1, player1="", player2="")])
    db.commit()
    url = "/admin/tournaments/401/legacy-draw"
    r = client.patch(f"{url}/SF/1", json={"winner": 2, "score": "4-6 6-7(5)"}, headers=h)
    assert r.status_code == 200, r.text
    final = r.json()["rounds"][1]["matches"][0]
    assert final["player1"] == "B" and r.json()["rounds"][0]["matches"][0]["score"] == "4-6 6-7(5)"
    # передумали: победил A — в финале B меняется на A
    r = client.patch(f"{url}/SF/1", json={"winner": 1}, headers=h).json()
    assert r["rounds"][1]["matches"][0]["player1"] == "A"
    client.patch(f"{url}/SF/2", json={"winner": 1}, headers=h)
    r = client.patch(f"{url}/F/1", json={"winner": 2}, headers=h).json()
    assert r["champion"] == "C"
    r = client.patch(f"{url}/F/1", json={"winner": 0}, headers=h).json()
    assert r["champion"] is None
    # пустое место победителем не сделать, исправленная сетка не перезаписывается таблицей
    assert client.patch(f"{url}/SF/1", json={"player2": "", "winner": 2}, headers=h).status_code == 400
    db.expire_all()
    assert db.get(Tournament, 401).draw_locked
    import services.sync_service as ss
    monkeypatch.setattr(ss, "get_google_sheets_client",
                        lambda: type("C", (), {"open_by_key": lambda self, k: _Sheet({"S": _draw32()})})())
    res = {x["id"]: x for x in client.post("/admin/tournaments/legacy/sync-draws", headers=h).json()}
    assert res[401]["skipped"]
    assert db.query(TrueDraw).filter_by(tournament_id=401, round="SF", match_number=1).one().player1 == "A"
    assert client.post(f"{url}/unlock", headers=h).json()["draw_locked"] is False
    db.close()


def test_deleted_tournament_not_recreated_from_sheet(client, admin_headers, monkeypatch):
    import services.sync_service as ss
    from database.db import engine
    db = SessionLocal()
    db.add(Tournament(id=131, name="Удалить", sheet_name="", bracket_mode="legacy"))
    db.commit()
    assert client.delete("/admin/tournaments/131", headers=admin_headers).status_code == 200
    row = ["131", "Удалить", "", "COMPLETED", "", "R32", "ATP"] + [""] * 9
    other = ["132", "Новый из таблицы", "", "COMPLETED", "", "R32", "ATP"] + [""] * 9
    sheet = _Sheet({"tournaments": [["id"], row, other]})
    monkeypatch.setattr(ss, "get_google_sheets_client", lambda: type("C", (), {"open_by_key": lambda self, k: sheet})())
    ss._sync_tournaments_logic(engine)
    db.expire_all()
    assert db.get(Tournament, 131) is None
    assert db.get(Tournament, 132) is not None
    db.close()
