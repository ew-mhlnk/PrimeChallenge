"""Пост с расписанием по шаблону и сообщения бота о том, что расписание вышло или изменилось."""
from datetime import date, datetime, timedelta, timezone

import pytest

from database.db import SessionLocal
from database.models import Player, ScheduleMatch, ScheduleNotice, Tournament, User
from services import schedule_notify, schedule_post
from services.players_sheet import PLAYERS
from services.prediction_share import ShareError

DAY = date(2027, 1, 4)
UTC = timezone.utc


def add(db, t, key, court, pos, a, b, at=None, **kw):
    """a, b: списки (имя, страна)."""
    side = lambda s: [{"name": n, "country": c, "player_id": None} for n, c in s]  # noqa: E731
    db.add(ScheduleMatch(**{"tournament_id": t.id, "key": key, "day": DAY, "court": court, "court_order": 0 if "Cent" in court else 1,
                            "position": pos, "stage": "R32", "side1": side(a), "side2": side(b),
                            "player1": a[0][0], "player2": b[0][0], "kind": "doubles" if len(a) > 1 else "singles",
                            "expected_at": at, "status": "planned", **kw}))


@pytest.fixture()
def db(client):
    with SessionLocal() as s:
        s.add(User(user_id=1, first_name="A"))
        t = Tournament(name="🇭🇰 Гонконг Ж", type="WTA 250", tag="WTA", draw_size=32)
        s.add(t)
        s.flush()
        add(s, t, "1", "Centre Court", 1, [("Talia Gibson", "AUS")], [("Aleksandra Oliynykova", "UKR")], datetime(2027, 1, 4, 6, tzinfo=UTC))
        add(s, t, "2", "Centre Court", 2, [("Emerson Jones", "AUS")], [("Alexandra Eala", "PHI")],
            datetime(2027, 1, 4, 10, 30, tzinfo=UTC), not_before=True)
        add(s, t, "3", "Court 1", 1, [("Makoto Ninomiya", "JPN"), ("Nobody Known", "CHN")],
            [("Eri Hozumi", "JPN"), ("Andreja Klepac", "SLO")], stage="R16")
        s.commit()
        yield s


def test_post_follows_template(db):
    db.merge(Player(id=900, name_en="Talia Gibson", name_ru="Талия Гибсон", country="AUS", tour="WTA"))
    db.commit()
    post = schedule_post.build_post(db, DAY)
    lines = post["text"].split("\n")
    assert lines[:4] == ["🎾 WTA 250 🇭🇰 Гонконг. 1-й круг.", "🎾 WTA 250 🇭🇰 Гонконг. Пары. 1-й круг.",
                         "🏟 Centre Court:", lines[3]]
    assert lines[3].startswith("9:00 🇦🇺 Талия Гибсон - 🇺🇦 ")
    assert lines[4].startswith("13:30 🇦🇺 ") and lines[4].endswith("(НЕ РАНЕЕ)")
    assert lines[5:8] == ["", "🏟 Корт 1:", "время уточняется 🇯🇵 Макото Ниномия 🇨🇳 Nobody Known - 🇯🇵 Эри Ходзуми 🇸🇮 Андрея Клепач"]
    assert lines[-1] == schedule_post.FOOTER
    assert "Nobody Known" in [m["en"] for m in post["missing"]] and "Eri Hozumi" not in [m["en"] for m in post["missing"]]


def test_only_numbered_courts_in_russian(db):
    names = schedule_post.Names(db)
    assert [names.court(c) for c in ("Court 6", "COURT 14", "Show Court 1", "Stadium 3", "Center Court", "Pat Rafter Arena")] == [
        "Корт 6", "Корт 14", "Show Court 1", "Stadium 3", "Center Court", "Pat Rafter Arena"]
    assert not names.missing


def test_round_number_depends_on_draw():
    assert [schedule_post._round(s, 32) for s in ("R32", "R16", "QF", "F")] == ["1-й круг", "2-й круг", "Четвертьфиналы", "Финал"]
    assert schedule_post._round("R32", 128) == "3-й круг"


def test_united_cup(db):
    t = Tournament(name="🇦🇺 United Cup", type="United Cup")
    db.add(t)
    db.flush()
    add(db, t, "a", "Ken Rosewall Arena", 1, [("Arthur Fils", "FRA")], [("Arthur Fery", "GBR")], datetime(2027, 1, 4, 23, 30, tzinfo=UTC),
        stage="RR", round="Sydney - Group D")
    add(db, t, "b", "Ken Rosewall Arena", 2, [("x", None)], [("y", None)], stage="RR", round="Sydney - Group D",
        side1=[], side2=[], player1="FRA (пара)", player2="GBR (пара)", kind="doubles")
    db.commit()
    text = schedule_post.build_post(db, DAY, t.id)["text"]
    assert text.startswith("🎾 🇦🇺 United Cup. Групповой этап.\n🏟 Ken Rosewall Arena (Сидней):\n2:30 🇫🇷 Артур Фис - 🇬🇧 ")
    assert "время уточняется 🇫🇷 Франция - 🇬🇧 Великобритания (микст)" in text and "Пары" not in text


