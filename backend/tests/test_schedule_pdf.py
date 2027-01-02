"""Расписание из официальных PDF: разбор таблицы, время по корту, условный запрос, сообщение бота."""
from datetime import date, datetime, timedelta, timezone

import pytest

from database.db import SessionLocal
from database.models import BracketMatch, Player, ScheduleMatch, Tournament, User
from services import schedule_notify, schedule_pdf, site_schedule as ss, tour_files

UTC = timezone.utc


def make_pdf(courts, day="MONDAY, JANUARY 04, 2027", place="Brisbane, Australia", wta=False, small=False):
    """Таблица как у туров: {корт: [(время, 'ATP|SINGLES FINAL', [строки])]}. Пустой список строк: пустая клетка."""
    ops = []

    def text(x, top, size, s):
        s = s.replace("\\", "\\\\").replace("(", "\\(").replace(")", "\\)")
        ops.append(f"BT /F1 {size} Tf {x} {842 - top - size * 0.8:.1f} Td ({s}) Tj ET")

    def rect(x, top, w, h, op):
        ops.append(f"{x} {842 - top - h} {w} {h} re {op}")
    text(200, 10, 11, "Brisbane International")
    text(200, 25, 9, place)
    text(150, 45, 12, f"ORDER OF PLAY - {day}")
    bar = 2.6 if wta or small else 3.7  # small: альбомный файл ATP, всё уменьшено на 30%
    for c, (court, rows) in enumerate(courts.items()):
        x, top = 40 + c * 180, 80
        text(x + 20, top - 10, 7, court)
        ops.append("0 0 0 rg")
        rect(x, top, 180, bar, "f")
        top += bar
        for shown, label, lines in rows:
            rect(x, top, 180, 10, "S")
            text(x + 40, top + 1.5, 7, shown)
            top += 10
            rect(x, top, 180, 90, "S")
            tour, _, right = label.partition("|")
            text(x + 3, top + 2.5, 6, tour)
            text(x + 100, top + 2.5, 6, right)
            for i, line in enumerate(lines):
                name, _, country = line.partition("~")  # у WTA страна отдельно, мелким шрифтом
                text(x + 5, top + (9 if small else 20) + i * 13, 5.77 if len(name) > 22 and wta else 10, name)
                if country:
                    text(x + 150, top + 21 + i * 13, 5.77, country)
            top += 90
    text(20, 800, 7, "Released: 01/03/2027")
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


DAY = {
    "PAT RAFTER ARENA": [
        ("Starts At 11:00 AM", "WTA", ["[1] Aryna SABALENKA", "vs", "Cristina BUCSA (ESP)"]),
        ("Followed By", "ATP", ["[WC] Alex DE MINAUR (AUS)", "vs", "Botic VAN DE ZANDSCHULP (NED)"]),
        ("Not Before 6:30 PM", "ATP", ["Grigor DIMITROV (BUL)", "vs", "Kei NISHIKORI (JPN) or", "[4] Jiri LEHECKA (CZE)"]),
    ],
    "COURT 1": [
        ("", "", []),
        ("Starts At 12:00 PM", "|ITF WC SINGLES FINAL", ["Alfie HEWETT (GBR)", "vs", "Martin DE LA PUENTE (ESP)"]),
        ("Followed By", "", ["TROPHY CEREMONY"]),
        ("Followed By", "ATP|AFTER SUITABLE REST", ["Julian CASH (GBR)", "Lloyd GLASSPOOL (GBR)", "vs", "[3] Hugo NYS (MON)",
                                                   "Edouard ROGER-VASSELIN (FRA)"]),
    ],
}


def test_day():
    sheet = schedule_pdf.parse(make_pdf(DAY))
    assert (sheet.day, sheet.city) == (date(2027, 1, 4), "Brisbane, Australia")
    items = ss.pdf_items(sheet, "ATP")
    msk = [(i.court, i.position, i.expected_at.astimezone(timezone(timedelta(hours=3))).strftime("%H:%M"), i.not_before, i.kind) for i in items]
    # Второй матч идёт за женским: 11:00 плюс полтора часа. Коляски место занимают, церемония нет
    assert msk == [("Pat Rafter Arena", 2, "05:30", False, "singles"), ("Pat Rafter Arena", 3, "11:30", True, "singles"),
                   ("Court 1", 2, "06:30", False, "doubles")]
    assert items[0].side1 == [{"name": "Alex De Minaur", "country": "AUS"}] and items[0].player2 == "Botic Van De Zandschulp"
    assert items[1].player2 == "Kei Nishikori или Jiri Lehecka" and items[1].side2 == [{"name": "TBD", "country": None}]
    assert [p["name"] for p in items[2].side2] == ["Hugo Nys", "Edouard Roger-Vasselin"]
    women = ss.pdf_items(sheet, "WTA")
    assert [(i.player1, i.side1[0]["country"]) for i in women] == [("Aryna Sabalenka", None)]


