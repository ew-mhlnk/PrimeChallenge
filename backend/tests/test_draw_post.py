"""Основная сетка: таблица, пост на проверку и публикация в канал только по кнопке."""
import asyncio
import json
import os
import sys
from datetime import date, datetime, timedelta, timezone
from types import SimpleNamespace
from unittest.mock import AsyncMock

import pytest
from aiogram.exceptions import TelegramBadRequest

from database.db import SessionLocal
from database.models import BracketMatch, DrawPost, DrawPostSettings, Player, ScheduleSheet, Tournament, User
from services import draw_post as dp, draw_sheet, schedule_sheet
from services.players_sheet import PLAYERS
from services.prediction_share import ShareError

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "bot"))
NOW = datetime(2027, 1, 2, 12, tzinfo=timezone.utc)


def fill(s, t, size=32):
    """Места: 1 — первый посев с bye, 31 — квалифаер, остальные с листа Players."""
    people = [Player(name_en=en, name_ru=ru, country=c, tour="WTA") for en, ru, c in PLAYERS[:size]]
    s.add_all(people)
    s.flush()
    for i in range(size // 2):
        a, b = people[2 * i].id, people[2 * i + 1].id
        s.add(BracketMatch(tournament_id=t.id, round_no=1, position=i + 1, player1_id=None if i == 15 else a, player2_id=None if i == 0 else b,
                           seed1=str(i // 4 + 1) if i % 4 == 0 else None, seed2="WC" if i == 3 else None, status="bye" if i == 0 else "scheduled"))
    return people


@pytest.fixture()
def db(client, monkeypatch):
    monkeypatch.setenv("TELEGRAM_BOT_USERNAME", "testbot")
    with SessionLocal() as s:
        s.add_all([User(user_id=1, first_name="A", notify_draws=True), User(user_id=2, first_name="B")])
        t = Tournament(name="🇭🇰 Гонконг Ж", type="WTA 250", tag="WTA", surface="Хард", draw_size=32, bracket_mode="v2",
                       start_date=date(2027, 1, 4), end_date=date(2027, 1, 10), draw_feed={"loaded_at": "x"})
        s.add(t)
        s.flush()
        fill(s, t)
        s.add(DrawPostSettings(id=1, channel="@chan", channel_title="Канал"))
        s.commit()
        yield s


@pytest.fixture()
def tg(monkeypatch):
    sent = SimpleNamespace(calls=[], paths=[], image=b"jpg", n=100)

    def call(method, data, files=None):
        sent.calls.append((method, data, files))
        sent.n += 1
        if method == "sendMediaGroup":
            return [{"message_id": sent.n * 10 + i} for i in range(len(files))]
        return {"message_id": sent.n}
    monkeypatch.setattr(dp, "_call", call)
    monkeypatch.setattr(dp, "_load_image", lambda path: sent.paths.append(path) or sent.image)
    return sent


def post(db):
    db.expire_all()
    return db.query(DrawPost).first()


def test_draft_once_and_again_when_draw_changes(db, tg):
    dp.run(db, NOW)
    assert [c[0] for c in tg.calls] == ["sendPhoto", "sendMessage"] and {c[1]["chat_id"] for c in tg.calls} == {1}  # канал не трогаем
    p = post(db)
    first = p.token
    text = tg.calls[0][1]["caption"]
    assert text.startswith("🎾 Сетка WTA 250 🇭🇰 Гонконг\n📅 4–10 января") and "1. " in text and "startapp=t_" in text
    assert p.state == "sent" and p.drafts == {"1": [101]}
    buttons = json.loads(tg.calls[1][1]["reply_markup"])["inline_keyboard"]
    assert buttons[0][0] == {"text": "✅ Опубликовать в «Канал»", "callback_data": f"draw:pub:{p.tournament_id}:{first}"}
    dp.run(db, NOW + timedelta(minutes=1))
    assert len(tg.calls) == 2

    m = db.query(BracketMatch).filter_by(position=16).one()
    m.player1_id = db.query(Player).filter_by(name_en=PLAYERS[30][0]).one().id  # квалифаер занял место
    db.commit()
    dp.run(db, NOW + timedelta(minutes=2))
    assert len(tg.calls) == 2 and post(db).token != first  # старые кнопки уже не сработают, новый пост чуть позже
    dp.run(db, NOW + timedelta(minutes=11))
    assert len(tg.calls) == 4 and post(db).state == "sent"

    post(db).state = "published"
    m.player2_id = None
    db.commit()
    dp.run(db, NOW + timedelta(hours=1))
    assert len(tg.calls) == 4 and post(db).state == "published"


def test_not_ready(db, tg):
    t = db.query(Tournament).one()
    t.draw_feed = None
    db.commit()
    dp.run(db, NOW)  # сетку сервер не загружал: её набирают руками
    t.draw_feed = {"loaded_at": "x"}
    for m in db.query(BracketMatch).filter(BracketMatch.position > 8):
        m.player1_id = m.player2_id = None
    db.commit()
    dp.run(db, NOW)
    assert not tg.calls and post(db) is None


def test_late_start_is_silent(db, tg):
    dp.run(db, NOW + timedelta(days=5))
    assert not tg.calls


def test_big_draw_is_an_album(db, tg):
    t = db.query(Tournament).one()
    db.query(BracketMatch).delete()
    db.query(Player).delete()
    fill(db, t, 128)
    db.commit()
    dp.run(db, NOW)
    method, data, files = tg.calls[0]
    media = json.loads(data["media"])
    assert method == "sendMediaGroup" and len(files) == len(media) == 4 and [("caption" in x) for x in media] == [True, False, False, False]
    assert len(post(db).drafts["1"]) == 4 and tg.paths[-1].endswith("part=4")


def test_image_failure_backs_off_then_tells(db, tg):
    tg.image = None
    for minute in range(0, 90):
        dp.run(db, NOW + timedelta(minutes=minute))
    assert len(tg.paths) == dp.MAX_TRIES and len(tg.calls) == 1 and "не получилось" in tg.calls[0][1]["text"]
    assert post(db).state == "new" and "картинку" in post(db).error


def test_blocked_admin_does_not_stop_others(db, tg, monkeypatch):
    db.get(User, 2).notify_draws = True
    db.commit()
    ok = dp._call
    monkeypatch.setattr(dp, "_call", lambda m, d, f=None: (_ for _ in ()).throw(ShareError("Forbidden")) if d["chat_id"] == 1 else ok(m, d, f))
    dp.run(db, NOW)
    assert list(post(db).drafts) == ["2"] and post(db).state == "sent"


# ---------- таблица ----------

class Sheet:
    title, row_count = draw_sheet.TAB, 400

    def __init__(self):
        self.rows, self.writes = [], 0

    def update(self, values, at, raw):
        self.rows = [list(v) for v in values]

    def format(self, *a): pass
    def freeze(self, rows): pass

    def get(self, _):
        return [list(r) for r in self.rows]

    def batch_update(self, changes, raw):
        self.writes += 1
        for c in changes:
            at = int(c["range"].split(":")[0][1:]) - 1
            for i, row in enumerate(c["values"]):
                self.rows += [[] for _ in range(at + i + 1 - len(self.rows))]
                self.rows[at + i] = list(row)


@pytest.fixture()
def sheet(db, monkeypatch):
    ws = Sheet()
    book = SimpleNamespace(worksheets=lambda: [ws] if ws.rows else [], add_worksheet=lambda *a, **k: ws)
    monkeypatch.setattr(schedule_sheet, "_client", lambda: SimpleNamespace(open_by_key=lambda k: book))
    db.add(ScheduleSheet(id=1, spreadsheet_id="x" * 44, tab="Р", enabled=True))
    db.commit()
    return ws


def test_sheet(db, tg, sheet):
    dp.run(db, NOW)
    assert sheet.rows[0] == draw_sheet.HEADERS and len(sheet.rows) == 18 and sheet.writes == 1
    row = sheet.rows[2]
    assert row[:5] == ["Гонконг", "WTA-250", "4–10 января", "1", "1"] and row[6] == "bye" and row[8].endswith(":1")
    assert sheet.rows[17][5] == "Квалифаер"
    assert "таблицу" in tg.calls[1][1]["text"] and "не записал" not in tg.calls[1][1]["text"]
    dp.run(db, NOW + timedelta(minutes=1))
    assert sheet.writes == 1

    sheet.rows[3][5] = "Поправил админ"
    db.query(BracketMatch).filter_by(position=2).one().player1_id = None
    db.query(BracketMatch).filter_by(position=3).one().player1_id = None
    db.commit()
    dp.run(db, NOW + timedelta(minutes=2))
    assert sheet.rows[3][5] == "Поправил админ" and sheet.rows[4][5] == "Квалифаер" and len(sheet.rows) == 18


def test_sheet_error_does_not_stop_the_post(db, tg, sheet, monkeypatch):
    monkeypatch.setattr(schedule_sheet, "_client", lambda: (_ for _ in ()).throw(PermissionError()))
    dp.run(db, NOW)
    assert "не записал" in tg.calls[1][1]["text"] and post(db).state == "sent" and post(db).sheet_error


# ---------- админка ----------

def test_admin_settings(client, admin_headers, db, monkeypatch):
    h, url = admin_headers, "/admin/draw-posts"
    chat = {"getChat": {"type": "channel", "title": "Теннис"}, "getChatMember": {"status": "member"}}
    monkeypatch.setattr(dp, "_call", lambda m, d, f=None: chat.get(m, {}))
    body = {"on": True, "channel": "https://t.me/tennis_ch", "template": "Сетка {турнир} <3"}
    assert client.get(url).status_code == 401
    assert client.put(url, headers=h, json=body).status_code == 409  # бот не админ канала
    chat["getChatMember"] = {"status": "administrator", "can_post_messages": True}
    r = client.put(url, headers=h, json=body).json()
    assert (r["channel"], r["channel_title"], r["on"]) == ("@tennis_ch", "Теннис", True)
    assert client.put(url, headers=h, json={**body, "template": "{дата}"}).status_code == 400
    assert client.put(url, headers=h, json={**body, "channel": "https://t.me/+AbCdEf"}).status_code == 400
    assert dp.caption({"title": "A&B", "dates": "", "surface": "", "slots": []}, 1, body["template"]) == "Сетка A&amp;B &lt;3"


def test_admin_resend(client, admin_headers, db, tg):
    tid = db.query(Tournament.id).scalar()
    url = f"/admin/tournaments/{tid}/draw-post"
    assert client.get(url, headers=admin_headers).json()["state"] is None
    assert client.post(url, headers=admin_headers).json()["state"] == "sent"
    post(db).state = "published"
    db.commit()
    assert client.post(url, headers=admin_headers).json()["state"] == "sent" and len(tg.calls) == 4  # попросили новый пост


def test_card_needs_current_token(db, tg):
    from fastapi import FastAPI
    from fastapi.testclient import TestClient
    from routers import tournaments
    dp.run(db, NOW)
    app = FastAPI()
    app.include_router(tournaments.router)
    web, p = TestClient(app), post(db)
    assert len(web.get(f"/draw-cards/{p.tournament_id}?token={p.token}").json()["slots"]) == 32
    assert web.get(f"/draw-cards/{p.tournament_id}?token=old").status_code == 404


# ---------- кнопки бота ----------

@pytest.fixture()
def press(db, tg, monkeypatch):
    monkeypatch.setenv("TELEGRAM_BOT_TOKEN", "1:test")
    import bot
    monkeypatch.setattr(bot, "ADMIN_IDS", [1, 2])
    fake = SimpleNamespace(copy_messages=AsyncMock(return_value=[SimpleNamespace(message_id=55)]), edit_message_caption=AsyncMock())
    monkeypatch.setattr(bot, "bot", fake)
    dp.run(db, NOW)
    on_button = bot.dp.callback_query.handlers[0].callback

    def go(action="pub", uid=1, token=None):
        p = post(db)
        cb = SimpleNamespace(data=f"draw:{action}:{p.tournament_id}:{token or p.token}", from_user=SimpleNamespace(id=uid), answer=AsyncMock(),
                             message=SimpleNamespace(html_text="т", chat=SimpleNamespace(id=uid), edit_text=AsyncMock(), answer=AsyncMock()))
        db.rollback()
        asyncio.run(on_button(cb))
        return cb
    go.bot, go.module = fake, bot
    return go


def test_publish_once(db, press):
    press(uid=3)
    press(token="old")
    assert not press.bot.copy_messages.await_count
    cb = press()
    press.bot.copy_messages.assert_awaited_once_with(chat_id="@chan", from_chat_id=1, message_ids=[101])
    assert "https://t.me/chan/55" in cb.message.edit_text.await_args.args[0]
    assert post(db).state == "published" and post(db).published_by == 1
    press()
    press(uid=2)
    assert press.bot.copy_messages.await_count == 1


def test_refused_can_be_pressed_again_but_lost_answer_cannot(db, press):
    press.bot.copy_messages.side_effect = TelegramBadRequest(method=None, message="not enough rights")
    assert "not enough rights" in press().message.answer.await_args.args[0] and post(db).state == "sent"
    press.bot.copy_messages.side_effect = TimeoutError()
    assert "Проверь канал" in press().message.answer.await_args.args[0] and post(db).state == "published"


def test_skip(db, press, tg):
    press("skip")
    assert post(db).state == "skipped" and not press.bot.copy_messages.await_count


def test_reply_finds_the_post(db, press):
    import draw_publish
    message = lambda mid: SimpleNamespace(chat=SimpleNamespace(id=1), reply_to_message=SimpleNamespace(message_id=mid))  # noqa: E731
    assert draw_publish._find(press.module.engine, message(101)) == (post(db).tournament_id, 101)
    assert draw_publish._find(press.module.engine, message(999)) is None
