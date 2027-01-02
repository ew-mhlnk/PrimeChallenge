"""Сетка из API-Tennis: разбор get_draw, первая загрузка, результаты, отличия при живых прогнозах."""
from datetime import date, datetime, timedelta, timezone

import pytest

from database.db import SessionLocal
from database.models import BracketMatch, BracketPick, DailyMatch, Leaderboard, Player, Tournament, User
from services import draw_feed as df
from services import tennis_service as ts

NAMES = ["J. Sinner", None, "T. Fritz", "C. Ruud", "D. Medvedev", "H. Rune", None, "A. Zverev"]


def side(i, names):
    return {"player_key": 100 + i, "name": names[i], "seed": "1" if i == 0 else None} if names[i] else None


def payload(names=NAMES, source="draw_feed", won=()):
    """Сетка на 8: места 1 и 8 проходят через bye. won: {номер матча: индекс победителя}."""
    won = dict(won)
    rows, key = [], 401
    r1 = []
    for n in range(4):
        a, b = side(2 * n, names), side(2 * n + 1, names)
        bye = (a is None) != (b is None)
        r1.append({"draw_key": key + n, "match_number": n + 1, "match_key": None if bye else 9000 + n + 1,
                   "status": "BYE" if bye else "Finished" if n + 1 in won else "", "live": False, "first_player": a,
                   "second_player": b, "winner_player_key": 100 + won[n + 1] if n + 1 in won else None,
                   "next_slot_key": 405 + n // 2})
    rows.append({"round_name": "Quarter-finals", "matches": r1[::-1]})  # порядок в ответе не важен
    empty = {"match_key": None, "status": "TBA", "live": False, "first_player": None, "second_player": None, "winner_player_key": None}
    rows.append({"round_name": "Semi-finals", "matches": [
        {**empty, "draw_key": 405, "match_number": 5, "next_slot_key": 407}, {**empty, "draw_key": 406, "match_number": 6, "next_slot_key": 407}]})
    rows.append({"round_name": "Final", "matches": [{**empty, "draw_key": 407, "match_number": 7, "next_slot_key": None}]})
    return {"source": source, "brackets": [
        {"stage": "Qualification", "qualification": True, "draw_size": 16, "rounds": [{"matches": [{}] * 8}]},
        {"stage": "Singles - Main", "qualification": False, "draw_size": 8, "rounds": rows}]}


@pytest.fixture()
def feed(client, monkeypatch):
    calls = {"draw": 0, "fixtures": 0, "data": payload(), "raw": []}

    def draw(key, season):
        calls["draw"] += 1
        assert (key, season) == ("2131", 2027)
        return calls["data"]

    def fixtures(*_):
        calls["fixtures"] += 1
        return calls["raw"]
    monkeypatch.setattr(ts, "TENNIS_API_KEY", "k")
    monkeypatch.setattr(ts, "fetch_draw", draw)
    monkeypatch.setattr(ts, "fetch_tournament_fixtures", fixtures)
    return calls


@pytest.fixture()
def db(client):
    s = SessionLocal()
    yield s
    s.close()  # иначе открытая транзакция не даст следующему тесту очистить таблицы


def make(client, h, **extra):
    return client.post("/admin/tournaments", json={"name": "Т", "type": "ATP 250", "start_date": "2027-01-04",
                                                   "end_date": "2027-01-10", **extra}, headers=h).json()["id"]


def load(client, h, tid):
    r = client.put(f"/admin/tournaments/{tid}/draw-feed", json={"tournament_key": "2131", "label": "ATP Brisbane"}, headers=h)
    assert r.status_code == 200, r.text
    return r.json()


def slots(db, tid, rnd=1):
    db.expire_all()
    names = {p.id: p.name_en for p in db.query(Player)}
    return [(names.get(m.player1_id), names.get(m.player2_id), names.get(m.winner_id), m.status, m.score)
            for m in db.query(BracketMatch).filter_by(tournament_id=tid, round_no=rnd).order_by(BracketMatch.position)]


def daily(db, mid, p1, p2, winner, score="6-4, 7(7)-6(3)", at=datetime(2027, 1, 5, 12), **extra):
    ids = {p.name_en: p.id for p in db.query(Player)}
    db.add(DailyMatch(id=mid, tournament="ATP Brisbane", status="COMPLETED", start_time=at, player1=p1, player2=p2,
                      player1_id=ids[p1], player2_id=ids[p2], winner=winner, score=score, source="api", **extra))
    db.commit()


def test_scores():
    assert df.bracket_score("6-4, 7(7)-6(3) (40:15)") == "6-4 7-6(3)"
    assert df.bracket_score("6-4, 6(3)-7(7), 10-8", flip=True) == "4-6 7-6(3) 8-10"
    assert df.bracket_score(None) is None and df.bracket_score("") is None


def test_broken_draws_are_refused():
    broken = payload()
    broken["brackets"][1]["rounds"][0]["matches"].pop()
    with pytest.raises(df.DrawFeedError, match="неполную"):
        df.parse_draw(broken)
    crossed = payload()
    crossed["brackets"][1]["rounds"][0]["matches"][0]["next_slot_key"] = 405
    with pytest.raises(df.DrawFeedError, match="порядок"):
        df.parse_draw(crossed)
    with pytest.raises(df.DrawFeedError, match="ещё нет"):
        df.parse_draw({"brackets": []})


def test_first_load_and_results_from_daily(client, admin_headers, feed, db):
    h = admin_headers
    db.add_all([Player(name_en="Jannik Sinner", name_ru="Синнер"), Player(name_en="Taylor Fritz")])
    db.commit()
    tid = make(client, h)
    st = load(client, h, tid)
    assert st["error"] is None and st["issues"] == [] and st["label"] == "ATP Brisbane"
    assert slots(db, tid) == [("Jannik Sinner", None, "Jannik Sinner", "bye", None), ("Taylor Fritz", "C. Ruud", None, "scheduled", None),
                              ("D. Medvedev", "H. Rune", None, "scheduled", None), (None, "A. Zverev", "A. Zverev", "bye", None)]
    assert [s[:2] for s in slots(db, tid, 2)] == [("Jannik Sinner", None), (None, "A. Zverev")]
    assert db.query(Player).filter_by(name_en="Jannik Sinner").one().external_key == "apitennis:100"  # нужен для H2H
    assert db.query(Player).count() == 6

    from services.bracket_v2_public import legacy_rows
    first = legacy_rows(db, db.get(Tournament, tid))[0][:4]
    assert (first[0].player2, first[3].player1) == ("Bye", "Bye")

    # Прошлая неделя: та же пара в финале ночью первого дня, к нашему турниру не относится
    daily(db, "old", "Taylor Fritz", "C. Ruud", 2, at=datetime(2027, 1, 4, 1), round="F")
    # В Daily игроки стоят наоборот, счёт переворачивается. Следующий круг находится в тот же проход
    daily(db, "9002", "C. Ruud", "Taylor Fritz", 2, score="4-6, 6(3)-7(7)")
    daily(db, "9005", "Jannik Sinner", "Taylor Fritz", 1, score="6-0, 6-1")
    df.run_draw_feed(datetime.now(timezone.utc))
    assert feed["draw"] == 1  # API не трогали
    assert slots(db, tid)[1] == ("Taylor Fritz", "C. Ruud", "Taylor Fritz", "finished", "6-4 7-6(3)")
    assert slots(db, tid, 2)[0] == ("Jannik Sinner", "Taylor Fritz", "Jannik Sinner", "finished", "6-0 6-1")
    assert slots(db, tid, 3)[0][0] == "Jannik Sinner"


def test_results_from_draw_when_not_in_daily(client, admin_headers, feed, db):
    h = admin_headers
    tid = make(client, h)
    feed["data"] = payload(won={2: 3, 3: 4})
    feed["data"]["brackets"][1]["rounds"][0]["matches"][1]["status"] = "Retired"  # матч 3
    feed["raw"] = [{"event_key": 9002, "event_date": "2027-01-04", "event_time": "10:00", "event_first_player": "T. Fritz",
                    "first_player_key": 102, "event_second_player": "C. Ruud", "second_player_key": 103, "event_status": "Finished",
                    "event_winner": "Second Player", "event_type_type": "Atp Singles", "tournament_name": "Brisbane",
                    "tournament_round": "ATP Brisbane - 1/8-finals", "scores": [{"score_first": "3", "score_second": "6"}]}]
    load(client, h, tid)
    assert feed["fixtures"] == 1
    assert slots(db, tid)[1:3] == [("T. Fritz", "C. Ruud", "C. Ruud", "finished", "3-6"),
                                   ("D. Medvedev", "H. Rune", "D. Medvedev", "retired", None)]
    # Daily про отказ не знает и статус не затирает
    daily(db, "9003", "D. Medvedev", "H. Rune", 1, score="6-4, 1-0")
    with SessionLocal() as s:
        assert df.sync_results(s, s.get(Tournament, tid)) is True
        assert df.sync_results(s, s.get(Tournament, tid)) is False
    assert slots(db, tid)[2][3:] == ("retired", "6-4 1-0")


def test_replacement_waits_for_admin(client, admin_headers, feed, db):
    h = admin_headers
    tid = make(client, h)
    load(client, h, tid)
    db.add(User(user_id=5, username="u"))
    db.flush()
    sinner = db.query(Player).filter_by(name_en="J. Sinner").one().id
    db.add_all([BracketPick(user_id=5, tournament_id=tid, round_no=r, position=1, player_id=sinner) for r in (2, 3)])
    from database.models import TournamentStatus
    db.get(Tournament, tid).status = TournamentStatus.CLOSED
    db.commit()

    # Сеяный с bye снялся, вместо него LL; заодно Фриц и Медведев поменялись местами
    data = payload(["L. Loser", None, "D. Medvedev", "C. Ruud", "T. Fritz", "H. Rune", None, "A. Zverev"])
    for m in data["brackets"][1]["rounds"][0]["matches"]:
        p = m["first_player"]
        if p:
            p["player_key"] = {"L. Loser": 777, "D. Medvedev": 104, "T. Fritz": 102}.get(p["name"], p["player_key"])
    feed["data"] = data
    before = slots(db, tid)
    st = client.post(f"/admin/tournaments/{tid}/draw-feed", headers=h).json()
    assert st["differences"] == 3 and slots(db, tid) == before
    diffs = client.get(f"/admin/tournaments/{tid}/draw", headers=h).json()["differences"]
    assert [(d["label"], d["theirs"], d["ours"]) for d in diffs] == [
        ("QF, матч 1", "1 L. Loser", "J. Sinner"), ("QF, матч 2", "D. Medvedev", "T. Fritz"), ("QF, матч 3", "T. Fritz", "D. Medvedev")]
    url = f"/admin/tournaments/{tid}/draw-feed/apply"
    half = client.post(url, json={"keys": [diffs[1]["key"]]}, headers=h)
    assert half.status_code == 409 and "матче 3" in half.json()["detail"] and slots(db, tid) == before
    out = client.post(url, json={"keys": [d["key"] for d in diffs]}, headers=h).json()
    assert out["differences"] == [] and client.post(url, json={"keys": [diffs[0]["key"]]}, headers=h).status_code == 409
    assert [s[:2] for s in slots(db, tid)][:3] == [("L. Loser", None), ("D. Medvedev", "C. Ruud"), ("T. Fritz", "H. Rune")]
    assert slots(db, tid)[0][3] == "bye" and slots(db, tid, 2)[0][0] == "L. Loser"

    daily(db, "9002", "D. Medvedev", "C. Ruud", 1)
    daily(db, "9005", "L. Loser", "D. Medvedev", 1)
    df.run_draw_feed(datetime.now(timezone.utc))
    db.expire_all()
    assert db.query(Leaderboard).filter_by(tournament_id=tid, user_id=5).one().correct_picks == 1


def test_locked_reconstructed_and_errors(client, admin_headers, feed, db):
    h = admin_headers
    tid = make(client, h)
    feed["data"] = payload(source="reconstructed_from_results")
    assert "ещё не вышла" in load(client, h, tid)["error"]
    assert db.query(BracketMatch).filter_by(tournament_id=tid).count() == 0

    client.post(f"/admin/tournaments/{tid}/draw", json={"draw_size": 8}, headers=h)
    p = client.post("/admin/players", json={"name_en": "Taylor Fritz"}, headers=h).json()["id"]
    other = client.post("/admin/players", json={"name_en": "Ben Shelton"}, headers=h).json()["id"]
    m2 = client.get(f"/admin/tournaments/{tid}/draw", headers=h).json()["rounds"][0]["matches"][1]["id"]
    client.patch(f"/admin/matches/{m2}", json={"player1_id": p, "player2_id": other}, headers=h)
    feed["data"] = payload()
    st = client.post(f"/admin/tournaments/{tid}/draw-feed", headers=h).json()
    assert st["locked"] == 1 and st["issues"] == [] and st["differences"] == 1
    assert slots(db, tid)[1][:2] == ("Taylor Fritz", "Ben Shelton")

    def refuse(*_):
        raise ts.ApiTennisError("API-Tennis отказал: plan")
    ts.fetch_draw, keep = refuse, ts.fetch_draw
    try:
        st = client.post(f"/admin/tournaments/{tid}/draw-feed", headers=h).json()
    finally:
        ts.fetch_draw = keep
    assert st["error"] == "API-Tennis отказал: plan" and slots(db, tid)[1][1] == "Ben Shelton"

    team = make(client, h, type="United Cup")
    assert client.put(f"/admin/tournaments/{team}/draw-feed", json={"tournament_key": "1"}, headers=h).status_code == 409
    assert client.put(f"/admin/tournaments/{tid}/draw-feed", json={"tournament_key": None}, headers=h).json()["tournament_key"] is None


def test_request_schedule(client, admin_headers, feed):
    tid = make(client, admin_headers)
    load(client, admin_headers, tid)
    with SessionLocal() as db:
        t = db.get(Tournament, tid)
        at = lambda day, hour=12: datetime(2027, 1, day, hour, tzinfo=timezone.utc)  # noqa: E731
        t.draw_feed_at = at(1)
        assert not df._due(db, t, at(1) + timedelta(minutes=29)) and df._due(db, t, at(1) + timedelta(minutes=30))
        t.draw_feed_at = at(5)
        assert not df._due(db, t, at(5) + timedelta(minutes=59)) and df._due(db, t, at(5) + timedelta(minutes=60))
        t.draw_feed_at = None
        assert not df._due(db, t, datetime(2026, 12, 30, tzinfo=timezone.utc)) and not df._due(db, t, at(12))
        t.start_date = date(2027, 1, 20)
        assert not df._due(db, t, at(12))


def test_tournament_list(client, admin_headers, monkeypatch):
    monkeypatch.setattr(ts, "TENNIS_API_KEY", "k")
    monkeypatch.setattr(ts, "fetch_tournaments", lambda: [
        {"tournament_key": "3872", "tournament_name": "Abu Dhabi", "event_type_type": "Wta Singles"},
        {"tournament_key": "2131", "tournament_name": "Acapulco", "event_type_type": "Atp Singles"},
        {"tournament_key": "2833", "tournament_name": "Aachen", "event_type_type": "Challenger Men Singles"}])
    assert client.get("/admin/draw-feed/tournaments", headers=admin_headers).json() == [
        {"key": "2131", "label": "ATP Acapulco"}, {"key": "3872", "label": "WTA Abu Dhabi"}]


def test_results_in_matches_edited_by_hand(client, admin_headers, db):
    """Сетку вбили руками: игроков не трогаем, результат ставим, пока админ не вписал или не снял его сам."""
    h = admin_headers
    tid = make(client, h)
    client.post(f"/admin/tournaments/{tid}/draw", json={"draw_size": 8}, headers=h)
    ids = {n: client.post("/admin/players", json={"name_en": n}, headers=h).json()["id"] for n in "ABCDEFGH"}
    ms = client.get(f"/admin/tournaments/{tid}/draw", headers=h).json()["rounds"][0]["matches"]
    for m, (a, b) in zip(ms, ("AB", "CD", "EF", "GH")):
        client.patch(f"/admin/matches/{m['id']}", json={"player1_id": ids[a], "player2_id": ids[b]}, headers=h)
    result = lambda m, body: client.post(f"/admin/matches/{m['id']}/result", json=body, headers=h)  # noqa: E731
    result(ms[1], {"winner_id": ids["D"], "score": "6-0 6-0", "status": "finished"})
    db.add(User(user_id=5, username="u"))
    db.flush()
    db.add(BracketPick(user_id=5, tournament_id=tid, round_no=1, position=1, player_id=ids["A"]))
    db.commit()

    daily(db, "1", "A", "B", 1, score="6-4, 6-4")
    daily(db, "2", "C", "D", 1)
    daily(db, "3", "F", "E", 1, score="6-1, 6-1")

    def run():
        with SessionLocal() as s:
            return df.sync_results(s, s.get(Tournament, tid))
    assert run() is True and run() is False
    assert slots(db, tid) == [("A", "B", "A", "finished", "6-4 6-4"), ("C", "D", "D", "finished", "6-0 6-0"),
                              ("E", "F", "F", "finished", "1-6 1-6"), ("G", "H", None, "scheduled", None)]
    assert [s[:2] for s in slots(db, tid, 2)] == [("A", "D"), ("F", None)]
    assert db.query(Leaderboard).filter_by(tournament_id=tid, user_id=5).one().correct_picks == 1

    # Поставленное само обновляется вслед за Daily, снятое админом не возвращается
    db.get(DailyMatch, "1").score = "6-4, 7-5"
    db.commit()
    result(ms[2], {"winner_id": None, "score": None, "status": "scheduled"})
    client.patch(f"/admin/matches/{ms[2]['id']}", json={"seed1": "4"}, headers=h)
    assert run() is True and run() is False
    assert slots(db, tid)[0][4] == "6-4 7-5" and slots(db, tid)[2][2] is None
