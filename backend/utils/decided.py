"""Сколько прогнозов уже «решено» (у матча есть победитель) — для точности угадывания.

Старые турниры хранят прогнозы в user_picks + true_draw, новые (v2) — в bracket_picks + bracket_matches.
Считаем по обоим, чтобы точность была верной в любом режиме.
"""
from collections import defaultdict
from typing import Optional

from sqlalchemy import func
from sqlalchemy.orm import Session

from database import models


def _legacy(db: Session, key, user_id: Optional[int], tournament_id: Optional[int]):
    q = (db.query(key, func.count(models.UserPick.id))
         .join(models.TrueDraw, (models.UserPick.tournament_id == models.TrueDraw.tournament_id)
               & (models.UserPick.round == models.TrueDraw.round)
               & (models.UserPick.match_number == models.TrueDraw.match_number))
         .filter(models.TrueDraw.winner.isnot(None), models.UserPick.predicted_winner.isnot(None)))
    if user_id is not None:
        q = q.filter(models.UserPick.user_id == user_id)
    if tournament_id is not None:
        q = q.filter(models.UserPick.tournament_id == tournament_id)
    return q.group_by(key).all()


def _v2(db: Session, key, user_id: Optional[int], tournament_id: Optional[int]):
    q = (db.query(key, func.count(models.BracketPick.id))
         .join(models.BracketMatch, (models.BracketPick.tournament_id == models.BracketMatch.tournament_id)
               & (models.BracketPick.round_no == models.BracketMatch.round_no)
               & (models.BracketPick.position == models.BracketMatch.position))
         .filter(models.BracketMatch.winner_id.isnot(None)))
    if user_id is not None:
        q = q.filter(models.BracketPick.user_id == user_id)
    if tournament_id is not None:
        q = q.filter(models.BracketPick.tournament_id == tournament_id)
    return q.group_by(key).all()


def decided_by_tournament(db: Session, user_id: int) -> dict[int, int]:
    """{tournament_id: решённых прогнозов} для одного игрока."""
    out: dict[int, int] = defaultdict(int)
    for tid, n in [*_legacy(db, models.UserPick.tournament_id, user_id, None),
                   *_v2(db, models.BracketPick.tournament_id, user_id, None)]:
        out[tid] += int(n)
    return out


def decided_by_user(db: Session, tournament_id: int) -> dict[int, int]:
    """{user_id: решённых прогнозов} для одного турнира."""
    out: dict[int, int] = defaultdict(int)
    for uid, n in [*_legacy(db, models.UserPick.user_id, None, tournament_id),
                   *_v2(db, models.BracketPick.user_id, None, tournament_id)]:
        out[uid] += int(n)
    return out
