"""Сетка из официального PDF: разбор файла, загрузка, условный запрос, API как запасной, сохранность прогнозов."""
from datetime import date, datetime, timedelta, timezone

import pytest

from database.db import SessionLocal
from database.models import BracketMatch, BracketPick, Player, Tournament, TournamentStatus, User
from services import draw_check, draw_feed as df, draw_file, draw_pdf, draw_post, tennis_service as ts
from services.draw_pdf import Entry

ROWS = [("1", "SINNER, Jannik", "ITA"), ("", "Bye", ""), ("WC", "FRITZ, Taylor", "USA"), ("", "RUUD, Casper", "NOR"),
        ("", "MEDVEDEV, Daniil", ""), ("Q", "RUNE, Holger", "DEN"), ("", "Bye", ""), ("2", "ZVEREV, Alexander", "GER")]
# (круг, матч) -> имя победителя и счёт, как в файле
WON = {(1, 1): ("J. Sinner 1", ""), (1, 2): ("C. Ruud", "64 67^5 62"), (1, 3): ("D. Medvedev", "63 21 RET"),
       (1, 4): ("A. Zverev 2", ""), (2, 1): ("J. Sinner 1", "60 61")}


def make_pdf(rows=ROWS, won=(), dates="4 January - 10 January 2027"):
    """Таблица игроков слева, справа колонки победителей: имя над линией матча, счёт под ней."""
    ops = []

    def text(x, top, size, s):
        s = s.replace("(", "\\(").replace(")", "\\)")
        ops.append(f"BT /F1 {size} Tf {x} {842 - top - size * 0.8:.1f} Td ({s}) Tj ET")

    def rect(x, top, w, h):
        ops.append(f"{x} {842 - top - h} {w} {h} re f")
    text(200, 10, 11, "Brisbane International")
    text(200, 25, 8, f"Brisbane, Australia {dates} | Hard")
    text(200, 40, 8, "Main Draw Singles" if rows else "Tournament Information Not Yet Available")
    if rows:
        rect(20, 80, 0.5, 20 * len(rows))
        rect(200, 80, 0.5, 20 * len(rows))
    for i, (tag, name, country) in enumerate(rows):
        top = 86 + i * 20
        text(22, top, 7, str(i + 1))
        text(36, top, 7, tag)
        text(56, top, 7, name)
        text(170, top, 7, country)
        rect(200, 80 + i * 20, 90, 0.5)
    for (r, p), (name, score) in dict(won).items():
        middle = 80 + 20 * 2 ** r * (p - 0.5)
        text(203 + 90 * (r - 1), middle - 9, 7, name)
        x = 203 + 90 * (r - 1)
        for part in score.split():  # тай-брейк у ATP набран мелко и приподнят: 67⁵
            games, _, tie = part.partition("^")
            text(x, middle + 3, 7, games)
            x += 4 * len(games)
            if tie:
                text(x, middle + 2.5, 5.5, tie)
                x += 3
            x += 2.5
    body = "\n".join(ops).encode("latin-1")
    objects = [b"<</Type/Catalog/Pages 2 0 R>>", b"<</Type/Pages/Kids[3 0 R]/Count 1>>",
               b"<</Type/Page/Parent 2 0 R/MediaBox[0 0 595 842]/Contents 4 0 R/Resources<</Font<</F1 5 0 R>>>>>>",
               b"<</Length %d>>stream\n%s\nendstream" % (len(body), body),
               b"<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>"]
    out, at = b"%PDF-1.4\n", []
    for n, o in enumerate(objects, 1):
        at.append(len(out))
        out += b"%d 0 obj%s endobj\n" % (n, o)
    xref = len(out)
    out += b"xref\n0 6\n0000000000 65535 f \n" + b"".join(b"%010d 00000 n \n" % a for a in at)
    return out + b"trailer<</Size 6/Root 1 0 R>>\nstartxref\n%d\n%%%%EOF" % xref


class Site:
    """Сайт тура: отдаёт файл, а на условный запрос с той же меткой отвечает 304."""

    def __init__(self):
        self.body, self.etag, self.code, self.asked = None, "", 200, []

    def put(self, body):
        self.body, self.etag, self.code = body, f'"{len(self.asked)}-{id(body)}"', 200

    def get(self, url, params=None, headers=None, accept=()):
        self.asked.append((url, headers))
        r = type("R", (), {"status_code": self.code, "content": self.body, "headers": {"ETag": self.etag}})()
        if self.body is None:
            r.status_code = 404
        elif self.code != 200:
            raise draw_file.SiteError(f"Сайт ответил кодом {self.code}")
        elif headers and headers.get("If-None-Match") == self.etag:
            r.status_code = 304
        return r


