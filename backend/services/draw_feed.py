"""Сетки турниров в bracket_matches: из официальных PDF туров, а где их нет, из API-Tennis (метод get_draw).

Воркер раз в минуту зовёт run_draw_feed. От START_BEFORE до старта и до следующего дня после финала:
- PDF (draw_file) проверяем раз в 5 минут условным запросом. Файл не менялся: ничего не скачиваем и не пишем.
  Ссылку подставляем сами, админу делать ничего не нужно;
- API-Tennis запасной: только если админ выбрал турнир API (external_key = 'apitennis:<ключ>') и сетка из PDF ещё ни
  разу не загрузилась. Так бывает у Шлемов, у них файлы другие. До старта и пока в первом круге есть пустые места,
  раз в 30 минут, потом раз в час;
- результаты каждую минуту из матчей Daily, которые уже лежат в базе: без запросов;
- счёт по сетам, если матча не было в Daily: из PDF, а у API ещё одним запросом на турнир.

Загрузка только заполняет пустое. Если на месте уже кто-то стоит, сетку сама не меняет: отличия от файла считает
draw_check, он же пишет о них админам, а исправляет их человек. Игроков в матчах с ручной правкой (locked) не трогаем, а
результат ставим, только если админ не вписал или не снял его сам.
Не строим и сетку, которую API сам восстановил по сыгранным матчам (source = reconstructed_from_results): места в ней
не официальные, берём из неё только результаты.
"""
from __future__ import annotations

import logging
import re
from dataclasses import dataclass, field
from datetime import datetime, time, timedelta, timezone
from typing import Optional

from fastapi import HTTPException
from sqlalchemy import or_, text
from sqlalchemy.orm import Session

from database.models import BracketMatch, BracketPick, DailyMatch, Player, Tournament, TournamentStatus
from services import bracket_v2, bracket_v2_public, draw_check, draw_file, qualifiers, tennis_service, tour_files
from services.daily_feed import KEY_PREFIX, PlayerResolver
from services.players_import import add_alias
from services.draw_pdf import DrawSheet, Entry
from services.site_schedule import SiteError, same_name
from services.team_event import is_team_event
from services.tennis_service import ApiTennisError
from utils import cache

logger = logging.getLogger(__name__)

START_BEFORE = timedelta(days=4)
WAITING_EVERY = timedelta(minutes=30)
PLAYING_EVERY = timedelta(minutes=60)
FILE_EVERY = timedelta(seconds=290)       # раз в 5 минут: задача запускается раз в минуту, запас на её разброс
FILE_AFTER_ERROR = timedelta(minutes=15)
FILE_REREAD = timedelta(hours=1)          # есть расхождения: вдруг админ их уже исправил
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
    score: Optional[str] = None  # есть только у PDF, с точки зрения победителя


@dataclass
class ApiDraw:
    official: bool
    rounds: list[list[Slot]] = field(default_factory=list)  # круги по порядку, в круге матчи сверху вниз
    where: str = "API"       # для текста расхождений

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


def _qualifier(place: int) -> Side:
    """Место квалифаера, пока имени нет."""
    return Side(f"{qualifiers.KEY}{place}", qualifiers.EN, "Q")


