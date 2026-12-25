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


@pytest.fixture()
def db(client):
    from database.db import SessionLocal
    with SessionLocal() as session:
        yield session


@pytest.fixture()
def base(db):
    from database.models import Player, PlayerAlias
    rows = {
        "kotov": Player(name_en="Pavel Kotov", name_ru="П. Котов", country="🇷🇺", tour="ATP"),
        "kotov2": Player(name_en="P. Kotov", tour="ATP"),
        "sinner": Player(name_en="SINNER Jannik", name_ru="Я. Синнер", country="ITA", tour="ATP"),
        "wong": Player(name_en="Chak Lam Coleman Wong", name_ru="Ч. Лам Коулман Вонг", country="HKG", tour="ATP"),
        "stan": Player(name_en="Stan Wawrinka", name_ru="С. Вавринка", country="🇨🇭", tour="ATP"),
        "kenin": Player(name_en="S. Kenin", name_ru="С. Кенин", country="USA", tour="WTA"),
        "nobody": Player(name_en="Zed Newcomer", name_ru="Иван Новичков", country="RUS"),
        "karolina": Player(name_en="Karolina Muchova", name_ru="К. Мухова", country="CZE", tour="WTA"),
        "kristyna": Player(name_en="Kristyna Muchova", name_ru="К. Мухова", country="CZE", tour="WTA"),
        "connell": Player(name_en="Christopher O'Connell", country="AUS", tour="ATP"),
        "azarenka": Player(name_en="Victoria Azarenka", name_ru="В. Азаренко", country="BLR"),
        "merida": Player(name_en="D. Merida Aguilar", name_ru="Д. Мерида", country="ESP", tour="ATP"),
        "bye": Player(name_en="BYE"), "pair": Player(name_en="Ivanov / Petrov", tour="ATP"),
    }
    db.add_all(rows.values())
    db.commit()
    return {k: p.id for k, p in rows.items()}


def test_players_from_base(api, base):
    """В опросе все игроки справочника, один человек встречается один раз."""
    c, _ = api
    players = c.get("/predictions").json()["players"]
    names = [p["en"] for p in players["m"]]
    assert names.count("Pavel Kotov") == 1 and "P. Kotov" not in names and "BYE" not in names and "Ivanov / Petrov" not in names
    assert "SINNER Jannik" not in names and "Chak Lam Coleman Wong" not in names
    assert names.count("Christopher O'Connell") == 1
    kotov = next(p for p in players["m"] if p["en"] == "Pavel Kotov")
    assert kotov["country"] == "RU" and kotov["order"] > 100
    assert any(p["en"] == "Kristyna Muchova" for p in players["w"]) and sum(p["en"] == "Karolina Muchova" for p in players["w"]) == 1
    assert "D. Merida Aguilar" not in names
    # Тур не указан: определяем по имени, а незнакомое имя находят с обеих сторон
    assert "Victoria Azarenka" not in names and any(p["en"] == "Victoria Azarenka" for p in players["w"])
    assert all(any(p["en"] == "Zed Newcomer" and p["country"] == "RU" for p in players[s]) for s in ("m", "w"))

    def put(q, side, key):
        return c.put("/predictions", json={"answers": {**GOOD, q: {**GOOD.get(q, {}), side: key}}})

    pid = lambda k: f"p{base[k]}"  # noqa: E731
    assert put("slam", "m", pid("stan")).status_code == 422 and put("top10", "w", pid("kenin")).status_code == 422
    assert put("drop", "m", pid("nobody")).status_code == 422 and put("russia", "m", pid("stan")).status_code == 422
    for q in ("top10", "russia", "top100", "no1"):
        assert put(q, "m", pid("nobody")).status_code == 200
    assert put("top100", "m", pid("wong")).status_code == 422  # 85-й в рейтинге
    assert put("no1", "m", pid("sinner")).json()["answers"]["no1"]["m"] == "jannik-sinner"


def test_answer_survives_merge(api, base, db):
    from database.models import Player
    from services.player_directory import move_answers
    c, _ = api
    body = {"answers": {**GOOD, "outfit": {"m": f"p{base['nobody']}"}}}
    code = c.put("/predictions", json=body).json()["code"]
    values = lambda: c.get(f"/predictions/card/{code}").json()["extras"][0]["values"]  # noqa: E731
    assert values() == ["И. Новичков"]
    move_answers(db, base["nobody"], base["kotov"])
    db.delete(db.get(Player, base["nobody"]))
    db.commit()
    assert values() == ["П. Котов"]


