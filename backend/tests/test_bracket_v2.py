import hashlib
import hmac
import time

import pytest

from services.bracket_v2 import round_label


def test_round_labels():
    assert [round_label(128, r) for r in range(1, 8)] == ["R128", "R64", "R32", "R16", "QF", "SF", "F"]
    assert [round_label(32, r) for r in range(1, 6)] == ["R32", "R16", "QF", "SF", "F"]


def _players(client, h, n):
    return [client.post("/admin/players", json={"name_en": f"P{i}"}, headers=h).json()["id"] for i in range(n)]


def _match(draw, round_no, position):
    r = next(r for r in draw["rounds"] if r["round_no"] == round_no)
    return next(m for m in r["matches"] if m["position"] == position)


def test_requires_admin(client):
    assert client.get("/admin/tournaments").status_code == 401
    from utils.admin_auth import issue_token
    assert client.get("/admin/tournaments",
                      headers={"Authorization": f"Bearer {issue_token(999)}"}).status_code == 403


def test_full_flow_winner_propagates_and_resets(client, admin_headers):
    h = admin_headers
    t = client.post("/admin/tournaments", json={"name": "Test Open", "draw_size": 8}, headers=h).json()
    assert t["bracket_mode"] == "v2" and t["draw_size"] == 8
    a, b, c, d = _players(client, h, 4)

    draw = client.get(f"/admin/tournaments/{t['id']}/draw", headers=h).json()
    assert [r["label"] for r in draw["rounds"]] == ["QF", "SF", "F"]
    assert sum(1 for i in draw["issues"] if i["code"] == "empty_slot") == 8

    m11, m12 = _match(draw, 1, 1)["id"], _match(draw, 1, 2)["id"]
    client.patch(f"/admin/matches/{m11}", json={"player1_id": a, "player2_id": b}, headers=h)
    client.patch(f"/admin/matches/{m12}", json={"player1_id": c, "player2_id": d}, headers=h)

    draw = client.post(f"/admin/matches/{m11}/result", json={"winner_id": a, "score": "6-4 6-4"}, headers=h).json()
    draw = client.post(f"/admin/matches/{m12}/result", json={"winner_id": d}, headers=h).json()
    sf = _match(draw, 2, 1)
    assert sf["player1"]["id"] == a and sf["player2"]["id"] == d

    draw = client.post(f"/admin/matches/{sf['id']}/result", json={"winner_id": a}, headers=h).json()
    assert _match(draw, 3, 1)["player1"]["id"] == a

    # Исправили ошибку: QF выиграл b, а не a -> a убирается из SF и финала
    draw = client.post(f"/admin/matches/{m11}/result", json={"winner_id": b}, headers=h).json()
    sf = _match(draw, 2, 1)
    assert sf["player1"]["id"] == b and sf["winner_id"] is None
    assert _match(draw, 3, 1)["player1"] is None

    # winner обязан быть участником матча
    r = client.post(f"/admin/matches/{m11}/result", json={"winner_id": c}, headers=h)
    assert r.status_code == 400

    audit = client.get("/admin/audit", headers=h).json()
    assert any(e["action"] == "result" for e in audit)


def test_merge_players_moves_references(client, admin_headers):
    h = admin_headers
    t = client.post("/admin/tournaments", json={"name": "M", "draw_size": 8}, headers=h).json()
    a, dup = _players(client, h, 2)
    client.patch(f"/admin/players/{a}", json={"name_ru": "Игрок"}, headers=h)
    draw = client.get(f"/admin/tournaments/{t['id']}/draw", headers=h).json()
    mid = _match(draw, 1, 1)["id"]
    client.patch(f"/admin/matches/{mid}", json={"player1_id": dup}, headers=h)
    r = client.post(f"/admin/players/{dup}/merge-into/{a}", headers=h)
    assert r.status_code == 200
    draw = client.get(f"/admin/tournaments/{t['id']}/draw", headers=h).json()
    assert _match(draw, 1, 1)["player1"]["id"] == a


def test_telegram_login_widget(client, monkeypatch):
    import os
    data = {"id": 1, "first_name": "Admin", "auth_date": int(time.time())}
    check = "\n".join(f"{k}={data[k]}" for k in sorted(data))
    secret = hashlib.sha256(os.environ["TELEGRAM_BOT_TOKEN"].encode()).digest()
    data["hash"] = hmac.new(secret, check.encode(), hashlib.sha256).hexdigest()

    r = client.post("/admin/auth/telegram", json=data)
    assert r.status_code == 200
    token = r.json()["token"]
    assert client.get("/admin/me", headers={"Authorization": f"Bearer {token}"}).status_code == 200

    bad = dict(data, hash="0" * 64)
    assert client.post("/admin/auth/telegram", json=bad).status_code == 403
    other = dict(data, id=2)
    assert client.post("/admin/auth/telegram", json=other).status_code == 403


def test_legacy_draw_is_read_only(client, admin_headers):
    # карточку архивного турнира править можно (test_legacy_draws), а сетку — нет
    from sqlalchemy import text
    from database.db import engine
    with engine.begin() as conn:
        conn.execute(text("INSERT INTO tournaments (id, name) VALUES (50, 'Old')"))
    r = client.post("/admin/tournaments/50/draw", json={"draw_size": 32}, headers=admin_headers)
    assert r.status_code == 409


@pytest.mark.parametrize("name,value", [
    ("ADMIN_IDS", '"777"'),
    ("ADMIN_ID", "777"),
    ("ADMIN_IDS", "1, 777 ;9"),
    ("ADMIN_ID", "'777'"),
])
def test_env_admin_ids_formats(monkeypatch, name, value):
    from utils.admin_auth import env_admin_ids
    monkeypatch.delenv("ADMIN_IDS", raising=False)
    monkeypatch.delenv("ADMIN_ID", raising=False)
    monkeypatch.setenv(name, value)
    assert 777 in env_admin_ids()


def test_import_players_from_dictionary(client, admin_headers, monkeypatch):
    from services import players_import
    rows = [
        ["Full", "x", "x", "Short", "x", "Flag", "", "", "", "RU"],
        ["Jannik Sinner", "", "", "J. Sinner", "", "🇮🇹", "", "", "", "Янник Синнер"],
        ["Carlos Alcaraz", "", "", "C. Alcaraz", "", "🇪🇸", "", "", "", ""],
        ["jannik sinner", "", "", "", "", "", "", "", "", "дубль"],
        ["", "", "", "", "", "", "", "", "", ""],
    ]
    monkeypatch.setattr(players_import, "load_dictionary_rows", lambda: rows)
    client.post("/admin/players", json={"name_en": "Carlos Alcaraz"}, headers=admin_headers)
    r = client.post("/admin/players/import-dictionary", headers=admin_headers).json()
    assert r == {"created": 1, "updated": 1, "unchanged": 0, "total": 2}
    players = client.get("/admin/players?q=sinner", headers=admin_headers).json()["items"]
    assert players[0]["name_ru"] == "Янник Синнер" and players[0]["country"] == "🇮🇹"
    # повторный импорт ничего не ломает
    r2 = client.post("/admin/players/import-dictionary", headers=admin_headers).json()
    assert r2["created"] == 0 and r2["unchanged"] == 2
