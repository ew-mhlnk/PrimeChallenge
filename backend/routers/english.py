"""Словарь для английского интерфейса: как писать по-английски игроков и турниры."""
from fastapi import APIRouter, Depends, Request
from sqlalchemy.orm import Session

from database.db import get_db, releases_db
from services.english import player_names, tournament_names
from utils import cache

router = APIRouter()


@router.get("/names")
@releases_db
def names(request: Request, db: Session = Depends(get_db)):
    """Одинаков для всех. Правка турнира видна сразу (группа кэша tournaments), правка игрока — в течение 5 минут."""
    return cache.cached_json("tournaments", "english", 300, lambda: {
        "players": player_names(db), "tournaments": tournament_names(db)}, request=request)
