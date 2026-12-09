"""Статистика для админки: сколько людей играет, когда и во что."""
from datetime import date, datetime, timedelta

from sqlalchemy import text
from sqlalchemy.orm import Session

from database.models import Tournament
from services.tournament_meta import tournament_year

ARCHIVE_SEASON = 2026  # год архивных турниров без дат (тот же, что в routers/admin.py)

# Любой прогноз считается активностью: сетки старые и новые, итоговые турниры, Daily.
ACTIVITY = """
    SELECT user_id, created_at::timestamp AS ts FROM user_picks WHERE created_at IS NOT NULL
    UNION ALL SELECT user_id, updated_at::timestamp FROM bracket_picks WHERE updated_at IS NOT NULL
    UNION ALL SELECT user_id, updated_at::timestamp FROM finals_picks WHERE updated_at IS NOT NULL
    UNION ALL SELECT user_id, created_at::timestamp FROM daily_picks WHERE created_at IS NOT NULL
"""


def _name(first, last, username, uid):
    full = " ".join(x for x in (first, last) if x)
    return full or (f"@{username}" if username else str(uid))


def build_stats(db: Session, today: date | None = None, weeks: int = 26, days: int = 30) -> dict:
    now = datetime.combine(today or date.today(), datetime.min.time()) + timedelta(days=1)
    q = lambda sql, **p: db.execute(text(sql), p).all()

    users = db.execute(text("SELECT count(*) FROM users")).scalar() or 0
    act = f"({ACTIVITY}) a"
    active = lambda d: db.execute(text(f"SELECT count(DISTINCT user_id) FROM {act} WHERE ts >= :since"),
                                  {"since": now - timedelta(days=d)}).scalar() or 0
    ever = db.execute(text(f"SELECT count(DISTINCT user_id) FROM {act}")).scalar() or 0

    # Недели с понедельника. «Новые» = зарегистрировались на этой неделе (у старых — неделя первого прогноза).
    today_d = now.date() - timedelta(days=1)
    monday = today_d - timedelta(days=today_d.weekday())
    start = datetime.combine(monday - timedelta(weeks=weeks - 1), datetime.min.time())
    weekly_active = dict(q(f"SELECT date_trunc('week', ts)::date, count(DISTINCT user_id) FROM {act} "
                           "WHERE ts >= :s GROUP BY 1", s=start))
    weekly_new = dict(q("SELECT date_trunc('week', created_at::timestamp)::date, count(*) FROM users "
                        "WHERE created_at >= :s GROUP BY 1", s=start))
    weekly = []
    w = start.date()
    while w <= monday:
        weekly.append({"week": w.isoformat(), "active": weekly_active.get(w, 0), "new": weekly_new.get(w, 0)})
        w += timedelta(weeks=1)

    # Турниры: участники = у кого есть хоть один прогноз; очки из общего лидерборда.
    parts = dict(q("""
        SELECT tournament_id, count(DISTINCT user_id) FROM (
            SELECT tournament_id, user_id FROM user_picks
            UNION ALL SELECT tournament_id, user_id FROM bracket_picks
            UNION ALL SELECT tournament_id, user_id FROM finals_picks) p
        GROUP BY 1"""))
    scores = {r[0]: r for r in q("SELECT tournament_id, round(avg(score)), max(score) FROM leaderboard GROUP BY 1")}
    leaders = {r[0]: _name(*r[1:]) for r in q("""
        SELECT DISTINCT ON (l.tournament_id) l.tournament_id, u.first_name, u.last_name, u.username, u.user_id
        FROM leaderboard l JOIN users u ON u.user_id = l.user_id
        ORDER BY l.tournament_id, l.score DESC, l.correct_picks DESC""")}
    tournaments = []
    for t in db.query(Tournament).all():
        year = tournament_year(t.start_date, t.start, t.dates) or (ARCHIVE_SEASON if t.bracket_mode == "legacy" else None)
        s = scores.get(t.id)
        tournaments.append({
            "id": t.id, "name": t.name, "mode": t.bracket_mode, "year": year, "type": t.type,
            "start": t.start_date.isoformat() if t.start_date else None,
            "participants": parts.get(t.id, 0),
            "avg_score": int(s[1]) if s and s[1] is not None else None,
            "max_score": s[2] if s else None,
            "leader": leaders.get(t.id),
        })
    tournaments.sort(key=lambda x: (x["year"] or 0, x["start"] or "", x["id"]), reverse=True)

    # Daily за последние дни: матчи, игроки, доля угаданных.
    d0 = now - timedelta(days=days)
    by_day = {r[0]: r for r in q("""
        SELECT m.start_time::date, count(DISTINCT m.id), count(DISTINCT p.user_id), count(p.id),
               count(p.id) FILTER (WHERE p.is_correct), count(p.id) FILTER (WHERE p.is_correct IS NOT NULL)
        FROM daily_matches m LEFT JOIN daily_picks p ON p.match_id = m.id
        WHERE NOT m.hidden AND m.start_time >= :s AND m.start_time < :e GROUP BY 1""", s=d0, e=now)}
    daily_days = []
    for i in range(days):
        d = (d0 + timedelta(days=i)).date()
        r = by_day.get(d)
        daily_days.append({"date": d.isoformat(), "matches": r[1] if r else 0, "players": r[2] if r else 0,
                           "picks": r[3] if r else 0,
                           "accuracy": round(100 * r[4] / r[5]) if r and r[5] else None})
    top = [{"name": _name(*r[:4]), "points": r[4], "correct": r[5], "total": r[6]} for r in q("""
        SELECT u.first_name, u.last_name, u.username, u.user_id, d.total_points, d.correct_picks, d.total_picks
        FROM daily_leaderboard d JOIN users u ON u.user_id = d.user_id
        ORDER BY d.total_points DESC, d.correct_picks DESC LIMIT 10""")]

    return {
        "totals": {"users": users,
                   "new_7d": db.execute(text("SELECT count(*) FROM users WHERE created_at >= :s"),
                                        {"s": now - timedelta(days=7)}).scalar() or 0, "ever_played": ever, "active_7d": active(7), "active_30d": active(30),
                   "daily_picks_7d": db.execute(text("SELECT count(*) FROM daily_picks WHERE created_at >= :s"),
                                                {"s": now - timedelta(days=7)}).scalar() or 0},
        "weekly": weekly,
        "tournaments": tournaments,
        "daily": {"days": daily_days, "top": top},
    }
