"""Личный кабинет: сводка игрока, матрица «покрытие × категория турнира» и трофеи.

Всё считается из уже сохранённых данных (user_scores, leaderboard, прогнозы, Daily, комнаты),
отдельных таблиц под трофеи нет: пересчитали очки турнира — трофеи обновились сами.
"""
from collections import defaultdict
from datetime import date, datetime, timedelta, timezone
from typing import Optional

from sqlalchemy import Date, cast, func
from sqlalchemy.orm import Session

from database import models

SURFACES = ["Хард", "Грунт", "Трава"]
CATEGORIES = ["ТБШ", "1000", "500", "250", "Итоговые"]

# Если в админке покрытие не заполнено, узнаём его по названию турнира
_SURFACE_BY_NAME = {
    "грунт": ["roland", "ролан", "monte", "монте", "madrid", "мадрид", "rome", "рим", "internazionali", "barcelona",
              "барселон", "hamburg", "гамбург", "geneva", "женев", "lyon", "лион", "estoril", "munich", "мюнхен",
              "bastad", "gstaad", "kitzb", "umag", "buenos", "rio", "santiago", "houston", "marrakech", "charleston",
              "stuttgart wta", "strasbourg", "rabat", "palermo", "bogota"],
    "трава": ["wimbledon", "уимблдон", "halle", "галле", "queen", "квинс", "s-hertogenbosch", "хертогенбос",
              "mallorca", "мальорк", "eastbourne", "истборн", "newport", "ньюпорт", "berlin", "берлин",
              "bad homburg", "nottingham", "birmingham"],
    "хард": ["australian", "австрали", "us open", "ю-эс", "юэс", "indian", "индиан", "miami", "майами",
             "canada", "канад", "montreal", "монреал", "toronto", "торонто", "cincinnati", "цинциннати",
             "shanghai", "шанха", "paris masters", "париж", "rolex paris", "finals", "финал", "beijing", "пекин",
             "tokyo", "токио", "dubai", "дубай", "doha", "доха", "vienna", "вен", "basel", "базел",
             "acapulco", "акапулько", "rotterdam", "роттердам", "wuhan", "ухань", "guadalajara", "astana", "астан"],
}


def surface_of(t: models.Tournament) -> Optional[str]:
    raw = (t.surface or "").strip().lower()
    for key, title in (("грун", "Грунт"), ("clay", "Грунт"), ("трав", "Трава"), ("grass", "Трава"),
                       ("хард", "Хард"), ("hard", "Хард"), ("зал", "Хард"), ("indoor", "Хард")):
        if key in raw:
            return title
    name = (t.name or "").lower()
    for title, words in (("Грунт", _SURFACE_BY_NAME["грунт"]), ("Трава", _SURFACE_BY_NAME["трава"]),
                         ("Хард", _SURFACE_BY_NAME["хард"])):
        if any(w in name for w in words):
            return title
    return None


def category_of(t: models.Tournament) -> str:
    kind = f"{t.type or ''} {t.tag or ''} {t.name or ''}".lower()
    if "тбш" in kind or "grand slam" in kind or "шлем" in kind:
        return "ТБШ"
    if "final" in kind or "итог" in kind or "финал" in kind:
        return "Итоговые"
    for c in ("1000", "500", "250"):
        if c in kind:
            return c
    if "masters" in kind or "мастерс" in kind:
        return "1000"
    return "250"


def _done(t: models.Tournament, today: date) -> bool:
    status = str(t.status.value if hasattr(t.status, "value") else t.status or "").upper()
    return status == "COMPLETED" or (t.end_date is not None and t.end_date < today)


def _year(t: models.Tournament) -> Optional[int]:
    if t.start_date:
        return t.start_date.year
    m = (t.month or "").split(".")
    return int(m[-1]) if len(m) == 2 and m[-1].isdigit() else None


def _start(t: models.Tournament) -> Optional[str]:
    """Дата начала для графиков. Если точной даты нет, берём первое число месяца из «MM.YYYY»."""
    if t.start_date:
        return t.start_date.isoformat()[:10]
    m = (t.month or "").split(".")
    if len(m) == 2 and m[0].isdigit() and m[1].isdigit() and 1 <= int(m[0]) <= 12:
        return f"{int(m[1]):04d}-{int(m[0]):02d}-01"
    return None


