"""Расписание по кортам и сверка сетки с открытых страниц unitedcup.com и wtatennis.com.

Ссылки пишет админ в настройках турнира. Адрес запроса собираем сами из известных частей ссылки
(id турнира, год), поэтому сервер ходит только на эти два сайта. Остальные ссылки, в том числе
atptour.com, который серверу отвечает 403, в админке остаются просто ссылками.

Расписание складывается в schedule_matches и в игру не попадает. Сетка только сравнивается с нашей.
"""
from __future__ import annotations

import logging
import re
import time as time_mod
import unicodedata
from dataclasses import asdict, dataclass
from datetime import date, datetime, timedelta, timezone
from typing import Optional

import requests
from bs4 import BeautifulSoup, Tag
from sqlalchemy import or_
from sqlalchemy.orm import Session

from database.models import BracketMatch, Player, ScheduleMatch, Tournament, TournamentStatus

logger = logging.getLogger(__name__)

TIMEOUT = 20
PAUSE = 0.5                               # между страницами одного сайта
FULL_EVERY = timedelta(minutes=30)        # дальние дни United Cup
DRAW_EVERY = timedelta(minutes=10)
RETRY_AFTER_ERROR = timedelta(minutes=15)  # сайт отказал: не стучимся каждые 2 минуты

UNITED_CUP_URL = "https://www.unitedcup.com/en/scores/schedule"
_UNITED_CUP = re.compile(r"^https?://(?:www\.)?unitedcup\.com(?:/|$)", re.I)
_WTA = re.compile(r"^https?://(?:www\.)?wtatennis\.com/tournaments/(\d+)/([\w-]+)/(\d{4})(?:[/?#]|$)", re.I)


class SiteError(Exception):
    """Текст показывается в админке."""


@dataclass
class Item:
    key: str            # по нему узнаём тот же матч при следующей проверке
    day: date           # день по месту проведения
    court: str
    court_order: int
    position: int       # номер на корте
    round: Optional[str]
    player1: str
    player2: str
    kind: str           # singles | doubles
    starts_at: Optional[datetime] = None
    time_text: Optional[str] = None
    status: str = "planned"  # planned | live | finished | cancelled


def wta_parts(url: Optional[str]) -> Optional[tuple[str, str, str]]:
    m = _WTA.match((url or "").strip())
    return m.groups() if m else None


def schedule_source(url: Optional[str]) -> Optional[str]:
    if _UNITED_CUP.match((url or "").strip()):
        return "unitedcup"
    return "wta" if wta_parts(url) else None


def draw_source(url: Optional[str]) -> Optional[str]:
    return "wta" if wta_parts(url) else None


# ---------- запросы ----------

def _get(url: str, params: Optional[dict] = None) -> requests.Response:
    try:
        r = requests.get(url, params=params, timeout=TIMEOUT)
    except requests.RequestException as e:
        raise SiteError(f"Сайт не ответил ({type(e).__name__})")
    if r.status_code in (401, 403, 429):
        raise SiteError(f"Сайт закрыл доступ серверу (код {r.status_code})")
    if r.status_code != 200:
        raise SiteError(f"Сайт ответил кодом {r.status_code}")
    return r


def _text(el: Optional[Tag]) -> str:
    return " ".join(el.get_text(" ").split()) if el else ""


# ---------- United Cup ----------