@pytest.fixture()
def site(client, monkeypatch):
    s = Site()
    monkeypatch.setattr(draw_file, "_get", s.get)
    monkeypatch.setattr(ts, "TENNIS_API_KEY", "k")
    monkeypatch.setattr(ts, "fetch_draw", lambda *_: pytest.fail("API трогать не нужно"))
    return s


@pytest.fixture()
def db(client):
    s = SessionLocal()
    yield s
    s.close()


NOW = datetime(2027, 1, 5, 12, tzinfo=timezone.utc)


@pytest.fixture()
def clock(monkeypatch):
    """Часы воркера: clock(минуты) двигает их и делает одну проверку."""
    now = [NOW]
    monkeypatch.setattr(df, "_now", lambda: now[0])

    def tick(minutes=5):
        now[0] += timedelta(minutes=minutes)
        df.run_draw_feed()
    return tick


def make(client, h, **extra):
    return client.post("/admin/tournaments", json={"name": "🇦🇺 Брисбен", "type": "ATP 250", "tag": "ATP", "start_date": "2027-01-04",
                                                   "end_date": "2027-01-10", **extra}, headers=h).json()["id"]


def slots(db, tid, rnd=1):
    db.expire_all()
    names = {p.id: p.name_en for p in db.query(Player)}
    return [(names.get(m.player1_id), names.get(m.player2_id), names.get(m.winner_id), m.status, m.score)
            for m in db.query(BracketMatch).filter_by(tournament_id=tid, round_no=rnd).order_by(BracketMatch.position)]


def state(client, h, tid):
    return client.get(f"/admin/tournaments/{tid}/draw-feed", headers=h).json()


def test_parse():
    d = draw_pdf.parse(make_pdf(won=WON))
    assert [e if e == "BYE" else (e.name, e.country, e.seed) for e in d.entries[:4]] == [
        ("Jannik Sinner", "ITA", "1"), "BYE", ("Taylor Fritz", "USA", "WC"), ("Casper Ruud", "NOR", None)]
    assert {k: (r.winner, r.score, r.status) for k, r in d.results.items()} == {
        (1, 2): (2, "6-4 6-7(5) 6-2", "finished"), (1, 3): (1, "6-3 2-1", "retired"), (2, 1): (1, "6-0 6-1", "finished")}
    assert d.problems == [] and draw_pdf.parse(make_pdf([])).empty
    # Счёт прочитан не весь: победителя берём, счёт не показываем
    r = draw_pdf.parse(make_pdf(won={(1, 2): ("C. Ruud", "64 67^5")})).results[(1, 2)]
    assert (r.winner, r.score) == (2, None)


@pytest.mark.parametrize("header, day", [
    ("Brisbane, Australia 4 January — 11 January 2026 | USD", date(2026, 1, 4)),
    ("BRISBANE, AUS January 4-11 2026 | $", date(2026, 1, 4)),
    ("AUCKLAND, NZL December 28 2024 -January 5 2025 | $", date(2024, 12, 28)),
    ("Hong Kong 30 December — 5 January 2024 | USD", date(2024, 12, 30)),
    ("Hong Kong 30 December — 5 January 2025 | USD", date(2024, 12, 30)),
    ("Brisbane", None)])
def test_dates(header, day):
    assert draw_file.first_day(header, date(2026, 1, 4) if "2026" in header else date(2025, 1, 1)) == day


def test_likeness():
    wang = Entry("Wang", "Xinyu", "CHN", None)
    assert [draw_file.likeness(wang, n) for n in ("Xinyu Wang", "Wang Xinyu", "Xin. Wang", "X. Wang", "Xiyu Wang", "Q. Wang")] == [3, 3, 1, 1, 0, 0]
    assert draw_file.likeness(Entry("Del Potro", "Juan Martin", "ARG", None), "J.M. Del Potro") == 1
    assert draw_file.likeness(Entry("Cerundolo", "Juan Manuel", "ARG", None), "Francisco Cerundolo") == 0
    assert draw_file.likeness(Entry("Badosa", "Paula", "ESP", None), "Paula Badosa Gibert") == 2
    assert draw_file.likeness(Entry("Davidovich Fokina", "Al", "ESP", None, cut=True), "Alejandro Davidovich Fokina") == 1


