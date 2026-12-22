"""Прогнозы участников турнира для админки: кто сделал прогноз и что именно выбрал.

Три вида турниров: новая сетка (bracket_picks, игроки по ID), архивная (user_picks, игроки строками)
и итоговый (finals_picks, списки имён по этапам). Наружу они отдаются в одном виде.
Угадан ли прогноз, решают те же правила, что и начисление очков, поэтому сумма сходится с лидербордом.
"""
from __future__ import annotations

from datetime import datetime, timezone
from types import SimpleNamespace
from typing import Optional

from sqlalchemy import text
from sqlalchemy.orm import Session

from database.models import (
    BracketMatch, BracketPick, FinalsDraw, FinalsPick, Leaderboard, Player, Tournament, TrueDraw, User, UserPick,
)
from services.bracket_v2 import matches_in_round, round_label, rounds_count
from services.bracket_v2_public import display_names, is_v2
from services.finals_service import ALL_STAGES, GROUP_STAGES, POINTS, is_finals
from services.sync_service import normalize_name as finals_name
from utils.score_calculator import calculate_score_for_user, get_tournament_weights, normalize_name

LEGACY_ROUNDS = ["R128", "R64", "R32", "R16", "QF", "SF", "F"]
FINALS_TOTAL = 7  # по двое из каждой группы, два финалиста и чемпион


def _iso(v: Optional[datetime]) -> Optional[str]:
    if v is None:
        return None
    return (v if v.tzinfo else v.replace(tzinfo=timezone.utc)).isoformat()


def _is_bye(name: Optional[str]) -> bool:
    return (name or "").strip().lower() == "bye"


def _known(name: Optional[str]) -> Optional[str]:
    """Имя игрока или None, если слот пустой, TBD или Bye."""
    name = (name or "").strip()
    return None if not name or name.lower() in ("bye", "tbd") else name


def _user_out(u: User) -> dict:
    full = " ".join(x.strip() for x in (u.first_name, u.last_name) if x and x.strip())
    return {"user_id": u.user_id, "username": u.username or None,
            "name": full or (f"@{u.username}" if u.username else str(u.user_id))}


# ---------- список участников ----------

def _v2_list(db: Session, t: Tournament):
    rows = db.execute(text("""
        SELECT p.user_id, count(*) FILTER (WHERE m.status IS DISTINCT FROM 'bye'), max(p.updated_at)
        FROM bracket_picks p
        LEFT JOIN bracket_matches m ON m.tournament_id = p.tournament_id
             AND m.round_no = p.round_no AND m.position = p.position
        WHERE p.tournament_id = :t GROUP BY p.user_id"""), {"t": t.id}).all()
    total = db.query(BracketMatch).filter(BracketMatch.tournament_id == t.id, BracketMatch.status != "bye").count()
    final = rounds_count(t.draw_size) if t.draw_size else 0
    champs = (db.query(BracketPick.user_id, Player).join(Player, Player.id == BracketPick.player_id)
              .filter(BracketPick.tournament_id == t.id, BracketPick.round_no == final).all())
    return rows, total, {uid: p.name_ru or p.name_en for uid, p in champs}


def _legacy_list(db: Session, t: Tournament):
    rows = db.execute(text("""
        SELECT p.user_id,
               count(DISTINCT (p.round, p.match_number)) FILTER (WHERE p.round <> 'Champion' AND d.id IS NULL),
               max(coalesce(p.updated_at, p.created_at))
        FROM user_picks p
        LEFT JOIN true_draw d ON d.tournament_id = p.tournament_id AND d.round = p.round
             AND d.match_number = p.match_number
             AND 'bye' IN (lower(trim(d.player1)), lower(trim(d.player2)))
        WHERE p.tournament_id = :t AND coalesce(trim(p.predicted_winner), '') <> ''
        GROUP BY p.user_id"""), {"t": t.id}).all()
    draws = db.query(TrueDraw).filter(TrueDraw.tournament_id == t.id).all()
    byes = sum(1 for d in draws if _is_bye(d.player1) or _is_bye(d.player2))
    first = _first_legacy_round(t, {d.round for d in draws})
    total = 2 ** (len(LEGACY_ROUNDS) - LEGACY_ROUNDS.index(first)) - 1 - byes if first else 0
    champs: dict[int, str] = {}
    for p in (db.query(UserPick).filter(UserPick.tournament_id == t.id, UserPick.round.in_(("F", "Champion")))
              .order_by(UserPick.id).all()):
        # Чемпион — победитель финала; отдельная строка Champion есть не у всех
        if _known(p.predicted_winner) and (p.round == "F" or p.user_id not in champs):
            champs[p.user_id] = p.predicted_winner
    return rows, total, champs