def parse_united_cup(page: str) -> tuple[Optional[date], Optional[int], list[int], list[Item]]:
    """Страница одного дня: дата, номер дня, все номера дней, матчи."""
    soup = BeautifulSoup(page, "html.parser")
    root = soup.select_one(".atp_uc-scheduled")
    if root is None:
        raise SiteError("Страница United Cup изменилась: расписания на ней не нашлось")
    raw_day = root.get("data-matchdate") or ""
    day = date.fromisoformat(raw_day[:10]) if re.match(r"\d{4}-\d\d-\d\d", raw_day) else None
    options = [o for o in root.select("#dailyScheduleDropdown option") if (o.get("value") or "").isdigit()]
    numbers = sorted(int(o["value"]) for o in options)
    current = next((int(o["value"]) for o in options if o.has_attr("selected")), None)
    items: list[Item] = []
    if day is None:
        return day, current, numbers, items

    courts: dict[str, int] = {}
    counts: dict[str, int] = {}
    for group in root.select(".match-group"):
        teams = [_text(group.select_one(f".match-group-players .{side} .name")) for side in ("player", "opponent")]
        stage = _text(group.select_one(".match-group-players .status span"))
        court = _text(group.select_one(".schedule .location")) or "Корт не указан"
        courts.setdefault(court, len(courts))
        for m in group.select(".match-item"):
            sides, ids = [], []
            for cls in ("match-player", "match-opponent"):
                links = m.select(f".{cls} .names a")
                sides.append(" / ".join(_text(a) for a in links))
                ids.append("+".join(a["href"].rstrip("/").rsplit("/", 1)[-1] for a in links if a.get("href")))
            when = m.select_one(".match-info .match-time")
            shown = (when.get("data-displaytime") if when else "") or ""
            doubles = "doubles" in shown.lower() or any(" / " in s for s in sides)
            if not all(sides):
                sides = [f"{t} (пара)" if doubles else t for t in teams]
            if not all(sides):
                continue
            # Составы пар объявляют поздно, поэтому пара узнаётся по странам, а не по именам
            pair = f"{'-'.join(teams)}-D" if doubles else "-".join(ids if all(ids) else sides)
            starts = None
            if when and when.get("data-utc"):
                try:
                    starts = datetime.strptime(when["data-utc"], "%Y-%m-%d %H:%M:%S").replace(tzinfo=timezone.utc)
                except ValueError:
                    pass
            counts[court] = counts.get(court, 0) + 1
            items.append(Item(
                key=f"{_text(m.select_one('.round')) or 'M'}:{pair}"[:120], day=day, court=court,
                court_order=courts[court], position=counts[court], round=stage or None,
                player1=sides[0], player2=sides[1], kind="doubles" if doubles else "singles",
                starts_at=starts, time_text=shown.split(" / ")[0].strip() or None))
    return day, current, numbers, items


def fetch_united_cup(near_only: bool, today: date) -> tuple[list[Item], set[date]]:
    """near_only: только сегодня и завтра, остальные дни читаются раз в полчаса."""
    day, current, numbers, items = parse_united_cup(_get(UNITED_CUP_URL).text)
    days = {day} if day else set()
    for n in numbers:
        if n == current:
            continue
        if near_only and day and current:
            guess = day + timedelta(days=n - current)
            if not today - timedelta(days=1) <= guess <= today + timedelta(days=1):
                continue
        time_mod.sleep(PAUSE)
        d, _, _, more = parse_united_cup(_get(UNITED_CUP_URL, {"day": n}).text)
        if d and d not in days:
            days.add(d)
            items += more
    return items, days


# ---------- WTA ----------

_WTA_STATUS = {"F": "finished", "L": "cancelled", **dict.fromkeys("CWPSDMREwp", "live")}  # коды MatchState


def _wta_side(match: Tag, side: str) -> str:
    box = match.select_one(f".js-team-{side}-players")
    if box is None:
        return ""
    names = [_text(x) for x in box.select(".match-table__player-fullname, .match-table__player-lname")]
    return " / ".join(n for n in names if n)


def _clock(value: str) -> Optional[tuple[int, int]]:
    m = re.search(r"(\d{1,2}):(\d{2})\s*([AP]M)?", value or "", re.I)
    if not m:
        return None
    h, mi, half = int(m[1]), int(m[2]), (m[3] or "").upper()
    if half:
        h = h % 12 + (12 if half == "PM" else 0)
    return (h, mi) if h < 24 and mi < 60 else None


