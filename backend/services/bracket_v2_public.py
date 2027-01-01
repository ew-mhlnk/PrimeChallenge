"""Турниры v2 (сетка в bracket_matches, игроки по ID) для мини-аппа и сайта.

Мини-апп умеет рисовать сетку старого вида (true_draw + user_picks, игроки строками).
Здесь v2-данные отдаются в том же виде: для каждого игрока турнира берётся уникальное
отображаемое имя, а прогнозы и очки при этом хранятся и считаются только по ID.
"""
from __future__ import annotations

import logging
import re
from datetime import datetime, timezone
from types import SimpleNamespace
from typing import Optional

import pytz
from fastapi import HTTPException
from sqlalchemy import text
from sqlalchemy.orm import Session

from database.models import BracketMatch, BracketPick, Leaderboard, Player, Tournament, TournamentStatus, UserScore
from services.bracket_v2 import round_label, rounds_count
from services.team_event import closes_at, is_team_event, match_closed
from utils.score_calculator import get_tournament_weights

logger = logging.getLogger(__name__)
MSK = pytz.timezone("Europe/Moscow")


def is_v2(t: Tournament) -> bool:
    return t.bracket_mode == "v2"


def _status_str(t: Tournament) -> str:
    s = t.status
    return str(s.value if hasattr(s, "value") else s or "PLANNED").upper()


def effective_status(t: Tournament, now: Optional[datetime] = None) -> str:
    """Статус для игроков: открытый турнир сам закрывается, когда прошло «прогнозы до»."""
    s = _status_str(t)
    if s == "ACTIVE" and t.picks_close_at is not None:
        close = t.picks_close_at if t.picks_close_at.tzinfo else t.picks_close_at.replace(tzinfo=timezone.utc)
        if (now or datetime.now(timezone.utc)) >= close:
            return "CLOSED"
    return s


def _msk(dt: Optional[datetime]) -> Optional[str]:
    if dt is None:
        return None
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(MSK).strftime("%d.%m.%Y %H:%M")


def card_fields(t: Tournament) -> dict:
    """start/close в формате старых турниров ('dd.mm.yyyy HH:MM', Москва) и первый круг."""
    return {
        "start": t.start or (t.start_date.strftime("%d.%m.%Y 00:00") if t.start_date else None),
        "close": _msk(t.picks_close_at) or t.close,
        "starting_round": round_label(t.draw_size, 1) if t.draw_size else None,
    }


def rounds_list(t: Tournament) -> list[str]:
    if not t.draw_size:
        return []
    return [round_label(t.draw_size, r) for r in range(1, rounds_count(t.draw_size) + 1)] + ["Champion"]


def _matches(db: Session, t: Tournament) -> list[BracketMatch]:
    return (db.query(BracketMatch).filter(BracketMatch.tournament_id == t.id)
            .order_by(BracketMatch.round_no, BracketMatch.position).all())


def _no_flag(name: str) -> str:
    return re.sub("^[\U0001F1E6-\U0001F1FF]{2}\\s*", "", name.strip())


def display_names(db: Session, matches: list[BracketMatch]) -> dict[int, str]:
    """ID игрока -> имя для экрана, с флагом впереди. Если два игрока выглядят одинаково, у обоих полное английское имя."""
    from services import qualifiers
    from services.daily_admin import display_name, flag_of
    ids = {pid for m in matches for pid in (m.player1_id, m.player2_id, m.winner_id) if pid}
    if not ids:
        return {}
    players = db.query(Player).filter(Player.id.in_(ids)).all()
    base = {p.id: (p.name_ru or p.name_en).strip() for p in players}
    counts: dict[str, int] = {}
    for name in base.values():
        counts[name.lower()] = counts.get(name.lower(), 0) + 1
    out = {}
    for p in players:
        if qualifiers.is_qualifier(p):
            out[p.id] = qualifiers.label(p)
            continue
        name = display_name(p).strip()
        if counts[base[p.id].lower()] > 1:
            name = p.name_en if p.name_en.strip().lower() != base[p.id].lower() else f"{p.name_en} #{p.id}"
            name = f"{flag_of(p)} {name}".strip()
        out[p.id] = name
    return out


def _side(m: BracketMatch, pid: Optional[int], names: dict[int, str], is_second: bool) -> str:
    if pid:
        return names.get(pid, "TBD")
    other = m.player1_id if is_second else m.player2_id
    if m.status == "bye" and (is_second or other):  # в нижней половине сетки сеяный часто стоит вторым
        return "Bye"
    return "TBD"


