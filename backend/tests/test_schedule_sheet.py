"""Расписание в Google-таблице. Вместо Google маленький лист в памяти, который выполняет те же запросы."""
from datetime import date, datetime, timedelta, timezone
from types import SimpleNamespace

import pytest

from database.db import SessionLocal
from database.models import ScheduleMatch, ScheduleSheet, Tournament
from services import schedule_post, schedule_sheet as ss

UTC = timezone.utc
NOW = datetime(2027, 1, 1, 12, tzinfo=UTC)
D1, D2 = date(2027, 1, 1), date(2027, 1, 2)
URL = "https://docs.google.com/spreadsheets/d/" + "x" * 44 + "/edit?gid=1#gid=1"
PLAYERS = [["Name Surname", "Name", "Surname", "N. Surname", "Flag", "Имя Фамилия"],
           ["Hubert Hurkacz", "", "", "H. Hurkacz", "🇵🇱", "Хуберт Хуркач"], ["Jerome Kym", "", "", "J. Kym", "🇨🇭", "Джером Ким"],
           ["Coco Gauff", "", "", "C. Gauff", "🇺🇸", "Коко Гауфф"], ["Julia Putintseva", "", "", "Y. Putintseva", "🇰🇿", "Юлия Путинцева"],
           ["", "", "", "", "🦅", "Атланта Хоукс"]]


class Grid:
    """Лист: в строке ячейки {v, bg, note}"""
    id, col_count = 7, 25

    def __init__(self, lines, size=60):
        self.rows = [{c: {"v": v} for c, v in enumerate(line) if v} for line in lines]
        self.rows += [{} for _ in range(size - len(self.rows))]
        self.sent = []

    row_count = property(lambda self: len(self.rows))

    def values(self):
        return [[r.get(c, {}).get("v", "") for c in range(13)] for r in self.rows]

    def values_batch_get(self, ranges):
        return {"valueRanges": [{"values": self.values()}, {"values": PLAYERS}]}

    def batch_update(self, body):
        self.sent.append(body["requests"])
        for req in body["requests"]:
            (kind, q), = req.items()
            if kind == "deleteDimension":
                del self.rows[q["range"]["startIndex"]]
            elif kind == "moveDimension":
                self.rows.insert(q["destinationIndex"], self.rows.pop(q["source"]["startIndex"]))
            elif kind == "appendDimension":
                self.rows += [{} for _ in range(q["length"])]
            else:
                assert kind == "updateCells"
                for r, line in enumerate(q["rows"], q["start"]["rowIndex"]):
                    for c, cell in enumerate(line["values"], q["start"]["columnIndex"]):
                        assert c != ss.COMMENTATOR  # комментатора не пишем никогда
                        x = self.rows[r].setdefault(c, {})
                        x["v"] = cell.get("userEnteredValue", {}).get("stringValue", "")
                        if "note" in q["fields"]:
                            x["bg"], x["note"] = "userEnteredFormat" in cell, cell.get("note", "")

    def body(self):
        return [r for r in self.values()[4:] if any(r)]

    def find(self, name):
        return next(r for r in self.rows[4:] if name in r.get(ss.P1, {}).get("v", ""))


def match(t, key, pos, at, a, b, day=D1, **kw):
    side = lambda x: [{"name": x[0], "country": x[1], "player_id": None}]  # noqa: E731
    return ScheduleMatch(**{"tournament_id": t.id, "key": key, "day": day, "court": "RAC Arena", "court_order": 0, "position": pos,
                            "round": "Perth - Group A", "stage": "RR", "kind": "singles", "status": "planned", "expected_at": at,
                            "player1": a and a[0] or "POL (пара)", "player2": b and b[0] or "SUI (пара)",
                            "side1": side(a) if a else [], "side2": side(b) if b else [], **kw})


HEAD = ["Название турнира", "Дата", "Категория", "Город", "Стадия", "Стадион", "Время", "Игрок 1", "Игрок 1-1", "Игрок 2", "Игрок 2-2", "Комментатор "]


def line(day, time, a, b="", who=""):
    return ["United Cup", day, "United Cup", "Перт", "Групповой Этап", "RAC Arena", time, a, "", b, "", who]