def test_loads_by_itself_and_downloads_only_changes(client, admin_headers, site, db, clock):
    db.add_all([Player(name_en="Jannik Sinner", name_ru="Синнер", country="🇮🇹"), Player(name_en="T. Fritz", external_key="apitennis:7"),
                Player(name_en="C. Ruud", country="DEN"), Player(name_en="Holger Rune", tour="WTA")])
    db.commit()
    tid = make(client, admin_headers)
    clock()
    assert state(client, admin_headers, tid)["file"]["waiting"] is True and db.get(Tournament, tid).draw_size is None
    site.put(make_pdf([]))
    clock()
    assert state(client, admin_headers, tid)["file"]["waiting"] is True
    site.put(make_pdf())
    clock()
    s = state(client, admin_headers, tid)
    assert (s["source"], s["error"], s["issues"], s["file"]["error"], s["file"]["waiting"]) == ("pdf", None, [], None, False)
    assert s["file"]["url"] == "https://www.protennislive.com/posting/2027/339/mds.pdf"
    # Рууд из другой страны и Руне из женского тура — другие люди
    assert [x[:2] for x in slots(db, tid)] == [("Jannik Sinner", None), ("T. Fritz", "Casper Ruud"), ("Daniil Medvedev", "Holger Rune"),
                                               (None, "Alexander Zverev")]
    assert db.query(Player).filter_by(name_en="Holger Rune").count() == 2
    assert [m.seed1 for m in db.query(BracketMatch).filter_by(tournament_id=tid, round_no=1).order_by(BracketMatch.position)] == ["1", "WC", None, None]

    n, players = len(site.asked), db.query(Player).count()
    clock(4)
    assert len(site.asked) == n  # раз в пять минут
    db.get(Tournament, tid)
    clock(1)
    assert site.asked[-1][1] == {"If-None-Match": site.etag} and state(client, admin_headers, tid)["loaded_at"] == s["loaded_at"]

    site.put(make_pdf(won=WON))
    clock()
    assert slots(db, tid)[1][2:] == ("Casper Ruud", "finished", "4-6 7-6(5) 2-6")
    assert slots(db, tid)[2][2:] == ("Daniil Medvedev", "retired", "6-3 2-1")
    assert slots(db, tid, 2)[0] == ("Jannik Sinner", "Casper Ruud", "Jannik Sinner", "finished", "6-0 6-1")
    assert db.query(Player).count() == players

    site.code = 503
    clock()
    n = len(site.asked)
    assert "503" in state(client, admin_headers, tid)["file"]["error"]
    clock(5)
    assert len(site.asked) == n  # после отказа ждём четверть часа
    clock(15)
    assert len(site.asked) == n + 1 and slots(db, tid, 3)[0][0] == "Jannik Sinner"


def draw(client, h, tid):
    return client.get(f"/admin/tournaments/{tid}/draw", headers=h).json()


def take(client, h, tid, keys):
    return client.post(f"/admin/tournaments/{tid}/draw-feed/apply", json={"keys": keys}, headers=h)


@pytest.fixture()
def inbox(monkeypatch):
    out = []
    monkeypatch.setattr(draw_check, "_call", lambda method, data: out.append(data))
    monkeypatch.setattr(draw_post, "run", lambda *_: None)
    return out


