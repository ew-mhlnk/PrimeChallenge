"""Расписание с сайтов туров: разбор страниц, сохранение с отметкой о переносах, сверка сетки."""
from datetime import date, datetime, timedelta, timezone

import pytest

from services import site_schedule as ss


def uc_match(p1, p2, utc, shown):
    def side(cls, p):
        link = f'<a href="/en/players/x/{p[1]}"><span>{p[0]}</span></a>' if p else ""
        return f'<div class="{cls}"><div class="countries"><img src="/flags/fra.svg"></div><div class="names">{link}</div></div>'
    return (f'<div class="match-item"><div class="match-info"><div class="round">RR</div>'
            f'<div class="match-time" data-utc="{utc}" data-displaytime="{shown}">{shown}</div></div>'
            f'{side("match-player", p1)}{side("match-opponent", p2)}</div>')


def uc_page(day="2027-01-02", n=2, court="Ken Rosewall Arena", first_utc="2027-01-01 23:30:00",
            first="Starts at 10:30 am"):
    options = "".join(f'<option value="{i}" {"selected" if i == n else ""}>Day {i}</option>' for i in (3, 2, 1))
    return f'''<div class="atp_uc-scheduled" data-matchdate="{day}"><select id="dailyScheduleDropdown">
      <option value="">Day</option>{options}</select>
      <div class="match-group"><div class="match-group-players"><div class="player"><div class="name">FRA</div></div>
      <div class="status">0 - 0 <span>Sydney - Group D</span></div><div class="opponent"><div class="name">GBR</div></div></div>
      <div class="schedule"><div class="location">{court}</div>
      {uc_match(("Diane Parry", "327077"), ("Emma Raducanu", "328366"), first_utc, first)}
      {uc_match(("Arthur Fils", "f0f1"), ("Arthur Fery", "f0dm"), "", "Followed By")}
      {uc_match(None, None, "", "Followed By / Doubles Match - FRA vs GBR")}</div></div></div>'''


def wta_match(mid, a, b):
    def side(s, name):
        return f'<div class="js-team-{s}-players"><span class="match-table__player-fullname">{name}</span></div>'
    return (f'<div class="tennis-match" data-status="U" data-match-id="{mid}"><div class="js-match-round">Round of 32</div>'
            f'{side("a", a)}{side("b", b)}</div>')


WTA_PAGE = f'''<section class="tournament-oop" data-utcOffset="+1000"><section class="js-oop-day" data-date="2027-01-04"><!--
  <div class="tournament-oop__court"><header class="court-header"><h3 class="court-header__name">Pat Rafter Arena</h3>
  <span class="js-start-time" data-start-time="11:00 AM"></span></header>
  {wta_match("LS031", "A. Sabalenka", "C. Bucsa")}{wta_match("LS030", "E. Rybakina", "S. Zhang")}
  {wta_match("LD004", "Hsieh", "Hon")}</div> --></section></section>'''


def draw_page(first):
    def match(i, a, b):
        def side(s, slug):
            if slug == "BYE":
                return f'<div class="js-team-{s}-players"><div class="match-table__player-name--bye"><span>BYE</span></div></div>'
            link = f'<a href="/players/1/{slug}"><span class="match-table__player-fullname">X</span></a>' if slug else ""
            return f'<div class="js-team-{s}-players">{link}</div>'
        return f'<div class="tennis-match js-match-0800-2027-LS00{i}">{side("a", a)}{side("b", b)}</div>'
    rounds = [first, [(None, None)] * 2, [(None, None)]]
    return '<div class="tournament-draw__tab">' + "".join(
        '<div class="js-round-container">' + "".join(match(i, *m) for i, m in enumerate(r)) + "</div>" for r in rounds) + "</div>"


class Page:
    def __init__(self, text="", data=None):
        self.text, self.data = text, data

    def json(self):
        return self.data


def test_sources():
    assert ss.schedule_source("https://www.unitedcup.com/en/scores/schedule?day=2") == "unitedcup"
    assert ss.wta_parts("https://www.wtatennis.com/tournaments/800/brisbane/2027/order-of-play") == ("800", "brisbane", "2027")
    for url in (None, "", "https://www.atptour.com/en/scores/current/perth-sydney/9900/country-schedule",
                "https://unitedcup.com.evil.io/", "https://evil.io/?www.wtatennis.com/tournaments/1/a/2027"):
        assert ss.schedule_source(url) is None


