"""Предсказания на сезон: сохранить, поменять, закрытие с первым матчем, карточка по ссылке."""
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
    assert c.get("/predictions/status").json() == {"is_open": True, "done": False, "left": 12}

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
    ("russia", "m", "jannik-sinner"),  # не из России
    ("djokovic", "one", "99"),         # нет такого варианта
    ("djokovic", "m", "novak-djokovic"),  # у вопроса один ответ, без М и Ж
    ("drop", "m", "alex-de-minaur"),  # не из топ-10
    ("fall", "w", "nobody"),           # кто-то упадёт ниже остальных
    ("top100", "m", "michael-zheng"),  # уже сотый
    ("outfit", "w", "nobody"),         # «Никто» здесь не предлагаем
])
def test_wrong_answers(api, question, side, value):
    c, _ = api
    bad = copy.deepcopy(GOOD)
    bad.setdefault(question, {})[side] = value
    assert c.put("/predictions", json={"answers": bad}).status_code == 422


def test_closed(api, monkeypatch):
    from routers import predictions as p
    c, _ = api
    code = c.put("/predictions", json={"answers": GOOD}).json()["code"]
    monkeypatch.setattr(p, "CLOSES_AT", datetime.now(timezone.utc) - timedelta(minutes=1))
    assert c.put("/predictions", json={"answers": GOOD}).status_code == 403
    assert c.get("/predictions").json()["mine"]["answers"] == GOOD  # ответы остались
    assert c.get(f"/predictions/card/{code}").status_code == 200


def test_extra_questions(api):
    """Кто ответил на первые четыре вопроса, дополняет ответы; допинг не попадает на публичную карточку."""
    c, current = api
    first = c.put("/predictions", json={"answers": GOOD}).json()
    assert c.get("/predictions/status").json() == {"is_open": True, "done": True, "left": 8}
    assert c.get(f"/predictions/card/{first['code']}").json()["extras"] == []

    more = {**GOOD, "djokovic": {"one": "5"}, "russia": {"m": "daniil-medvedev", "w": "mirra-andreeva"},
            "drop": {"m": "nobody", "w": "iga-swiatek"}, "all4": {"one": "no"}, "doping": {"m": "nobody", "w": "coco-gauff"}}
    second = c.put("/predictions", json={"answers": more}).json()
    assert second["code"] == first["code"] and second["answers"] == more
    assert c.get("/predictions/status").json()["left"] == 3

    current["u"] = None
    r = c.get(f"/predictions/card/{first['code']}")
    assert r.json()["extras"] == [
        {"key": "drop", "title": "Вылетит из топ-10", "values": ["Никто", "И. Швентек"]},
        {"key": "russia", "title": "Главный титул у россиян", "values": ["Д. Медведев", "М. Андреева"]},
        {"key": "djokovic", "title": "Титулы Джоковича", "values": ["5 и больше"]},
        {"key": "all4", "title": "Все четыре Шлема за год", "values": ["Нет"]},
    ]
    assert "Гауфф" not in str(r.json()["extras"]) and "doping" not in r.text and "Допинг" not in r.text


def test_nobody_twice_is_written_once(api):
    c, _ = api
    code = c.put("/predictions", json={"answers": {**GOOD, "drop": {"m": "nobody", "w": "nobody"}}}).json()["code"]
    assert c.get(f"/predictions/card/{code}").json()["extras"][0]["values"] == ["Никто"]


def test_challengers_and_list(api):
    """В вопросе про топ-100 подходят 101-е место и ниже; номера в списке идут без повторов."""
    c, _ = api
    answers = {**GOOD, "top100": {"m": "marin-cilic", "w": "eva-lys"}, "fall": {"m": "daniil-medvedev", "w": "iga-swiatek"}}
    code = c.put("/predictions", json={"answers": answers}).json()["code"]
    assert [e["key"] for e in c.get(f"/predictions/card/{code}").json()["extras"]] == ["fall", "top100"]
    for side in ("m", "w"):
        players = c.get("/predictions").json()["players"][side]
        assert len({p["key"] for p in players}) == len(players) > 150


def test_english(api):
    """Карточка на английском: вопросы, варианты и имена; у каждого вопроса есть оба языка."""
    c, _ = api
    poll = c.get("/predictions").json()
    assert all(q["title_en"] and q["short_en"] for q in poll["questions"] + poll["extra"])
    answers = {**GOOD, "djokovic": {"one": "5"}, "drop": {"m": "nobody", "w": "nobody"}}
    code = c.put("/predictions", json={"answers": answers}).json()["code"]
    card = c.get(f"/predictions/card/{code}?lang=en").json()
    assert card["rows"][0]["title"] == "Year-end No. 1" and card["rows"][0]["m"]["name"] == "J. Sinner"
    assert card["rows"][2]["w"]["name"] == "No one"
    assert [e["values"] for e in card["extras"]] == [["No one"], ["5 or more"]]
    assert c.get(f"/predictions/card/{code}").json()["rows"][0]["m"]["name"] == "Я. Синнер"


def test_removed_question_is_dropped(api):
    """Вопрос убрали, а у игрока открыт старый опрос: остальные ответы сохраняются."""
    c, _ = api
    r = c.put("/predictions", json={"answers": {**GOOD, "old": {"one": "x"}}})
    assert r.status_code == 200 and r.json()["answers"] == GOOD