def test_changes_are_reported_not_applied(client, admin_headers, site, db, clock, inbox):
    h = admin_headers
    db.add_all([User(user_id=1, username="a", notify_draws=True), User(user_id=5, username="u")])
    db.commit()
    tid = make(client, h)
    site.put(make_pdf([*ROWS[:5], ("Q", "Qualifier", ""), *ROWS[6:]]))
    clock()
    assert inbox == []  # первая загрузка: о ней придёт пост с сеткой
    ids = {p.name_en: p.id for p in db.query(Player)}
    db.add(BracketPick(user_id=5, tournament_id=tid, round_no=1, position=2, player_id=ids["Taylor Fritz"]))
    db.get(Tournament, tid).status = TournamentStatus.CLOSED
    db.commit()

    site.put(make_pdf())  # квалифаер встал на пустое место
    clock()
    assert slots(db, tid)[2][:2] == ("Daniil Medvedev", "Holger Rune")
    assert len(inbox) == 1 and "добавлены игроки" in inbox[0]["text"] and "QF, матч 3: Holger Rune" in inbox[0]["text"]

    rows = list(ROWS)
    rows[2], rows[7] = ("LL", "SHELTON, Ben", "USA"), ("3", "ZVEREV, Alexander", "GER")
    site.put(make_pdf(rows))
    before = slots(db, tid)
    clock()
    assert slots(db, tid) == before and len(inbox) == 2
    assert "QF, матч 2: в PDF LL Ben Shelton, у нас Taylor Fritz" in inbox[1]["text"]
    assert "QF, матч 4: в PDF 3, у нас Alexander Zverev, 2" in inbox[1]["text"] and f"/admin/tournaments/{tid}" in inbox[1]["text"]
    clock()
    assert len(inbox) == 2  # об одном и том же не повторяем
    diffs = draw(client, h, tid)["differences"]
    out = take(client, h, tid, [diffs[0]["key"]]).json()
    assert [d["kind"] for d in out["differences"]] == ["seed"] and slots(db, tid)[1][0] == "Ben Shelton"
    shelton = db.query(Player).filter_by(name_en="Ben Shelton").one().id
    assert [p.player_id for p in db.query(BracketPick).filter_by(tournament_id=tid)] == [shelton]  # прогноз перешёл к замене
    clock()
    assert len(inbox) == 2

    # Выключили: не сверяем и не пишем
    client.put(f"/admin/tournaments/{tid}/draw-feed/auto", json={"on": False}, headers=h)
    assert draw(client, h, tid)["differences"] == []


def test_draw_entered_by_hand(client, admin_headers, site, db, clock, inbox):
    """Сетку вбили руками, «Квалифаер» стоит игроком сразу на двух местах."""
    h = admin_headers
    db.add_all([User(user_id=1, username="a", notify_draws=True), User(user_id=5, username="u")])
    names = ["Jannik Sinner", "Taylor Fritz", "Casper Ruud", "Daniil Medvedev", "Alexander Zverev", "Qualifier"]
    db.add_all([Player(name_en=n, name_ru="Квалифаер" if n == "Qualifier" else None) for n in names])
    db.commit()
    ids = {p.name_en: p.id for p in db.query(Player)}
    tid = make(client, h)
    client.post(f"/admin/tournaments/{tid}/draw", json={"draw_size": 8}, headers=h)
    for m, (a, b) in zip(draw(client, h, tid)["rounds"][0]["matches"], [("Jannik Sinner", None), ("Qualifier", "Casper Ruud"),
                                                                       ("Daniil Medvedev", "Qualifier"), (None, "Alexander Zverev")]):
        client.patch(f"/admin/matches/{m['id']}", json={"player1_id": ids.get(a), "player2_id": ids.get(b)}, headers=h)
    held = db.query(BracketMatch).filter_by(tournament_id=tid, round_no=1, position=3).one().player2_id
    db.add(BracketPick(user_id=5, tournament_id=tid, round_no=1, position=3, player_id=held))
    db.commit()

    def edited(at):
        db.query(BracketMatch).filter_by(tournament_id=tid).update({"updated_at": at})
        db.commit()
    site.put(make_pdf(won=WON))
    edited(NOW + timedelta(minutes=3))
    clock()
    assert inbox == []  # сетку только что правили
    clock(10)
    # Вместо «Квалифаер» встала фамилия, остальное ждёт админа
    assert [x[:2] for x in slots(db, tid)][:3] == [("Jannik Sinner", None), ("Taylor Fritz", "Casper Ruud"), ("Daniil Medvedev", "Holger Rune")]
    assert len(inbox) == 1
    text = inbox[0]["text"]
    assert "QF, матч 1: в PDF bye, у нас пусто" in text and "QF, матч 2: Taylor Fritz" in text
    assert "победитель" not in text
    everything = draw(client, h, tid)["differences"]
    assert all(d["match_id"] for d in everything)
    out = take(client, h, tid, [d["key"] for d in everything]).json()
    # Игроки встали на места, и стало видно, что в файле уже есть победители
    assert {d["kind"] for d in out["differences"]} <= {"winner"}
    if out["differences"]:
        out = take(client, h, tid, [d["key"] for d in out["differences"]]).json()
    assert [x[:4] for x in slots(db, tid)] == [
        ("Jannik Sinner", None, "Jannik Sinner", "bye"), ("Taylor Fritz", "Casper Ruud", "Casper Ruud", "finished"),
        ("Daniil Medvedev", "Holger Rune", "Daniil Medvedev", "retired"), (None, "Alexander Zverev", "Alexander Zverev", "bye")]
    assert slots(db, tid)[1][4] == "4-6 7-6(5) 2-6"
    names = {p.id: p.name_en for p in db.query(Player)}
    assert names[db.query(BracketPick).filter_by(tournament_id=tid).one().player_id] == "Holger Rune"