def test_wta_file_date_and_stage():
    sheet = schedule_pdf.parse(make_pdf({"CENTRE COURT": [("Starting at 2:00 PM", "WTA|F", ["Iga SWIATEK (POL)", "vs", "Coco GAUFF (USA)"])]},
                                        day="SUNDAY, 11 JANUARY 2026", place="DUBAI, UAE", wta=True))
    item, = ss.pdf_items(sheet, "WTA")
    assert sheet.day == date(2026, 1, 11) and item.stage == "F" and item.starts_at == datetime(2026, 1, 11, 10, tzinfo=UTC)


def test_wta_played_match_with_long_name():
    """Длинное имя набрано тем же размером, что и страна; счёт стоит в одной строке с кругом."""
    sheet = schedule_pdf.parse(make_pdf({"COURT6": [("Starting at 10:00 AM", "WTA|7-5 6-4 Q2", ["[9] Noma NOHA AKUGUE~GER", "vs", "Ann LI~USA"])]}, wta=True))
    item, = ss.pdf_items(sheet, "WTA")
    assert (item.court, item.stage, item.status, item.round) == ("Court 6", "Q", "finished", "Q2")
    assert item.side1 == [{"name": "Noma Noha Akugue", "country": "GER"}] and item.side2 == [{"name": "Ann Li", "country": "USA"}]


def test_small_atp_file_keeps_first_player_of_pair():
    """Brisbane, 3 января 2027: верхний игрок пары стоит сразу под строкой с туром, его принимали за счёт."""
    sheet = schedule_pdf.parse(make_pdf({"COURT 10": [("Starts At 11:00", "ATP", ["Finn REYNOLDS (NZL)", "James WATT (NZL)", "vs",
                                                       "Matteo ARNALDI (ITA)", "Brandon NAKASHIMA (USA)"])]}, small=True))
    item, = ss.pdf_items(sheet, "ATP")
    assert [p["name"] for p in item.side1] == ["Finn Reynolds", "James Watt"] and len(item.side2) == 2
    assert item.status == "planned"


def test_links():
    op = "https://www.protennislive.com/posting/2026/339/op.pdf"
    assert tour_files.schedule_file("https://www.protennislive.com/posting/2026/339/mds.pdf") == ("ATP", op)
    wta = ("WTA", "https://wtafiles.wtatennis.com/pdf/draws/2027/800/OP.pdf")
    assert tour_files.schedule_file("https://wtafiles.wtatennis.com/pdf/draws/2027/800/MDS.pdf?_gl=1*16") == wta
    assert tour_files.schedule_file("https://www.wtatennis.com/tournaments/800/brisbane/2027/order-of-play") == wta
    for url in (None, "https://www.atptour.com/en/scores/current/brisbane/339/daily-schedule", "https://evil.io/posting/2026/339/op.pdf"):
        assert tour_files.schedule_file(url) is None

    def guess(name, tag, kind="ATP 250", start=date(2027, 1, 4)):
        return tour_files.guess(Tournament(name=name, tag=tag, type=kind, start_date=start))
    assert guess("🇦🇺 Брисбен", "ATP") == "https://www.protennislive.com/posting/2027/339/op.pdf"
    assert guess("🇦🇺 Аделаида Ж", "WTA", None) == "https://wtafiles.wtatennis.com/pdf/draws/2027/2014/OP.pdf"
    assert guess("🇳🇱 Хертогенбос", "ATP", start=date(2026, 12, 29)).endswith("/2027/440/op.pdf")
    for args in (("🇦🇺 Australian Open М", "ТБШ"), ("United Cup", "ATP"), ("🇦🇺 Брисбен", "ATP", "ATP 250", None), ("🇪🇸 Мадрид", "WTA", "WTA 125")):
        assert guess(*args) is None


@pytest.mark.parametrize("place,zone", [
    ("Miami, FL, U.S.A.", "America/New_York"), ("INDIAN WELLS, USA", "America/Los_Angeles"), ("DUBAI, UAE", "Asia/Dubai"),
    ("Hong Kong, Hong Kong", "Asia/Hong_Kong"), ("MÉRIDA, MEX", "America/Merida"), ("ADELAIDE, AUS", "Australia/Adelaide"),
    ("Monte-Carlo, Monaco", "Europe/Monaco"), ("Nowhere, U.S.A.", "None"), ("", "None")])
def test_zones(place, zone):
    assert str(tour_files.zone_of(place)) == zone


class Files:
    """Сайт тура: отдаёт файл с меткой и отвечает 304, если метка та же."""
    def __init__(self, monkeypatch):
        self.data, self.read = None, 0
        monkeypatch.setattr(ss.requests, "get", self.get)

    def get(self, url, params=None, headers=None, timeout=None):
        tag = str(hash(self.data))
        r = type("R", (), {"content": self.data, "headers": {"ETag": tag}, "status_code": 200})()
        if self.data is None:
            r.status_code = 404
        elif (headers or {}).get("If-None-Match") == tag:
            r.status_code = 304
        else:
            self.read += 1
        return r