class FakeTelegram:
    """Подменяет requests: картинка с сайта и ответы Bot API"""
    def __init__(self, prepared_ok=True, image_ok=True, photo_ok=True):
        self.ok = {"savePreparedInlineMessage": prepared_ok, "sendPhoto": photo_ok}
        self.image_ok, self.calls = image_ok, []

    def get(self, url, timeout):
        from types import SimpleNamespace
        self.calls.append(("image", url))
        return SimpleNamespace(ok=self.image_ok, status_code=200 if self.image_ok else 500, content=b"jpg", headers={"content-type": "image/jpeg"})

    def post(self, url, data, files, timeout):
        from types import SimpleNamespace
        method = url.rsplit("/", 1)[1]
        self.calls.append((method, data, files))
        body = {"ok": True, "result": {"id": "msg1"}} if self.ok[method] else {"ok": False, "description": "Bad Request"}
        return SimpleNamespace(json=lambda: body)


@pytest.mark.parametrize("fake,prepared,status,answer", [
    ({}, True, 200, {"message_id": "msg1"}),
    ({"prepared_ok": False}, True, 200, {"sent": True}),  # бот присылает картинку сам
    ({}, False, 200, {"sent": True}),                     # старый Telegram
    ({"image_ok": False}, True, 200, {"message_id": "msg1"}),
    ({"image_ok": False}, False, 502, None),
    ({"photo_ok": False}, False, 502, None),              # игрок не разрешил боту писать
])
def test_share(api, monkeypatch, fake, prepared, status, answer):
    import json
    from services import prediction_share as ps
    c, _ = api
    tg = FakeTelegram(**fake)
    monkeypatch.setenv("TELEGRAM_BOT_TOKEN", "1:T")
    monkeypatch.setattr(ps.requests, "get", tg.get)
    monkeypatch.setattr(ps.requests, "post", tg.post)
    monkeypatch.setattr(ps, "bot_username", lambda: "tc_bot")
    assert c.post("/predictions/share", json={}).status_code == 404  # ещё не отвечал
    code = c.put("/predictions", json={"answers": GOOD}).json()["code"]
    r = c.post("/predictions/share", json={"lang": "en", "prepared": prepared})
    assert r.status_code == status and (answer is None or r.json() == answer)
    if answer == {"message_id": "msg1"}:
        method, data, _ = tg.calls[-1]
        photo = json.loads(data["result"])
        assert data["user_id"] == 600 and photo["photo_url"].startswith(f"https://origin.tennischallenge.online/predictions/{code}/image?format=photo")
        # Людям показываем только основной домен
        assert "https://tennischallenge.online/predictions" in photo["caption"] and "origin" not in photo["caption"]
        assert photo["reply_markup"]["inline_keyboard"][0][0]["url"] == "https://t.me/tc_bot?startapp=predictions"


def test_removed_question_is_dropped(api):
    """Вопрос убрали, а у игрока открыт старый опрос: остальные ответы сохраняются."""
    c, _ = api
    r = c.put("/predictions", json={"answers": {**GOOD, "old": {"one": "x"}}})
    assert r.status_code == 200 and r.json()["answers"] == GOOD


def test_admin_stats(api, client, admin_headers):
    from database.db import SessionLocal
    from database.models import SeasonPrediction
    c, current = api
    c.put("/predictions", json={"answers": GOOD})
    current["u"] = {"id": 601, "first_name": "Bob", "last_name": "Lee", "username": None}
    c.put("/predictions", json={"answers": {**GOOD, "djokovic": {"one": "2"}, "doping": {"m": "nobody"}}})
    with SessionLocal() as s:  # ответ на вопрос, которого в опросе больше нет
        row = s.query(SeasonPrediction).filter_by(user_id=601).one()
        row.answers = {**row.answers, "old": {"m": "nobody"}}
        s.commit()

    assert client.get("/admin/predictions").status_code == 401
    out = client.get("/admin/predictions", headers=admin_headers).json()
    people = {p["user_id"]: p for p in out["people"]}
    assert people[600]["answered"] == 4 and people[600]["username"] == "ann" and len(people[600]["skipped"]) == 8
    assert people[601]["answered"] == 6 and people[601]["name"] == "Bob Lee" and "Допинг" not in people[601]["skipped"]
    assert "answers" not in people[601]
    counts = {q["key"]: q["answered"] for q in out["questions"]}
    assert len(counts) == 12 and counts["doping"] == 1 and counts["no1"] == len(out["people"])
    assert out["users"] >= 2
