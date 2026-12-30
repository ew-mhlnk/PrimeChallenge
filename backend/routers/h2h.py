"""Личные встречи. Только из нашей базы: загружает их воркер (services/h2h.py), к API отсюда не обращаемся."""
from fastapi import APIRouter, Depends, HTTPException, Query, Request
from sqlalchemy.orm import Session

from database.db import get_db, releases_db
from database.models import Tournament
from services import h2h
from services.bracket_v2_public import is_v2
from utils import cache

router = APIRouter()

TTL = 60
MAX_ID = 2**31 - 1


@router.get("")
@releases_db
def get_pair(request: Request, p1: int = Query(ge=1, le=MAX_ID), p2: int = Query(ge=1, le=MAX_ID),
             db: Session = Depends(get_db)):
    return cache.cached_json("h2h", f"{p1}:{p2}", TTL, lambda: h2h.details(db, p1, p2), request=request)


@router.get("/status")
@releases_db
def get_status(db: Session = Depends(get_db)):
    return cache.cached("h2h", "status", 10, lambda: h2h.status(db))


@router.get("/tournament/{id}")
@releases_db
def get_tournament(request: Request, id: int, db: Session = Depends(get_db)):
    t = db.get(Tournament, id) if 0 < id <= MAX_ID else None
    if t is None:
        raise HTTPException(status_code=404, detail="Tournament not found")
    return cache.cached_json("h2h", f"t{id}", TTL,
                             lambda: h2h.tournament_summary(db, t) if is_v2(t) else {"players": [], "pairs": []},
                             request=request)