def test_wrong_file_switch_and_size(client, admin_headers, site, db, clock):
    h = admin_headers
    tid = make(client, h)
    site.put(make_pdf(dates="4 January - 10 January 2026"))
    clock()
    assert "В файле турнир с 04.01.2026" in state(client, h, tid)["file"]["error"] and db.get(Tournament, tid).draw_size is None

    assert client.put(f"/admin/tournaments/{tid}/draw-feed/auto", json={"on": False}, headers=h).json()["off"] is True
    site.put(make_pdf())
    n = len(site.asked)
    clock(20)
    assert len(site.asked) == n
    assert client.post(f"/admin/tournaments/{tid}/draw-feed", headers=h).json()["source"] == "pdf"  # кнопка работает и так
    client.put(f"/admin/tournaments/{tid}/draw-feed/auto", json={"on": True}, headers=h)

    big = ROWS + [("", f"NEW{c}, Player", "FRA") for c in "ABCDEFGH"]
    site.put(make_pdf(big))
    clock()
    assert "В PDF сетка на 16, у нас на 8" in state(client, h, tid)["file"]["error"] and len(slots(db, tid)) == 4


def test_api_is_only_a_fallback(client, admin_headers, site, db, clock, monkeypatch):
    h, calls = admin_headers, []

    def refuse(*_):
        calls.append(1)
        raise ts.ApiTennisError("нет сетки")
    monkeypatch.setattr(ts, "fetch_draw", refuse)
    tid = make(client, h)
    client.put(f"/admin/tournaments/{tid}/draw-feed", json={"tournament_key": "2131", "label": "ATP Brisbane"}, headers=h)
    assert len(calls) == 1 and state(client, h, tid)["error"] == "нет сетки"
    clock(61)
    assert len(calls) == 2  # файла всё ещё нет
    site.put(make_pdf())
    clock(61)
    s = state(client, h, tid)
    assert len(calls) == 2 and s["source"] == "pdf" and s["error"] is None
    clock(61)
    assert len(calls) == 2
    # Женскому турниру мужской файл не подходит, у United Cup сетки нет
    other = make(client, h, tag="WTA", name="Т", schedule_url="https://www.protennislive.com/posting/2027/339/op.pdf")
    assert state(client, h, other)["file"] is None
    assert client.post(f"/admin/tournaments/{other}/draw-feed", headers=h).status_code == 400


def test_flags_in_player_draw(client, admin_headers, site, db, clock):
    """Флаг приложение берёт из начала имени. Страны у игрока нет: берём из файла, у россиян со списка игроков."""
    from types import SimpleNamespace

    from services import bracket_v2_public as v2
    db.add_all([Player(name_en="Jannik Sinner", name_ru="Я. Синнер"), Player(name_en="Daniil Medvedev", name_ru="Д. Медведев"),
                Player(name_en="Taylor Fritz", name_ru="🇺🇸 Т. Фритц"), User(user_id=5, username="u")])
    db.commit()
    tid = make(client, admin_headers)
    site.put(make_pdf())
    clock()
    db.expire_all()
    t = db.get(Tournament, tid)
    names = v2.display_names(db, v2._matches(db, t))
    assert set(names.values()) == {"🇮🇹 Я. Синнер", "🇺🇸 Т. Фритц", "🇳🇴 Casper Ruud", "🇷🇺 Д. Медведев", "🇩🇰 Holger Rune", "🇩🇪 Alexander Zverev"}
    # Страницу открыли до появления флагов: прогноз с прежним именем сохраняется
    t.status = TournamentStatus.ACTIVE
    t.picks_close_at = None
    db.commit()
    pick = lambda n, name: SimpleNamespace(round="QF", match_number=n, predicted_winner=name)  # noqa: E731
    out = v2.save_picks(db, t, 5, [pick(2, "Т. Фритц"), pick(3, "🇷🇺 Д. Медведев")])
    assert [p.predicted_winner for p in out] == ["🇺🇸 Т. Фритц", "🇷🇺 Д. Медведев"]


