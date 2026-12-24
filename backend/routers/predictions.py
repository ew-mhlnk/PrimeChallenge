"""Предсказания на сезон: опрос перед стартом года, в каждом вопросе ответ у мужчин и у женщин.

До закрытия ответы можно менять, после закрытия они хранятся до конца года, чтобы сверить их с итогами.
Карточку с ответами видно всем по коду из ссылки: ей игрок делится сам.
"""
import logging
import secrets
from datetime import datetime, timezone
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from database import models
from database.db import get_db
from routers.rooms import CODE_ALPHABET, _ensure_user
from services.player_directory import directory
from services.prediction_share import ShareError, share_card
from utils.auth import get_current_user, get_optional_user

router = APIRouter()
logger = logging.getLogger(__name__)

SEASON = 2027
# Первый матч сезона: United Cup в Перте, 1 января. Час начала ещё не объявлен, поэтому закрываем в 10:00 по Перту
# (UTC+8), это 05:00 по Москве. Та же дата стоит в frontend/src/lib/predictions.ts: до неё опрос виден на главной.
CLOSES_AT = datetime(2027, 1, 1, 2, 0, tzinfo=timezone.utc)

SIDES = ("m", "w")
NOBODY = "nobody"  # «Никто»: подходит вопросам с nobody
NOBODY_NAME = {"ru": "Никто", "en": "No one"}
Lang = Literal["ru", "en"]
# Тексты для игроков на двух языках: title и title_en, short и short_en, name и name_en
# exclude: отметка игрока, с которой он не подходит под вопрос «впервые»
QUESTIONS = [
    {"key": "no1", "title": "Кто закончит год первой ракеткой?", "short": "Первая ракетка в конце года",
     "title_en": "Who will finish the year as world No. 1?", "short_en": "Year-end No. 1", "exclude": None},
    {"key": "finals", "title": "Кто возьмёт Итоговый турнир?", "short": "Победа на Итоговом турнире",
     "title_en": "Who will win the season-ending Finals?", "short_en": "Season-ending Finals winner", "exclude": None},
    {"key": "slam", "title": "Кто выиграет Большой шлем впервые в карьере?", "short": "Первый Большой шлем",
     "title_en": "Who will win their first Grand Slam?", "short_en": "First Grand Slam title", "exclude": "slam", "nobody": True},
    {"key": "top10", "title": "Кто впервые войдёт в топ-10?", "short": "Дебют в топ-10",
     "title_en": "Who will reach the top 10 for the first time?", "short_en": "Top 10 debut", "exclude": "top10", "nobody": True},
]

