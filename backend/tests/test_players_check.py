"""Сверка справочника с листом Players: лист главнее, сомнительное решает админ."""
from unittest.mock import patch

from database.db import SessionLocal
from database.models import Player, PlayerAlias, ScheduleSheet
from services import players_check

HEAD = ["Name Surname", "Name", "Surname", "N. Surname", "Flag", "Имя Фамилия", "Имя", "Фамилия", "И. Фамилия"]


def _sheet(*rows):
    return [HEAD, *([en, "", "", "", flag, ru, "", "", short] for en, flag, ru, short in rows)]


SHEET = _sheet(
    ("Jan Zielinski", "🇵🇱", "Ян Зелински ", "Я. Зелински"),
    ("Jerome Kym", "🇨🇭", "Джером Ким", "Д. Ким"),
    ("Julian Cash", "🇬🇧", "Джулиан Кэш", "Д.Кэш"),
    ("Juan Carlos Prado Angelo", "🇧🇴", "Хуан Карлос Прадо Анхело", "Х. Прадо Анхело"),
    ("Felipe Meligeni Alves", "🇧🇷", "Фелипе Мелижени Алвес", "Ф. М. Алвес"),
    ("Felipe Meligeni Alves", "🇧🇷", "Фелипе Мелигени Алвес", "Ф. Мелигени Алвес"),
    ("Lisa Zaar", "🇸🇪", "Лиза Заар", "Л. Заар"),
    ("Oleksandra Oliynykova", "🇺🇦", "Александра Олейникова", "А. Олейникова"),
    ("", "", "Бостон Брюинз", ""),
)


def _check(client, headers, method="get", **kw):
    with patch.object(players_check, "sheet_rows", return_value=(players_check.parse_sheet(SHEET), True)):
        r = getattr(client, method)("/admin/players/sheet-check", headers=headers, **kw)
    assert r.status_code == 200, r.text
    return r.json()


def _seed():
    with SessionLocal() as db:
        db.add_all([
            Player(id=1, name_en="Jan Zielinski", name_ru="Ян Зелиньский", country="🇵🇱"),
            Player(id=2, name_en="Jerome Kym", name_ru="🇨🇭 Ж. Ким", country="SUI"),
            Player(id=3, name_en="Julian Cash", name_ru="Д. Кэш", country="GBR"),
            Player(id=4, name_en="Juan Carlos Prado Angelo", name_ru="Х. Прадо Анхело", country="🇻🇪"),
            Player(id=5, name_en="Felipe Meligeni Alves", name_ru="Ф. Алвес", country="BRA"),
            Player(id=6, name_en="L. Zaar", name_ru="Л. Цаар", country="SWE"),
            Player(id=7, name_en="Aliaksandra Oliynykova", name_ru="А. Олийникова", country="UKR"),
            Player(id=8, name_en="Mia Wan", country="AUS"),
            Player(id=9, name_en="Italy", name_ru="Италия", tour="TEAM"),
        ])
        db.commit()


def test_check_and_fix(client, admin_headers):
    _seed()
    got = _check(client, admin_headers)
    assert (got["total"], got["same"], got["live"]) == (8, 1, True)
    fix = {i["id"]: i["options"][0] for i in got["fix"]}
    assert {i: (o["name_ru"], o["country"]) for i, o in fix.items()} == {
        1: ("Ян Зелински", "🇵🇱"), 2: ("🇨🇭 Д. Ким", "SUI"), 4: ("Х. Прадо Анхело", "🇧🇴")}
    doubt = {i["id"]: [o["name_ru"] for o in i["options"]] for i in got["doubt"]}
    assert doubt == {5: ["Ф. М. Алвес", "Ф. Мелигени Алвес"], 6: ["Л. Заар"], 7: ["А. Олейникова"]}
    assert [i["id"] for i in got["absent"]] == [8]

    body = {"items": [{"id": i, "name_ru": o["name_ru"], "country": o["country"]} for i, o in fix.items()]
            + [{"id": 5, "name_ru": "Ф. М. Алвес", "country": "BRA"}, {"id": 8, "name_ru": "Чужое имя", "country": "AUS"}]}
    assert _check(client, admin_headers, "post", json=body) == {"updated": 4, "skipped": 1}
    after = _check(client, admin_headers)
    assert (after["same"], after["fix"]) == (5, [])
    with SessionLocal() as db:
        assert db.get(Player, 8).name_ru is None
        assert {a for (a,) in db.query(PlayerAlias.alias)} == {"ян зелиньский", "ж. ким", "ф. алвес"}


def test_old_spelling_still_translates(client, admin_headers):
    from services.english import name_key, player_names
    _seed()
    _check(client, admin_headers, "post", json={"items": [{"id": 1, "name_ru": "Ян Зелински", "country": "🇵🇱"}]})
    with SessionLocal() as db:
        names = player_names(db)
    assert names[name_key("Ян Зелиньский")] == names[name_key("Ян Зелински")] == "Jan Zielinski"
    assert names[name_key("Синьюй Ван")] == "Xinyu Wang" and names[name_key("С. Ван")] == "X. Wang"


def test_copy_when_sheet_is_unreachable(client, admin_headers):
    with SessionLocal() as db:
        assert db.get(ScheduleSheet, 1) is None
        rows, live = players_check.sheet_rows(db)
        db.add(ScheduleSheet(id=1, spreadsheet_id="x" * 30, tab="t"))
        db.commit()
        with patch("services.schedule_sheet._client", side_effect=RuntimeError):
            assert players_check.sheet_rows(db) == (rows, False)
    by_en = {r["en"]: r for r in rows}
    assert not live and by_en["Jan Zielinski"]["short_ru"] == "Я. Зелински"
    assert by_en["Pedro Martinez"]["short_ru"] == "П. Мартинес"


def test_our_lists_follow_the_sheet():
    """Имена в doubles_names и season_players пишем как на листе."""
    from services.doubles_names import DOUBLES
    from services.player_directory import _letters
    from services.players_sheet import PLAYERS as SHEET_COPY
    from services.season_players import PLAYERS
    sheet: dict[str, set] = {}
    for en, ru, _ in SHEET_COPY:
        sheet.setdefault(_letters(en), set()).add(ru)
    ours = [(en, ru) for en, ru, _ in DOUBLES] + [(p["en"], p["name"]) for side in PLAYERS.values() for p in side]
    # Xinyu Jiang на листе «Синью Янь», это опечатка
    wrong = [(en, ru) for en, ru in ours if ru not in sheet.get(_letters(en), {ru}) and en != "Xinyu Jiang"]
    assert wrong == []