def _finals_list(db: Session, t: Tournament):
    by_user: dict[int, list] = {}
    for p in db.query(FinalsPick).filter(FinalsPick.tournament_id == t.id).all():
        by_user.setdefault(p.user_id, []).append(p)
    rows = [(uid, sum(len(p.picks or []) for p in ps), max((p.updated_at for p in ps if p.updated_at), default=None))
            for uid, ps in by_user.items()]
    champs = {p.user_id: p.picks[0] for ps in by_user.values() for p in ps if p.stage == "F" and p.picks}
    return rows, FINALS_TOTAL, champs


def picks_list(db: Session, t: Tournament) -> dict:
    """Все, у кого есть хоть один прогноз: сколько матчей заполнено, чемпион, место и очки."""
    source = _finals_list if is_finals(t) else _v2_list if is_v2(t) else _legacy_list
    rows, total, champs = source(db, t)
    users = {u.user_id: u for u in db.query(User).filter(User.user_id.in_([r[0] for r in rows])).all()} if rows else {}
    board = {r.user_id: r for r in db.query(Leaderboard).filter(Leaderboard.tournament_id == t.id).all()}
    out = []
    for uid, filled, updated in rows:
        if uid not in users:
            continue
        b = board.get(uid)
        out.append({**_user_out(users[uid]), "picks": filled, "champion": champs.get(uid), "updated_at": _iso(updated),
                    "rank": b.rank if b else None, "score": b.score if b else None,
                    "correct_picks": b.correct_picks if b else None})
    out.sort(key=lambda x: (x["rank"] is None, x["rank"] or 0, x["name"].lower()))
    return {"total": total, "users": out}


# ---------- прогноз одного участника ----------

def _build_rounds(labels: list[str], first_size: int, actual: dict, picks: dict, same, hit) -> list[dict]:
    """Сетка глазами участника. Начиная со второго круга в матче стоят те, кого он сам провёл дальше.

    actual[(круг, матч)] — настоящий матч (player1, player2, winner, bye), picks[(круг, матч)] — выбор участника.
    """
    lost = [p for m in actual.values() if m.winner for p in (m.player1, m.player2) if p and not same(p, m.winner)]
    rounds = []
    for ri, label in enumerate(labels):
        matches = []
        for pos in range(1, (first_size >> ri) + 1):
            m = actual.get((ri, pos))
            pick = picks.get((ri, pos))
            if ri == 0:
                sides = [m.player1, m.player2] if m else [None, None]
            else:
                sides = []
                for feeder in ((ri - 1, 2 * pos - 1), (ri - 1, 2 * pos)):
                    f = actual.get(feeder)
                    sides.append(picks.get(feeder) or (f.winner if f and f.bye else None))
            if pick and not any(s and same(s, pick) for s in sides):
                # Выбранного нет среди участников (его заменили в сетке): ставим на пустое место или вместо победителя
                empty = next((i for i, s in enumerate(sides) if not s), None)
                won = next((i for i, s in enumerate(sides) if s and m and m.winner and same(s, m.winner)), 0)
                sides[empty if empty is not None else won] = pick
            points, ok = hit((ri, pos))
            if m and m.bye:
                state = "bye"
            elif not pick:
                state = "none"
            elif ok:
                state = "hit"
            elif m and m.winner:
                state = "miss"
            else:
                state = "out" if any(same(pick, x) for x in lost) else "pending"
            matches.append({"position": pos, "player1": sides[0], "player2": sides[1], "pick": pick,
                            "winner": m.winner if m else None, "state": state, "points": points})
        rounds.append({"label": label, "matches": matches})
    return rounds


def _v2_rounds(db: Session, t: Tournament, user_id: int) -> list[dict]:
    if not t.draw_size:
        return []
    matches = db.query(BracketMatch).filter(BracketMatch.tournament_id == t.id).all()
    rows = db.query(BracketPick).filter(BracketPick.tournament_id == t.id, BracketPick.user_id == user_id).all()
    names = display_names(db, matches)
    gone = {p.player_id for p in rows} - names.keys()  # выбраны, но из сетки уже убраны
    if gone:
        names.update({p.id: p.name_ru or p.name_en for p in db.query(Player).filter(Player.id.in_(gone)).all()})
    weights = get_tournament_weights(t)
    labels = [round_label(t.draw_size, r) for r in range(1, rounds_count(t.draw_size) + 1)]
    actual = {(m.round_no - 1, m.position): SimpleNamespace(
        player1=m.player1_id, player2=m.player2_id, winner=m.winner_id, bye=m.status == "bye") for m in matches}
    picks = {(p.round_no - 1, p.position): p.player_id for p in rows}

    def hit(key):
        m = actual.get(key)
        ok = bool(m and m.winner and picks.get(key) == m.winner)
        return (weights.get(labels[key[0]], 0) if ok else 0), ok

    rounds = _build_rounds(labels, matches_in_round(t.draw_size, 1), actual, picks, lambda a, b: a == b, hit)
    for r in rounds:
        for m in r["matches"]:
            for k in ("player1", "player2", "pick", "winner"):
                m[k] = names.get(m[k]) if m[k] else None
    return rounds