def test_united_cup_day():
    day, current, numbers, items = ss.parse_united_cup(uc_page())
    assert (day, current, numbers) == (date(2027, 1, 2), 2, [1, 2, 3])
    first, second, pair = items
    assert (first.player1, first.player2, first.court, first.position) == ("Diane Parry", "Emma Raducanu", "Ken Rosewall Arena", 1)
    assert first.starts_at == datetime(2027, 1, 1, 23, 30, tzinfo=timezone.utc) and first.time_text == "Starts at 10:30 am"
    assert second.starts_at is None and second.time_text == "Followed By"
    assert (pair.player1, pair.kind, pair.time_text) == ("FRA (пара)", "doubles", "Followed By")
    with pytest.raises(ss.SiteError):
        ss.parse_united_cup("<html></html>")


def test_near_days_only(monkeypatch):
    asked = []

    def fake(url, params=None):
        n = (params or {}).get("day", 1)
        asked.append(n)
        return Page(uc_page(day=f"2027-01-0{n}", n=n))
    monkeypatch.setattr(ss, "_get", fake)
    monkeypatch.setattr(ss, "PAUSE", 0)
    ss.fetch_united_cup(True, date(2027, 1, 1))
    assert asked == [1, 2]
    asked.clear()
    ss.fetch_united_cup(False, date(2027, 1, 1))
    assert asked == [1, 2, 3]


def test_wta_day():
    items, days = ss.parse_wta_schedule(WTA_PAGE, [
        {"MatchID": "LS030", "MatchState": "U", "NotBeforeText": "Not Before", "NotBeforeISOTime": "2027-01-04T13:00:00+10:00"},
        {"MatchID": "LD004", "MatchState": "P"}])
    assert days == {date(2027, 1, 4)}
    assert [(i.key, i.court, i.position, i.status, i.kind) for i in items] == [
        ("LS031", "Pat Rafter Arena", 1, "planned", "singles"), ("LS030", "Pat Rafter Arena", 2, "planned", "singles"),
        ("LD004", "Pat Rafter Arena", 3, "live", "doubles")]
    assert items[0].starts_at.astimezone(timezone.utc) == datetime(2027, 1, 4, 1, 0, tzinfo=timezone.utc)
    assert items[1].starts_at.astimezone(timezone.utc) == datetime(2027, 1, 4, 3, 0, tzinfo=timezone.utc)
    assert ss.parse_wta_schedule("<main></main>", []) == ([], set())  # расписание ещё не вышло


def test_same_name():
    assert ss.same_name("Aryna Sabalenka", "A. Sabalenka")
    assert ss.same_name("Qinwen Zheng", "Zheng Qinwen")
    assert ss.same_name("Karolina Muchova", "Karolína Muchová")
    assert not ss.same_name("Mirra Andreeva", "Erika Andreeva")


def test_schedule_tab(client, admin_headers, monkeypatch):
    h = admin_headers
    pages = {"now": uc_page()}
    monkeypatch.setattr(ss, "PAUSE", 0)
    monkeypatch.setattr(ss, "_get", lambda url, params=None: Page(pages["now"]))
    t = client.post("/admin/tournaments", headers=h, json={"name": "United Cup"}).json()
    url = f"/admin/tournaments/{t['id']}"
    assert client.patch(url, headers=h, json={"schedule_url": "unitedcup.com"}).status_code == 400
    client.patch(url, headers=h, json={"schedule_url": "https://www.unitedcup.com/en/scores/schedule"})
    assert client.post(f"{url}/site-check", headers=h).json()["schedule_error"] is None

    data = client.get("/admin/schedule", headers=h).json()
    assert [m["player1"] for m in data["matches"]] == ["Diane Parry", "Arthur Fils", "FRA (пара)"]
    assert not any(m["changes"] for m in data["matches"])

    # Перенесли на другую арену и позже: матч тот же, старое видно
    pages["now"] = uc_page(court="RAC Arena", first_utc="2027-01-02 02:00:00", first="Not Before 1:00 pm")
    client.post(f"{url}/site-check", headers=h)
    first = client.get("/admin/schedule", headers=h).json()["matches"][0]
    assert first["court"] == "RAC Arena" and first["changes"]["court"] == "Ken Rosewall Arena"
    assert first["changes"]["time_text"] == "Starts at 10:30 am" and first["changes"]["starts_at"].startswith("2027-01-01T23:30")

    # Сайт отказал: ошибка видна, прежнее расписание на месте
    def refused(*a, **k):
        raise ss.SiteError("Сайт закрыл доступ серверу (код 403)")
    monkeypatch.setattr(ss, "_get", refused)
    assert "403" in client.post(f"{url}/site-check", headers=h).json()["schedule_error"]
    assert len(client.get("/admin/schedule", headers=h).json()["matches"]) == 3

    # Другая ссылка: старое расписание к ней не относится; ATP остаётся просто ссылкой
    client.patch(url, headers=h, json={"schedule_url": "https://www.atptour.com/en/scores/current/x/1/daily-schedule"})
    assert client.get("/admin/schedule", headers=h).json()["matches"] == []
    assert client.post(f"{url}/site-check", headers=h).status_code == 400
    assert client.delete(url, headers=h).status_code == 200