def rows(db):
    return {m.position: m for m in db.query(ScheduleMatch).filter_by(court="Pat Rafter Arena").order_by(ScheduleMatch.day)}


def test_from_silence_to_message(client, monkeypatch):
    """Пусто, пусто, вышло: бот пишет сразу, даже ночью. Не изменилось: молчит. Изменилось: пишет без паузы."""
    files, sent = Files(monkeypatch), []
    monkeypatch.setattr(schedule_notify, "_call", lambda method, data: sent.append(data["text"]))
    with SessionLocal() as db:
        db.add(User(user_id=1, first_name="A", notify_schedule=True))
        t = Tournament(name="🇦🇺 Брисбен", tag="ATP", type="ATP 250", draw_size=32, start_date=date(2027, 1, 4),
                       end_date=date(2027, 1, 10), schedule_url="https://www.protennislive.com/posting/2027/339/op.pdf")
        minaur, zand = Player(name_en="Alex de Minaur"), Player(name_en="Botic van de Zandschulp")
        db.add_all([t, minaur, zand])
        db.flush()
        db.add(BracketMatch(tournament_id=t.id, round_no=1, position=1, player1_id=zand.id, player2_id=minaur.id))
        db.commit()
        night = datetime(2027, 1, 2, 23, 0, tzinfo=UTC)  # 2 часа ночи 3 января по Москве

        def tick(at):
            ss.check_schedule(db, t)
            db.commit()
            return schedule_notify.run(db, at)
        assert tick(night) == 0 and t.schedule_error == ss.NOT_OUT
        assert ss._due(t, datetime.now(UTC))[0]  # не вышло: проверяем каждый раз, без перерыва

        files.data = make_pdf(DAY)
        tick(night + timedelta(minutes=2))
        assert t.schedule_error is None and "Вышло расписание на 4 января" in sent[0] and len(sent) == 2
        assert rows(db)[2].stage == "R32"  # круг взяли из нашей сетки
        tick(night + timedelta(minutes=4))
        assert files.read == 1 and len(sent) == 2
        monkeypatch.setattr(ss, "PDF_VERSION", "new")  # поправили разбор: тот же файл читаем ещё раз, один раз
        tick(night + timedelta(minutes=5))
        tick(night + timedelta(minutes=5))
        assert files.read == 2 and len(sent) == 2

        # Соперник определился, матч сдвинули: это правка того же матча, а не новый
        changed = {**DAY, "PAT RAFTER ARENA": [*DAY["PAT RAFTER ARENA"][:2],
                                               ("Not Before 7:00 PM", "ATP", ["Grigor DIMITROV (BUL)", "vs", "Jiri LEHECKA (CZE)"])]}
        files.data = make_pdf(changed)
        tick(night + timedelta(minutes=6))
        assert files.read == 3 and len(sent) == 3 and "Изменилось расписание" in sent[2]
        assert "11:30 (не ранее) → 12:00 (не ранее)" in sent[2] and "раньше стояло" in sent[2] and "Добавлен" not in sent[2]

        # Новый день заменил файл: прошлый остаётся сыгранным, ночной матч перенесли вместе с ключом
        files.data = make_pdf({"PAT RAFTER ARENA": changed["PAT RAFTER ARENA"][2:]}, day="TUESDAY, JANUARY 05, 2027")
        ss.check_schedule(db, t)
        db.commit()
        days = {(m.day.day, m.position, m.status) for m in db.query(ScheduleMatch)}
        assert days == {(4, 2, "finished"), (5, 1, "planned")} | {(4, m.position, "finished") for m in db.query(ScheduleMatch).filter_by(court="Court 1")}

        # Чужой день: ошибка, прежнее на месте
        files.data = make_pdf(DAY, day="MONDAY, MARCH 01, 2027")
        ss.check_schedule(db, t)
        assert "01.03.2027" in t.schedule_error and db.query(ScheduleMatch).count() == 3


def test_link_appears_by_itself(client, monkeypatch):
    Files(monkeypatch)
    today = datetime.now(UTC).date()
    with SessionLocal() as db:
        db.add_all([Tournament(name="🇦🇺 Брисбен", tag="WTA", type="WTA 500", start_date=today, end_date=today),
                    Tournament(name="🇦🇺 Окленд", tag="WTA", start_date=today + timedelta(days=20))])
        db.commit()
        ss.run_site_schedule()
        db.expire_all()
        near, far = db.query(Tournament).order_by(Tournament.id)
        assert "/800/OP.pdf" in near.schedule_url and near.schedule_error == ss.NOT_OUT and far.schedule_url is None
