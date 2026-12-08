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