def test_draw_compare_changes_nothing(client, admin_headers, monkeypatch):
    h = admin_headers
    t = client.post("/admin/tournaments", headers=h, json={
        "name": "Brisbane", "draw_size": 8, "draw_url": "https://www.wtatennis.com/tournaments/800/brisbane/2027/draws"}).json()
    url = f"/admin/tournaments/{t['id']}"
    ids = {n: client.post("/admin/players", headers=h, json={"name_en": n}).json()["id"]
           for n in ("Aryna Sabalenka", "Marta Kostyuk", "Madison Keys")}
    draw = client.get(f"{url}/draw", headers=h).json()
    m1, m2 = draw["rounds"][0]["matches"][:2]
    client.patch(f"/admin/matches/{m1['id']}", headers=h, json={"player1_id": ids["Aryna Sabalenka"], "player2_id": None})
    client.patch(f"/admin/matches/{m2['id']}", headers=h, json={"player1_id": ids["Marta Kostyuk"], "player2_id": ids["Madison Keys"]})
    before = client.get(f"{url}/draw", headers=h).json()["rounds"]

    first = [("aryna-sabalenka", "BYE"), ("marta-kostyuk", "coco-gauff"), (None, None), ("jessica-pegula", None)]
    monkeypatch.setattr(ss, "_get", lambda *a, **k: Page(draw_page(first)))
    out = client.post(f"{url}/site-check", headers=h).json()
    assert out["draw_error"] is None
    assert [(d["round"], d["position"], d["side"], d["site"], d["ours"]) for d in out["draw_diff"]] == [
        ("QF", 2, 2, "Coco Gauff", "Madison Keys"), ("QF", 4, 1, "Jessica Pegula", None)]
    assert client.get(f"{url}/draw", headers=h).json()["rounds"] == before


def test_job_skips_finished_and_backs_off(client, admin_headers, monkeypatch):
    h = admin_headers
    today = datetime.now(timezone.utc).date()
    asked = []
    monkeypatch.setattr(ss, "check_schedule", lambda db, t, force=False: asked.append(t.name))

    def add(name, start):
        client.post("/admin/tournaments", headers=h, json={
            "name": name, "schedule_url": "https://www.unitedcup.com/", "start_date": str(start), "end_date": str(start + timedelta(days=7))})
    add("идёт", today)
    add("прошёл", today - timedelta(days=30))
    add("нескоро", today + timedelta(days=30))
    ss.run_site_schedule()
    assert asked == ["идёт"]

    from database.db import SessionLocal
    from database.models import Tournament
    with SessionLocal() as db:
        t = db.query(Tournament).filter_by(name="идёт").one()
        t.schedule_checked_at, t.schedule_error = datetime.now(timezone.utc) - timedelta(minutes=5), "403"
        db.commit()
    ss.run_site_schedule()
    assert asked == ["идёт"]


def test_stages():
    assert [ss.stage_of(x) for x in ("RR", "Round of 32", "Quarterfinals", "Semi-Final", "Final", "Sydney - Group D", "R16",
                                     "Finals Week", "", None)] == ["RR", "R32", "QF", "SF", "F", "RR", "R16", None, None, None]


def test_players_and_daily_place(client, admin_headers, monkeypatch):
    """Полное имя с сайта находит игрока, которого API завёл как 'A. Fils', а матч Дейли получает корт и группу."""
    from database.db import SessionLocal
    from database.models import DailyMatch, Player, ScheduleMatch, Tournament
    from services.daily_place import places

    day, _, _, items = ss.parse_united_cup(uc_page(first="Not Before 1:00 pm", first_utc="2027-01-02 02:00:00"))
    assert [i.not_before for i in items] == [True, False, False] and items[0].stage == "RR"
    assert items[0].side1 == [{"name": "Diane Parry", "country": "FRA"}] and items[2].side1 == []
    with SessionLocal() as db:
        db.query(ScheduleMatch).delete()
        t = Tournament(id=1, name="United Cup")
        people = [Player(name_en=n) for n in ("Diane Parry", "E. Raducanu", "A. Fils", "Adam Fery")]
        db.add_all([t, *people])
        db.flush()
        parry, raducanu, fils, _ = people
        assert ss.find_player_id(db, "Arthur Fery") is None  # инициалы те же, человек другой
        ss.save_schedule(db, t, items, {day})
        db.flush()
        saved = {m.position: m for m in db.query(ScheduleMatch)}
        assert saved[1].side2[0]["player_id"] == raducanu.id
        assert saved[2].side1[0]["player_id"] == fils.id and saved[2].side2[0]["player_id"] is None

        # Стороны в Дейли в другом порядке; через неделю та же пара уже другой матч
        near = DailyMatch(id="a", start_time=datetime(2027, 1, 2, 5, 0), player1_id=raducanu.id, player2_id=parry.id)
        far = DailyMatch(id="b", start_time=datetime(2027, 1, 9, 5, 0), player1_id=parry.id, player2_id=raducanu.id)
        assert places(db, [near, far]) == {
            "a": {"court": "Ken Rosewall Arena", "stage": "RR", "group": "D", "time": "05:00", "not_before": True}}
        db.rollback()


