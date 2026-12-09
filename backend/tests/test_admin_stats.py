from datetime import date, datetime

from database.db import SessionLocal
from database.models import DailyLeaderboard, DailyMatch, DailyPick, Leaderboard, Tournament, User, UserPick


def test_stats(client, admin_headers):
    with SessionLocal() as db:
        db.add_all([User(user_id=901, first_name="Аня", created_at=datetime(2026, 12, 1, 8)),
                    User(user_id=902, username="bob", created_at=datetime(2026, 12, 8, 8)),
                    User(user_id=903, created_at=datetime(2026, 11, 2, 8))])
        db.add(Tournament(id=951, name="Архивный", bracket_mode="legacy"))
        db.flush()
        db.add_all([
            UserPick(user_id=901, tournament_id=951, round="F", match_number=1, created_at=datetime(2026, 11, 30, 12)),
            UserPick(user_id=902, tournament_id=951, round="F", match_number=1, created_at=datetime(2026, 12, 8, 12)),
            Leaderboard(tournament_id=951, user_id=901, rank=1, score=40, correct_picks=4),
            Leaderboard(tournament_id=951, user_id=902, rank=2, score=20, correct_picks=2),
            DailyMatch(id="dm1", tournament="X", player1="A", player2="B", start_time=datetime(2026, 12, 8, 10)),
        ])
        db.flush()
        db.add_all([
            DailyPick(user_id=902, match_id="dm1", predicted_winner=1, is_correct=True, created_at=datetime(2026, 12, 8, 9)),
            DailyPick(user_id=901, match_id="dm1", predicted_winner=2, is_correct=False, created_at=datetime(2026, 12, 8, 9)),
            DailyLeaderboard(user_id=902, total_points=10, correct_picks=1, total_picks=1),
        ])
        db.commit()
        from services.admin_stats import build_stats
        s = build_stats(db, today=date(2026, 12, 9), weeks=3, days=3)
    assert s["totals"]["users"] >= 3 and s["totals"]["active_7d"] == 2 and s["totals"]["ever_played"] == 2
    assert [w["week"] for w in s["weekly"]] == ["2026-11-23", "2026-11-30", "2026-12-07"]
    assert [(w["active"], w["new"]) for w in s["weekly"]] == [(0, 0), (1, 1), (2, 1)]
    assert s["totals"]["new_7d"] >= 1
    t = next(x for x in s["tournaments"] if x["id"] == 951)
    assert t["participants"] == 2 and t["avg_score"] == 30 and t["max_score"] == 40 and t["leader"] == "Аня"
    day = next(d for d in s["daily"]["days"] if d["date"] == "2026-12-08")
    assert day == {"date": "2026-12-08", "matches": 1, "players": 2, "picks": 2, "accuracy": 50}
    assert s["daily"]["top"][0]["name"] == "@bob"
    assert client.get("/admin/stats", headers=admin_headers).status_code == 200