def test_two_qualifiers_in_one_match(client, admin_headers, site, db, clock, inbox):
    """На экране оба «Квалифаер», а прогнозы на них разные и остаются при них, когда появляются фамилии."""
    from types import SimpleNamespace

    from services import bracket_v2_public as v2
    h = admin_headers
    hand = client.post("/admin/players", json={"name_en": "Квалифаер"}, headers=h).json()["id"]  # заведён руками, без русского имени
    tid = make(client, h)
    db.add_all([User(user_id=5, username="u"), User(user_id=6, username="v")])
    db.commit()
    client.post(f"/admin/tournaments/{tid}/draw", json={"draw_size": 8}, headers=h)
    m2 = draw(client, h, tid)["rounds"][0]["matches"][1]["id"]
    r = client.patch(f"/admin/matches/{m2}", json={"player1_id": hand, "player2_id": hand}, headers=h)
    assert r.status_code == 200 and not [i for i in r.json()["issues"] if i["match_id"] == m2]
    both = r.json()["rounds"][0]["matches"][1]
    assert both["player1"]["name_ru"] == both["player2"]["name_ru"] == "Квалифаер" and both["player1"]["id"] != both["player2"]["id"]
    assert client.get("/admin/players?q=валифаер", headers=h).json()["total"] == 1

    db.expire_all()
    t = db.get(Tournament, tid)
    t.status = TournamentStatus.ACTIVE
    db.commit()
    row = v2.legacy_rows(db, t)[0][1]
    assert row.player1 != row.player2 and all(x.strip("\u200b\u200c") == "Квалифаер" for x in (row.player1, row.player2))
    pick = lambda n, name, rnd="QF": SimpleNamespace(round=rnd, match_number=n, predicted_winner=name)  # noqa: E731
    v2.save_picks(db, t, 5, [pick(2, row.player1), pick(1, row.player1, "SF")])
    v2.save_picks(db, t, 6, [pick(2, row.player2)])

    # Первого вписали руками, второго принёс PDF
    fritz = client.post("/admin/players", json={"name_en": "Taylor Fritz"}, headers=h).json()["id"]
    client.patch(f"/admin/matches/{m2}", json={"player1_id": fritz, "player2_id": both["player2"]["id"]}, headers=h)
    site.put(make_pdf([ROWS[0], ROWS[1], ("Q", "Qualifier", ""), *ROWS[3:5], ("Q", "Qualifier", ""), *ROWS[6:]]))
    clock()
    db.expire_all()
    names = {p.id: p.name_en for p in db.query(Player)}
    mine = lambda u: [names[p.player_id] for p in db.query(BracketPick).filter_by(tournament_id=tid, user_id=u).order_by(BracketPick.round_no)]  # noqa: E731
    assert slots(db, tid)[1][:2] == ("Taylor Fritz", "Casper Ruud") and slots(db, tid)[2][:2] == ("Daniil Medvedev", "Qualifier")
    assert mine(5) == ["Taylor Fritz", "Taylor Fritz"] and mine(6) == ["Casper Ruud"]
    assert not [d for d in draw(client, h, tid)["differences"] if "матч 2" in d["label"] and d["ours"] == "Taylor Fritz"]
    # Страница открыта со старыми именами: сохранение понимает, кто теперь на этом месте
    out = v2.save_picks(db, db.get(Tournament, tid), 6, [pick(2, row.player1)])
    assert [p.predicted_winner for p in out] == ["Taylor Fritz"]


def test_old_shared_qualifier_is_split(client, admin_headers, site, db, clock):
    tid = make(client, admin_headers)
    client.post(f"/admin/tournaments/{tid}/draw", json={"draw_size": 8}, headers=admin_headers)
    db.add_all([Player(id=900, name_en="Квалифаер"), User(user_id=5, username="u")])
    db.flush()
    db.query(BracketMatch).filter(BracketMatch.tournament_id == tid, BracketMatch.round_no == 1, BracketMatch.position.in_((1, 4))).update(
        {"player2_id": 900, "locked": True})
    db.add(BracketPick(user_id=5, tournament_id=tid, round_no=1, position=4, player_id=900))
    db.commit()
    clock()
    db.expire_all()
    a, b = [m.player2_id for m in db.query(BracketMatch).filter_by(tournament_id=tid, round_no=1).order_by(BracketMatch.position)][::3]
    assert a != b and db.query(BracketPick).filter_by(tournament_id=tid).one().player_id == b
