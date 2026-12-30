"""Сетки турниров из API-Tennis (метод get_draw) в bracket_matches.

Админ один раз выбирает турнир API в настройках нашего турнира (external_key = 'apitennis:<ключ>'). Дальше воркер
раз в минуту зовёт run_draw_feed, а запросы к API при этом идут редко:
- сама сетка раз в 30 минут, пока в первом круге есть пустые места или турнир не начался, потом раз в час.
  Только от START_BEFORE до старта и до следующего дня после финала: до 48 запросов в сутки на турнир;
- результаты каждую минуту из матчей Daily, которые уже лежат в базе: без запросов;
- счёт по сетам, если матча не было в Daily: ещё один запрос на турнир вместе с сеткой.

Что загрузка не делает:
- не трогает матчи с ручной правкой (locked);
- не строит сетку, если API сам восстановил её по сыгранным матчам (source = reconstructed_from_results):
  места в такой сетке не официальные. Результаты из неё берём;
- не переставляет игроков, когда на турнир уже есть прогнозы. Замена снявшегося на LL/Q проходит, всё остальное
  попадает в список расхождений в админке.
"""
from __future__ import annotations

import logging
import re
from dataclasses import dataclass
from datetime import datetime, time, timedelta, timezone
from typing import Optional

from fastapi import HTTPException
from sqlalchemy import or_, text
from sqlalchemy.orm import Session

from database.models import BracketMatch, BracketPick, DailyMatch, Player, Tournament, TournamentStatus
from services import bracket_v2, bracket_v2_public, tennis_service
from services.daily_feed import KEY_PREFIX, PlayerResolver
from services.players_import import add_alias
from services.site_schedule import same_name
from services.team_event import is_team_event
from services.tennis_service import ApiTennisError
from utils import cache

logger = logging.getLogger(__name__)

START_BEFORE = timedelta(days=4)
WAITING_EVERY = timedelta(minutes=30)
PLAYING_EVERY = timedelta(minutes=60)
TOURS = {"atp singles": "ATP", "wta singles": "WTA"}
_NOBODY = re.compile(r"^(tbd|tba|bye|q|ll|qualifier.*|lucky loser.*|winner .*|to be .*|[\s?/-]*)$", re.I)


class DrawFeedError(Exception):
    """Текст показывается в админке."""


# ---------- разбор ответа ----------

@dataclass(frozen=True)
class Side:
    key: Optional[str]
    name: str
    seed: Optional[str]

    @property
    def uid(self) -> str:
        return self.key or self.name.lower()


@dataclass
class Slot:
    p1: Optional[Side]
    p2: Optional[Side]
    bye: bool
    winner: Optional[Side]
    status: str              # finished | retired | walkover
    match_key: Optional[str]


@dataclass
class ApiDraw:
    official: bool
    rounds: list[list[Slot]]  # круги по порядку, в круге матчи сверху вниз

    @property
    def size(self) -> int:
        return len(self.rounds[0]) * 2


def _side(raw) -> Optional[Side]:
    if not isinstance(raw, dict):
        return None
    name = " ".join(str(raw.get("name") or "").split())
    if _NOBODY.match(name):
        return None
    return Side(str(raw.get("player_key") or "") or None, name, str(raw.get("seed") or "").strip("()[] ") or None)


def _slot(m: dict) -> Slot:
    p1, p2 = _side(m.get("first_player")), _side(m.get("second_player"))
    state = str(m.get("status") or "").lower()
    names = [str((m.get(k) or {}).get("name") or "").strip().lower() for k in ("first_player", "second_player")]
    bye = (state == "bye" or "bye" in names) and (p1 is None) != (p2 is None)
    won = str(m.get("winner_player_key") or "")
    winner = next((p for p in (p1, p2) if p and p.key and p.key == won), None) if p1 and p2 and not m.get("live") else None
    status = "retired" if "ret" in state else "walkover" if re.search(r"walk|w/o|cancel", state) else "finished"
    return Slot(p1, p2, bye, winner, status, str(m.get("match_key") or "") or None)