def _offset(value: str) -> Optional[timezone]:
    m = re.match(r"([+-])(\d\d):?(\d\d)$", (value or "").strip())
    if not m:
        return None
    delta = timedelta(hours=int(m[2]), minutes=int(m[3]))
    return timezone(delta if m[1] == "+" else -delta)


def parse_wta_schedule(page: str, matches: list[dict]) -> tuple[list[Item], set[date]]:
    """Корты и порядок берутся со страницы Order of Play, время и статус из открытого JSON того же турнира."""
    # Дни лежат внутри HTML-комментариев, скрипт сайта раскрывает их при выборе дня
    soup = BeautifulSoup(page.replace("<!--", "").replace("-->", ""), "html.parser")
    root = soup.select_one(".tournament-oop")
    if root is None:
        return [], set()  # расписание ещё не вышло, блока на странице нет
    zone = _offset(root.get("data-utcoffset") or "")
    by_id = {m.get("MatchID"): m for m in matches}
    items, days, seen = [], set(), set()
    for section in root.select(".js-oop-day"):
        try:
            day = date.fromisoformat(section.get("data-date") or "")
        except ValueError:
            continue
        days.add(day)
        for ci, box in enumerate(section.select(".tournament-oop__court")):
            court = _text(box.select_one(".court-header__name")) or "Корт не указан"
            opens = box.select_one(".court-header .js-start-time, .court-header [data-start-time]")
            for pos, el in enumerate(box.select(".tennis-match[data-match-id]"), 1):
                mid = el["data-match-id"]
                p1, p2 = _wta_side(el, "a"), _wta_side(el, "b")
                if mid in seen or not (p1 or p2):
                    continue
                seen.add(mid)
                info = by_id.get(mid, {})
                state = info.get("MatchState") or el.get("data-status") or "U"
                status = _WTA_STATUS.get(state, "planned")
                starts, shown = (None, None) if status != "planned" else _wta_time(info, el, opens, pos, day, zone)
                items.append(Item(
                    key=mid, day=day, court=court, court_order=ci, position=pos,
                    round=_text(el.select_one(".js-match-round")) or None,
                    player1=p1 or "TBD", player2=p2 or "TBD", kind="doubles" if mid[1:2] == "D" else "singles",
                    starts_at=starts, time_text=shown, status=status))
    return items, days


def _wta_time(info: dict, el: Tag, opens: Optional[Tag], pos: int, day: date,
              zone: Optional[timezone]) -> tuple[Optional[datetime], Optional[str]]:
    shown = (info.get("FreeText") or info.get("NotBeforeText") or "").strip() or None
    iso = info.get("NotBeforeISOTime") or (info.get("MatchTimeStamp") if info.get("NotBeforeText") else None)
    if iso and "follow" not in (shown or "").lower():
        try:
            dt = datetime.fromisoformat(re.sub(r"\.\d+", "", str(iso)).replace("Z", "+00:00"))
            return (dt if dt.tzinfo else dt.replace(tzinfo=zone) if zone else None), shown
        except ValueError:
            pass
    own = el.select_one(".js-start-time, [data-start-time]")
    source = own or (opens if pos == 1 else None)
    clock = _clock((source.get("data-start-time") or _text(source)) if source else "")
    if clock and zone:
        return datetime(day.year, day.month, day.day, *clock, tzinfo=zone), shown
    return None, shown or ("Followed by" if pos > 1 else None)


def fetch_wta_schedule(url: str) -> tuple[list[Item], set[date]]:
    tid, slug, year = wta_parts(url)
    page = _get(f"https://www.wtatennis.com/tournaments/{tid}/{slug}/{year}/order-of-play").text
    time_mod.sleep(PAUSE)
    try:
        data = _get(f"https://api.wtatennis.com/tennis/tournaments/{tid}/{year}/matches").json()
    except (SiteError, ValueError) as e:  # без JSON остаются корты и порядок
        logger.warning(f"WTA matches {tid}/{year}: {e}")
        data = {}
    return parse_wta_schedule(page, data.get("matches") or [])


