"""Результаты итогового турнира вписываются в админке, очки пересчитываются, таблица больше не перезаписывает."""
from database.db import SessionLocal
from database.models import FinalsDraw, FinalsPick, Leaderboard, Tournament, User

A = ["Sabalenka", "Gauff", "Pegula", "Zheng"]
B = ["Swiatek", "Rybakina", "Paolini", "Keys"]


def _setup():
    with SessionLocal() as db:
        t = Tournament(name="WTA FINALS", type="FINALS", status="COMPLETED", sheet_name="WTA FINALS")
        db.add(t)
        db.flush()
        db.add_all([FinalsDraw(tournament_id=t.id, stage="GROUP_A", title="Группа A", players=A, winners=[]),
                    FinalsDraw(tournament_id=t.id, stage="GROUP_B", title="Группа B", players=B, winners=[]),
                    User(user_id=7, first_name="Ann")])
        db.flush()
        db.add_all([FinalsPick(user_id=7, tournament_id=t.id, stage="GROUP_A", picks=["Sabalenka", "Gauff"]),
                    FinalsPick(user_id=7, tournament_id=t.id, stage="F", picks=["Swiatek"])])
        db.commit()
        return t.id


def test_set_finals_results(client, admin_headers):
    tid = _setup()
    body = {"group_a": ["sabalenka", "Gauff"], "group_b": ["Swiatek", "Rybakina"],
            "sf_players": ["Sabalenka", "Rybakina", "Swiatek", "Gauff"], "sf_winners": ["Sabalenka", "Swiatek"],
            "champion": "Swiatek"}
    r = client.put(f"/admin/tournaments/{tid}/finals", json=body, headers=admin_headers)
    assert r.status_code == 200, r.text
    st = {f["stage"]: f for f in r.json()["finals"]}
    assert st["GROUP_A"]["winners"] == ["Sabalenka", "Gauff"]
    assert st["SF"]["players"] == ["Sabalenka", "Rybakina", "Swiatek", "Gauff"]
    assert st["SF"]["winners"] == ["Sabalenka", "Swiatek"] and st["F"]["winners"] == ["Swiatek"]
    with SessionLocal() as db:
        assert db.get(Tournament, tid).draw_locked
        lb = db.query(Leaderboard).filter_by(tournament_id=tid, user_id=7).one()
        assert lb.correct_picks == 3 and lb.score > 0  # 2 из группы + чемпион

    # ошибки: чемпион не из победителей полуфиналов, победитель не из пары, лишний из группы
    bad = [{**body, "champion": "Sabalenka2"}, {**body, "sf_winners": ["Swiatek", "Swiatek"]},
           {**body, "group_a": A[:3]}]
    for b in bad:
        assert client.put(f"/admin/tournaments/{tid}/finals", json=b, headers=admin_headers).status_code == 400

    # можно снять результаты обратно
    r = client.put(f"/admin/tournaments/{tid}/finals", json={**body, "champion": None, "sf_winners": [None, None]},
                   headers=admin_headers)
    st = {f["stage"]: f for f in r.json()["finals"]}
    assert st["F"]["winners"] == [] and st["SF"]["winners"] == []
