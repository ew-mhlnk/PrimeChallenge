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
NOBODY = "nobody"  # «Никто»: подходит вопросам с nobody
# exclude: отметка игрока, с которой он не подходит под вопрос «впервые»
QUESTIONS = [
    {"key": "no1", "title": "Кто закончит год первой ракеткой?", "short": "Первая ракетка в конце года", "exclude": None},
    {"key": "finals", "title": "Кто возьмёт Итоговый турнир?", "short": "Победа на Итоговом турнире", "exclude": None},
    {"key": "slam", "title": "Кто выиграет Большой шлем впервые в карьере?", "short": "Первый Большой шлем", "exclude": "slam", "nobody": True},
    {"key": "top10", "title": "Кто впервые войдёт в топ-10?", "short": "Дебют в топ-10", "exclude": "top10", "nobody": True},
]

# Дополнительные вопросы: их можно пропустить. Список можно менять, пока опрос открыт: ответы на убранные вопросы
# не мешают, новые предлагаются тем, кто уже отвечал. Берём только то, что в конце года можно проверить.
# options — один ответ из готовых вариантов вместо пары М и Ж; country, top и below оставляют в списке часть игроков;
# private — ответ видит только сам игрок, на карточку и баннер он не попадает (иначе под нашим логотипом
# окажется обвинение реального человека).
ONE = "one"
EXTRA = [
    {"key": "drop", "title": "Кто из нынешнего топ-10 вылетит из него к концу года?", "short": "Вылетит из топ-10",
     "top": 10, "nobody": True},
    # Считаем место на конец года, а не сколько мест потеряно
    {"key": "fall", "title": "Кто из нынешнего топ-10 упадёт ниже всех?", "short": "Упадёт ниже всех из топ-10", "top": 10},
    # «С челленджеров» — игроки, которые перед сезоном стоят ниже 100-го места
    {"key": "top100", "title": "Кто с челленджеров выберется в топ-100?", "short": "С челленджеров в топ-100", "below": 100},
    {"key": "russia", "title": "Кто из россиян возьмёт самый престижный титул?", "short": "Главный титул у россиян",
     "country": "RU", "nobody": True},
    {"key": "djokovic", "title": "Сколько титулов выиграет Джокович?", "short": "Титулы Джоковича", "options": [
        {"key": "0", "name": "Ни одного"}, {"key": "1", "name": "1"}, {"key": "2", "name": "2"},
        {"key": "3", "name": "3"}, {"key": "4", "name": "4"}, {"key": "5", "name": "5 и больше"}]},
    {"key": "all4", "title": "Выиграет ли кто-нибудь все четыре Шлема за год?", "short": "Все четыре Шлема за год", "options": [
        {"key": "yes", "name": "Да"}, {"key": "no", "name": "Нет"}]},
    {"key": "outfit", "title": "Кто выйдет на корт в самом безумном наряде?", "short": "Самый безумный наряд"},
    {"key": "doping", "title": "Кто попадётся на допинге?", "short": "Допинг", "private": True, "nobody": True},
]


class AnswersIn(BaseModel):
    answers: dict[str, dict[str, str]]


def _is_open() -> bool:
    return datetime.now(timezone.utc) < CLOSES_AT


def _fits(q: dict, side: str, key: str) -> bool:
    if "options" in q:
        return side == ONE and any(o["key"] == key for o in q["options"])
    if side not in SIDES:
        return False
    if key == NOBODY:
        return bool(q.get("nobody"))
    player = BY_KEY[side].get(key)
    if not player:
        return False
    return (not (q.get("exclude") and player[q["exclude"]])
            and q.get("country") in (None, player["country"])
            and player["order"] <= q.get("top", player["order"])
            and player["order"] > q.get("below", 0))


def _clean(raw: dict[str, dict[str, str]]) -> dict[str, dict[str, str]]:
    """Основные вопросы нужны все, дополнительные можно пропустить. Каждый ответ должен подходить под вопрос."""
    out: dict[str, dict[str, str]] = {}
    for q in QUESTIONS + EXTRA:
        given = {side: key for side, key in raw.get(q["key"], {}).items() if key}
        if q in QUESTIONS and any(side not in given for side in SIDES):
            raise HTTPException(status_code=422, detail="Ответь на все основные вопросы")
        if not all(_fits(q, side, key) for side, key in given.items()):
            raise HTTPException(status_code=422, detail=f"Этот ответ не подходит: «{q['title']}»")
        if given:
            out[q["key"]] = given
    return out


def _mine(db: Session, user_id: int) -> models.SeasonPrediction | None:
    if not user_id:
        return None
    return db.query(models.SeasonPrediction).filter_by(user_id=user_id, season=SEASON).first()


def _mine_out(row: models.SeasonPrediction | None) -> dict | None:
    return {"code": row.code, "answers": row.answers, "updated_at": row.updated_at} if row else None


def _question_out(q: dict) -> dict:
    return {"key": q["key"], "title": q["title"], "short": q["short"], "exclude": q.get("exclude"), "nobody": bool(q.get("nobody")),
            "country": q.get("country"), "top": q.get("top"), "below": q.get("below"),
            "options": q.get("options"), "private": bool(q.get("private"))}


def _extras_out(answers: dict) -> list[dict]:
    """Ответы на дополнительные вопросы для карточки, без личных"""
    out = []
    for q in EXTRA:
        given = answers.get(q["key"])
        if not given or q.get("private"):
            continue
        if "options" in q:
            values = [o["name"] for o in q["options"] if o["key"] == given.get(ONE)]
        else:
            # dict.fromkeys: «Никто» у мужчин и у женщин пишем один раз
            values = list(dict.fromkeys(_answer_out(side, given[side])["name"] for side in SIDES if side in given))
        out.append({"key": q["key"], "title": q["short"], "values": values})
    return out


def _answer_out(side: str, key: str) -> dict:
    p = BY_KEY[side].get(key)
    return {"name": p["short"], "country": p["country"]} if p else {"name": "Никто", "country": None}


@router.get("")
def get_poll(db: Session = Depends(get_db), user: dict = Depends(get_optional_user)):
    return {
        "season": SEASON,
        "closes_at": CLOSES_AT,
        "is_open": _is_open(),
        "questions": [_question_out(q) for q in QUESTIONS],
        "extra": [_question_out(q) for q in EXTRA],
        "players": PLAYERS,
        "mine": _mine_out(_mine(db, user["id"])),
    }


@router.get("/status")
def get_status(db: Session = Depends(get_db), user: dict = Depends(get_optional_user)):
    """Коротко для блока на главной, без списка игроков."""
    row = _mine(db, user["id"])
    left = sum(q["key"] not in row.answers for q in EXTRA) if row else len(QUESTIONS) + len(EXTRA)
    return {"is_open": _is_open(), "done": row is not None, "left": left}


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
        "extras": _extras_out(row.answers),
    }