def parse_wta_draw(page: str) -> list[list[dict]]:
    """Основная одиночная сетка по кругам: [{p1, seed1, p2, seed2}]. Пустое место: None, BYE: 'BYE'."""
    soup = BeautifulSoup(page, "html.parser")

    def side(match: Tag, s: str) -> tuple[Optional[str], Optional[str]]:
        box = match.select_one(f".js-team-{s}-players")
        if box is None:
            return None, None
        if box.select_one(".match-table__player-name--bye"):
            return "BYE", None
        link = box.select_one("a[href*='/players/']")
        # В адресе полное имя (aryna-sabalenka), на странице только A. Sabalenka
        slug = link["href"].rstrip("/").rsplit("/", 1)[-1] if link else ""
        name = slug.replace("-", " ").title() if re.search("[a-z]", slug) else _text(box.select_one(".match-table__player-fullname"))
        seed = re.sub(r"[()\[\]\s]", "", _text(box.select_one(".match-table__player-seed")))
        return name or None, seed or None

    for tab in soup.select(".tournament-draw__tab"):
        rounds = []
        singles = False
        for box in tab.select(".js-round-container"):
            row = []
            for m in box.select(".tennis-match"):
                singles = singles or bool(re.search(r"-LS\d", " ".join(m.get("class") or [])))
                (p1, s1), (p2, s2) = side(m, "a"), side(m, "b")
                row.append({"p1": p1, "seed1": s1, "p2": p2, "seed2": s2})
            rounds.append(row)
        if singles and rounds:
            return rounds
    return []


# ---------- сверка сетки ----------

def _tokens(name: str) -> list[str]:
    plain = unicodedata.normalize("NFKD", name.replace("ø", "o").replace("ł", "l")).encode("ascii", "ignore").decode()
    return re.sub(r"[^a-z ]", "", re.sub(r"[-.']", " ", plain.lower())).split()


def same_name(a: str, b: str) -> bool:
    x, y = _tokens(a), _tokens(b)
    if not x or not y:
        return False
    if sorted(x) == sorted(y):  # порядок имени и фамилии бывает разным: Qinwen Zheng / Zheng Qinwen
        return True
    return x[0][0] == y[0][0] and x[-1] == y[-1]


def compare_draw(db: Session, t: Tournament, site: list[list[dict]]) -> list[dict]:
    """Расхождения нашей сетки с сайтом. Ничего не меняет."""
    ours = db.query(BracketMatch).filter_by(tournament_id=t.id).all()
    ids = {i for m in ours for i in (m.player1_id, m.player2_id) if i}
    names = {p.id: p.name_en for p in db.query(Player).filter(Player.id.in_(ids))} if ids else {}
    slots = {(m.round_no, m.position): m for m in ours}
    out = []
    for r, row in enumerate(site, 1):
        for pos, s in enumerate(row, 1):
            m = slots.get((r, pos))
            if m is None:
                continue
            for n in (1, 2):
                there, here = s[f"p{n}"], names.get(getattr(m, f"player{n}_id"))
                if there == "BYE":
                    bad = here is not None
                elif there is None:
                    bad = False  # сайт ещё не знает, у нас может быть раньше
                else:
                    bad = here is None or not same_name(there, here)
                if bad:
                    out.append({"round_no": r, "position": pos, "side": n, "site": there, "ours": here})
    return out


def check_draw(db: Session, t: Tournament) -> None:
    now = datetime.now(timezone.utc)
    t.draw_checked_at = now
    try:
        tid, slug, year = wta_parts(t.draw_url)
        rounds = parse_wta_draw(_get(f"https://www.wtatennis.com/tournaments/{tid}/{slug}/{year}/draws").text)
        if not rounds:
            t.draw_diff, t.draw_error = None, "Сетки на сайте ещё нет"
        elif not t.draw_size:
            t.draw_diff, t.draw_error = None, "У нас сетка ещё не создана"
        elif len(rounds[0]) * 2 != t.draw_size:
            t.draw_diff, t.draw_error = None, f"На сайте сетка на {len(rounds[0]) * 2}, у нас на {t.draw_size}"
        else:
            t.draw_diff, t.draw_error = compare_draw(db, t, rounds), None
    except SiteError as e:
        t.draw_error = str(e)