# Дополнительные вопросы: их можно пропустить. Список можно менять, пока опрос открыт: ответы на убранные вопросы
# не мешают, новые предлагаются тем, кто уже отвечал. Берём только то, что в конце года можно проверить.
# options — один ответ из готовых вариантов вместо пары М и Ж; country, top и below оставляют в списке часть игроков;
# private — ответ видит только сам игрок, на карточку и баннер он не попадает (иначе под нашим логотипом
# окажется обвинение реального человека).
ONE = "one"
EXTRA = [
    {"key": "drop", "title": "Кто из нынешнего топ-10 вылетит из него к концу года?", "short": "Вылетит из топ-10",
     "title_en": "Who from the current top 10 will be out of it by the end of the year?", "short_en": "Out of the top 10", "top": 10, "nobody": True},
    # Считаем место на конец года, а не сколько мест потеряно
    {"key": "fall", "title": "Кто из нынешнего топ-10 упадёт ниже всех?", "short": "Упадёт ниже всех из топ-10",
     "title_en": "Who from the current top 10 will end the year ranked lowest?", "short_en": "Lowest of the top 10", "top": 10},
    # «С челленджеров» — игроки, которые перед сезоном стоят ниже 100-го места
    {"key": "top100", "title": "Кто с челленджеров выберется в топ-100?", "short": "С челленджеров в топ-100",
     "title_en": "Who will climb from the Challengers into the top 100?", "short_en": "Challengers to top 100", "below": 100},
    {"key": "russia", "title": "Кто из россиян возьмёт самый престижный титул?", "short": "Главный титул у россиян",
     "title_en": "Which Russian will win the most prestigious title?", "short_en": "Biggest Russian title", "country": "RU", "nobody": True},
    {"key": "djokovic", "title": "Сколько титулов выиграет Джокович?", "short": "Титулы Джоковича",
     "title_en": "How many titles will Djokovic win?", "short_en": "Djokovic titles", "options": [
        {"key": "0", "name": "Ни одного", "name_en": "None"}, {"key": "1", "name": "1"}, {"key": "2", "name": "2"},
        {"key": "3", "name": "3"}, {"key": "4", "name": "4"}, {"key": "5", "name": "5 и больше", "name_en": "5 or more"}]},
    {"key": "all4", "title": "Выиграет ли кто-нибудь все четыре Шлема за год?", "short": "Все четыре Шлема за год",
     "title_en": "Will anyone win all four Grand Slams this season?", "short_en": "All four Slams in a season", "options": [
        {"key": "yes", "name": "Да", "name_en": "Yes"}, {"key": "no", "name": "Нет", "name_en": "No"}]},
    {"key": "outfit", "title": "Кто выйдет на корт в самом безумном наряде?", "short": "Самый безумный наряд",
     "title_en": "Who will wear the craziest outfit on court?", "short_en": "Craziest outfit"},
    {"key": "doping", "title": "Кто попадётся на допинге?", "short": "Допинг",
     "title_en": "Who will get caught doping?", "short_en": "Doping", "private": True, "nobody": True},
]


class AnswersIn(BaseModel):
    answers: dict[str, dict[str, str]]


def _is_open() -> bool:
    return datetime.now(timezone.utc) < CLOSES_AT


def _fits(q: dict, side: str, key: str, by_key: dict) -> bool:
    if "options" in q:
        return side == ONE and any(o["key"] == key for o in q["options"])
    if side not in SIDES:
        return False
    if key == NOBODY:
        return bool(q.get("nobody"))
    player = by_key[side].get(key)
    if not player:
        return False
    return (not (q.get("exclude") and player[q["exclude"]])
            and q.get("country") in (None, player["country"])
            and player["order"] <= q.get("top", player["order"])
            and player["order"] > q.get("below", 0))


def _clean(raw: dict[str, dict[str, str]], by_key: dict) -> dict[str, dict[str, str]]:
    """Основные вопросы нужны все, дополнительные можно пропустить. Каждый ответ должен подходить под вопрос."""
    out: dict[str, dict[str, str]] = {}
    for q in QUESTIONS + EXTRA:
        given = {side: key for side, key in raw.get(q["key"], {}).items() if key}
        if q in QUESTIONS and any(side not in given for side in SIDES):
            raise HTTPException(status_code=422, detail="Ответь на все основные вопросы")
        if not all(_fits(q, side, key, by_key) for side, key in given.items()):
            raise HTTPException(status_code=422, detail=f"Этот ответ не подходит: «{q['title']}»")
        if given:
            # Игрока могли выбрать по p<id>, хотя у него есть постоянный ключ
            out[q["key"]] = {side: by_key[side][key]["key"] if key in by_key.get(side, {}) else key for side, key in given.items()}
    return out


def _mine(db: Session, user_id: int) -> models.SeasonPrediction | None:
    if not user_id:
        return None
    return db.query(models.SeasonPrediction).filter_by(user_id=user_id, season=SEASON).first()


def _mine_out(row: models.SeasonPrediction | None) -> dict | None:
    return {"code": row.code, "answers": row.answers, "updated_at": row.updated_at} if row else None


