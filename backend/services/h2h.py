"""Личные встречи (H2H) из API-Tennis: загружаем впрок в свою базу, игрокам отдаём только из неё.

Число запросов к API не зависит от числа игроков на сайте. Раз в минуту воркер смотрит, каких пар ещё нет,
и грузит их по важности, пока не кончится суточный запас (H2H_DAILY_LIMIT):
1. матчи Дейли, которые ещё не сыграны;
2. известные пары в сетках;
3. пары, которые игроки уже собрали в своих прогнозах, популярные раньше;
4. остальные возможные пары открытых сеток, от ближнего круга к финалу.

Счёт встреч меняется, только когда эти двое сыграли снова, поэтому загруженное обновляем редко.
Встречу, из-за которой смотрят H2H, не добавляем: на карточке сыгранного матча остаётся счёт до него.
"""
from __future__ import annotations

import logging
import os
import time
from datetime import date, datetime, timedelta, timezone
from typing import Iterable, Iterator, Optional

import pytz
from sqlalchemy import and_, func, or_, text
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from database.models import H2H, BracketMatch, DailyMatch, Player, Tournament, TournamentStatus
from services import bracket_v2_public as v2
from services.daily_feed import KEY_PREFIX

logger = logging.getLogger(__name__)

MSK = pytz.timezone("Europe/Moscow")
RUN_SECONDS = 20  # дольше не держим воркер: рядом ждёт живой счёт
PAUSE = 0.1
FRESH = timedelta(days=7)  # пары, которые скоро сыграют
FRESH_MAYBE = timedelta(days=30)  # пары, которые только могут встретиться
FAILED_PAUSE = timedelta(minutes=10)  # API отказал: столько его не трогаем
FAILED_RETRY = timedelta(hours=1)  # а эту же пару пробуем ещё позже, чтобы она не держала очередь

Pair = tuple[int, int]  # наши ID игроков
Keys = tuple[str, str]  # ключи API, key1 < key2


def daily_limit() -> int:
    try:
        return max(0, int(os.getenv("H2H_DAILY_LIMIT", "").strip() or 150))
    except ValueError:
        return 150


# ---------- разбор ответа API ----------

def parse_h2h(raws: Iterable[dict], keys: Keys) -> dict:
    """Встречи в нашем виде, winner и счёт — со стороны key1. Без пар, юниоров и матчей, где соперник не вышел."""
    from services.tennis_service import clean_round, format_set_score

    out, seen = [], set()
    for m in raws:
        if not isinstance(m, dict):
            continue
        k1, k2 = str(m.get("first_player_key") or ""), str(m.get("second_player_key") or "")
        kind = str(m.get("event_type_type") or "").lower()
        status = str(m.get("event_status") or "").lower()
        won = str(m.get("event_winner") or "")
        if (k1, k2) not in (keys, keys[::-1]) or m.get("event_key") in seen:
            continue
        if any(x in kind for x in ("doubles", "boys", "girls", "junior")):
            continue
        if any(x in status for x in ("walk", "w/o", "can")) or not ("First" in won or "Second" in won):
            continue
        seen.add(m.get("event_key"))
        turned = k1 != keys[0]

        def ours(a, b):
            return [b, a] if turned else [a, b]

        sets = [ours(format_set_score(s.get("score_first")), format_set_score(s.get("score_second")))
                for s in m.get("scores") or [] if isinstance(s, dict)]
        parts = [p.strip() for p in str(m.get("event_final_result") or "").split("-")]
        result = ours(int(parts[0]), int(parts[1])) if len(parts) == 2 and all(p.isdigit() for p in parts) else None
        out.append({"date": str(m.get("event_date") or ""),
                    "tournament": str(m.get("tournament_name") or "").replace(" Singles", "").strip(),
                    "round": clean_round(m.get("tournament_round")) if " - " in str(m.get("tournament_round") or "") else "",
                    "winner": 2 if ("First" in won) == turned else 1,
                    "sets": [s for s in sets if all(s)] or None, "result": result})
    out.sort(key=lambda x: x["date"], reverse=True)
    return {"wins1": sum(x["winner"] == 1 for x in out), "wins2": sum(x["winner"] == 2 for x in out), "matches": out}


