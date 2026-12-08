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
    ])
    db.commit()
    sheet = _Sheet({"Hidden": _draw32(), "Tiny": [["R32"], ["a"]]})
    monkeypatch.setattr(ss, "get_google_sheets_client", lambda: type("C", (), {"open_by_key": lambda self, k: sheet})())
    r = client.post("/admin/tournaments/legacy/sync-draws", headers=admin_headers).json()
    by_id = {x["id"]: x for x in r}
    assert by_id[101]["ok"] and by_id[101]["matches"] == 24
    assert "не найден" in by_id[102]["reason"]
    assert "не указан лист" in by_id[103]["reason"]
    assert "почти пустой" in by_id[104]["reason"]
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