@pytest.fixture()
def db(client):
    with SessionLocal() as s:
        t = Tournament(name="🇦🇺 United Cup", type="United Cup")
        s.add(t)
        s.flush()
        s.add_all([
            match(t, "gk", 1, datetime(2027, 1, 1, 2, tzinfo=UTC), ("Coco Gauff", "USA"), ("Yulia Putintseva", "KAZ")),
            match(t, "hk", 2, datetime(2027, 1, 1, 3, 30, tzinfo=UTC), ("Hubert Hurkacz", "POL"), ("Jerome Kym", "SUI")),
            match(t, "mix", 3, datetime(2027, 1, 1, 5, tzinfo=UTC), None, None, kind="doubles"),
            match(t, "new", 1, datetime(2027, 1, 2, 2, tzinfo=UTC), ("Jerome Kym", "SUI"), ("Ivan Nobody", "POL"), day=D2)])
        ss.configure(s, URL, "Расписание RUS", True)
        s.commit()
        yield s


@pytest.fixture()
def sheet(monkeypatch):
    def start(lines=()):
        grid = Grid([[], [], HEAD, [], *lines])
        book = SimpleNamespace(worksheet=lambda name: grid, values_batch_get=grid.values_batch_get, batch_update=grid.batch_update)
        monkeypatch.setattr(ss, "_client", lambda: SimpleNamespace(open_by_key=lambda key: book))
        return grid
    return start


def cfg(db):
    db.expire_all()
    return db.get(ScheduleSheet, 1)


def test_fills_empty_sheet(db, sheet):
    g = sheet()
    ss.run(db, NOW)
    assert cfg(db).error is None
    rows = [r[:11] for r in g.body()]
    assert rows[0] == line("1 января", "5:00", "🇺🇸 Коко Гауфф", "🇰🇿 Юлия Путинцева")[:11]
    assert [r[ss.TIME] for r in rows] == ["5:00", "6:30", "8:00", "5:00"] and rows[2][7:] == ["Микст", "", "", ""]
    # Кого нет в Players, видно по цвету и списку в админке
    assert rows[3][9] == "🇵🇱 Ivan Nobody" and g.rows[7][9]["bg"] and "Нет в Players" in g.rows[7][9]["note"]
    assert cfg(db).missing == ["Ivan Nobody"]
    assert "Жёлтый" in g.values()[0][7]
    ss.run(db, NOW)
    assert len(g.sent) == 1  # ничего не поменялось: ничего не пишем


def test_name_outside_players_is_russian_but_marked(db, sheet):
    db.query(ScheduleMatch).filter_by(key="new").one().side2 = [{"name": "Yifan Xu", "country": "CHN", "player_id": None}]
    db.commit()
    g = sheet()
    ss.run(db, NOW)
    assert g.rows[7][9]["v"] == "🇨🇳 Сюй Ифань" and "Нет в Players: Yifan Xu" in g.rows[7][9]["note"]


def test_manual_rows_are_adopted_and_commentator_stays_with_match(db, sheet):
    g = sheet([line("31 декабря", "5:00", "старый матч", who="Пак"),
               line("1 января", "6:30", "🇵🇱 Хуберт Хуркач", "🇨🇭 Джером Ким", "Ковалёв"),
               line("1 января", "8:30", "Микст", who="Антоник"),
               ["Свой турнир", "2 января", "", "", "", "", "9:00", "Кто-то", "", "", "", "Малышев"]])
    ss.run(db, NOW)
    assert [(r[1], r[6], r[11]) for r in g.body()] == [
        ("31 декабря", "5:00", "Пак"), ("1 января", "5:00", ""), ("1 января", "6:30", "Ковалёв"), ("1 января", "8:00", "Антоник"),
        ("2 января", "9:00", "Малышев"), ("2 января", "5:00", "")]
    # Матч уехал на другой день и корт
    m = db.query(ScheduleMatch).filter_by(key="hk").one()
    m.day, m.court, m.expected_at = D2, "Court 2", datetime(2027, 1, 2, 7, tzinfo=UTC)
    db.commit()
    ss.run(db, NOW)
    r = {c: x["v"] for c, x in g.find("Хуркач").items()}
    assert (r[1], r[5], r[6], r[11]) == ("2 января", "Корт 2", "10:00", "Ковалёв")


