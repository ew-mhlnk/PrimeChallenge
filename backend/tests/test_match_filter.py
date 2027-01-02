"""Общее правило: без Кубка Дэвиса, 125 и квалификации. Дейли, посты и бот спрашивают одно и то же."""
from datetime import date, datetime

import pytest

from database.db import SessionLocal
from database.models import BracketMatch, DailyMatch, DailyPick, Player, ScheduleMatch, Tournament, User
from services.daily_feed import apply_feed
from services.match_filter import SKIPPED, unwanted_name, wanted_schedule
from services.tennis_service import normalize_match


@pytest.mark.parametrize("name,bad", [
    ("Davis Cup - World Group", True), ("Кубок Дэвиса. Квалификация", True), ("Billie Jean King Cup", True),
    ("WTA 125 Canberra", True), ("WTA125", True), ("WTA 125K", True), ("Challenger Men Singles", True), ("ITF W35", True),
    ("ATP United Cup", False), ("ATP Laver Cup", False), ("WTA 1000", False), ("ATP-250", False), ("WTA 500", False),
    ("🇦🇺 Australian Open М", False), (None, False)])
def test_names(name, bad):
    assert unwanted_name(name) is bad


def raw(key, a, b, day, tour="Wta", city="Brisbane", time="03:00"):
    """Так API присылает квалификацию: без раунда и без пометки."""
    return normalize_match({"event_key": key, "event_date": day, "event_time": time, "event_first_player": a,
                            "event_second_player": b, "first_player_key": abs(hash(a)) % 10**6, "second_player_key": abs(hash(b)) % 10**6,
                            "event_status": "1", "event_type_type": f"{tour} Singles", "tournament_name": city,
                            "tournament_round": None, "event_qualification": None})


@pytest.fixture()
def db(client):
    with SessionLocal() as s:
        s.add_all([Tournament(name="🇦🇺 Брисбен", type="WTA 500", tag="WTA", start_date=date(2027, 1, 3), end_date=date(2027, 1, 10)),
                   Tournament(name="🇦🇺 Брисбен", type="ATP-250", tag="ATP", start_date=date(2027, 1, 4), end_date=date(2027, 1, 10)),
                   Tournament(name="United Cup", type="ATP", tag="ATP", start_date=date(2027, 1, 1), end_date=date(2027, 1, 11)),
                   Tournament(name="🇦🇺 Australian Open Ж", type="Grand Slam", tag="ТБШ", start_date=date(2027, 1, 16), end_date=date(2027, 1, 31)),
                   User(user_id=5, username="u5")])
        s.commit()
        yield s


def shown(db):
    db.expire_all()
    return {m.id for m in db.query(DailyMatch).filter(DailyMatch.hidden.is_(False))}


def test_qualifying_before_start_is_hidden(db):
    feed = [raw("q", "J. Teichmann", "K. Kawa", "2027-01-01"), raw("main", "J. Teichmann", "D. Vekic", "2027-01-03"),
            raw("uc", "D. Vekic", "Y. Putintseva", "2027-01-01", city="WTA United Cup"),
            raw("ao", "A. Blinkova", "K. Kawa", "2027-01-12", city="Australian Open"),
            raw("atp", "A. Popyrin", "T. Kokkinakis", "2027-01-03", tour="Atp"),
            raw("other", "A. One", "B. Two", "2027-01-01", city="Nowhere")]
    days = {"2027-01-01", "2027-01-03", "2027-01-12"}
    res = apply_feed(db, feed, days)
    db.commit()
    assert shown(db) == {"main", "uc", "other"} and res["hidden"] == 3
    res = apply_feed(db, feed, days)  # повторная загрузка ничего не возвращает
    db.commit()
    assert shown(db) == {"main", "uc", "other"} and res["hidden"] == 0


def test_calendar_finds_tournament_by_api_name(db):
    from services.match_filter import _Calendar
    may, july = date(2027, 5, 23), date(2027, 7, 19)
    db.add_all([Tournament(name="🇫🇷 Roland Garros М", type="Grand Slam", tag="ТБШ", start_date=may),
                Tournament(name="🇫🇷 Roland Garros", type="Grand Slam", tag="ТБШ", start_date=may),
                Tournament(name="🇨🇿 Прага", type="WTA 250", tag="WTA", start_date=july),
                Tournament(name="🇳🇱 Хертогенбос", type="ATP 250", tag="ATP", start_date=date(2027, 6, 7))])
    db.flush()
    find = lambda name, day: getattr(_Calendar(db, day, day).find(name, day), "name", None)  # noqa: E731
    assert find("ATP French Open", date(2027, 5, 18)) == "🇫🇷 Roland Garros М"
    assert find("WTA French Open", date(2027, 5, 18)) == "🇫🇷 Roland Garros"
    assert find("WTA Livesport Prague Open", july) == "🇨🇿 Прага"
    assert find("ATP Hertogenbosch", date(2027, 6, 6)) == "🇳🇱 Хертогенбос"
    assert find("WTA Prague", date(2027, 3, 1)) is None