# ---------- сохранение ----------

def _iso(v):
    return v.isoformat() if isinstance(v, (date, datetime)) else v


def save_schedule(db: Session, t: Tournament, items: list[Item], days: set[date]) -> None:
    """Обновить матчи. Перенос на другое время, корт или день остаётся в changes вместе со старым значением."""
    now = datetime.now(timezone.utc)
    old = {m.key: m for m in db.query(ScheduleMatch).filter_by(tournament_id=t.id)}
    seen = set()
    for it in items:
        if it.key in seen:
            continue
        seen.add(it.key)
        data = asdict(it)
        m = old.get(it.key)
        if m is None:
            db.add(ScheduleMatch(tournament_id=t.id, **data))
            continue
        if it.status != "planned":  # матч начался: оставляем время, которое было в расписании
            data["starts_at"], data["time_text"] = m.starts_at, m.time_text
        changes = {}
        for f in ("day", "court", "starts_at", "time_text"):
            before = getattr(m, f)
            if before is not None and before != data[f]:
                changes[f] = _iso(before)
        if changes:
            m.changes, m.changed_at = changes, now
        for k, v in data.items():
            setattr(m, k, v)
    # Убираем только то, что пропало из дней, которые сейчас прочитали. Пустой день считаем сбоем страницы.
    full = {it.day for it in items} & days
    for key, m in old.items():
        if key not in seen and m.day in full:
            db.delete(m)


def check_schedule(db: Session, t: Tournament, force: bool = False) -> None:
    now = datetime.now(timezone.utc)
    full = force or t.schedule_full_at is None or now - t.schedule_full_at >= FULL_EVERY
    t.schedule_checked_at = now
    try:
        if schedule_source(t.schedule_url) == "unitedcup":
            items, days = fetch_united_cup(near_only=not full, today=now.date())
        else:
            items, days = fetch_wta_schedule(t.schedule_url)
        save_schedule(db, t, items, days)
        t.schedule_error = None if items or days else "Расписание на сайте ещё не вышло"
        if full:
            t.schedule_full_at = now
    except SiteError as e:
        t.schedule_error = str(e)


def _due(t: Tournament, now: datetime) -> tuple[bool, bool]:
    def ready(checked: Optional[datetime], error: Optional[str], every: timedelta) -> bool:
        wait = RETRY_AFTER_ERROR if error else every
        return checked is None or now - checked >= wait
    return (bool(schedule_source(t.schedule_url)) and ready(t.schedule_checked_at, t.schedule_error, timedelta(0)),
            bool(draw_source(t.draw_url)) and ready(t.draw_checked_at, t.draw_error, DRAW_EVERY))


def run_site_schedule() -> None:
    """Раз в 2 минуты: турниры со ссылками, которые идут или начнутся в ближайшие 4 дня."""
    from database.db import SessionLocal

    now = datetime.now(timezone.utc)
    today = now.date()
    with SessionLocal() as db:
        ids = [i for (i,) in db.query(Tournament.id).filter(
            or_(Tournament.schedule_url.isnot(None), Tournament.draw_url.isnot(None)),
            Tournament.status != TournamentStatus.COMPLETED,
            or_(Tournament.start_date.is_(None), Tournament.start_date <= today + timedelta(days=4)),
            or_(Tournament.end_date.is_(None), Tournament.end_date >= today - timedelta(days=1)))]
        for tid in ids:
            try:
                t = db.get(Tournament, tid)
                schedule, draw = _due(t, now)
                if schedule:
                    check_schedule(db, t)
                if draw:
                    check_draw(db, t)
                db.commit()
            except Exception as e:  # один турнир не должен останавливать остальные
                db.rollback()
                logger.error(f"[T{tid}] site schedule: {type(e).__name__}: {e}")
