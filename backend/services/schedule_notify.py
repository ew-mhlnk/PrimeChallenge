"""Бот пишет админам, которые сами это включили: расписание вышло или изменилось.

Готовый пост о турнире приходит один раз, когда вышло расписание дня. Дальше только короткий список изменений,
а с первым матчем дня бот о нём замолкает: свежий пост всегда есть в админке.

Сравниваем таблицу schedule_matches с тем, о чём уже писали (schedule_notices), а не ловим отдельные правки:
несколько правок подряд складываются в одно сообщение, а непришедшее сообщение уйдёт в следующий раз.
"""
from __future__ import annotations

import logging
from datetime import date, datetime, timedelta, timezone
from html import escape
from typing import Optional

from sqlalchemy.orm import Session

from database.models import ScheduleMatch, ScheduleNotice, Tournament, User
from services import schedule_post, site_schedule
from services.prediction_share import SITE, ShareError, _call

logger = logging.getLogger(__name__)

LIMIT = 4000                          # у Telegram 4096 знаков на сообщение
SHOW_CHANGES = 15
QUIET = timedelta(minutes=10)         # между сообщениями об изменениях одного дня
OPENS = timedelta(hours=9)            # завтрашний день берём с 9 утра по Москве
MONTHS = "января февраля марта апреля мая июня июля августа сентября октября ноября декабря".split()


def split_text(text: str) -> list[str]:
    """Делим по пустым строкам, чтобы корт не разрывался. Слишком длинный кусок делим по строкам."""
    out, current = [], ""
    for block in text.split("\n\n"):
        for i, piece in enumerate([block] if len(block) <= LIMIT else block.split("\n")):
            glue = "" if not current else "\n\n" if i == 0 else "\n"
            if len(current) + len(glue) + len(piece) > LIMIT:
                out.append(current)
                current, glue = "", ""
            current += glue + piece
    return [*out, current] if current else out


def _send(user_id: int, text: str, html: bool = False) -> None:
    _call("sendMessage", {"chat_id": user_id, "text": text, "disable_web_page_preview": "true",
                          **({"parse_mode": "HTML"} if html else {})})


def set_enabled(db: Session, user_id: int, on: bool) -> bool:
    """Включаем, только если бот действительно может написать. ShareError: не может."""
    user = db.get(User, user_id)
    if user is None:
        raise ShareError("Сначала открой мини-апп под этим аккаунтом")
    if on and not user.notify_schedule:
        _send(user_id, "Готово. Напишу сюда, когда расписание выйдет или изменится, . Готовый пост пришлю один раз, дальше только изменения.")
    user.notify_schedule = on
    return on


def _state(names: schedule_post.Names, m: ScheduleMatch, t: Tournament) -> dict:
    # who: по нему ищем замену игроков. Он на языке сайта, чтобы правка русского имени не считалась изменением
    who = [[p["name"] for p in side] or [shown] for side, shown in ((m.side1 or [], m.player1), (m.side2 or [], m.player2))]
    return {"court": m.court, "time": schedule_post.clock(m), "not_before": bool(m.not_before), "who": who,
            "line": schedule_post.match_line(names, m, t)}


def _when(s: dict) -> str:
    return (s["time"] or schedule_post.NO_TIME) + (" (не ранее)" if s["not_before"] else "")


def _players(line: str) -> str:
    """Строка поста без времени: «🇫🇷 Диан Парри - 🇬🇧 Эмма Радукану»."""
    line = line.removesuffix(" (НЕ РАНЕЕ)")
    return line.removeprefix(schedule_post.NO_TIME + " ") if line.startswith(schedule_post.NO_TIME) else line.split(" ", 1)[1]


def changes(names: schedule_post.Names, old: dict[str, dict], new: dict[str, dict]) -> list[str]:
    out = []
    for key, now in new.items():
        was = old.get(key)
        title = _players(now["line"])
        if was is None:
            out.append(f"Добавлен: {title}, {_when(now)}, {names.court(now['court'])}")
            continue
        diff = []
        if was["who"] != now["who"]:
            diff.append(f"раньше стояло {_players(was['line'])}")
        if _when(was) != _when(now):
            diff.append(f"время {_when(was)} → {_when(now)}")
        if was["court"] != now["court"]:
            diff.append(f"корт {names.court(was['court'])} → {names.court(now['court'])}")
        if diff:
            out.append(f"{title}: {', '.join(diff)}")
    out += [f"Убран: {_players(was['line'])}" for key, was in old.items() if key not in new]
    return out