def _question_out(q: dict) -> dict:
    return {"key": q["key"], "title": q["title"], "title_en": q["title_en"], "short": q["short"], "short_en": q["short_en"],
            "exclude": q.get("exclude"), "nobody": bool(q.get("nobody")),
            "country": q.get("country"), "top": q.get("top"), "below": q.get("below"),
            "options": q.get("options"), "private": bool(q.get("private"))}


def _text(item: dict, field: str, lang: Lang) -> str:
    """Поле на нужном языке; вариантам вроде «3» перевод не нужен"""
    return item.get(f"{field}_en", item[field]) if lang == "en" else item[field]


def _extras_out(answers: dict, lang: Lang, by_key: dict) -> list[dict]:
    """Ответы на дополнительные вопросы для карточки, без личных"""
    out = []
    for q in EXTRA:
        given = answers.get(q["key"])
        if not given or q.get("private"):
            continue
        if "options" in q:
            values = [_text(o, "name", lang) for o in q["options"] if o["key"] == given.get(ONE)]
        else:
            # dict.fromkeys: «Никто» у мужчин и у женщин пишем один раз
            values = list(dict.fromkeys(_answer_out(side, given[side], lang, by_key)["name"] for side in SIDES if side in given))
        out.append({"key": q["key"], "title": _text(q, "short", lang), "values": values})
    return out


def _answer_out(side: str, key: str, lang: Lang, by_key: dict) -> dict:
    if key == NOBODY:
        return {"name": NOBODY_NAME[lang], "country": None}
    p = by_key[side].get(key)
    return {"name": _text(p, "short", lang), "country": p["country"] or None} if p else {"name": "—", "country": None}


@router.get("")
def get_poll(db: Session = Depends(get_db), user: dict = Depends(get_optional_user)):
    return {
        "season": SEASON,
        "closes_at": CLOSES_AT,
        "is_open": _is_open(),
        "questions": [_question_out(q) for q in QUESTIONS],
        "extra": [_question_out(q) for q in EXTRA],
        "players": directory(db)["players"],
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
        raise HTTPException(status_code=403, detail="Сезон начался, предсказания уже закрыты")
    answers = _clean(body.answers, directory(db)["by_key"])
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


class ShareIn(BaseModel):
    lang: Lang = "ru"
    prepared: bool = True  # умеет ли Telegram игрока отправлять готовые сообщения


@router.post("/share")
def share(body: ShareIn, db: Session = Depends(get_db), user: dict = Depends(get_current_user)):
    """Карточка картинкой для отправки из мини-аппа. Не вышло — приложение поделится обычной ссылкой."""
    row = _mine(db, user["id"])
    if not row:
        raise HTTPException(status_code=404, detail="Сначала ответь на вопросы")
    card = {"code": row.code, "version": int(row.updated_at.timestamp()), "season": row.season}
    db.close()  # дальше ждём сеть, соединение с базой не держим
    try:
        return share_card(user["id"], lang=body.lang, is_open=_is_open(), prepared=body.prepared, **card)
    except ShareError as e:
        logger.warning(f"share failed: {e}")
        raise HTTPException(status_code=502, detail="Telegram не принял картинку")


@router.get("/card/{code}")
def get_card(code: str, lang: Lang = "ru", db: Session = Depends(get_db)):
    row = db.query(models.SeasonPrediction).filter_by(code=code.lower()).first()
    if not row:
        raise HTTPException(status_code=404, detail="Карточка не найдена")
    user = db.get(models.User, row.user_id)
    by_key = directory(db)["by_key"]
    return {
        "season": row.season,
        "name": (user.first_name or user.username or "").strip() if user else "",
        "version": int(row.updated_at.timestamp()),
        "rows": [{"key": q["key"], "title": _text(q, "short", lang),
                  **{side: _answer_out(side, row.answers[q["key"]][side], lang, by_key) for side in SIDES}}
                 for q in QUESTIONS if q["key"] in row.answers],
        "extras": _extras_out(row.answers, lang, by_key),
    }