# ---------- какие пары нужны ----------

def _daily_pairs(db: Session, now: datetime) -> list[Pair]:
    msk = now.astimezone(MSK).replace(tzinfo=None)
    m = DailyMatch
    return [(a, b) for a, b in db.query(m.player1_id, m.player2_id)
            .filter(m.hidden.is_(False), m.status.in_(("PLANNED", "LIVE")), m.player1_id.isnot(None),
                    m.player2_id.isnot(None), m.start_time >= msk - timedelta(days=1))
            .order_by(m.start_time, m.id)]


def _live_tournaments(db: Session) -> list[Tournament]:
    return (db.query(Tournament)
            .filter(Tournament.bracket_mode == "v2", Tournament.draw_size.isnot(None),
                    Tournament.status != TournamentStatus.COMPLETED,
                    or_(Tournament.end_date.is_(None), Tournament.end_date >= date.today() - timedelta(days=1)))
            .order_by(Tournament.start_date, Tournament.id).all())


def _picked_pairs(db: Session, ids: list[int]) -> list[Pair]:
    """Кого с кем свели в прогнозах следующего круга, от самых частых пар."""
    if not ids:
        return []
    return [(a, b) for a, b in db.execute(text("""
        SELECT a.player_id, b.player_id FROM bracket_picks a
        JOIN bracket_picks b ON b.tournament_id = a.tournament_id AND b.user_id = a.user_id
         AND b.round_no = a.round_no AND b.position = a.position + 1
        WHERE a.tournament_id = ANY(:ids) AND a.position % 2 = 1
        GROUP BY 1, 2 ORDER BY count(*) DESC, 1, 2
    """), {"ids": ids})]


def possible_pairs(matches: list[BracketMatch]) -> dict[int, list[Pair]]:
    """Круг -> пары, которые ещё могут в нём встретиться. Выбывшие игроки дальше не идут."""
    through: dict[tuple[int, int], set[int]] = {}
    out: dict[int, list[Pair]] = {}
    for m in sorted(matches, key=lambda m: (m.round_no, m.position)):
        sides = []
        for pid, feeder in ((m.player1_id, m.position * 2 - 1), (m.player2_id, m.position * 2)):
            sides.append({pid} if pid else through.get((m.round_no - 1, feeder), set()))
        through[(m.round_no, m.position)] = {m.winner_id} if m.winner_id else sides[0] | sides[1]
        if not m.winner_id:
            out.setdefault(m.round_no, []).extend((a, b) for a in sorted(sides[0]) for b in sorted(sides[1]))
    return out


def _wanted(db: Session, now: datetime) -> Iterator[tuple[list[Pair], timedelta]]:
    """Очереди пар по важности. Следующая считается, только если на неё остался запас."""
    yield _daily_pairs(db, now), FRESH
    tournaments = _live_tournaments(db)
    draws = {t.id: db.query(BracketMatch).filter(BracketMatch.tournament_id == t.id).all() for t in tournaments}
    yield [(m.player1_id, m.player2_id) for rows in draws.values() for m in rows
           if m.player1_id and m.player2_id and not m.winner_id], FRESH
    open_ids = [t.id for t in tournaments if v2.effective_status(t, now) in ("ACTIVE", "PLANNED")]
    yield _picked_pairs(db, open_ids), FRESH_MAYBE
    rounds: dict[int, list[Pair]] = {}
    for tid in open_ids:
        for r, pairs in possible_pairs(draws[tid]).items():
            rounds.setdefault(r, []).extend(pairs)
    for r in sorted(rounds):
        yield rounds[r], FRESH_MAYBE


def player_keys(db: Session, ids: Iterable[int]) -> dict[int, str]:
    """Наш ID -> ключ API. Кого API не знает (и сборных United Cup), здесь нет."""
    return {pid: ext[len(KEY_PREFIX):] for pid, ext in db.query(Player.id, Player.external_key)
            .filter(Player.id.in_(set(ids)), Player.external_key.like(f"{KEY_PREFIX}%"))}


def _pair(keys: dict[int, str], a: int, b: int) -> Optional[Keys]:
    ka, kb = keys.get(a), keys.get(b)
    if not ka or not kb or ka == kb:
        return None
    return (ka, kb) if ka < kb else (kb, ka)