def test_match_with_picks_stays_and_is_reported(db):
    db.add(DailyMatch(id="q", tournament="WTA Brisbane", status="PLANNED", start_time=datetime(2027, 1, 1, 3), player1="x", player2="y",
                      source="api"))
    db.flush()
    db.add(DailyPick(user_id=5, match_id="q", predicted_winner=1))
    db.commit()
    res = apply_feed(db, [raw("q", "J. Teichmann", "K. Kawa", "2027-01-01")], {"2027-01-01"})
    db.commit()
    assert shown(db) == {"q"} and [(k["id"], k["picks"]) for k in res["unwanted_with_picks"]] == [("q", 1)]


def test_official_stage_beats_calendar_and_admin_choice_stays(db):
    t = db.query(Tournament).filter_by(tag="WTA").first()

    def site(key, a, b, day, stage):
        db.add(ScheduleMatch(tournament_id=t.id, key=key, day=day, court="Pat Rafter Arena", court_order=0, position=1, stage=stage,
                             player1=a, player2=b, side1=[{"name": a, "country": None, "player_id": None}],
                             side2=[{"name": b, "country": None, "player_id": None}], kind="singles", status="planned"))
    early = raw("early", "Jil Teichmann", "Katarzyna Kawa", "2027-01-02")
    late = raw("late", "Mia Wan", "Elizara Yaneva", "2027-01-03")
    apply_feed(db, [early, late], {"2027-01-02", "2027-01-03"})
    db.commit()
    assert shown(db) == {"late"} and db.get(DailyMatch, "early").source == SKIPPED
    site("1", "Jil Teichmann", "Katarzyna Kawa", date(2027, 1, 2), "R32")  # вышло расписание
    site("2", "Mia Wan", "Elizara Yaneva", date(2027, 1, 3), "Q")
    apply_feed(db, [early, late], {"2027-01-02", "2027-01-03"})
    db.commit()
    assert shown(db) == {"early"} and db.get(DailyMatch, "early").source == "api"

    db.get(DailyMatch, "early").hidden = True  # скрыл админ в боте: правило не возвращает
    db.commit()
    apply_feed(db, [early], {"2027-01-02"})
    db.commit()
    assert shown(db) == set()

    kept = wanted_schedule(db, [(s, t) for s in db.query(ScheduleMatch).order_by(ScheduleMatch.key)])
    assert [s.key for s, _ in kept] == ["1"]


def test_main_draw_decides_when_file_has_no_stage(db):
    t = db.query(Tournament).filter_by(tag="ATP", type="ATP-250").one()
    t.draw_size = 16
    people = [Player(name_en=f"Player {chr(65 + i)}") for i in range(18)]
    db.add_all(people)
    db.flush()
    for i in range(8):
        db.add(BracketMatch(tournament_id=t.id, round_no=1, position=i + 1, player1_id=people[2 * i].id, player2_id=people[2 * i + 1].id))
    db.flush()
    rows = []
    for key, a, b, day in (("sunday", 0, 1, date(2027, 1, 3)), ("quali", 16, 17, date(2027, 1, 4)), ("dup", 16, 17, date(2027, 1, 8))):
        side = lambda i: [{"name": people[i].name_en, "country": None, "player_id": people[i].id}]  # noqa: E731
        rows.append((ScheduleMatch(key=key, day=day, kind="singles", side1=side(a), side2=side(b), stage=None), t))
    assert [s.key for s, _ in wanted_schedule(db, rows)] == ["sunday", "dup"]


def test_pairs_start_a_day_before_the_calendar(db):
    """Брисбен ATP: по календарю с 4 января, а первые пары основной сетки играют 3-го. Круг в файле ATP не подписан."""
    t = db.query(Tournament).filter_by(tag="ATP", type="ATP-250").one()
    rows = [(ScheduleMatch(key=key, day=date(2027, 1, 3), kind=kind, side1=[], side2=[], stage=stage), t)
            for key, kind, stage in (("pair", "doubles", None), ("quali pair", "doubles", "Q"), ("single", "singles", None))]
    assert [s.key for s, _ in wanted_schedule(db, rows)] == ["pair"]


def test_unwanted_tournament_from_schedule(db):
    t = Tournament(name="🇦🇺 Канберра", type="WTA 125", tag="WTA", start_date=date(2027, 1, 4))
    assert wanted_schedule(db, [(ScheduleMatch(key="1", day=date(2027, 1, 5), kind="singles", side1=[], side2=[], stage="R32"), t)]) == []