DAILY_WEEKS = 16


def _daily_days(db: Session, user_id: int, today: date) -> list[dict]:
    """Решённые прогнозы Daily по дням за последние недели (время матчей в базе московское)."""
    since = datetime.combine(today - timedelta(days=DAILY_WEEKS * 7 + 1), datetime.min.time())
    rows = (db.query(models.DailyMatch.start_time, models.DailyPick.is_correct, models.DailyPick.points)
            .join(models.DailyPick, models.DailyPick.match_id == models.DailyMatch.id)
            .filter(models.DailyPick.user_id == user_id, models.DailyPick.is_correct.isnot(None),
                    models.DailyMatch.hidden.is_(False), models.DailyMatch.start_time >= since).all())
    days = defaultdict(lambda: {"correct": 0, "total": 0, "points": 0})
    for start, ok, pts in rows:
        d = days[start.date().isoformat()]
        d["correct"] += 1 if ok else 0
        d["total"] += 1
        d["points"] += pts or 0
    return [{"date": k, **v} for k, v in sorted(days.items())]


def _decided(db: Session, user_id: int) -> dict[int, int]:
    """Сколько прогнозов игрока уже решено (у матча есть победитель), по турнирам."""
    from utils.decided import decided_by_tournament
    return decided_by_tournament(db, user_id)


def _acc(correct: int, decided: int) -> Optional[float]:
    return round(correct * 100 / decided, 1) if decided else None


def _name(u: Optional[models.User]) -> str:
    if not u:
        return "Игрок"
    return u.username or f"{u.first_name or ''} {u.last_name or ''}".strip() or "Игрок"