def _day_text(day: date) -> str:
    return f"{day.day} {MONTHS[day.month - 1]}"


def _recipients(db: Session) -> list[int]:
    # Админ ли это, проверено при включении: у воркера списка ADMIN_IDS может не быть
    return [i for (i,) in db.query(User.user_id).filter(User.notify_schedule.is_(True), User.user_id > 0)]


def _started(matches: list[ScheduleMatch], now: datetime) -> bool:
    return any(m.status != "planned" or (m.expected_at is not None and m.expected_at <= now) for m in matches)


def notify_day(db: Session, day: date, users: list[int], now: datetime, files_only: bool = False) -> bool:
    names = schedule_post.Names(db)
    notices = {n.tournament_id: n for n in db.query(ScheduleNotice).filter_by(day=day)}
    fresh, changed, states = [], [], {}
    tournaments = schedule_post.day_matches(db, day)
    day_started = any(_started(matches, now) for _, matches in tournaments)
    for t, matches in tournaments:
        # Об изменениях молчим с первым матчем дня. Но расписание турнира, который ещё не начался
        # (в Америке, когда в Австралии уже играют), могло выйти только сейчас
        if _started(matches, now) or (day_started and t.id in notices):
            continue
        from_file = site_schedule.schedule_source(t.schedule_url) == "pdf"
        if files_only and not from_file:
            continue
        state = {m.key: _state(names, m, t) for m in matches}
        notice = notices.get(t.id)
        if notice is None:
            fresh.append(t)
        else:
            # Матч остался в расписании, но в пост больше не идёт (квалификация): писать «убран» не о чем
            left_out = {k for (k,) in db.query(ScheduleMatch.key).filter(
                ScheduleMatch.tournament_id == t.id, ScheduleMatch.day == day, ScheduleMatch.status != "cancelled")} - state.keys()
            diff = changes(names, {k: v for k, v in notice.matches.items() if k not in left_out}, state)
            if not diff or (not from_file and now - notice.sent_at < QUIET):
                continue
            changed.append((t, diff))
        states[t.id] = state
    if not states:
        return False

    lines = []
    if fresh:
        lines.append(f"📅 <b>Вышло расписание на {_day_text(day)}</b>\n" + escape(", ".join(t.name for t in fresh)))
    for t, diff in changed:
        more = [f"и ещё {len(diff) - SHOW_CHANGES}"] if len(diff) > SHOW_CHANGES else []
        lines.append(f"✏️ <b>Изменилось расписание на {_day_text(day)}</b>\n{escape(t.name)}\n"
                     + "\n".join(f"• {escape(x)}" for x in diff[:SHOW_CHANGES] + more))
    link = f"{SITE}/admin/schedule?post={day.isoformat()}"
    if changed:
        lines.append(f'<a href="{link}">Свежий пост в админке</a>')
    post = schedule_post.build_post(db, day, only={t.id for t in fresh}) if fresh else {"text": "", "missing": []}
    if post["missing"]:
        en = [m["en"] for m in post["missing"]]
        lines.append(f"Без русского имени или названия: {escape(', '.join(en[:10]))}{' и другие' if len(en) > 10 else ''}. "
                     f'<a href="{link}">Поправить в админке</a>')
    delivered = False
    for user_id in users:
        try:
            for part in split_text("\n\n".join(lines)):
                _send(user_id, part, html=True)
            delivered = True
            for part in split_text(post["text"]):
                _send(user_id, part)
        except ShareError as e:
            logger.error(f"schedule notify {user_id}: {e}")
    if not delivered:
        return False
    for tid, state in states.items():
        if tid in notices:
            notices[tid].matches, notices[tid].sent_at = state, now
        else:
            db.add(ScheduleNotice(tournament_id=tid, day=day, matches=state, sent_at=now))
    db.commit()  # сразу после отправки: сбой на следующем дне не повторит это сообщение
    return True


def run(db: Session, now: Optional[datetime] = None) -> int:
    """После каждой проверки: текущий и следующий день. Дальние дни United Cup известны заранее, о них не пишем.
    PDF туров выходит только на ближайший день, поэтому о нём пишем сразу, не дожидаясь утра."""
    now = now or datetime.now(timezone.utc)
    users = _recipients(db)
    if not users:
        return 0
    today = (now.astimezone(schedule_post.MSK) - OPENS).date()
    return (sum(notify_day(db, day, users, now) for day in (today, today + timedelta(days=1)))
            + notify_day(db, today + timedelta(days=2), users, now, files_only=True))
