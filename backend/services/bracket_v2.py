"""Сетка v2: слоты, ID игроков, продвижение победителя.

Раунд не берётся из источника данных: он следует из номера.
round_no = 1 это первый круг, в нём draw_size / 2 матчей; в финале 1 матч.
"""
from __future__ import annotations

import math
from typing import Optional

from sqlalchemy.orm import Session

from database.models import BracketMatch, BracketPick, Player, Tournament

VALID_DRAW_SIZES = (8, 16, 32, 64, 128)
FINISHED_STATUSES = {"finished", "walkover", "retired", "bye"}


def rounds_count(draw_size: int) -> int:
    return int(math.log2(draw_size))


def round_label(draw_size: int, round_no: int) -> str:
    """R128/R64/R32/R16/QF/SF/F по размеру сетки и номеру круга."""
    remaining = draw_size // (2 ** (round_no - 1))  # игроков в этом круге
    return {8: "QF", 4: "SF", 2: "F"}.get(remaining, f"R{remaining}")


def matches_in_round(draw_size: int, round_no: int) -> int:
    return draw_size // (2 ** round_no)


def create_empty_draw(db: Session, tournament: Tournament, draw_size: int) -> list[BracketMatch]:
    if draw_size not in VALID_DRAW_SIZES:
        raise ValueError(f"draw_size must be one of {VALID_DRAW_SIZES}")
    matches = []
    for r in range(1, rounds_count(draw_size) + 1):
        for p in range(1, matches_in_round(draw_size, r) + 1):
            m = BracketMatch(tournament_id=tournament.id, round_no=r, position=p)
            db.add(m)
            matches.append(m)
    tournament.draw_size = draw_size
    tournament.bracket_mode = "v2"
    return matches


def _get(db: Session, tournament_id: int, round_no: int, position: int) -> Optional[BracketMatch]:
    return (
        db.query(BracketMatch)
        .filter_by(tournament_id=tournament_id, round_no=round_no, position=position)
        .one_or_none()
    )


def next_slot(match: BracketMatch) -> tuple[int, int, str]:
    """Куда проходит победитель: (round_no, position, 'player1'|'player2')."""
    side = "player1_id" if match.position % 2 == 1 else "player2_id"
    return match.round_no + 1, (match.position + 1) // 2, side


def _clear_downstream(db: Session, match: BracketMatch, old_player_id: Optional[int]) -> None:
    """Игрок пропал из матча: убираем его и всё, что он «выиграл» дальше."""
    if old_player_id is None or match.winner_id != old_player_id:
        return
    match.winner_id = None
    match.score = None
    match.status = "scheduled"
    r, p, side = next_slot(match)
    nxt = _get(db, match.tournament_id, r, p)
    if nxt is None:
        return
    if getattr(nxt, side) == old_player_id:
        setattr(nxt, side, None)
        _clear_downstream(db, nxt, old_player_id)


def set_players(
    db: Session,
    match: BracketMatch,
    player1_id: Optional[int],
    player2_id: Optional[int],
) -> None:
    """Меняет участников матча. Если ушёл игрок, который уже был победителем, сбрасываем его путь."""
    for side, new_id in (("player1_id", player1_id), ("player2_id", player2_id)):
        old_id = getattr(match, side)
        if old_id != new_id:
            setattr(match, side, new_id)
            _clear_downstream(db, match, old_id)


def set_result(
    db: Session,
    match: BracketMatch,
    winner_id: Optional[int],
    score: Optional[str] = None,
    status: Optional[str] = None,
) -> None:
    """Ставит (или снимает) победителя и двигает его в следующий круг."""
    if winner_id is not None and winner_id not in (match.player1_id, match.player2_id):
        raise ValueError("winner must be one of the match players")

    old_winner = match.winner_id
    match.winner_id = winner_id
    match.score = score
    if status:
        match.status = status
    else:
        match.status = "finished" if winner_id else "scheduled"

    r, p, side = next_slot(match)
    nxt = _get(db, match.tournament_id, r, p)
    if nxt is None:  # финал: дальше никого
        return
    if old_winner != winner_id:
        current = getattr(nxt, side)
        if current == old_winner or current is None:
            setattr(nxt, side, winner_id)
            _clear_downstream(db, nxt, old_winner)


def replace_player(db: Session, tournament_id: int, old_id: int, new_id: int, transfer_picks: bool) -> tuple[int, int]:
    """Заменить игрока во всей сетке турнира (снялся, вместо него LL/Q). Возвращает, сколько мест и прогнозов изменено.
    Коммит и пересчёт очков делает вызывающий."""
    slots = picks = 0
    for col in (BracketMatch.player1_id, BracketMatch.player2_id, BracketMatch.winner_id):
        slots += db.query(BracketMatch).filter(BracketMatch.tournament_id == tournament_id, col == old_id).update(
            {col: new_id}, synchronize_session="fetch")
    if transfer_picks:
        picks = db.query(BracketPick).filter(BracketPick.tournament_id == tournament_id, BracketPick.player_id == old_id).update(
            {BracketPick.player_id: new_id}, synchronize_session=False)
    return slots, picks


def champion_id(db: Session, tournament: Tournament) -> Optional[int]:
    if not tournament.draw_size:
        return None
    final = _get(db, tournament.id, rounds_count(tournament.draw_size), 1)
    return final.winner_id if final else None


def draw_issues(matches: list[BracketMatch], players: dict[int, Player]) -> list[dict]:
    """Что подсветить админу: пустые слоты первого круга, игроки без перевода, матчи без победителя."""
    issues = []
    for m in matches:
        ref = {"match_id": m.id, "round_no": m.round_no, "position": m.position}
        if m.round_no == 1 and m.status != "bye":
            for side in ("player1_id", "player2_id"):
                if getattr(m, side) is None:
                    issues.append({**ref, "code": "empty_slot", "side": side})
        if m.status in FINISHED_STATUSES and m.status != "bye" and m.winner_id is None:
            issues.append({**ref, "code": "finished_without_winner"})
        for side in ("player1_id", "player2_id"):
            pid = getattr(m, side)
            if pid and players.get(pid) is not None and not players[pid].name_ru:
                issues.append({**ref, "code": "player_without_ru_name", "player_id": pid})
    return issues