def _first_legacy_round(t: Tournament, present: set) -> Optional[str]:
    first = next((r for r in LEGACY_ROUNDS if r in present), None)
    start = (t.starting_round or "").strip()
    return first or (start if start in LEGACY_ROUNDS else None)


def _legacy_rounds(db: Session, t: Tournament, user_id: int) -> list[dict]:
    draws = db.query(TrueDraw).filter(TrueDraw.tournament_id == t.id).all()
    rows = (db.query(UserPick).filter(UserPick.tournament_id == t.id, UserPick.user_id == user_id)
            .order_by(UserPick.id).all())
    first = _first_legacy_round(t, {d.round for d in draws} or {p.round for p in rows})
    if not first:
        return []
    labels = LEGACY_ROUNDS[LEGACY_ROUNDS.index(first):]
    index = {label: i for i, label in enumerate(labels)}
    weights = get_tournament_weights(t)
    draw_map = {(d.round, d.match_number): d for d in draws}
    actual = {(index[d.round], d.match_number): SimpleNamespace(
        player1=_known(d.player1), player2=_known(d.player2), winner=_known(d.winner),
        bye=_is_bye(d.player1) or _is_bye(d.player2)) for d in draws if d.round in index}
    pick_rows = {(index[p.round], p.match_number): p for p in rows if p.round in index and _known(p.predicted_winner)}

    def hit(key):
        p = pick_rows.get(key)
        points, correct = calculate_score_for_user([p], draw_map, weights) if p else (0, 0)
        return points, bool(correct)

    return _build_rounds(labels, 2 ** (len(labels) - 1), actual,
                         {k: _known(p.predicted_winner) for k, p in pick_rows.items()},
                         lambda a, b: normalize_name(a) == normalize_name(b), hit)


def _finals_stages(db: Session, t: Tournament, user_id: int) -> list[dict]:
    draws = {d.stage: d for d in db.query(FinalsDraw).filter(FinalsDraw.tournament_id == t.id).all()}
    picks = {p.stage: p.picks or [] for p in db.query(FinalsPick).filter(
        FinalsPick.tournament_id == t.id, FinalsPick.user_id == user_id).all()}
    titles = {"GROUP_A": "Группа A", "GROUP_B": "Группа B", "SF": "Полуфиналы", "F": "Чемпион"}
    out = []
    for stage in ALL_STAGES:
        d = draws.get(stage)
        winners = {finals_name(w) for w in (d.winners if d else None) or []}
        points = POINTS["GROUP" if stage in GROUP_STAGES else stage]
        items = []
        for name in picks.get(stage, []):
            if finals_name(name) in winners:
                state = "hit"
            elif stage == "SF":
                # Известен ли победитель именно этой пары
                players = [finals_name(p) for p in (d.players if d else None) or []]
                pair = next((x for x in (players[:2], players[2:4]) if finals_name(name) in x), [])
                state = "miss" if winners & set(pair) else "pending"
            else:
                state = "miss" if len(winners) >= (2 if stage in GROUP_STAGES else 1) else "pending"
            items.append({"name": name, "state": state, "points": points if state == "hit" else 0})
        title = (d.title if d and stage in GROUP_STAGES else None) or titles[stage]
        out.append({"stage": stage, "title": title, "picks": items, "winners": (d.winners if d else None) or []})
    return out


def user_picks(db: Session, t: Tournament, user: User) -> dict:
    b = db.query(Leaderboard).filter_by(tournament_id=t.id, user_id=user.user_id).first()
    finals = is_finals(t)
    return {
        "user": _user_out(user),
        "rank": b.rank if b else None, "score": b.score if b else None,
        "correct_picks": b.correct_picks if b else None,
        "rounds": [] if finals else (_v2_rounds if is_v2(t) else _legacy_rounds)(db, t, user.user_id),
        "stages": _finals_stages(db, t, user.user_id) if finals else [],
    }