def test_admin_api(client, admin_headers, db, monkeypatch):
    h = admin_headers
    assert client.get("/admin/schedule/post", params={"day": "2027-01-04"}).status_code == 401
    client.put("/admin/schedule/terms", headers=h, json={"en": "Nobody Known", "ru": " Ин  Чжан "})
    post = client.get("/admin/schedule/post", headers=h, params={"day": "2027-01-04"}).json()
    assert "🇨🇳 Ин Чжан" in post["text"] and "Nobody Known" not in [m["en"] for m in post["missing"]]
    client.put("/admin/schedule/terms", headers=h, json={"en": "Nobody Known", "ru": ""})
    assert "Nobody Known" in client.get("/admin/schedule/post", headers=h, params={"day": "2027-01-04"}).json()["text"]

    # Бот не может написать: не включаем
    def blocked(*a):
        raise ShareError("sendMessage: Forbidden")
    monkeypatch.setattr(schedule_notify, "_call", blocked)
    assert client.put("/admin/schedule/notify", headers=h, json={"on": True}).status_code == 409
    assert client.get("/admin/schedule/notify", headers=h).json() == {"on": False}
    monkeypatch.setattr(schedule_notify, "_call", lambda *a: {})
    client.put("/admin/schedule/notify", headers=h, json={"on": True})
    assert client.get("/admin/schedule/notify", headers=h).json() == {"on": True}


def test_notify(db, monkeypatch):
    sent = []
    monkeypatch.setattr(schedule_notify, "_call", lambda method, data: sent.append(data["text"]))
    now = datetime(2027, 1, 3, 7, 0, tzinfo=UTC)
    assert schedule_notify.run(db, now) == 0 and not sent  # никто не включал

    db.get(User, 1).notify_schedule = True
    db.commit()
    schedule_notify.run(db, now - timedelta(hours=2))  # 8 утра по Москве, завтрашний день ещё рано
    assert not sent
    schedule_notify.run(db, now)
    assert len(sent) == 2 and "Вышло расписание на 4 января" in sent[0] and sent[1].startswith("🎾 WTA 250")
    schedule_notify.run(db, now + timedelta(hours=1))
    assert len(sent) == 2  # ничего не поменялось

    m = db.query(ScheduleMatch).filter_by(key="1").one()
    m.expected_at, m.court = m.expected_at + timedelta(hours=1), "Court 1"
    db.query(ScheduleMatch).filter_by(key="2").delete()
    db.commit()
    schedule_notify.run(db, now + timedelta(minutes=5))
    assert len(sent) == 2  # правки копятся 10 минут
    schedule_notify.run(db, now + timedelta(minutes=15))
    assert len(sent) == 3 and "время 9:00 → 10:00, корт Centre Court → Корт 1" in sent[2] and "Убран: " in sent[2]

    # Перевод имени изменением не считается
    db.add(schedule_post.ScheduleTerm(key="nobody known", ru="Ин Чжан"))
    db.commit()
    schedule_notify.run(db, now + timedelta(hours=2))
    assert len(sent) == 3


def test_silent_after_first_match(db, monkeypatch):
    sent = []
    monkeypatch.setattr(schedule_notify, "_call", lambda method, data: sent.append(data["text"]))
    db.get(User, 1).notify_schedule = True
    db.commit()
    schedule_notify.run(db, datetime(2027, 1, 3, 7, 0, tzinfo=UTC))
    assert len(sent) == 2

    late = db.query(ScheduleMatch).filter_by(key="2").one()
    late.expected_at += timedelta(hours=1)
    db.commit()
    schedule_notify.run(db, datetime(2027, 1, 4, 6, 1, tzinfo=UTC))  # первый матч дня в 9:00 по Москве
    assert len(sent) == 2

    # Другой турнир того же дня ещё не начался, а расписание вышло только сейчас: пост только о нём
    t = Tournament(name="🇺🇸 Даллас", type="ATP 500", tag="ATP")
    db.add(t)
    db.flush()
    add(db, t, "d", "Court 1", 1, [("Ben Shelton", "USA")], [("Taylor Fritz", "USA")], datetime(2027, 1, 4, 20, tzinfo=UTC))
    db.commit()
    schedule_notify.run(db, datetime(2027, 1, 4, 7, 0, tzinfo=UTC))
    assert len(sent) == 4 and "Даллас" in sent[2] and "Гонконг" not in sent[2] + sent[3]
    # Но и о его правках после первого матча дня уже не пишем
    db.query(ScheduleMatch).filter_by(key="d").one().expected_at += timedelta(hours=1)
    db.commit()
    schedule_notify.run(db, datetime(2027, 1, 4, 8, 0, tzinfo=UTC))
    assert len(sent) == 4


def test_failed_message_is_retried(db, monkeypatch):
    db.get(User, 1).notify_schedule = True
    db.commit()

    def down(*a):
        raise ShareError("sendMessage: ConnectionError")
    monkeypatch.setattr(schedule_notify, "_call", down)
    now = datetime(2027, 1, 3, 7, 0, tzinfo=UTC)
    schedule_notify.run(db, now)
    assert db.query(ScheduleNotice).count() == 0
    sent = []
    monkeypatch.setattr(schedule_notify, "_call", lambda method, data: sent.append(data["text"]))
    schedule_notify.run(db, now)
    assert len(sent) == 2


