"""Предикты на сезон: опрос перед стартом года, в каждом вопросе ответ у мужчин и у женщин.

До закрытия ответы можно менять, после закрытия они хранятся до конца года, чтобы сверить их с итогами.
Карточку с ответами видно всем по коду из ссылки: ей игрок делится сам.
"""
import secrets
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from database import models
from database.db import get_db
from routers.rooms import CODE_ALPHABET, _ensure_user
from services.season_players import BY_KEY, PLAYERS
from utils.auth import get_current_user, get_optional_user

router = APIRouter()

SEASON = 2027
# Первый матч сезона: United Cup в Перте, 1 января. Час начала ещё не объявлен, поэтому закрываем в 10:00 по Перту
# (UTC+8), это 05:00 по Москве. Та же дата стоит в frontend/src/lib/predictions.ts: до неё опрос виден на главной.
CLOSES_AT = datetime(2027, 1, 1, 2, 0, tzinfo=timezone.utc)

SIDES = ("m", "w")
NOBODY = "nobody"  # «Никто»: в вопросах «впервые» это тоже ответ
# exclude: отметка игрока, с которой он не подходит под вопрос «впервые»
QUESTIONS = [
    {"key": "no1", "title": "Кто закончит год первой ракеткой?", "short": "Первая ракетка в конце года", "exclude": None},
    {"key": "finals", "title": "Кто возьмёт Итоговый турнир?", "short": "Победа на Итоговом турнире", "exclude": None},
    {"key": "slam", "title": "Кто выиграет Большой шлем впервые в карьере?", "short": "Первый Большой шлем", "exclude": "slam"},
    {"key": "top10", "title": "Кто впервые войдёт в топ-10?", "short": "Дебют в топ-10", "exclude": "top10"},
]


class AnswersIn(BaseModel):
    answers: dict[str, dict[str, str]]


def _is_open() -> bool:
    return datetime.now(timezone.utc) < CLOSES_AT


def _clean(raw: dict[str, dict[str, str]]) -> dict[str, dict[str, str]]:
    """Нужны все ответы, и каждый должен подходить под вопрос. Лишние ключи отбрасываем."""
    out: dict[str, dict[str, str]] = {}
    for q in QUESTIONS:
        out[q["key"]] = {}
        for side in SIDES:
            key = raw.get(q["key"], {}).get(side)
            if not key:
                raise HTTPException(status_code=422, detail="Ответь на все вопросы")
            if key != NOBODY or not q["exclude"]:
                player = BY_KEY[side].get(key)
                if not player or (q["exclude"] and player[q["exclude"]]):
                    raise HTTPException(status_code=422, detail=f"Этот ответ не подходит: «{q['title']}»")
            out[q["key"]][side] = key
    return out


def _mine(db: Session, user_id: int) -> models.SeasonPrediction | None:
    if not user_id:
        return None
    return db.query(models.SeasonPrediction).filter_by(user_id=user_id, season=SEASON).first()


def _mine_out(row: models.SeasonPrediction | None) -> dict | None:
    return {"code": row.code, "answers": row.answers, "updated_at": row.updated_at} if row else None


def _answer_out(side: str, key: str) -> dict:
    p = BY_KEY[side].get(key)
    return {"name": p["short"], "country": p["country"]} if p else {"name": "Никто", "country": None}


@router.get("")
def get_poll(db: Session = Depends(get_db), user: dict = Depends(get_optional_user)):
    return {
        "season": SEASON,
        "closes_at": CLOSES_AT,
        "is_open": _is_open(),
        "questions": [{**q, "nobody": bool(q["exclude"])} for q in QUESTIONS],
        "players": PLAYERS,
        "mine": _mine_out(_mine(db, user["id"])),
    }


@router.get("/status")
def get_status(db: Session = Depends(get_db), user: dict = Depends(get_optional_user)):
    """Коротко для блока на главной, без списка игроков."""
    return {"is_open": _is_open(), "done": _mine(db, user["id"]) is not None}


@router.put("")
def save_answers(body: AnswersIn, db: Session = Depends(get_db), user: dict = Depends(get_current_user)):
    if not _is_open():
        raise HTTPException(status_code=403, detail="Сезон начался, предикты уже закрыты")
    answers = _clean(body.answers)
    _ensure_user(db, user)
    row = _mine(db, user["id"])
    if not row:
        code = "".join(secrets.choice(CODE_ALPHABET) for _ in range(10))
        row = models.SeasonPrediction(user_id=user["id"], season=SEASON, code=code, answers=answers)
        db.add(row)
    row.answers = answers
    try:
        db.commit()
    except IntegrityError:
        # Двойное нажатие: запись уже создал параллельный запрос, обновляем её
        db.rollback()
        row = _mine(db, user["id"])
        if not row:
            raise HTTPException(status_code=409, detail="Не получилось сохранить, попробуй ещё раз")
        row.answers = answers
        db.commit()
    db.refresh(row)
    return _mine_out(row)


@router.get("/card/{code}")
def get_card(code: str, db: Session = Depends(get_db)):
    row = db.query(models.SeasonPrediction).filter_by(code=code.lower()).first()
    if not row:
        raise HTTPException(status_code=404, detail="Карточка не найдена")
    user = db.get(models.User, row.user_id)
    return {
        "season": row.season,
        "name": (user.first_name or user.username or "").strip() if user else "",
        "version": int(row.updated_at.timestamp()),
        "rows": [{"key": q["key"], "title": q["short"],
                  **{side: _answer_out(side, row.answers[q["key"]][side]) for side in SIDES}}
                 for q in QUESTIONS if q["key"] in row.answers],
    }
