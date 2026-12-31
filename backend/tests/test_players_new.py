"""Игроки из расписания, которых нет в справочнике."""
from datetime import date, timedelta

import pytest

from database.db import SessionLocal
from database.models import Player, PlayerAlias, ScheduleMatch, ScheduleTerm, Tournament

PATH = "/admin/players/from-schedule"


@pytest.fixture()
def seeded(client):
    with SessionLocal() as db:
        t = Tournament(name="🇦🇺 Брисбен Ж", type="WTA 500", tag="WTA")
        small = Tournament(name="Канберра 125", type="WTA 125", tag="WTA")
        db.add_all([t, small, Player(id=901, name_en="Oleksandra Oliynykova", name_ru="А. Олейникова", country="UKR"),
                    Player(id=902, name_en="M. Wan", tour="WTA"),
                    Player(id=903, name_en="Aryna Sabalenka", name_ru="А. Соболенко", country="BLR"),
                    Player(id=904, name_en="Zheng Qinwen", name_ru="Ч. Циньвэнь", country="CHN")])
        db.flush()

        def add(key, a, b, tour=t, **kw):
            side = lambda x: [{"name": x[0], "country": x[1], "player_id": None}]  # noqa: E731
            db.add(ScheduleMatch(tournament_id=tour.id, key=key, day=date.today() - timedelta(days=kw.pop("ago", 0)), court="Court 1",
                                 court_order=1, position=1, player1=a[0], player2=b[0], kind="singles", side1=side(a), side2=side(b),
                                 status="planned", **{"stage": "R32", **kw}))
        add("1", ("Aliaksandra Oliynykova", "UKR"), ("Tahlia Kokkinis (7)", "AUS"))
        add("2", ("Mia Wan", "AUS"), ("Aryna Sabalenka", "BLR"))
        add("3", ("Jil Teichmann", "SUI"), ("Nobody Known", "FRA"))
        add("4", ("Qinwen Zheng", "CHN"), ("TBD", None))
        add("5", ("Quali Player", "FRA"), ("Other Quali", "FRA"), stage="Q")
        add("6", ("Small Player", "FRA"), ("Other Small", "FRA"), tour=small)
        add("7", ("Old Player", "FRA"), ("Other Old", "FRA"), ago=30)
        db.commit()
    return client


def _items(client, h):
    r = client.get(PATH, headers=h)
    assert r.status_code == 200, r.text
    return {i["name"]: i for i in r.json()}


def test_who_is_offered(seeded, admin_headers):
    got = _items(seeded, admin_headers)
    assert set(got) == {"Aliaksandra Oliynykova", "Tahlia Kokkinis", "Mia Wan", "Jil Teichmann", "Nobody Known", "Qinwen Zheng"}
    assert [p["id"] for p in got["Aliaksandra Oliynykova"]["similar"]] == [901]
    assert [p["id"] for p in got["Qinwen Zheng"]["similar"]] == [904]
    jil = got["Jil Teichmann"]
    assert (jil["ru"], jil["source"], jil["country"], jil["tour"], jil["similar"]) == ("Жиль Тайхманн", "sheet", "🇨🇭", "WTA", [])
    assert (got["Tahlia Kokkinis"]["ru"], got["Tahlia Kokkinis"]["source"]) == ("Талия Коккинис", "guess")
    assert (got["Nobody Known"]["ru"], got["Nobody Known"]["source"]) == ("", None)
    assert got["Mia Wan"]["player"]["id"] == 902 and got["Nobody Known"]["player"] is None


def test_add_fill_and_link(seeded, admin_headers):
    h = admin_headers
    post = lambda path="", **body: seeded.post(PATH + path, json=body, headers=h)  # noqa: E731
    assert post(name="Nobody Known", ru="Nobody").status_code == 400
    assert post(name="Aryna Sabalenka", ru="Арина Соболенко").status_code == 409
    assert post(name="Nobody Known", ru="Ноно Ноун", tour="WTA").json()["name_ru"] == "Н. Ноун"
    assert post(name="Jil Teichmann", ru="Жиль Тайхманн", tour="WTA").json()["name_ru"] == "Ж. Тайхманн"
    filled = post(name="Mia Wan", ru="Мия Ван", tour="WTA").json()
    assert (filled["id"], filled["name_ru"], filled["country"]) == (902, "М. Ван", "🇦🇺")
    assert post("/link", name="Aliaksandra Oliynykova", player_id=903).status_code == 409
    assert post("/link", name="Aliaksandra Oliynykova", player_id=901).json()["id"] == 901
    assert set(_items(seeded, h)) == {"Tahlia Kokkinis", "Qinwen Zheng"}
    with SessionLocal() as db:
        assert {t.ru for t in db.query(ScheduleTerm)} == {"Ноно Ноун", "Мия Ван"}
        assert db.query(PlayerAlias).filter_by(alias="aliaksandra oliynykova").one().player_id == 901
        m = db.query(ScheduleMatch).filter_by(key="2").one()
        assert m.side1[0]["player_id"] == 902