def legacy_rows(db: Session, t: Tournament):
    """Сетка в виде строк true_draw (round, match_number, player1, player2, winner, set1..set5)."""
    matches = _matches(db, t)
    names = display_names(db, matches)
    rows = []
    final_winner = None
    team = is_team_event(t)
    last_round = rounds_count(t.draw_size) if t.draw_size else 0
    for m in matches:
        sets = (m.score or "").split()
        label = round_label(t.draw_size, m.round_no)
        row = SimpleNamespace(
            id=m.id, tournament_id=t.id, round=label, match_number=m.position,
            player1=_side(m, m.player1_id, names, False), player2=_side(m, m.player2_id, names, True),
            winner=names.get(m.winner_id) if m.winner_id else None,
            closes_at=closes_at(m, t) if team else None,
            **{f"set{i + 1}": (sets[i] if i < len(sets) else None) for i in range(5)},
        )
        rows.append(row)
        if m.round_no == last_round and m.winner_id:
            final_winner = names.get(m.winner_id)
    if final_winner:
        rows.append(SimpleNamespace(id=0, tournament_id=t.id, round="Champion", match_number=1,
                                    player1=final_winner, player2=None, winner=final_winner, closes_at=None,
                                    set1=None, set2=None, set3=None, set4=None, set5=None))
    return rows, names


def legacy_picks(db: Session, t: Tournament, user_id: int, names: Optional[dict[int, str]] = None):
    """Прогнозы пользователя в виде строк user_picks."""
    if names is None:
        names = display_names(db, _matches(db, t))
    picks = (db.query(BracketPick).filter(BracketPick.tournament_id == t.id, BracketPick.user_id == user_id)
             .order_by(BracketPick.round_no, BracketPick.position).all())
    out = []
    final_round = rounds_count(t.draw_size) if t.draw_size else 0
    for p in picks:
        name = names.get(p.player_id)
        if not name:
            continue
        common = dict(user_id=user_id, tournament_id=t.id, player1=None, player2=None,
                      created_at=p.created_at, updated_at=p.updated_at)
        out.append(SimpleNamespace(id=p.id, round=round_label(t.draw_size, p.round_no), match_number=p.position,
                                   predicted_winner=name, **common))
        if p.round_no == final_round:
            out.append(SimpleNamespace(id=0, round="Champion", match_number=1, predicted_winner=name, **common))
    return out