def parse_draw(data: dict) -> ApiDraw:
    """Основная одиночная сетка. Любая странность в форме сетки — ошибка: лучше не загрузить, чем расставить криво."""
    brackets = [b for b in data.get("brackets") or [] if not b.get("qualification") and b.get("rounds")
                and "doubles" not in str(b.get("stage") or "").lower()]
    if not brackets:
        raise DrawFeedError("Сетки этого турнира в API ещё нет")
    main = max(brackets, key=lambda b: max(len(r.get("matches") or []) for r in b["rounds"]))
    raw = sorted(([*(r.get("matches") or [])] for r in main["rounds"]), key=len, reverse=True)
    raw = [sorted(r, key=lambda m: int(m.get("match_number") or m.get("draw_key") or 0)) for r in raw if r]
    size = len(raw[0]) * 2 if raw else 0
    official = data.get("source") == "draw_feed"
    if official:
        if size not in bracket_v2.VALID_DRAW_SIZES or [len(r) for r in raw] != [
                bracket_v2.matches_in_round(size, n) for n in range(1, bracket_v2.rounds_count(size) + 1)]:
            raise DrawFeedError(f"API прислал неполную сетку: матчей по кругам {', '.join(str(len(r)) for r in raw)}")
        for row, after in zip(raw, raw[1:]):
            keys = [m.get("draw_key") for m in after]
            if any(m.get("next_slot_key") not in (None, keys[i // 2]) for i, m in enumerate(row)):
                raise DrawFeedError("API прислал сетку, в которой не сходится порядок матчей")
    rounds = [[_slot(m) for m in r] for r in raw]
    if official:
        # Матч закрыт без победителя (снятие до игры), но соперник уже стоит в следующем круге
        for row, after in zip(rounds, rounds[1:]):
            for i, s in enumerate(row):
                nxt = after[i // 2]
                there = nxt.p1 if i % 2 == 0 else nxt.p2
                if s.p1 and s.p2 and not s.winner and there:
                    s.winner = next((p for p in (s.p1, s.p2) if p.uid == there.uid), None)
    return ApiDraw(official, rounds)


def bracket_score(score: Optional[str], flip: bool = False) -> Optional[str]:
    """Счёт Daily '6-4, 7(7)-6(3) (40:15)' -> счёт сетки '6-4 7-6(3)'. flip: в сетке игроки стоят наоборот."""
    sets = []
    for a, ta, b, tb in re.findall(r"(?<![\d(:])(\d+)(?:\((\d+)\))?-(\d+)(?:\((\d+)\))?", score or ""):
        tie = min((int(x) for x in (ta, tb) if x), default=None)
        a, b = (b, a) if flip else (a, b)
        sets.append(f"{a}-{b}" + (f"({tie})" if tie is not None else ""))
    return " ".join(sets) or None


# ---------- игроки ----------

class _Players:
    """Игрок API -> наш игрок. Сначала смотрим, не стоит ли он уже в нашей сетке, чтобы не завести дубль."""

    def __init__(self, db: Session, t: Tournament, tour: Optional[str], ours: list[BracketMatch]):
        self.db, self.tour = db, tour
        self.resolver = PlayerResolver(db)
        ids = {i for m in ours for i in (m.player1_id, m.player2_id) if i}
        self.in_draw = {p.id: p for p in db.query(Player).filter(Player.id.in_(ids))} if ids else {}
        self.done: dict[str, int] = {}

    def _free(self, p: Optional[Player]) -> bool:
        return p is not None and not (p.external_key or "").startswith(KEY_PREFIX)

    def id(self, s: Optional[Side], here: Optional[int] = None) -> Optional[int]:
        if s is None:
            return None
        if s.uid not in self.done:
            self.done[s.uid] = self._find(s, self.in_draw.get(here)).id
        return self.done[s.uid]

    def _find(self, s: Side, here: Optional[Player]) -> Player:
        ext = f"{KEY_PREFIX}{s.key}" if s.key else None
        if ext:
            for p in self.in_draw.values():
                if p.external_key == ext:
                    return p
        same = [here] if self._free(here) and same_name(here.name_en, s.name) else [
            p for p in self.in_draw.values() if self._free(p) and same_name(p.name_en, s.name)]
        if len(same) != 1:
            return self.resolver.resolve(s.name, s.key, self.tour)
        p = same[0]
        if ext and not p.external_key and not self.db.query(Player.id).filter(Player.external_key == ext).first():
            p.external_key = ext
        add_alias(self.db, p, s.name)
        self.db.flush()
        return p


# ---------- запись в сетку ----------

Results = dict[frozenset, tuple[int, str, Optional[str], Optional[int]]]  # пара -> победитель, статус, счёт, чей счёт первый


def _matches(db: Session, t: Tournament) -> list[BracketMatch]:
    return (db.query(BracketMatch).filter_by(tournament_id=t.id)
            .order_by(BracketMatch.round_no, BracketMatch.position).all())


def _label(t: Tournament, m: BracketMatch) -> str:
    return f"{bracket_v2.round_label(t.draw_size, m.round_no)}, матч {m.position}"


def _place(db: Session, t: Tournament, api: ApiDraw, ours: list[BracketMatch], players: _Players) -> tuple[list[str], list[dict], bool]:
    """Первый круг: игроки, посев, bye. Возвращает расхождения, замены и было ли что-то изменено."""
    issues: list[str] = []
    replaced: list[dict] = []
    changed = False
    first = {m.position: m for m in ours if m.round_no == 1}
    has_picks = db.query(BracketPick.id).filter_by(tournament_id=t.id).first() is not None
    plan = [(first[i], s, players.id(s.p1, first[i].player1_id), players.id(s.p2, first[i].player2_id))
            for i, s in enumerate(api.rounds[0], 1)]
    there = {pid for _, _, a, b in plan for pid in (a, b) if pid}
    here = {pid for m in first.values() for pid in (m.player1_id, m.player2_id) if pid}
    names = lambda pid: db.get(Player, pid).name_en  # noqa: E731

    swaps = [(m, side, getattr(m, f"player{side}_id"), new) for m, _, a, b in plan if not m.locked
             for side, new in ((1, a), (2, b)) if new and getattr(m, f"player{side}_id") not in (None, new)]
    # Снявшихся не бывает много: если «сменилась» заметная часть сетки, это другая сетка или сбой API
    too_many = has_picks and len(swaps) > max(4, api.size // 8)
    if too_many:
        issues.append(f"В API другие игроки на {len(swaps)} местах первого круга. Прогнозы уже есть, поэтому сетка не изменена")
    blocked = set()
    if has_picks:
        for m, side, old, new in swaps:
            if not too_many and old not in there and new not in here and (m.winner_id is None or m.status == "bye"):
                move = bracket_v2_public.effective_status(t) in ("CLOSED", "COMPLETED")
                db.flush()
                _, picks = bracket_v2.replace_player(db, t.id, old, new, transfer_picks=move)
                replaced.append({"old": names(old), "new": names(new), "picks": picks, "at": _now().isoformat()})
                changed = True
            else:
                blocked.add(m.id)
                if not too_many:
                    issues.append(f"{_label(t, m)}: в API {names(new)}, у нас {names(old)}")

    for m, s, a, b in plan:
        if m.locked:
            for side, new in ((1, a), (2, b)):
                old = getattr(m, f"player{side}_id")
                if new and new != old:
                    issues.append(f"{_label(t, m)} закреплён вручную: в API {names(new)}, у нас {names(old) if old else 'пусто'}")
            continue
        if m.id in blocked:
            continue
        before = (m.player1_id, m.player2_id, m.seed1, m.seed2, m.status, m.winner_id)
        if m.status == "bye" and not s.bye and a and b:  # на место bye поставили соперника
            bracket_v2.set_result(db, m, None, None, "scheduled")
        bracket_v2.set_players(db, m, a or m.player1_id, b or m.player2_id)
        m.seed1, m.seed2 = (s.p1.seed if s.p1 else m.seed1), (s.p2.seed if s.p2 else m.seed2)
        if s.bye and (m.player1_id is None) != (m.player2_id is None):
            bracket_v2.set_result(db, m, m.player1_id or m.player2_id, None, "bye")
        if before != (m.player1_id, m.player2_id, m.seed1, m.seed2, m.status, m.winner_id):
            m.source = "import"
            changed = True
    return issues, replaced, changed


def _apply_results(db: Session, ours: list[BracketMatch], results: Results) -> bool:
    """ours идут по кругам, поэтому победитель первого круга успевает встать во второй и найти там свою пару."""
    changed = False
    for m in ours:
        if m.locked or not m.player1_id or not m.player2_id:
            continue
        found = results.get(frozenset((m.player1_id, m.player2_id)))
        if found is None:
            continue
        winner, status, score, first = found
        score = bracket_score(score, flip=first is not None and first != m.player1_id) or (
            m.score if m.winner_id == winner else None)
        if status == "finished" and m.winner_id == winner and m.status in ("retired", "walkover"):
            status = m.status  # Daily не знает, что был отказ, а сетка знала
        if (m.winner_id, m.status, m.score) != (winner, status, score):
            bracket_v2.set_result(db, m, winner, score, status)
            m.source = "import"
            changed = True
    return changed


def _daily_results(db: Session, t: Tournament) -> Results:
    """Сыгранные матчи Daily за дни турнира. В одной сетке пара встречается один раз, поэтому берём самую раннюю
    встречу. Полуфинал или финал в первые два дня — это доигрывают прошлую неделю."""
    if not t.start_date:
        return {}
    since = datetime.combine(t.start_date, time())
    until = datetime.combine((t.end_date or t.start_date + timedelta(days=15)) + timedelta(days=2), time())
    rows = db.query(DailyMatch).filter(
        DailyMatch.status == "COMPLETED", DailyMatch.winner.in_((1, 2)), DailyMatch.player1_id.isnot(None),
        DailyMatch.player2_id.isnot(None), DailyMatch.start_time >= since, DailyMatch.start_time < until,
        or_(DailyMatch.start_time >= since + timedelta(days=2), DailyMatch.round.is_(None),
            DailyMatch.round.notin_(("SF", "F")))).order_by(DailyMatch.start_time.desc())
    return {frozenset((d.player1_id, d.player2_id)):
            (d.player1_id if d.winner == 1 else d.player2_id, "finished", d.score, d.player1_id) for d in rows}


def _api_results(api: ApiDraw, players: _Players, fixtures: dict[str, dict]) -> Results:
    out: Results = {}
    for s in (s for row in api.rounds for s in row):
        if not (s.p1 and s.p2 and s.winner):
            continue
        f = fixtures.get(s.match_key or "", {})
        first = s.p1 if f.get("p1_key") == s.p1.key else s.p2
        out[frozenset((players.id(s.p1), players.id(s.p2)))] = (
            players.id(s.winner), s.status, f.get("score"), players.id(first))
    return out


def _merge(api: Results, daily: Results) -> Results:
    """Победителя и счёт берём из Daily (он свежее и его правит админ), отказ по ходу матча знает только сетка."""
    out = dict(api)
    for pair, (winner, status, score, first) in daily.items():
        known = api.get(pair)
        out[pair] = (winner, known[1] if known and known[0] == winner else status, score, first)
    return out


# ---------- загрузка ----------

def _now() -> datetime:
    return datetime.now(timezone.utc)


def api_key_of(t: Tournament) -> Optional[str]:
    key = t.external_key or ""
    return key[len(KEY_PREFIX):] if key.startswith(KEY_PREFIX) else None


def _season(t: Tournament) -> int:
    return (t.end_date or t.start_date or _now().date()).year  # турнир с 29 декабря по 4 января — уже новый сезон


def _tour(t: Tournament) -> Optional[str]:
    label = str((t.draw_feed or {}).get("label") or "")
    return next((x for x in ("ATP", "WTA") if label.startswith(x)), None)


def _missing_scores(db: Session, t: Tournament, api: ApiDraw) -> dict[str, dict]:
    """Счёт сыгранных матчей, которых не было в Daily: один запрос на весь турнир."""
    if not t.start_date or not any(s.winner and s.match_key and s.status != "walkover" for r in api.rounds for s in r):
        return {}
    done = {m_id for (m_id,) in db.query(DailyMatch.id).filter(
        DailyMatch.status == "COMPLETED",
        DailyMatch.id.in_([s.match_key for r in api.rounds for s in r if s.winner and s.match_key]))}
    scored = db.query(BracketMatch.id).filter(BracketMatch.tournament_id == t.id, BracketMatch.score.isnot(None)).count()
    need = [s for r in api.rounds for s in r if s.winner and s.match_key and s.status != "walkover" and s.match_key not in done]
    played = sum(1 for r in api.rounds for s in r if s.winner and s.status != "walkover")
    if not need or scored >= played:
        return {}
    try:
        raw = tennis_service.fetch_tournament_fixtures(
            api_key_of(t), (t.start_date - timedelta(days=2)).isoformat(),
            min((t.end_date or t.start_date + timedelta(days=15)) + timedelta(days=1), _now().date()).isoformat())
    except ApiTennisError as e:  # без счёта сетка всё равно полезна
        logger.warning(f"[T{t.id}] draw feed scores: {e}")
        return {}
    items = (tennis_service.normalize_match(m) for m in raw)
    return {it["id"]: it for it in items if it and it["status"] == "COMPLETED"}


def _finish(db: Session, t: Tournament, changed: bool) -> None:
    db.flush()
    if changed:
        bracket_v2_public.recalc_scores(db, t)
        cache.mark(db, "lb", "tournaments")


def _load(db: Session, t: Tournament) -> tuple[list[str], list[dict], bool]:
    data = tennis_service.fetch_draw(api_key_of(t), _season(t))
    api = parse_draw(data)
    fixtures = _missing_scores(db, t, api)
    # Тот же замок, что у Daily: обе загрузки заводят игроков и не должны завести одного дважды
    db.execute(text("SELECT pg_advisory_xact_lock(724602)"))
    ours = _matches(db, t)
    if not api.official and not ours:
        raise DrawFeedError("Официальная сетка в API ещё не вышла")
    if api.official and (not ours or t.draw_size != api.size):
        if any(m.player1_id or m.player2_id for m in ours):
            raise DrawFeedError(f"В API сетка на {api.size}, у нас на {t.draw_size}, и в ней уже есть игроки. "
                                "Поменяй размер ниже, если наша сетка ошибочная")
        for m in ours:
            db.delete(m)
        db.flush()
        bracket_v2.create_empty_draw(db, t, api.size)
        db.flush()
        ours = _matches(db, t)
    players = _Players(db, t, _tour(t), ours)
    issues, replaced, changed = _place(db, t, api, ours, players) if api.official else ([], [], False)
    if not api.official:
        issues.append("Официальной сетки в API пока нет: игроков не расставляю, беру только результаты")
    changed |= _apply_results(db, ours, _merge(_api_results(api, players, fixtures), _daily_results(db, t)))
    return issues, replaced, changed


def sync(db: Session, t: Tournament) -> None:
    """Прочитать сетку из API и записать к нам. Ошибка остаётся в состоянии турнира, наружу не летит. Коммитит сам."""
    tid = t.id
    state = {"error": None, "issues": []}
    replaced: list[dict] = []
    try:
        if not tennis_service.TENNIS_API_KEY:
            raise DrawFeedError("На сервере не задан TENNIS_API_KEY")
        state["issues"], replaced, changed = _load(db, t)
        state["loaded_at"] = _now().isoformat()
        _finish(db, t, changed)
    except (DrawFeedError, ApiTennisError) as e:
        db.rollback()
        state["error"] = str(e)
    except Exception as e:
        db.rollback()
        logger.exception(f"[T{tid}] draw feed")
        state["error"] = f"Не получилось разобрать ответ API ({type(e).__name__})"
    old = t.draw_feed or {}
    t.draw_feed = {**old, **state, "replaced": (old.get("replaced") or [])[-20:] + replaced}
    t.draw_feed_at = _now()
    db.commit()


def sync_results(db: Session, t: Tournament) -> bool:
    """Результаты из Daily, без запросов к API."""
    results = _daily_results(db, t)
    changed = bool(results) and _apply_results(db, _matches(db, t), results)
    if changed:
        _finish(db, t, True)
    db.commit()
    return changed


def _due(db: Session, t: Tournament, now: datetime) -> bool:
    today = now.date()
    if not t.start_date or not t.start_date - START_BEFORE <= today <= (
            t.end_date or t.start_date + timedelta(days=15)) + timedelta(days=1):
        return False
    if t.draw_feed_at is None:
        return True
    if t.draw_size and bracket_v2.champion_id(db, t):
        return False
    waiting = today < t.start_date or not t.draw_size or db.query(BracketMatch.id).filter(
        BracketMatch.tournament_id == t.id, BracketMatch.round_no == 1, BracketMatch.status != "bye",
        or_(BracketMatch.player1_id.is_(None), BracketMatch.player2_id.is_(None))).first() is not None
    return now - t.draw_feed_at >= (WAITING_EVERY if waiting else PLAYING_EVERY)


def run_draw_feed(now: Optional[datetime] = None) -> None:
    from database.db import SessionLocal

    now = now or _now()
    with SessionLocal() as db:
        ids = [i for (i,) in db.query(Tournament.id).filter(
            Tournament.external_key.like(f"{KEY_PREFIX}%"), Tournament.bracket_mode == "v2",
            Tournament.status != TournamentStatus.COMPLETED).order_by(Tournament.id)]
        for tid in ids:
            try:
                t = db.get(Tournament, tid)
                if tennis_service.TENNIS_API_KEY and _due(db, t, now):
                    sync(db, t)
                elif t.draw_size:
                    sync_results(db, t)
            except Exception as e:  # один турнир не должен останавливать остальные
                db.rollback()
                logger.error(f"[T{tid}] draw feed: {type(e).__name__}: {e}")


# ---------- админка ----------

def api_tournaments() -> list[dict]:
    def load():
        out = {}
        for r in tennis_service.fetch_tournaments():
            tour = TOURS.get(str(r.get("event_type_type") or "").strip().lower())
            if tour and r.get("tournament_key"):
                out[str(r["tournament_key"])] = f"{tour} {str(r.get('tournament_name') or '').strip()}"
        return [{"key": k, "label": v} for k, v in sorted(out.items(), key=lambda kv: kv[1])]
    if not tennis_service.TENNIS_API_KEY:
        raise HTTPException(503, "На сервере не задан TENNIS_API_KEY")
    try:
        return cache.cached("api_tournaments", "all", 86400, load)
    except ApiTennisError as e:
        raise HTTPException(502, str(e))


def link(t: Tournament, key: Optional[str], label: Optional[str]) -> None:
    if t.bracket_mode != "v2":
        raise HTTPException(409, "У архивного турнира сетка из таблицы, загрузка для него не работает")
    if is_team_event(t):
        raise HTTPException(409, "В United Cup играют страны, такая сетка из API не загружается")
    if key and not t.start_date:
        raise HTTPException(400, "Сначала укажи даты турнира: по ним берётся сезон и расписание проверок")
    t.external_key = f"{KEY_PREFIX}{key}" if key else None
    t.draw_feed = {"label": (label or key)[:120]} if key else None
    t.draw_feed_at = None


def ensure_linked(t: Tournament) -> None:
    if not api_key_of(t):
        raise HTTPException(400, "Сначала выбери турнир из API")


def state_out(db: Session, t: Tournament) -> dict:
    s = t.draw_feed or {}
    locked = db.query(BracketMatch.id).filter_by(tournament_id=t.id, locked=True).count()
    return {"tournament_key": api_key_of(t), "label": s.get("label"), "checked_at": t.draw_feed_at.isoformat() if t.draw_feed_at else None,
            "loaded_at": s.get("loaded_at"), "error": s.get("error"), "issues": s.get("issues") or [],
            "replaced": s.get("replaced") or [], "locked": locked}