def from_sheet(sheet: DrawSheet) -> ApiDraw:
    size = len(sheet.entries)
    if size not in bracket_v2.VALID_DRAW_SIZES:
        raise DrawFeedError(f"В PDF непривычная сетка: строк {size}")
    # Однофамильцев с одним именем в сетке не бывает, но место в таблице надёжнее имени
    row = [Side(None, e.name, e.seed) if isinstance(e, Entry) else None if e == "BYE" else _qualifier(i)
           for i, e in enumerate(sheet.entries, 1)]
    rounds: list[list[Slot]] = []
    for r in range(1, bracket_v2.rounds_count(size) + 1):
        slots, after = [], []
        for p in range(1, len(row) // 2 + 1):
            p1, p2 = row[2 * p - 2], row[2 * p - 1]
            pair = sheet.entries[2 * p - 2:2 * p] if r == 1 else []
            bye = "BYE" in pair and (p1 is None) != (p2 is None)
            res = sheet.results.get((r, p))
            winner = (p1, p2)[res.winner - 1] if res and p1 and p2 else None
            slots.append(Slot(p1, p2, bye, winner, res.status if winner else "finished", None, res.score if winner else None))
            after.append(p1 or p2 if bye else winner)
        rounds.append(slots)
        row = after
    return ApiDraw(True, rounds, "PDF")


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
        if (s.key or "").startswith(qualifiers.KEY):
            return qualifiers.own(self.db, int(s.key.removeprefix(qualifiers.KEY)))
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


class _SheetPlayers:
    """Игроки PDF: все найдены заранее, чтобы двое не попали в одну запись справочника."""

    def __init__(self, db: Session, tour: str, ours: list[BracketMatch], sheet: DrawSheet):
        finder = draw_file.Finder(db, tour, ours)
        found = finder.find(sheet.entries)
        self.changed = finder.changed  # появились флаги
        self.db = db
        self.ids = {sheet.entries[i].name.lower(): pid for i, pid in found.items()}

    def id(self, s: Optional[Side], here: Optional[int] = None) -> Optional[int]:
        if s and (s.key or "").startswith(qualifiers.KEY):
            return qualifiers.own(self.db, int(s.key.removeprefix(qualifiers.KEY)))
        return self.ids[s.uid] if s else None


# ---------- запись в сетку ----------

CLEARED = "cleared"  # BracketMatch.source: админ снял результат, сам он не вернётся

Results = dict[frozenset, tuple[int, str, Optional[str], Optional[int]]]  # пара -> победитель, статус, счёт, чей счёт первый


def _matches(db: Session, t: Tournament) -> list[BracketMatch]:
    return (db.query(BracketMatch).filter_by(tournament_id=t.id)
            .order_by(BracketMatch.round_no, BracketMatch.position).all())


def _place(db: Session, t: Tournament, api: ApiDraw, ours: list[BracketMatch], players: _Players | _SheetPlayers) -> tuple[list[str], bool]:
    """Первый круг: игроки на пустые места, их посев, bye. Возвращает, кого дописали в уже заполненную сетку."""
    filled: list[str] = []
    changed = False
    first = {m.position: m for m in ours if m.round_no == 1}
    here = {pid for m in first.values() for pid in (m.player1_id, m.player2_id) if pid}
    fresh = not here
    path = {(m.round_no, m.position): m for m in ours}
    held = {p.id for p in db.query(Player).filter(Player.id.in_(here)) if qualifiers.is_qualifier(p)} if here else set()

    def named(match: int, pid: int) -> str:
        p = db.get(Player, pid)
        return f"{bracket_v2.round_label(t.draw_size, 1)}, матч {match}: {p.name_ru or p.name_en}"

    for i, s in enumerate(api.rounds[0], 1):
        m = first[i]
        ids = players.id(s.p1, m.player1_id), players.id(s.p2, m.player2_id)
        if m.status != "bye":
            for n, who, new in ((1, s.p1, ids[0]), (2, s.p2, ids[1])):
                old, seed = getattr(m, f"player{n}_id"), getattr(m, f"seed{n}")
                waiting = bool(new) and who.name == qualifiers.EN
                # «Квалифаер» держит место для фамилии, поэтому её ставим и в матч с ручной правкой, вместе с прогнозами
                if old in held and new and not waiting and new not in here:
                    here.add(new)
                    qualifiers.swap_in(db, t, path, m, old, new, True)
                    setattr(m, f"player{n}_id", new)
                    setattr(m, f"seed{n}", who.seed)
                    filled.append(named(i, new))
                    changed = True
                    continue
                if m.locked and not (waiting and old is None):
                    continue
                if new and (old is None and new not in here or old == new and seed is None and who.seed):
                    if old is None:
                        here.add(new)
                        bracket_v2.set_players(db, m, *((new, m.player2_id) if n == 1 else (m.player1_id, new)))
                        if not waiting:
                            filled.append(named(i, new))
                    setattr(m, f"seed{n}", who.seed)
                    changed = True
                    if not m.locked:
                        m.source = "import"
            if s.bye and not m.locked and m.winner_id is None and (m.player1_id is None) != (m.player2_id is None) and (
                    m.player1_id is None) == (s.p1 is None):
                bracket_v2.set_result(db, m, m.player1_id or m.player2_id, None, "bye")
                m.source, changed = "import", True
    return ([] if fresh else filled), changed


def _seen(api: ApiDraw, players: _Players | _SheetPlayers) -> dict:
    """Что написано в источнике. С этим draw_check сравнивает нашу сетку в любой момент, не скачивая файл."""
    slots: list = []
    for s in api.rounds[0]:
        slots += [{"id": players.id(p), "name": p.name, "seed": p.seed} if p else "bye" if s.bye else None for p in (s.p1, s.p2)]
    wins = [[r, p, players.id(s.winner), s.score, s.status] for r, row in enumerate(api.rounds, 1)
            for p, s in enumerate(row, 1) if s.p1 and s.p2 and s.winner]
    return {"where": api.where, "slots": slots, "wins": wins}


def _apply_results(db: Session, ours: list[BracketMatch], results: Results) -> bool:
    """ours идут по кругам, поэтому победитель первого круга успевает встать во второй и найти там свою пару."""
    changed = False
    for m in ours:
        if not m.player1_id or not m.player2_id:
            continue
        # В матче с ручной правкой ставим результат на пустое место и дальше обновляем только то, что поставили сами
        if m.locked and (m.source == CLEARED or m.winner_id is not None and m.source != "import"):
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


def _api_results(api: ApiDraw, players: _Players | _SheetPlayers, fixtures: dict[str, dict]) -> Results:
    out: Results = {}
    for s in (s for row in api.rounds for s in row):
        if not (s.p1 and s.p2 and s.winner):
            continue
        if s.score:
            won = players.id(s.winner)
            out[frozenset((players.id(s.p1), players.id(s.p2)))] = (won, s.status, s.score, won)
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


def _load_api(db: Session, t: Tournament) -> tuple[dict, bool]:
    api = parse_draw(tennis_service.fetch_draw(api_key_of(t), _season(t)))
    fixtures = _missing_scores(db, t, api)
    return _write(db, t, api, lambda ours: _Players(db, t, _tour(t), ours), fixtures)


def _write(db: Session, t: Tournament, api: ApiDraw, players_for, fixtures: dict[str, dict]) -> tuple[dict, bool]:
    """Записать сетку. Возвращает, что запомнить в состоянии турнира, и изменилась ли сетка."""
    # Тот же замок, что у Daily: обе загрузки заводят игроков и не должны завести одного дважды
    db.execute(text("SELECT pg_advisory_xact_lock(724602)"))
    ours = _matches(db, t)
    if not api.official and not ours:
        raise DrawFeedError("Официальная сетка в API ещё не вышла")
    if api.official and (not ours or t.draw_size != api.size):
        if any(m.player1_id or m.player2_id for m in ours):
            raise DrawFeedError(f"В {api.where} сетка на {api.size}, у нас на {t.draw_size}, и в ней уже есть игроки. "
                                "Поменяй размер ниже, если наша сетка ошибочная")
        for m in ours:
            db.delete(m)
        db.flush()
        bracket_v2.create_empty_draw(db, t, api.size)
        db.flush()
        ours = _matches(db, t)
    players = players_for(ours)
    if api.official:
        for i, s in enumerate(api.rounds[0]):
            if not s.bye:
                s.p1, s.p2 = s.p1 or _qualifier(2 * i + 1), s.p2 or _qualifier(2 * i + 2)
        qualifiers.separate(db, t, ours)
        filled, changed = _place(db, t, api, ours, players)
        state = {"issues": [], "seen": _seen(api, players), "filled": ((t.draw_feed or {}).get("filled") or [])[-50:] + filled}
    else:
        state, changed = {"issues": ["Официальной сетки в API пока нет: игроков не расставляю, беру только результаты"]}, False
    changed |= getattr(players, "changed", False)
    changed |= _apply_results(db, ours, _merge(_api_results(api, players, fixtures), _daily_results(db, t)))
    return state, changed


def _save_state(t: Tournament, state: dict) -> None:
    t.draw_feed = {**(t.draw_feed or {}), **state}


def sync(db: Session, t: Tournament) -> None:
    """Прочитать сетку из API и записать к нам. Ошибка остаётся в состоянии турнира, наружу не летит. Коммитит сам."""
    tid = t.id
    state = {"error": None, "issues": []}
    try:
        if not tennis_service.TENNIS_API_KEY:
            raise DrawFeedError("На сервере не задан TENNIS_API_KEY")
        loaded, changed = _load_api(db, t)
        state.update(loaded)
        state["loaded_at"], state["source"] = _now().isoformat(), "api"
        _finish(db, t, changed)
    except (DrawFeedError, ApiTennisError) as e:
        db.rollback()
        state["error"] = str(e)
    except Exception as e:
        db.rollback()
        logger.exception(f"[T{tid}] draw feed")
        state["error"] = f"Не получилось разобрать ответ API ({type(e).__name__})"
    _save_state(t, state)
    t.draw_feed_at = _now()
    db.commit()


def sync_file(db: Session, t: Tournament, url: str, force: bool = False) -> None:
    """То же самое из PDF. Метку файла запоминаем только после удачной записи, иначе он больше не прочитается."""
    tid, state = t.id, {}
    old = _file_state(t, url)
    known = t.draw_size and db.query(BracketMatch.id).filter(
        BracketMatch.tournament_id == tid, or_(BracketMatch.player1_id.isnot(None), BracketMatch.player2_id.isnot(None))).first()
    s = t.draw_feed or {}
    reread = force or not known and not old.get("waiting") or bool(
        s.get("loaded_at") and draw_check.differences(db, t) and _now() - datetime.fromisoformat(s["loaded_at"]) >= FILE_REREAD)
    file = {"url": url, "version": draw_file.VERSION, "etag": old.get("etag"), "waiting": bool(old.get("waiting")), "error": None}
    try:
        got, sheet, etag = draw_file.fetch(t, url, None if reread else old.get("etag"))
        if got == "new":
            draw = from_sheet(sheet)
            tour = tour_files.schedule_file(url)[0]
            state, changed = _write(db, t, draw, lambda ours: _SheetPlayers(db, tour, ours, sheet), {})
            state.update(loaded_at=_now().isoformat(), source="pdf", error=None)
            _finish(db, t, changed)
        if got != "same":
            file.update(etag=etag, waiting=got == "waiting")
    except (DrawFeedError, SiteError) as e:
        db.rollback()
        state = {}
        file.update(error=str(e), etag=None)
    except Exception as e:
        db.rollback()
        logger.exception(f"[T{tid}] draw file")
        state = {}
        file.update(error=f"Не получилось записать сетку из PDF ({type(e).__name__})", etag=None)
    file["checked_at"] = _now().isoformat()
    _save_state(t, {**state, "file": file})
    db.commit()


def _file_state(t: Tournament, url: str) -> dict:
    """Что помним о файле. Ссылка или разбор поменялись: начинаем заново."""
    file = (t.draw_feed or {}).get("file") or {}
    return file if file.get("url") == url and file.get("version") == draw_file.VERSION else {}


def sync_results(db: Session, t: Tournament) -> bool:
    """Результаты из Daily, без запросов к API."""
    results = _daily_results(db, t)
    changed = bool(results) and _apply_results(db, _matches(db, t), results)
    if changed:
        _finish(db, t, True)
    db.commit()
    return changed


def _in_season(db: Session, t: Tournament, now: datetime) -> bool:
    """С 4 дней до старта и до следующего дня после финала, пока нет чемпиона."""
    return bool(t.start_date) and t.start_date - START_BEFORE <= now.date() <= (
        t.end_date or t.start_date + timedelta(days=15)) + timedelta(days=1) and not (
        t.draw_size and bracket_v2.champion_id(db, t))


def _due(db: Session, t: Tournament, now: datetime) -> bool:
    if not _in_season(db, t, now):
        return False
    if t.draw_feed_at is None:
        return True
    waiting = now.date() < t.start_date or not t.draw_size or db.query(BracketMatch.id).filter(
        BracketMatch.tournament_id == t.id, BracketMatch.round_no == 1, BracketMatch.status != "bye",
        or_(BracketMatch.player1_id.is_(None), BracketMatch.player2_id.is_(None))).first() is not None
    return now - t.draw_feed_at >= (WAITING_EVERY if waiting else PLAYING_EVERY)


def _file_due(db: Session, t: Tournament, url: str, now: datetime) -> bool:
    file = _file_state(t, url)
    if not _in_season(db, t, now):
        return False
    wait = FILE_AFTER_ERROR if file.get("error") else FILE_EVERY
    return not file.get("checked_at") or now - datetime.fromisoformat(file["checked_at"]) >= wait


def refresh(db: Session, t: Tournament, now: Optional[datetime] = None, force: bool = False) -> None:
    """Одна проверка турнира: PDF, при нужде API, потом результаты из Daily."""
    now = now or _now()
    url = draw_file.url_of(t) if t.start_date else None
    if url and (force or _file_due(db, t, url, now)):
        sync_file(db, t, url, force)
    if api_key_of(t) and (t.draw_feed or {}).get("source") != "pdf" and (
            force or tennis_service.TENNIS_API_KEY and _due(db, t, now)):
        sync(db, t)
    elif t.draw_size:
        sync_results(db, t)


def run_draw_feed(now: Optional[datetime] = None) -> None:
    from database.db import SessionLocal
    from services import draw_post

    now = now or _now()
    with SessionLocal() as db:
        ids = [i for (i,) in db.query(Tournament.id).filter(
            or_(Tournament.external_key.like(f"{KEY_PREFIX}%"), Tournament.start_date <= now.date() + START_BEFORE),
            Tournament.bracket_mode == "v2", Tournament.status != TournamentStatus.COMPLETED,
            or_(Tournament.end_date.is_(None), Tournament.end_date >= now.date() - timedelta(days=3))).order_by(Tournament.id)]
        for tid in ids:
            try:
                t = db.get(Tournament, tid)
                if t.draw_size and not is_team_event(t) and qualifiers.separate(db, t, _matches(db, t)):
                    _finish(db, t, True)
                    db.commit()
                if (t.draw_feed or {}).get("off") or is_team_event(t) or not (api_key_of(t) or draw_file.url_of(t)):
                    continue
                refresh(db, t, now)
            except Exception as e:  # один турнир не должен останавливать остальные
                db.rollback()
                logger.error(f"[T{tid}] draw feed: {type(e).__name__}: {e}")
        draw_check.run(db, now)  # чем наша сетка отличается от файла
        draw_post.run(db, now)  # пост с новой сеткой на проверку админам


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


def _check(t: Tournament) -> None:
    if t.bracket_mode != "v2":
        raise HTTPException(409, "У архивного турнира сетка из таблицы, загрузка для него не работает")
    if is_team_event(t):
        raise HTTPException(409, "В United Cup играют страны, такая сетка сама не загружается")


def link(t: Tournament, key: Optional[str], label: Optional[str]) -> None:
    _check(t)
    if key and not t.start_date:
        raise HTTPException(400, "Сначала укажи даты турнира: по ним берётся сезон и расписание проверок")
    t.external_key = f"{KEY_PREFIX}{key}" if key else None
    t.draw_feed = {**(t.draw_feed or {}), "label": (label or key)[:120] if key else None, "error": None}
    t.draw_feed_at = None


def switch(t: Tournament, on: bool) -> None:
    _check(t)
    t.draw_feed = {**(t.draw_feed or {}), "off": not on}


def ensure_source(t: Tournament) -> None:
    _check(t)
    if not t.start_date:
        raise HTTPException(400, "Сначала укажи даты турнира")
    if not api_key_of(t) and not draw_file.url_of(t):
        raise HTTPException(400, "Не знаю, где взять сетку: вставь ссылку на PDF или выбери турнир из API")


def state_out(db: Session, t: Tournament) -> dict:
    s = t.draw_feed or {}
    url = draw_file.url_of(t) if t.start_date else None
    file = _file_state(t, url) if url else {}
    locked = db.query(BracketMatch.id).filter_by(tournament_id=t.id, locked=True).count()
    return {"tournament_key": api_key_of(t), "label": s.get("label"), "checked_at": t.draw_feed_at.isoformat() if t.draw_feed_at else None,
            "loaded_at": s.get("loaded_at"), "source": s.get("source") or ("api" if s.get("loaded_at") else None),
            "error": s.get("error"), "issues": s.get("issues") or [], "differences": len(draw_check.differences(db, t)), "locked": locked,
            "off": bool(s.get("off")),
            "file": {"url": url, "checked_at": file.get("checked_at"), "waiting": bool(file.get("waiting")),
                     "error": file.get("error")} if url else None}