def _waited(matches: list[BracketMatch], names: dict[int, str], name: str, round_no: int, position: int) -> Optional[int]:
    """Страницу открыли, когда на месте стоял «Квалифаер», а там уже фамилия. Кто это, видно по номеру места в имени."""
    from services import qualifiers
    places = {qualifiers.place_of(m, side): pid for m in matches if m.round_no == 1
              for side, pid in ((1, m.player1_id), (2, m.player2_id)) if pid}
    if place := qualifiers.place_in(name):
        return places.get(place)
    if name.strip() != qualifiers.RU:
        return None
    size = 2 ** round_no  # места первого круга, из которых приходят в этот матч
    near = [pid for place, pid in places.items() if (place - 1) // size + 1 == position and names[pid].startswith(qualifiers.RU)]
    return near[0] if len(near) == 1 else None


def save_picks(db: Session, t: Tournament, user_id: int, picks: list) -> list:
    """Полностью заменяет прогнозы пользователя на присланные (мини-апп шлёт всю сетку целиком)."""
    if effective_status(t) != "ACTIVE":
        raise HTTPException(403, "Tournament is closed")
    if not t.draw_size:
        raise HTTPException(400, "Сетка ещё не создана")
    matches = _matches(db, t)
    names = display_names(db, matches)
    by_name = {v: k for k, v in names.items()}
    # Сетку открыли раньше, чем у игрока появился или сменился флаг: узнаём его по имени без флага
    plain: dict[str, list[int]] = {}
    for k, v in names.items():
        plain.setdefault(_no_flag(v), []).append(k)
    by_label = {round_label(t.draw_size, r): r for r in range(1, rounds_count(t.draw_size) + 1)}
    slots = {(m.round_no, m.position) for m in matches}

    chosen: dict[tuple[int, int], int] = {}
    for p in picks:
        if p.round == "Champion" or not p.predicted_winner or p.predicted_winner in ("TBD", "Bye"):
            continue
        rno = by_label.get(p.round)
        if rno is None or (rno, p.match_number) not in slots:
            raise HTTPException(400, f"Нет такого матча: {p.round} {p.match_number}")
        same = plain.get(_no_flag(p.predicted_winner), [])
        pid = by_name.get(p.predicted_winner) or (same[0] if len(same) == 1 else None) or _waited(
            matches, names, p.predicted_winner, rno, p.match_number)
        if pid is None:
            raise HTTPException(400, f"Игрока «{p.predicted_winner}» нет в сетке")
        chosen[(rno, p.match_number)] = pid

    if is_team_event(t):
        # Начавшийся матч: остаётся то, что игрок успел сохранить, присланное сейчас не берём
        closed = {(m.round_no, m.position) for m in matches if match_closed(m)}
        chosen = {slot: pid for slot, pid in chosen.items() if slot not in closed}
        chosen |= {(p.round_no, p.position): p.player_id for p in db.query(BracketPick).filter(
            BracketPick.tournament_id == t.id, BracketPick.user_id == user_id) if (p.round_no, p.position) in closed}

    db.query(BracketPick).filter(BracketPick.tournament_id == t.id, BracketPick.user_id == user_id).delete(
        synchronize_session=False)
    for (rno, pos), pid in chosen.items():
        db.add(BracketPick(user_id=user_id, tournament_id=t.id, round_no=rno, position=pos, player_id=pid))
    db.flush()
    if any(m.winner_id for m in matches):
        recalc_scores(db, t)
    db.commit()
    return legacy_picks(db, t, user_id, names)


def recalc_scores(db: Session, t: Tournament) -> int:
    """Очки по ID: прогноз засчитан, если выбранный игрок действительно выиграл этот матч.
    Пишет в те же leaderboard и user_scores, что и старые турниры, поэтому лидерборды не меняются.
    Возвращает число пользователей. Коммит делает вызывающий."""
    if not is_v2(t) or not t.draw_size:
        return 0
    from utils.score_calculator import lock_scores
    lock_scores(db, t.id)
    weights = get_tournament_weights(t)
    # Считаем в базе: на шлеме это сотни тысяч прогнозов, грузить их в Python долго
    totals: dict[int, list[int]] = {}
    rows = db.execute(text("""
        SELECT bp.user_id, bp.round_no, COUNT(bm.id) AS hits
        FROM bracket_picks bp
        LEFT JOIN bracket_matches bm
          ON bm.tournament_id = bp.tournament_id AND bm.round_no = bp.round_no
         AND bm.position = bp.position AND bm.winner_id = bp.player_id
        WHERE bp.tournament_id = :tid
        GROUP BY bp.user_id, bp.round_no
    """), {"tid": t.id}).all()
    for uid, round_no, hits in rows:
        acc = totals.setdefault(uid, [0, 0])
        acc[0] += hits * weights.get(round_label(t.draw_size, round_no), 0)
        acc[1] += hits
    ranked = sorted(totals.items(), key=lambda kv: (kv[1][0], kv[1][1]), reverse=True)
    now = datetime.now()
    rows, scores, rank = [], [], 1
    for i, (uid, (score, correct)) in enumerate(ranked):
        if i > 0 and (score, correct) != tuple(ranked[i - 1][1]):
            rank += 1  # плотный ранг, как у старых турниров
        rows.append({"tournament_id": t.id, "user_id": uid, "rank": rank, "score": score,
                     "correct_picks": correct, "updated_at": now})
        scores.append({"user_id": uid, "tournament_id": t.id, "score": score, "correct_picks": correct,
                       "updated_at": now})
    from utils.score_calculator import replace_scores
    replace_scores(db, t.id, rows, scores)
    return len(rows)


def recalc_all(db: Session) -> None:
    """Страховка для воркера: пересчитать v2-турниры, по которым ещё идёт игра.
    Завершённые не трогаем: их очки пересчитываются сразу при правке в админке."""
    for t in db.query(Tournament).filter(Tournament.bracket_mode == "v2", Tournament.draw_size.isnot(None),
                                         Tournament.status != TournamentStatus.COMPLETED).all():
        try:
            recalc_scores(db, t)
            db.commit()
        except Exception as e:  # один сломанный турнир не должен останавливать остальные
            db.rollback()
            logger.error(f"v2 recalc failed for tournament {t.id}: {e}")