def build_cabinet(db: Session, user_id: int) -> dict:
    today = datetime.now(timezone.utc).date()
    user = db.get(models.User, user_id)
    scores = db.query(models.UserScore).filter(models.UserScore.user_id == user_id).all()
    tids = [s.tournament_id for s in scores]
    tours = {t.id: t for t in db.query(models.Tournament).filter(models.Tournament.id.in_(tids or [0])).all()}
    ranks = dict(db.query(models.Leaderboard.tournament_id, models.Leaderboard.rank)
                 .filter(models.Leaderboard.user_id == user_id).all())
    sizes = dict(db.query(models.Leaderboard.tournament_id, func.count(models.Leaderboard.id))
                 .filter(models.Leaderboard.tournament_id.in_(tids or [0]))
                 .group_by(models.Leaderboard.tournament_id).all())
    decided = _decided(db, user_id)

    # --- Матрица и история ---
    # acc_correct — угаданные только там, где известно число решённых прогнозов (для точности)
    cell = defaultdict(lambda: {"tournaments": 0, "points": 0, "correct": 0, "decided": 0, "acc_correct": 0})
    surf = defaultdict(lambda: {"tournaments": 0, "points": 0, "correct": 0, "decided": 0, "acc_correct": 0})
    history = []
    for s in scores:
        t = tours.get(s.tournament_id)
        if not t:
            continue
        sf, cat = surface_of(t), category_of(t)
        d = decided.get(t.id, 0)
        for bucket in ([cell[(sf, cat)], surf[sf]] if sf else []):
            bucket["tournaments"] += 1
            bucket["points"] += s.score or 0
            bucket["correct"] += s.correct_picks or 0
            bucket["decided"] += d
            bucket["acc_correct"] += min(s.correct_picks or 0, d)
        history.append({"tournament_id": t.id, "name": t.name, "surface": sf, "category": cat, "tag": t.tag,
                        "year": _year(t), "start": _start(t), "points": s.score or 0, "correct": s.correct_picks or 0, "decided": d,
                        "accuracy": _acc(min(s.correct_picks or 0, d), d), "rank": ranks.get(t.id),
                        "participants": sizes.get(t.id, 0), "done": _done(t, today)})
    history.sort(key=lambda h: h["tournament_id"], reverse=True)

    cells = [{"surface": sf, "category": c, **v, "accuracy": _acc(v["acc_correct"], v["decided"])}
             for (sf, c), v in cell.items()]
    by_surface = []
    for sf in SURFACES:
        v = surf.get(sf)
        if v:
            by_surface.append({"surface": sf, **v, "accuracy": _acc(v["acc_correct"], v["decided"]),
                               "avg_points": round(v["points"] / v["tournaments"], 1)})
        else:
            by_surface.append({"surface": sf, "tournaments": 0, "points": 0, "correct": 0, "decided": 0, "acc_correct": 0,
                               "accuracy": None, "avg_points": None})
    # Сильное покрытие: по точности, если решённых прогнозов достаточно, иначе по среднему за турнир
    enough = [b for b in by_surface if b["decided"] >= 10]
    best = (max(enough, key=lambda b: b["accuracy"]) if enough
            else max([b for b in by_surface if b["tournaments"]], key=lambda b: b["avg_points"], default=None))

    total_correct = sum(h["correct"] for h in history)
    total_decided = sum(h["decided"] for h in history)
    acc_correct = sum(min(h["correct"], h["decided"]) for h in history)
    ranked = [h for h in history if h["rank"]]
    best_rank = min(ranked, key=lambda h: (h["rank"], -h["participants"]), default=None)

    # --- Daily ---
    dl = db.get(models.DailyLeaderboard, user_id)
    day = cast(models.DailyMatch.start_time, Date)
    per_day = (db.query(day.label("d"), models.DailyPick.user_id.label("u"), func.sum(models.DailyPick.points).label("p"))
               .join(models.DailyMatch, models.DailyMatch.id == models.DailyPick.match_id)
               .filter(models.DailyPick.is_correct.isnot(None), models.DailyMatch.hidden.is_(False))
               .group_by(day, models.DailyPick.user_id).subquery())
    tops = (db.query(per_day.c.d.label("d"), func.max(per_day.c.p).label("mx"), func.count(per_day.c.u).label("n"))
            .group_by(per_day.c.d).subquery())
    best_days = (db.query(func.count())
                 .select_from(per_day)
                 .join(tops, tops.c.d == per_day.c.d)
                 .filter(per_day.c.u == user_id, per_day.c.p == tops.c.mx, per_day.c.p > 0, tops.c.n >= 2)
                 .scalar() or 0)

    # --- Трофеи ---
    trophies = []
    for h in history:
        if h["done"] and h["rank"] in (1, 2, 3) and h["participants"] >= 2:
            trophies.append({"kind": "tournament", "place": h["rank"], "title": h["name"],
                             "subtitle": f"{h['rank']} место из {h['participants']}", "year": h["year"],
                             "href": f"/leaderboard/tournaments/{h['tournament_id']}"})

    # Сезон: места 1–3 в прошлых сезонах (сумма очков за год)
    season_rows = defaultdict(lambda: defaultdict(int))
    all_scores = (db.query(models.UserScore.user_id, models.UserScore.score, models.Tournament)
                  .join(models.Tournament, models.Tournament.id == models.UserScore.tournament_id).all())
    for uid, sc, t in all_scores:
        y = _year(t)
        if y and y < today.year:
            season_rows[y][uid] += sc or 0
    for y, table in sorted(season_rows.items(), reverse=True):
        if user_id not in table or len(table) < 3:
            continue
        place = 1 + sum(1 for v in table.values() if v > table[user_id])
        if place <= 3 and table[user_id] > 0:
            trophies.append({"kind": "season", "place": place, "title": f"Сезон {y}",
                             "subtitle": f"{place} место из {len(table)}", "year": y, "href": "/leaderboard/tournaments"})

    # Комнаты: лучший в комнате по завершённому турниру
    my_rooms = (db.query(models.Room).join(models.RoomMember, models.RoomMember.room_id == models.Room.id)
                .filter(models.RoomMember.user_id == user_id, models.RoomMember.status == "member").all())
    done_ids = [h["tournament_id"] for h in history if h["done"]]
    for room in my_rooms:
        members = [m for (m,) in db.query(models.RoomMember.user_id)
                   .filter_by(room_id=room.id, status="member").all()]
        if len(members) < 2 or not done_ids:
            continue
        rows = (db.query(models.UserScore.tournament_id, models.UserScore.user_id, models.UserScore.score)
                .filter(models.UserScore.user_id.in_(members), models.UserScore.tournament_id.in_(done_ids)).all())
        by_t = defaultdict(dict)
        for tid, uid, sc in rows:
            by_t[tid][uid] = sc or 0
        for tid, table in by_t.items():
            mine = table.get(user_id, 0)
            if len(table) >= 2 and mine > 0 and mine == max(table.values()):
                t = tours[tid]
                trophies.append({"kind": "room", "place": 1, "title": room.name,
                                 "subtitle": f"Лучший в комнате · {t.name}", "year": _year(t), "href": f"/rooms/{room.code}"})
    if best_days:
        trophies.append({"kind": "daily", "place": 1, "title": "Лучший день Daily",
                         "subtitle": f"{best_days} {_plural(best_days, 'день', 'дня', 'дней')} с лучшим результатом",
                         "count": best_days, "year": None, "href": "/leaderboard/daily"})
    order = {"season": 0, "tournament": 1, "room": 2, "daily": 3}
    trophies.sort(key=lambda x: (order[x["kind"]], x["place"], -(x["year"] or 0)))

    # --- Достижения: копятся постепенно, видно прогресс ---
    slams_by_year = defaultdict(set)
    for h in history:
        if h["category"] == "ТБШ" and h["year"]:
            slams_by_year[h["year"]].add(h["tournament_id"])
    max_slams = max((len(v) for v in slams_by_year.values()), default=0)
    sniper = max((h["accuracy"] or 0 for h in history if h["decided"] >= 15), default=0)
    surfaces_played = sum(1 for b in by_surface if b["tournaments"])
    daily_correct = (dl.correct_picks or 0) if dl else 0
    achievements = [
        _ach("first", "Первая сетка", "Заполни сетку любого турнира", len(history), 1),
        _ach("ten", "Завсегдатай", "Сыграй 10 турниров", len(history), 10),
        _ach("hundred", "Сотня", "Угадай 100 матчей в сетках", total_correct, 100),
        _ach("slams", "Большой шлем", "Сыграй все 4 турнира Большого шлема за сезон", max_slams, 4),
        _ach("surfaces", "Универсал", "Сыграй турниры на харде, грунте и траве", surfaces_played, 3),
        _ach("sniper", "Снайпер", "Угадай 70% матчей в одном турнире", int(sniper), 70, unit="%"),
        _ach("daily", "Дейли-мастер", "Угадай 50 матчей в Daily", daily_correct, 50),
        _ach("rooms", "Душа компании", "Вступи в 3 комнаты", len(my_rooms), 3),
    ]

    return {
        "user": {"id": user_id, "name": _name(user),
                 "since": user.created_at.date().isoformat() if user and user.created_at else None},
        "summary": {
            "tournaments": len(history), "points": sum(h["points"] for h in history),
            "correct": total_correct, "decided": total_decided, "accuracy": _acc(acc_correct, total_decided),
            "best_rank": best_rank and {"rank": best_rank["rank"], "participants": best_rank["participants"],
                                        "name": best_rank["name"], "tournament_id": best_rank["tournament_id"]},
            "podiums": sum(1 for x in trophies if x["kind"] == "tournament"),
            "daily_points": (dl.total_points or 0) if dl else 0,
            "daily_accuracy": _acc(daily_correct, (dl.total_picks or 0) if dl else 0),
            "rooms": len(my_rooms),
        },
        "matrix": {"surfaces": SURFACES, "categories": CATEGORIES, "cells": cells, "by_surface": by_surface,
                   "best_surface": best and best["surface"],
                   "unknown": sum(1 for h in history if not h["surface"])},
        "daily_days": _daily_days(db, user_id, today),
        "trophies": trophies,
        "achievements": achievements,
        "history": history,
    }


def _ach(key, title, text, value, goal, unit="") -> dict:
    return {"key": key, "title": title, "text": text, "value": min(value, goal), "goal": goal,
            "earned": value >= goal, "unit": unit}


def _plural(n: int, one: str, few: str, many: str) -> str:
    if n % 10 == 1 and n % 100 != 11:
        return one
    if 2 <= n % 10 <= 4 and not 12 <= n % 100 <= 14:
        return few
    return many
