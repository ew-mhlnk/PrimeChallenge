from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session
from sqlalchemy import func
from typing import List
from database.db import get_db, releases_db
from database import models
from utils.auth import get_current_user
from pydantic import BaseModel

router = APIRouter()

# --- Schemas ---
class StatRow(BaseModel):
    category: str
    rank: int
    total_participants: int
    points: int
    correct_picks: int
    incorrect_picks: int
    percent_correct: str
    total_brackets: int

class TournamentHistoryRow(BaseModel):
    tournament_id: int
    name: str
    rank: int
    total_participants: int
    points: int
    correct_picks: int
    incorrect_picks: int
    percent_correct: str
    tag: str  # <--- ДОБАВИЛИ ТЕГ

class ProfileStatsResponse(BaseModel):
    user_id: int
    name: str
    cumulative: List[StatRow]
    history: List[TournamentHistoryRow]

# --- Личный кабинет ---

@router.get("/profile/cabinet")
@releases_db
def get_cabinet(db: Session = Depends(get_db), user: dict = Depends(get_current_user)):
    """Сводка, матрица «покрытие × категория», трофеи и достижения текущего игрока."""
    from services.profile_cabinet import build_cabinet
    return build_cabinet(db, user["id"])


@router.get("/profile/new")
@releases_db
def is_new_player(db: Session = Depends(get_db), user: dict = Depends(get_current_user)):
    """Новичок — тот, кто ещё не сделал ни одного прогноза. По этому признаку показываем знакомство и подсказки."""
    played = (models.UserPick, models.BracketPick, models.FinalsPick, models.DailyPick, models.UserScore)
    return {"new": not any(db.query(m.user_id).filter(m.user_id == user["id"]).first() for m in played)}


# --- Логика ---

def _category_filter(query, cat: str):
    """Фильтр турниров по категории сводной статистики."""
    if cat == "Overall":
        return query
    if cat == "Grand Slam":
        return query.filter(models.Tournament.tag == "ТБШ")
    return query.filter(models.Tournament.type.ilike(f"%{cat.split('-')[1]}%"))  # "ATP-250" -> "%250%"


def _in_category(t: models.Tournament, cat: str) -> bool:
    """То же, что _category_filter, но для уже загруженного турнира."""
    if cat == "Overall":
        return True
    if cat == "Grand Slam":
        return t.tag == "ТБШ"
    return cat.split("-")[1] in (t.type or "").lower()


@router.get("/profile/stats", response_model=ProfileStatsResponse)
@releases_db
def get_profile_stats(db: Session = Depends(get_db), user: dict = Depends(get_current_user)):
    """Сводка и история игрока. Запросов фиксированное число (раньше было по нескольку на каждый турнир),
    точность считается и для старых сеток, и для v2."""
    from utils.decided import decided_by_tournament
    user_id = user["id"]

    db_user = db.query(models.User).filter(models.User.user_id == user_id).first()
    user_name = "Unknown"
    if db_user:
        if db_user.first_name: user_name = db_user.first_name
        if db_user.last_name: user_name += f" {db_user.last_name}"
        if db_user.username: user_name = db_user.username  # приоритет нику, если есть

    # --- История: все турниры игрока одним запросом ---
    rows = (db.query(models.UserScore, models.Tournament)
            .join(models.Tournament, models.Tournament.id == models.UserScore.tournament_id)
            .filter(models.UserScore.user_id == user_id).all())
    tids = [t.id for _, t in rows] or [0]
    # место = сколько игроков набрали больше + 1 (как и раньше)
    mine = (db.query(models.UserScore.tournament_id, models.UserScore.score)
            .filter(models.UserScore.user_id == user_id).subquery())
    better = dict(db.query(models.UserScore.tournament_id, func.count(models.UserScore.id))
                  .join(mine, mine.c.tournament_id == models.UserScore.tournament_id)
                  .filter(models.UserScore.score > mine.c.score)
                  .group_by(models.UserScore.tournament_id).all())
    participants = dict(db.query(models.UserScore.tournament_id, func.count(models.UserScore.id))
                        .filter(models.UserScore.tournament_id.in_(tids))
                        .group_by(models.UserScore.tournament_id).all())
    decided = decided_by_tournament(db, user_id)

    history_data = []
    for score, t in rows:
        total_picks = decided.get(t.id, 0)
        correct = min(score.correct_picks or 0, total_picks) if total_picks else (score.correct_picks or 0)
        percent = (correct / total_picks * 100) if total_picks else 0.0
        history_data.append(TournamentHistoryRow(
            tournament_id=t.id, name=t.name, rank=better.get(t.id, 0) + 1,
            total_participants=participants.get(t.id, 0), points=score.score or 0,
            correct_picks=score.correct_picks or 0, incorrect_picks=max(0, total_picks - correct),
            percent_correct=f"{percent:.1f}%", tag=t.tag or "ATP",
        ))
    history_data.sort(key=lambda x: x.tournament_id, reverse=True)

    # --- Сводная по категориям: по два запроса на категорию ---
    cumulative_stats = []
    for cat in ["Overall", "ATP-250", "ATP-500", "ATP-1000", "Grand Slam"]:
        label = cat.replace("-", " ")
        cat_rows = [(sc, t) for sc, t in rows if _in_category(t, cat)]
        if not cat_rows:
            cumulative_stats.append(StatRow(category=label, rank=0, total_participants=0, points=0, correct_picks=0,
                                            incorrect_picks=0, percent_correct="0.0%", total_brackets=0))
            continue
        my_points = sum(sc.score or 0 for sc, _ in cat_rows)
        my_correct = sum(sc.correct_picks or 0 for sc, _ in cat_rows)
        total_picks = sum(decided.get(t.id, 0) for _, t in cat_rows)
        acc_correct = sum(min(sc.correct_picks or 0, decided.get(t.id, 0)) for sc, t in cat_rows)

        all_users = _category_filter(
            db.query(models.UserScore.user_id, func.sum(models.UserScore.score).label("score"))
            .join(models.Tournament, models.UserScore.tournament_id == models.Tournament.id), cat)
        subq = all_users.group_by(models.UserScore.user_id).subquery()
        rank = db.query(func.count()).select_from(subq).filter(subq.c.score > my_points).scalar() + 1
        total_part = db.query(func.count()).select_from(subq).scalar()

        percent = (acc_correct / total_picks * 100) if total_picks else 0.0
        cumulative_stats.append(StatRow(
            category=label, rank=rank, total_participants=total_part,
            points=my_points, correct_picks=my_correct, incorrect_picks=max(0, total_picks - acc_correct),
            percent_correct=f"{percent:.1f}%", total_brackets=len(cat_rows),
        ))

    return ProfileStatsResponse(user_id=user_id, name=user_name, cumulative=cumulative_stats, history=history_data)