def test_manual_time_is_kept_and_coloured(db, sheet):
    g = sheet()
    ss.run(db, NOW)
    mix = g.find("Микст")
    mix[6]["v"] = "8:30"
    ss.run(db, NOW)
    assert mix[6]["v"] == "8:30" and mix[6]["bg"] and "По расписанию: 8:00" in mix[6]["note"]

    db.query(ScheduleMatch).filter_by(key="mix").one().expected_at += timedelta(hours=1)
    db.commit()
    ss.run(db, NOW)
    assert mix[6]["v"] == "8:30" and "Было: 8:00, теперь: 9:00" in mix[6]["note"]
    sent = len(g.sent)
    ss.run(db, NOW)
    assert len(g.sent) == sent

    mix[6]["v"] = ""  # очистили: возвращается расписание
    ss.run(db, NOW)
    assert mix[6] == {"v": "9:00", "bg": False, "note": ""}


def test_removed_and_replaced_matches(db, sheet):
    g = sheet()
    ss.run(db, NOW)
    g.find("Хуркач")[11] = {"v": "Ковалёв"}
    db.query(ScheduleMatch).filter(ScheduleMatch.key.in_(["gk", "hk"])).delete()
    t = db.query(Tournament).one()
    db.commit()
    ss.run(db, NOW)
    assert not any("Гауфф" in r[7] for r in g.body())       # без комментатора строка уходит
    assert g.find("Хуркач")[6]["v"] == ss.CANCELLED          # с комментатором остаётся и видно почему
    ss.run(db, NOW)
    db.add(match(t, "hk", 2, datetime(2027, 1, 1, 3, 30, tzinfo=UTC), ("Hubert Hurkacz", "POL"), ("Jerome Kym", "SUI")))
    db.commit()
    ss.run(db, NOW)
    assert g.find("Хуркач")[6]["v"] == "6:30" and g.find("Хуркач")[11]["v"] == "Ковалёв"

    # Соперник заменён: на сайте это другой матч, но время и корт те же
    db.query(ScheduleMatch).filter_by(key="hk").delete()
    db.add(match(t, "gk2", 2, datetime(2027, 1, 1, 3, 30, tzinfo=UTC), ("Hubert Hurkacz", "POL"), ("Coco Gauff", "USA")))
    db.commit()
    ss.run(db, NOW)
    r = g.find("Хуркач")
    assert r[9]["v"] == "🇺🇸 Коко Гауфф" and r[11]["v"] == "Ковалёв" and len(g.body()) == 3


def test_past_days_stay(db, sheet):
    g = sheet()
    ss.run(db, NOW)
    ss.run(db, NOW + timedelta(days=1))
    assert len(g.body()) == 4
    del g.rows[4]  # админ убрал сыгранный матч: он не возвращается
    ss.run(db, NOW + timedelta(days=1))
    assert len(g.body()) == 3


def test_wrong_sheet_is_not_touched(db, sheet):
    g = sheet()
    g.rows[2] = {0: {"v": "Дата"}}
    ss.run(db, NOW)
    assert not g.sent and "заголовка" in cfg(db).error


def test_post_uses_players_sheet(db, sheet):
    sheet()
    ss.run(db, NOW)
    assert "5:00 🇺🇸 Коко Гауфф - 🇰🇿 Юлия Путинцева" in schedule_post.build_post(db, D1)["text"]


def test_admin_api(client, admin_headers, db, sheet):
    h = admin_headers
    assert client.get("/admin/schedule/sheet").status_code == 401
    assert client.put("/admin/schedule/sheet", headers=h, json={"url": "https://evil.example/d/1", "tab": "x", "enabled": True}).status_code == 400
    g = sheet()
    off = client.put("/admin/schedule/sheet", headers=h, json={"url": URL, "tab": "Другой", "enabled": False}).json()
    assert not off["enabled"] and off["tab"] == "Другой" and not g.sent
    on = client.put("/admin/schedule/sheet", headers=h, json={"url": URL, "tab": "Другой", "enabled": True}).json()
    assert on["enabled"] and on["synced_at"] and on["error"] is None and g.sent
    assert client.post("/admin/schedule/sheet/sync", headers=h).json()["error"] is None
