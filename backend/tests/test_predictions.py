"""Предикты на сезон: сохранить, поменять, закрытие с первым матчем, карточка по ссылке."""
import copy
from datetime import datetime, timedelta, timezone

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

ANN = {"id": 600, "first_name": "Ann", "last_name": "", "username": "ann"}  # ещё не в users
GOOD = {
    "no1": {"m": "jannik-sinner", "w": "aryna-sabalenka"},
    "finals": {"m": "carlos-alcaraz", "w": "coco-gauff"},
    "slam": {"m": "ben-shelton", "w": "nobody"},
    "top10": {"m": "jakub-mensik", "w": "iva-jovic"},
}


@pytest.fixture()
def api(client, monkeypatch):
    from routers import predictions as p
    from utils.auth import get_current_user, get_optional_user
    monkeypatch.setattr(p, "CLOSES_AT", datetime.now(timezone.utc) + timedelta(days=1))
    current = {"u": ANN}
    app = FastAPI()
    app.include_router(p.router, prefix="/predictions")
    app.dependency_overrides[get_current_user] = lambda: current["u"]
    app.dependency_overrides[get_optional_user] = lambda: current["u"] or {"id": 0, "guest": True}
    return TestClient(app), current


def test_save_change_and_card(api):
    c, current = api
    assert c.get("/predictions").json()["mine"] is None
    assert c.get("/predictions/status").json() == {"is_open": True, "done": False}

    first = c.put("/predictions", json={"answers": GOOD}).json()
    changed = copy.deepcopy(GOOD)
    changed["no1"]["m"] = "carlos-alcaraz"
    second = c.put("/predictions", json={"answers": changed}).json()
    assert second["code"] == first["code"] and second["answers"]["no1"]["m"] == "carlos-alcaraz"
    assert c.get("/predictions/status").json()["done"] is True

    # Карточку видит гость; своих ответов у него нет
    current["u"] = None
    assert c.get("/predictions").json()["mine"] is None
    card = c.get(f"/predictions/card/{first['code']}").json()
    assert card["name"] == "Ann" and card["season"] == 2027 and len(card["rows"]) == 4
    assert card["rows"][0]["m"] == {"name": "К. Алькарас", "country": "ES"}
    assert card["rows"][2]["w"] == {"name": "Никто", "country": None}
    assert c.get("/predictions/card/nope").status_code == 404


@pytest.mark.parametrize("question,side,value", [
    ("slam", "m", "jannik-sinner"),    # уже выигрывал Шлем
    ("top10", "w", "coco-gauff"),      # уже была в топ-10
    ("no1", "m", "nobody"),            # первая ракетка точно кто-то будет
    ("no1", "m", "aryna-sabalenka"),   # не тот тур
    ("finals", "w", ""),               # нет ответа
])
def test_wrong_answers(api, question, side, value):
    c, _ = api
    bad = copy.deepcopy(GOOD)
    bad[question][side] = value
    assert c.put("/predictions", json={"answers": bad}).status_code == 422


def test_closed(api, monkeypatch):
    from routers import predictions as p
    c, _ = api
    code = c.put("/predictions", json={"answers": GOOD}).json()["code"]
    monkeypatch.setattr(p, "CLOSES_AT", datetime.now(timezone.utc) - timedelta(minutes=1))
    assert c.put("/predictions", json={"answers": GOOD}).status_code == 403
    assert c.get("/predictions").json()["mine"]["answers"] == GOOD  # ответы остались
    assert c.get(f"/predictions/card/{code}").status_code == 200
