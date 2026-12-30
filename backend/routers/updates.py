"""Версии данных: дешёвый ответ на вопрос «изменилось ли что-нибудь, пока экран открыт?».

Фронт раз в 30 секунд присылает темы открытого экрана и сравнивает версии с прошлыми. Изменилась — тянет сами данные.
Версия считается по содержимому базы, поэтому её меняет любая правка: админка, бот, синк таблицы, парсер, миграция.
Личных данных здесь нет, вход не нужен.
"""
import hashlib
import re
from datetime import date

from fastapi import APIRouter, Depends
from sqlalchemy import func, text
from sqlalchemy.orm import Session

from database import models
from database.db import get_db, releases_db
from routers.tournaments import _card
from services import bracket_v2_public as v2
from utils import cache
from utils.fastjson import dumps

router = APIRouter()

TTL = 10  # одна и та же тема для всех игроков считается не чаще раза в 10 секунд
DAY_TTL = 3  # день Дейли: пока идёт матч, открытый экран спрашивает раз в 5 секунд
MAX_TOPICS = 10
_TOPIC = re.compile(r"tournaments|scores|t\d{1,9}|d\d{4}-\d{2}-\d{2}", re.ASCII)


def _tournaments(db: Session):
    return [_card(t) for t in db.query(models.Tournament).order_by(models.Tournament.id).all()]


def _tournament(db: Session, tid: int):
    """Карточка, сетка и очки турнира. Прогнозы игроков сюда не входят: они у каждого свои."""
    t = db.get(models.Tournament, tid)
    if t is None:
        return None
    if v2.is_v2(t):
        draws = v2.legacy_rows(db, t)[0]
    else:
        draws = (db.query(models.TrueDraw).filter(models.TrueDraw.tournament_id == tid)
                 .order_by(models.TrueDraw.round, models.TrueDraw.match_number, models.TrueDraw.id).all())
    rows = [[d.round, d.match_number, d.player1, d.player2, d.winner, d.set1, d.set2, d.set3, d.set4, d.set5,
             getattr(d, "closes_at", None)]
            for d in draws]
    # Пересчёт очков переписывает строки лидерборда, только когда очки изменились (utils/score_calculator.py)
    scores = db.query(func.max(models.Leaderboard.id)).filter(models.Leaderboard.tournament_id == tid).scalar()
    return [_card(t), t.starting_round, t.draw_size, rows, scores]


def _daily(db: Session, day: date):
    m = models.DailyMatch
    return [list(r) for r in db.query(m.id, m.tournament, m.start_time, m.status, m.player1, m.player2, m.score, m.winner)
            .filter(m.hidden.is_(False), func.date(m.start_time) == day).order_by(m.start_time, m.id)]


def _scores(db: Session):
    """Очки во всех рейтингах. Число сыгранных матчей нужно для процента угаданных: он меняется и без новых очков."""
    return list(db.execute(text("""
        SELECT (SELECT max(id) FROM leaderboard),
               (SELECT count(*) FROM leaderboard),
               (SELECT sum(hashtext(user_id || ':' || total_points || ':' || correct_picks || ':' || total_picks)::bigint)
                FROM daily_leaderboard),
               (SELECT count(*) FROM bracket_matches WHERE winner_id IS NOT NULL),
               (SELECT count(*) FROM true_draw WHERE winner IS NOT NULL)
    """)).one())


def _content(db: Session, topic: str):
    if topic == "tournaments":
        return _tournaments(db)
    if topic == "scores":
        return _scores(db)
    if topic[0] == "t":
        return _tournament(db, int(topic[1:]))
    return _daily(db, date.fromisoformat(topic[1:]))


def _known(topic: str) -> bool:
    if not _TOPIC.fullmatch(topic):
        return False
    if topic[0] == "d":
        try:
            date.fromisoformat(topic[1:])
        except ValueError:
            return False
    return True


@router.get("")
@releases_db
def get_versions(topics: str = "", db: Session = Depends(get_db)):
    """?topics=tournaments,scores,t12,d2026-12-22 -> {"tournaments": "9f…", …}. Незнакомые темы пропускаем."""
    wanted = [t for t in dict.fromkeys(topics.split(",")) if _known(t)][:MAX_TOPICS]
    return {t: cache.cached("updates", t, DAY_TTL if t[0] == "d" else TTL,
                            lambda t=t: hashlib.md5(dumps(_content(db, t)).encode("utf-8")).hexdigest())
            for t in wanted}