def test_long_post_is_split_between_courts():
    text = "\n\n".join(f"🏟 Корт {i}:\n" + "\n".join("9:00 матч" * 5 for _ in range(20)) for i in range(12))
    parts = schedule_notify.split_text(text)
    assert len(parts) > 1 and all(len(p) <= 4000 and p.startswith("🏟") for p in parts) and "\n\n".join(parts) == text


def test_names_are_always_full(db):
    """Замечание Sergei: в расписании имя всегда полностью, даже если в справочнике только инициал."""
    db.add_all([Player(name_en="J. Teichmann", name_ru="Ж. Тайхманн", tour="WTA"), Player(name_en="J. Newcomer", name_ru="Ж. Новенькая", tour="WTA"),
                Player(name_en="Aliaksandra Oliynykova", name_ru="Александра Олийникова", tour="WTA")])
    db.commit()
    names = schedule_post.Names(db)
    assert names.player({"name": "Jil Teichmann", "country": "SUI"}, "WTA") == "🇨🇭 Жиль Тайхманн"
    oliynykova = db.query(Player).filter_by(name_en="Aliaksandra Oliynykova").one().id
    assert names.player({"name": "Aliaksandra Oliynykova", "country": "UKR", "player_id": oliynykova}, "WTA") == "🇺🇦 Александра Олейникова"
    assert names.player({"name": "Irina-Camelia Begu-Crivoi", "country": "ROU"}, "WTA") == "🇷🇴 Ирина-Камелия Бегу"
    assert names.player({"name": "Tahlia Kokkinis", "country": "AUS"}, "WTA") == "🇦🇺 Талия Коккинис"
    assert not names.missing
    # Есть на листе Players: его написание главнее всех наших списков
    from services.doubles_names import DOUBLES
    from services.season_players import PLAYERS as RANKED
    assert names.player({"name": "Jan Zielinski", "country": "POL"}) == "🇵🇱 Ян Зелински"
    ours = [(en, c) for en, _, c in DOUBLES] + [(r["en"], r["country"]) for side in RANKED.values() for r in side]
    for en, ru, country in PLAYERS:
        if (en, country) in ours:
            assert names.player({"name": en, "country": country}) == f"{schedule_post.flag(country)} {ru}"
    # На листе нет: имя раскрываем сами и просим проверить. Раскрыть нечем: лучше латиница, чем инициал
    newcomer = db.query(Player).filter_by(name_en="J. Newcomer").one().id
    assert names.player({"name": "Jil Newcomer", "country": "SUI", "player_id": newcomer}, "WTA") == "🇨🇭 Жиль Новенькая"
    assert names.missing["jil newcomer"]["ru"] == "Жиль Новенькая"
    assert names.player({"name": "Xqz Newcomer", "country": "SUI", "player_id": newcomer}, "WTA") == "🇨🇭 Xqz Newcomer"


def test_united_cup_known_by_name(db):
    """В категории осталось «ATP»: шапка, город и микст всё равно правильные."""
    t = Tournament(name="United Cup", type="ATP", tag="ATP")
    db.add(t)
    db.flush()
    add(db, t, "a", "RAC Arena", 1, [("Donna Vekic", "CRO"), ("Mate Pavic", "CRO")], [("Zhibek Kulambayeva", "KAZ"), ("Dmitry Popko", "KAZ")],
        datetime(2027, 1, 4, 5, tzinfo=UTC), stage="RR", round="RR")
    db.commit()
    assert schedule_post.build_post(db, DAY, t.id)["text"].startswith(
        "🎾 🇦🇺 United Cup. Групповой этап.\n🏟 RAC Arena (Перт):\n"
        "8:00 🇭🇷 Донна Векич 🇭🇷 Мате Павич - 🇰🇿 Жибек Куламбаева 🇰🇿 Дмитрий Попко (микст)")


def test_qualifying_is_left_out(db, monkeypatch):
    sent = []
    monkeypatch.setattr(schedule_notify, "_call", lambda method, data: sent.append(data["text"]))
    db.get(User, 1).notify_schedule = True
    db.commit()
    now = datetime(2027, 1, 3, 7, 0, tzinfo=UTC)
    schedule_notify.run(db, now)
    assert len(sent) == 2
    # Одна пара оказалась квалификацией: из поста ушла, но «Убран» бот не пишет
    db.query(ScheduleMatch).filter_by(key="3").one().stage = "Q"
    db.commit()
    schedule_notify.run(db, now + timedelta(hours=1))
    assert len(sent) == 2 and "Пары" not in schedule_post.build_post(db, DAY)["text"]
    # Весь день из квалификации: ни поста, ни сообщения
    db.query(ScheduleMatch).update({"stage": "Q"})
    db.query(ScheduleNotice).delete()
    db.commit()
    schedule_notify.run(db, now + timedelta(hours=2))
    assert len(sent) == 2 and schedule_post.build_post(db, DAY)["text"] == ""
