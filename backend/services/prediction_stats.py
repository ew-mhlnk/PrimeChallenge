"""Статистика опроса «Предсказания на сезон» для админки: кто на сколько вопросов ответил.

Сами ответы сюда не попадают: ответ про допинг мы обещали показывать только самому игроку.
"""
from sqlalchemy.orm import Session

from database.models import SeasonPrediction, User
from routers.predictions import CLOSES_AT, EXTRA, QUESTIONS, SEASON


def build_prediction_stats(db: Session) -> dict:
    questions = QUESTIONS + EXTRA
    rows = (db.query(SeasonPrediction, User).join(User, User.user_id == SeasonPrediction.user_id)
            .filter(SeasonPrediction.season == SEASON)
            .order_by(SeasonPrediction.created_at.desc(), SeasonPrediction.id.desc()).all())
    counts = dict.fromkeys((q["key"] for q in questions), 0)
    people = []
    for row, user in rows:
        # Ответы на вопросы, которых в опросе уже нет, не считаем
        done = [q["key"] for q in questions if row.answers.get(q["key"])]
        for key in done:
            counts[key] += 1
        people.append({
            "user_id": user.user_id,
            "name": " ".join(x for x in (user.first_name, user.last_name) if x),
            "username": user.username,
            "answered": len(done),
            "skipped": [q["short"] for q in questions if q["key"] not in done],
            "created_at": row.created_at,
        })
    return {
        "season": SEASON,
        "closes_at": CLOSES_AT,
        "users": db.query(User).count(),
        "questions": [{"key": q["key"], "title": q["title"], "answered": counts[q["key"]]}
                      for q in questions],
        "people": people,
    }
