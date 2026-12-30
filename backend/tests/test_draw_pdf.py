"""Сетка из официального PDF: разбор файла, загрузка, условный запрос, API как запасной, сохранность прогнозов."""
from datetime import date, datetime, timedelta, timezone

import pytest

from database.db import SessionLocal
from database.models import BracketMatch, BracketPick, Player, Tournament, TournamentStatus, User
from services import draw_feed as df, draw_file, draw_pdf, tennis_service as ts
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


def test_picks_survive(client, admin_headers, site, db, clock):
    tid = make(client, admin_headers)
    site.put(make_pdf())
    clock()
    ids = {p.name_en: p.id for p in db.query(Player)}
    db.add(User(user_id=5, username="u"))
    db.flush()
    db.add_all([BracketPick(user_id=5, tournament_id=tid, round_no=1, position=2, player_id=ids["Taylor Fritz"]),
                BracketPick(user_id=5, tournament_id=tid, round_no=1, position=3, player_id=ids["Holger Rune"])])
    db.get(Tournament, tid).status = TournamentStatus.CLOSED
    db.commit()
    rows = list(ROWS)
    rows[2] = ("LL", "SHELTON, Ben", "USA")      # замена
    rows[3] = ("", "NAKASHIMA, Brandon", "USA")  # без пометки: не замена, а повод посмотреть
    rows[5] = ("Q", "RUNEE, Holger", "DEN")      # опечатка в файле
    site.put(make_pdf(rows))
    clock()
    s = state(client, admin_headers, tid)
    assert [(r["old"], r["new"], r["picks"]) for r in s["replaced"]] == [("Taylor Fritz", "Ben Shelton", 1)]
    assert s["issues"] == ["QF, матч 2: в PDF Brandon Nakashima, у нас Casper Ruud"]
    assert [x[:2] for x in slots(db, tid)][1:3] == [("Ben Shelton", "Casper Ruud"), ("Daniil Medvedev", "Holger Rune")]
    names = {p.id: p.name_en for p in db.query(Player)}
    assert sorted(names[p.player_id] for p in db.query(BracketPick).filter_by(tournament_id=tid)) == ["Ben Shelton", "Holger Rune"]

    # Другая сетка целиком: ничего не меняем
    before = slots(db, tid)
    site.put(make_pdf([(t, n if n == "Bye" else f"X{n[::-1].replace(' ,', ', ').title()}", c) for t, n, c in ROWS]))
    clock()
    assert slots(db, tid) == before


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