def test_daily_place_when_names_differ(client):
    """API пишет Alexander, сайт Aleksandr; игрок заведён дважды; матч вписан руками; чужая пара не подходит."""
    from database.db import SessionLocal
    from database.models import DailyMatch, Player, ScheduleMatch, Tournament
    from services.daily_place import places

    def item(n, a, b):
        return ss.Item(key=str(n), day=date(2027, 1, 1), court=f"C{n}", court_order=0, position=n, round=None, player1=a,
                       player2=b, kind="singles", starts_at=None, status="planned", side1=[{"name": a, "country": None}],
                       side2=[{"name": b, "country": None}])
    with SessionLocal() as db:
        db.query(ScheduleMatch).delete()
        t = Tournament(id=1, name="United Cup")
        people = [Player(name_en=n, name_ru=r) for n, r in (
            ("Dino Prizmic", "Д. Призмич"), ("Alexander Shevchenko", "А. Шевченко"), ("D. Prizmic", None),
            ("X. Wang", "С. Ван"), ("Iga Swiatek", "И. Швёнтек"), ("Karolina Pliskova", "К. Плишкова"))]
        db.add_all([t, *people])
        db.flush()
        prizmic, shevchenko, double, wang, swiatek, pliskova = people
        ss.save_schedule(db, t, [item(1, "Dino Prizmic", "Aleksandr Shevchenko"), item(2, "Wang Xinyu", "Iga Swiatek"),
                                 item(3, "Marie Bouzkova", "Kristyna Pliskova")], {date(2027, 1, 1)})
        db.flush()
        assert db.query(ScheduleMatch).filter_by(key="1").one().side2[0]["player_id"] is None  # так матч и терялся

        def daily(n, a, b, **text):
            return DailyMatch(id=n, start_time=datetime(2027, 1, 1, 5, 0), player1_id=a and a.id, player2_id=b and b.id, **text)
        got = places(db, [daily("spelling", prizmic, shevchenko), daily("double", shevchenko, double),
                          daily("manual", None, None, player1="🇭🇷 Д. Призмич", player2="🇰🇿 А. Шевченко"),
                          daily("chinese", wang, swiatek), daily("other", swiatek, shevchenko),
                          daily("one", pliskova, prizmic)])
        assert {k: v["court"] for k, v in got.items()} == {"spelling": "C1", "double": "C1", "manual": "C1", "chinese": "C2"}
        db.rollback()


def test_expected_time_goes_down_the_court(client):
    """Время указано — берём его, «следом» — плюс 1,5 часа, новый корт считается заново."""
    from database.db import SessionLocal
    from database.models import ScheduleMatch, Tournament

    at = lambda h, m=0: datetime(2027, 1, 2, h, m, tzinfo=timezone.utc)  # noqa: E731

    def item(court, n, starts=None, status="planned"):
        return ss.Item(key=f"{court}{n}", day=date(2027, 1, 2), court=court, court_order=0, position=n, round=None,
                       player1="A", player2="B", kind="singles", starts_at=starts, status=status)

    def times(db):
        return {m.key: m.expected_at for m in db.query(ScheduleMatch)}
    with SessionLocal() as db:
        t = Tournament(id=1, name="T")
        db.add(t)
        db.flush()
        rows = [item("X", 1, at(9)), item("X", 2), item("X", 3), item("X", 4, at(14)), item("X", 5), item("Y", 1), item("Y", 2)]
        ss.save_schedule(db, t, rows, {date(2027, 1, 2)})
        assert times(db) == {"X1": at(9), "X2": at(10, 30), "X3": at(12), "X4": at(14), "X5": at(15, 30), "Y1": None, "Y2": None}
        # Первый начался, второму поставили точное время: у начавшегося всё как было, третий сдвинулся
        rows[0], rows[1] = item("X", 1, status="live"), item("X", 2, at(11))
        ss.save_schedule(db, t, rows, {date(2027, 1, 2)})
        assert times(db)["X1"] == at(9) and times(db)["X3"] == at(12, 30) and times(db)["X4"] == at(14)
        db.rollback()