def _rows(db: Session, keys: Iterable[str]) -> dict[Keys, H2H]:
    """Всё, что загружено между этими игроками."""
    ks = set(keys)
    q = db.query(H2H.key1, H2H.key2, H2H.wins1, H2H.wins2, H2H.fetched_at, H2H.failed_at)
    return {(r.key1, r.key2): r for r in q.filter(H2H.key1.in_(ks), H2H.key2.in_(ks))} if ks else {}


def _played_again(db: Session) -> dict[frozenset, datetime]:
    """Кто сыграл друг с другом за последнюю неделю: их счёт встреч устарел."""
    m = DailyMatch
    since = datetime.now(MSK).replace(tzinfo=None) - FRESH
    return {frozenset((a, b)): MSK.localize(at) for a, b, at in
            db.query(m.player1_id, m.player2_id, func.max(m.start_time))
            .filter(m.status == "COMPLETED", m.start_time >= since, m.player1_id.isnot(None), m.player2_id.isnot(None))
            .group_by(m.player1_id, m.player2_id)}


def pick_queue(db: Session, room: int, now: Optional[datetime] = None) -> list[Keys]:
    """До room пар, которые надо загрузить сейчас."""
    now = now or datetime.now(timezone.utc)
    again = _played_again(db)
    out: dict[Keys, None] = {}
    for pairs, fresh in _wanted(db, now):
        keys = player_keys(db, {pid for p in pairs for pid in p})
        have = _rows(db, keys.values())
        for a, b in pairs:
            k = _pair(keys, a, b)
            if k is None or k in out:
                continue
            row = have.get(k)
            if row is not None:
                if row.failed_at and row.failed_at > now - FAILED_RETRY:
                    continue
                met = again.get(frozenset((a, b)))
                if row.fetched_at and row.fetched_at > now - fresh and not (met and met > row.fetched_at):
                    continue
            out[k] = None
            if len(out) >= room:
                return list(out)
    return list(out)


# ---------- загрузка ----------

ERROR_KEY = "pc:h2h:error"


def _remember_error(message: Optional[str]) -> None:
    """Последний отказ API для status(). Воркер и сайт — разные процессы, поэтому через Redis. Ключа API в тексте нет."""
    from utils.cache import _client
    r = _client()
    if r is not None:
        try:
            r.set(ERROR_KEY, message, ex=86400) if message else r.delete(ERROR_KEY)
        except Exception as e:
            logger.warning(f"H2H: Redis недоступен ({type(e).__name__})")


def _last_error() -> Optional[str]:
    from utils.cache import _client
    r = _client()
    try:
        raw = r.get(ERROR_KEY) if r is not None else None
    except Exception:
        return None
    return raw.decode("utf-8") if isinstance(raw, bytes) else raw


def _save(db: Session, keys: Keys, values: dict) -> None:
    row = dict(key1=keys[0], key2=keys[1], **values)
    db.execute(insert(H2H).values(**row).on_conflict_do_update(index_elements=["key1", "key2"], set_=values))
    db.commit()


def run_h2h() -> int:
    """Загрузить недостающие пары. Возвращает, сколько загрузили."""
    from database.db import SessionLocal
    from services.tennis_service import TENNIS_API_KEY, ApiTennisError, fetch_h2h

    limit = daily_limit()
    if not limit or not TENNIS_API_KEY:
        logger.warning("H2H: загрузка выключена, " + ("нет TENNIS_API_KEY" if limit else "H2H_DAILY_LIMIT=0"))
        return 0
    now = datetime.now(timezone.utc)
    done = 0
    try:
        with SessionLocal() as db:
            if db.query(H2H.key1).filter(H2H.failed_at > now - FAILED_PAUSE).first():
                logger.info("H2H: недавно был отказ API, жду")
                return 0
            day = now - timedelta(days=1)
            spent = db.query(func.count()).select_from(H2H).filter(
                or_(H2H.fetched_at > day, H2H.failed_at > day)).scalar()
            if spent >= limit:
                logger.info(f"H2H: суточный запас потрачен, {spent} из {limit}")
                return 0
            queue = pick_queue(db, limit - spent, now)
            if not queue:
                logger.info(f"H2H: новых пар нет, {status(db)}")
            db.commit()  # пока ждём ответы API, соединение не держит транзакцию
            started = time.monotonic()
            for keys in queue:
                if time.monotonic() - started > RUN_SECONDS:
                    break
                try:
                    raws = fetch_h2h(*keys)
                except ApiTennisError as e:
                    logger.error(f"H2H: {e}")
                    _remember_error(str(e))
                    _save(db, keys, {"failed_at": datetime.now(timezone.utc)})
                    break
                _save(db, keys, {**parse_h2h(raws, keys), "fetched_at": datetime.now(timezone.utc), "failed_at": None})
                if not done:
                    _remember_error(None)
                done += 1
                time.sleep(PAUSE)
    except Exception as e:
        logger.exception(f"H2H error: {e}")
    if done:
        logger.info(f"H2H: загружено пар {done}, за сутки {spent + done} из {limit}")
    return done


