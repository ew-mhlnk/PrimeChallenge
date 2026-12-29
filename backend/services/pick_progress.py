"""Сколько матчей игрок заполнил в открытых сетках: кнопка на главной («Продолжить, 5 из 15»).

Матчи с Bye не считаются: выбирать там не из кого. Так же считает экран сетки (components/bracket/ActiveBracket.tsx).
"""
from sqlalchemy import text
from sqlalchemy.orm import Session

from database.models import Tournament, TournamentStatus
from services.bracket_v2_public import effective_status, is_v2
from services.finals_service import is_finals

ROUNDS = ["R128", "R64", "R32", "R16", "QF", "SF", "F"]


def _v2(db: Session, ids: list[int], user_id: int):
    return db.execute(text("""
        SELECT m.tournament_id, count(p.id), count(*)
        FROM bracket_matches m
        JOIN tournaments t ON t.id = m.tournament_id
        LEFT JOIN bracket_picks p ON p.tournament_id = m.tournament_id AND p.round_no = m.round_no
             AND p.position = m.position AND p.user_id = :u
        WHERE m.tournament_id = ANY(:ids) AND m.status IS DISTINCT FROM 'bye'
          -- United Cup: матч начался, а прогноза нет. Заполнить его уже нельзя
          AND NOT (t.type ILIKE '%united cup%' AND p.id IS NULL AND (m.winner_id IS NOT NULL OR coalesce(m.scheduled_at <= now(), false)))
        GROUP BY m.tournament_id"""), {"ids": ids, "u": user_id}).all()


def _legacy(db: Session, t: Tournament, user_id: int):
    start = (t.starting_round or "").strip()
    first = start if start in ROUNDS else "R32"  # как в routers/tournaments.py
    rounds = ROUNDS[ROUNDS.index(first):]
    byes = {(r, n) for r, n in db.execute(text("""
        SELECT round, match_number FROM true_draw
        WHERE tournament_id = :t AND round = ANY(:r) AND 'bye' IN (lower(trim(player1)), lower(trim(player2)))"""),
        {"t": t.id, "r": rounds})}
    picked = {(r, n) for r, n in db.execute(text("""
        SELECT round, match_number FROM user_picks
        WHERE tournament_id = :t AND user_id = :u AND round = ANY(:r) AND coalesce(trim(predicted_winner), '') <> ''"""),
        {"t": t.id, "u": user_id, "r": rounds})}
    return len(picked - byes), 2 ** len(rounds) - 1 - len(byes)


def open_progress(db: Session, user_id: int) -> dict[str, dict[str, int]]:
    opened = [t for t in db.query(Tournament).filter(Tournament.status == TournamentStatus.ACTIVE).all()
              if effective_status(t) == "ACTIVE" and not is_finals(t)]
    v2_ids = [t.id for t in opened if is_v2(t)]
    rows = [tuple(r) for r in _v2(db, v2_ids, user_id)] if v2_ids else []
    rows += [(t.id, *_legacy(db, t, user_id)) for t in opened if not is_v2(t)]
    return {str(tid): {"picked": picked, "total": total} for tid, picked, total in rows}
