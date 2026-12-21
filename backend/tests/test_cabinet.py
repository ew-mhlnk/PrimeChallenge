"""Личный кабинет: матрица по покрытиям, трофеи, достижения."""
from datetime import date, datetime

from fastapi import FastAPI
from fastapi.testclient import TestClient

from database.db import SessionLocal
from database import models as m

ANN = {"id": 700, "first_name": "Ann", "username": "ann"}


def _seed():
    with SessionLocal() as db:
        db.add_all([m.User(user_id=700, first_name="Ann", username="ann"),
                    m.User(user_id=701, first_name="Bob", username="bob"),
                    m.User(user_id=702, first_name="Cat", username="cat")])
        db.add_all([
            # грунт, ТБШ, прошлый сезон, завершён — Ann первая
            m.Tournament(id=11, name="Roland Garros", tag="ТБШ", type="Grand Slam", month="06.2025",
                         status=m.TournamentStatus.COMPLETED),
            # трава без покрытия в админке — узнаём по названию; Ann вторая
            m.Tournament(id=12, name="Wimbledon", tag="ТБШ", month="07.2025", status=m.TournamentStatus.COMPLETED),
            # хард, 1000, покрытие задано явно, ещё идёт
            m.Tournament(id=13, name="Some Masters", type="ATP 1000", tag="ATP", surface="Хард", month="03.2026",
                         status=m.TournamentStatus.ACTIVE),
        ])
        db.flush()
        for tid, scores in {11: {700: 50, 701: 30, 702: 10}, 12: {700: 20, 701: 40}, 13: {700: 5}}.items():
            ranked = sorted(scores.items(), key=lambda x: -x[1])
            for i, (uid, sc) in enumerate(ranked):
                db.add(m.UserScore(user_id=uid, tournament_id=tid, score=sc, correct_picks=sc // 5))
                db.add(m.Leaderboard(tournament_id=tid, user_id=uid, rank=i + 1, score=sc, correct_picks=sc // 5))
        # решённые прогнозы Ann на Roland Garros: 10 матчей сыграно, она угадала 10 (correct_picks = 50 // 5)
        for i in range(12):
            db.add(m.TrueDraw(tournament_id=11, round="R1", match_number=i, player1="a", player2="b",
                              winner="a" if i < 10 else None))
            db.add(m.UserPick(user_id=700, tournament_id=11, round="R1", match_number=i, player1="a", player2="b",
                              predicted_winner="a"))
        # комната: Ann и Bob, на Roland Garros Ann лучше
        room = m.Room(code="cab12345", name="Друзья", owner_id=700)
        db.add(room)
        db.flush()
        db.add_all([m.RoomMember(room_id=room.id, user_id=700), m.RoomMember(room_id=room.id, user_id=701)])
        # Daily: один день, Ann набрала больше Bob
        db.add(m.DailyMatch(id="dm1", tournament="X", status="COMPLETED", start_time=datetime(2026, 3, 1, 12),
                            player1="a", player2="b", winner=1))
        db.flush()
        db.add_all([m.DailyPick(user_id=700, match_id="dm1", predicted_winner=1, is_correct=True, points=1),
                    m.DailyPick(user_id=701, match_id="dm1", predicted_winner=2, is_correct=False, points=0)])
        db.commit()


def test_cabinet(client):
    from routers import users
    from utils.auth import get_current_user
    _seed()
    app = FastAPI()
    app.include_router(users.router, prefix="/users")
    app.dependency_overrides[get_current_user] = lambda: ANN
    r = TestClient(app).get("/users/profile/cabinet").json()

    s = r["summary"]
    assert s["tournaments"] == 3 and s["points"] == 75 and s["best_rank"]["name"] == "Roland Garros"
    assert s["accuracy"] == 100.0 and s["decided"] == 10

    surf = {b["surface"]: b for b in r["matrix"]["by_surface"]}
    assert surf["Грунт"]["tournaments"] == 1 and surf["Трава"]["tournaments"] == 1 and surf["Хард"]["points"] == 5
    assert r["matrix"]["best_surface"] == "Грунт"
    cell = {(c["surface"], c["category"]): c for c in r["matrix"]["cells"]}
    assert cell[("Грунт", "ТБШ")]["accuracy"] == 100.0 and cell[("Хард", "1000")]["tournaments"] == 1

    kinds = [(t["kind"], t["place"], t["title"]) for t in r["trophies"]]
    assert ("season", 1, "Сезон 2025") in kinds              # 70 очков против 70 у Боба — делят первое
    assert ("tournament", 1, "Roland Garros") in kinds and ("tournament", 2, "Wimbledon") in kinds
    assert ("room", 1, "Друзья") in kinds                      # на Roland Garros лучше Боба
    assert ("daily", 1, "Лучший день Daily") in kinds
    assert not any(t["title"] == "Some Masters" for t in r["trophies"])  # турнир ещё идёт

    ach = {a["key"]: a for a in r["achievements"]}
    assert ach["first"]["earned"] and not ach["ten"]["earned"] and ach["surfaces"]["earned"]
    assert ach["slams"]["value"] == 2


def test_daily_days_and_start(client):
    from datetime import timedelta
    from services.profile_cabinet import build_cabinet
    _seed()
    day = datetime.now().replace(hour=12, minute=0, second=0, microsecond=0) - timedelta(days=2)
    with SessionLocal() as db:
        for i, (ok, hidden, when) in enumerate([(True, False, day), (False, False, day), (None, False, day),
                                                (True, True, day), (True, False, day - timedelta(days=400))]):
            db.add(m.DailyMatch(id=f"dd{i}", tournament="X", start_time=when, player1="a", player2="b", hidden=hidden))
            db.flush()
            db.add(m.DailyPick(user_id=700, match_id=f"dd{i}", predicted_winner=1, is_correct=ok, points=1 if ok else 0))
        db.commit()
        r = build_cabinet(db, 700)
    # нерешённые, скрытые и старые матчи не попадают
    mine = [d for d in r["daily_days"] if d["date"] == day.date().isoformat()]
    assert mine == [{"date": day.date().isoformat(), "correct": 1, "total": 2, "points": 1}]
    assert all(d["date"] > (day - timedelta(days=120)).date().isoformat() for d in r["daily_days"])
    assert {h["name"]: h["start"] for h in r["history"]}["Roland Garros"] == "2025-06-01"


def test_profile_stats_and_v2_decided(client):
    from routers import users
    from utils.auth import get_current_user
    from utils.decided import decided_by_user
    _seed()
    with SessionLocal() as db:
        # v2-турнир: два сыгранных матча, у Ann два прогноза, один верный
        db.add_all([m.Player(id=1, name_en="A"), m.Player(id=2, name_en="B"), m.Player(id=3, name_en="C"), m.Player(id=4, name_en="D")])
        db.add(m.Tournament(id=14, name="V2 Open", bracket_mode="v2", month="04.2026"))
        db.flush()
        db.add_all([m.BracketMatch(tournament_id=14, round_no=1, position=1, player1_id=1, player2_id=2, winner_id=1),
                    m.BracketMatch(tournament_id=14, round_no=1, position=2, player1_id=3, player2_id=4, winner_id=4),
                    m.BracketMatch(tournament_id=14, round_no=2, position=1, player1_id=1, player2_id=4)])
        db.add_all([m.BracketPick(user_id=700, tournament_id=14, round_no=1, position=1, player_id=1),
                    m.BracketPick(user_id=700, tournament_id=14, round_no=1, position=2, player_id=3),
                    m.BracketPick(user_id=700, tournament_id=14, round_no=2, position=1, player_id=1)])
        db.add(m.UserScore(user_id=700, tournament_id=14, score=2, correct_picks=1))
        db.commit()
        assert decided_by_user(db, 14) == {700: 2}   # третий матч ещё не сыгран

    app = FastAPI()
    app.include_router(users.router, prefix="/users")
    app.dependency_overrides[get_current_user] = lambda: ANN
    r = TestClient(app).get("/users/profile/stats").json()
    hist = {h["name"]: h for h in r["history"]}
    assert hist["V2 Open"]["percent_correct"] == "50.0%" and hist["V2 Open"]["incorrect_picks"] == 1
    assert hist["Roland Garros"]["rank"] == 1 and hist["Roland Garros"]["percent_correct"] == "100.0%"
    assert hist["Wimbledon"]["rank"] == 2 and hist["Wimbledon"]["total_participants"] == 2
    overall = next(c for c in r["cumulative"] if c["category"] == "Overall")
    assert overall["total_brackets"] == 4 and overall["points"] == 77
    slam = next(c for c in r["cumulative"] if c["category"] == "Grand Slam")
    assert slam["total_brackets"] == 2