def status(db: Session) -> dict:
    """Работает ли загрузка: видно без логов воркера, адрес GET /h2h/status. Личных данных здесь нет."""
    pairs = _daily_pairs(db, datetime.now(timezone.utc))
    keys = player_keys(db, {pid for p in pairs for pid in p}) if pairs else {}
    total, met, ok, failed = db.query(
        func.count(H2H.fetched_at), func.count().filter(H2H.wins1 + H2H.wins2 > 0),
        func.max(H2H.fetched_at), func.max(H2H.failed_at)).one()
    return {"loaded": total, "met": met, "last_ok": ok and ok.isoformat(), "last_failed": failed and failed.isoformat(),
            "last_error": _last_error(),
            "daily_pairs": len(pairs), "daily_pairs_with_keys": sum(_pair(keys, a, b) is not None for a, b in pairs)}


# ---------- для сайта ----------

def _wins(row, first_key: str) -> list[int]:
    return [row.wins1, row.wins2] if row.key1 == first_key else [row.wins2, row.wins1]


def day_summary(db: Session, matches: list[DailyMatch]) -> dict[str, dict]:
    """ID матча Дейли -> счёт личных встреч. Пар, которые не встречались, здесь нет."""
    ids = {pid for m in matches for pid in (m.player1_id, m.player2_id) if pid}
    keys = player_keys(db, ids) if ids else {}
    have = _rows(db, keys.values())
    out = {}
    for m in matches:
        k = _pair(keys, m.player1_id, m.player2_id)
        row = have.get(k) if k else None
        if row is not None and row.wins1 + row.wins2:
            out[m.id] = {"p1": m.player1_id, "p2": m.player2_id, "wins": _wins(row, keys[m.player1_id])}
    return out


def tournament_summary(db: Session, t: Tournament) -> dict:
    """Все пары турнира, которые уже встречались. Коротко, чтобы сетка на 128 не раздувала ответ:
    players: [[id, имя как в сетке]], pairs: [[номер первого, номер второго, побед первого, побед второго]]."""
    names = v2.display_names(db, db.query(BracketMatch).filter(BracketMatch.tournament_id == t.id).all())
    keys = player_keys(db, names) if names else {}
    order = sorted(keys)
    at = {keys[pid]: i for i, pid in enumerate(order)}
    pairs = [[at[k1], at[k2], r.wins1, r.wins2] for (k1, k2), r in sorted(_rows(db, at).items()) if r.wins1 + r.wins2]
    return {"players": [[pid, names[pid]] for pid in order], "pairs": pairs}


def details(db: Session, p1: int, p2: int) -> dict:
    """Все встречи двух игроков со стороны p1."""
    keys = player_keys(db, (p1, p2))
    k = _pair(keys, p1, p2)
    row = db.query(H2H).filter(and_(H2H.key1 == k[0], H2H.key2 == k[1])).first() if k else None
    if row is None:
        return {"wins": [0, 0], "matches": []}
    turn = keys[p1] != row.key1

    def side(m: dict) -> dict:
        if not turn:
            return m
        return {**m, "winner": 3 - m["winner"], "sets": [s[::-1] for s in m["sets"]] if m["sets"] else None,
                "result": m["result"][::-1] if m["result"] else None}

    return {"wins": _wins(row, keys[p1]), "matches": [side(m) for m in row.matches or []]}
