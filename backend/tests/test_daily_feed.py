from datetime import datetime

from database.db import SessionLocal
from database.models import DailyLeaderboard, DailyMatch, DailyPick, Player, PlayerAlias, User
from services.daily_feed import apply_feed
from services.tennis_service import normalize_match


def _api(key, p1, p2, k1, k2, status="", winner=None, date="2027-01-20", time="12:00", **extra):
    return {"event_key": key, "event_date": date, "event_time": time, "event_first_player": p1,
            "event_second_player": p2, "first_player_key": k1, "second_player_key": k2,
            "event_status": status, "event_winner": winner, "event_type_type": "Atp Singles",
            "tournament_name": "Australian Open", "tournament_round": "Australian Open - 1/8-finals",
            "scores": [{"score_first": "6", "score_second": "4"}] if status == "Finished" else None, **extra}


def test_normalize_match_filters_and_shapes():
    it = normalize_match(_api(1, "J. Sinner", "T. Fritz", 11, 22, status="Finished", winner="First Player"))
    assert it["id"] == "1" and it["tournament"] == "ATP Australian Open" and it["tour"] == "ATP"
    assert it["round"] == "R16" and it["status"] == "COMPLETED" and it["winner"] == 1 and it["score"] == "6-4"
    assert it["start_time"] == datetime(2027, 1, 20, 12, 0) and it["p1_key"] == "11"
    assert normalize_match(_api(2, "A / B", "C / D", 1, 2)) is None
    assert normalize_match(_api(3, "A", "B", 1, 2, event_type_type="Challenger Men Singles")) is None


def test_feed_resolves_players_and_keeps_manual(client, admin_headers):
    h = admin_headers
    db = SessionLocal()
    sinner = Player(name_en="Jannik Sinner", name_ru="Синнер")
    fritz = Player(name_en="Taylor Fritz", name_ru="Фриц")
    db.add_all([sinner, fritz, User(user_id=5, username="u5")])
    db.flush()
    db.add(PlayerAlias(player_id=fritz.id, alias="t. fritz"))
    # старая строка из таблицы, на неё есть прогноз
    db.add(DailyMatch(id="1", tournament="AO", status="PLANNED", start_time=datetime(2027, 1, 20, 12), player1="?",
                      player2="?", source="sheet"))
    db.add(DailyMatch(id="2", tournament="AO", status="PLANNED", start_time=datetime(2027, 1, 20, 14), player1="Руками",
                      player2="Тоже", source="admin"))
    db.add(DailyMatch(id="gone", tournament="AO", status="PLANNED", start_time=datetime(2027, 1, 20, 9), player1="a",
                      player2="b", source="api"))
    db.add(DailyMatch(id="gone-picked", tournament="AO", status="PLANNED", start_time=datetime(2027, 1, 20, 9),
                      player1="a", player2="b", source="api"))
    db.flush()
    db.add_all([DailyPick(user_id=5, match_id="1", predicted_winner=1),
                DailyPick(user_id=5, match_id="gone-picked", predicted_winner=1)])
    db.commit()

    raw = [_api(1, "J. Sinner", "T. Fritz", 11, 22, status="Finished", winner="First Player"),
           _api(2, "J. Sinner", "T. Fritz", 11, 22, time="14:00"),
           _api(3, "C. Alcaraz", "J. Sinner", 33, 11, time="16:00")]
    items = [normalize_match(r) for r in raw]
    res = apply_feed(db, items, {"2027-01-20"})
    db.commit()
    assert res["created"] == 1 and res["updated"] == 1 and res["skipped_manual"] == 1 and res["removed"] == 1
    assert res["new_players"] == ["C. Alcaraz"]

    m1 = db.get(DailyMatch, "1")
    assert (m1.player1, m1.player2, m1.player1_id, m1.player2_id) == ("Синнер", "Фриц", sinner.id, fritz.id)
    assert m1.source == "api" and m1.status == "COMPLETED" and m1.winner == 1
    assert db.get(DailyMatch, "2").player1 == "Руками"  # ручной матч не тронут
    assert db.get(DailyMatch, "gone") is None and db.get(DailyMatch, "gone-picked") is not None
    db.refresh(sinner)
    assert sinner.external_key == "apitennis:11"
    assert db.query(PlayerAlias).filter_by(alias="j. sinner").one().player_id == sinner.id
    lb = db.get(DailyLeaderboard, 5)
    assert lb.total_points == 1

    # новый игрок без перевода: даём русское имя в админке, оно появляется в Daily
    alc = db.query(Player).filter_by(name_en="C. Alcaraz").one()
    assert alc.external_key == "apitennis:33" and alc.tour == "ATP"
    assert db.get(DailyMatch, "3").player1 == "C. Alcaraz"
    client.patch(f"/admin/players/{alc.id}", json={"name_ru": "Алькарас"}, headers=h)
    db.expire_all()
    assert db.get(DailyMatch, "3").player1 == "Алькарас"

    # дубль: настоящий Carlos Alcaraz вливает в себя запись из API, и написание из API остаётся за ним
    real = client.post("/admin/players", json={"name_en": "Carlos Alcaraz"}, headers=h).json()
    client.post(f"/admin/players/{alc.id}/merge-into/{real['id']}", headers=h)
    db.expire_all()
    assert db.get(DailyMatch, "3").player1_id == real["id"]
    assert db.get(DailyMatch, "3").player1 == "Алькарас"
    listed = client.get("/admin/players?q=c.%20alc", headers=h).json()["items"]
    assert [p["id"] for p in listed] == [real["id"]] and "c. alcaraz" in listed[0]["aliases"]
    # повторный прогон ничего не плодит
    apply_feed(db, items, {"2027-01-20"})
    db.commit()
    assert db.query(Player).filter(Player.name_en.ilike("%alcaraz%")).count() == 1
    db.close()


def test_player_aliases_patch(client, admin_headers):
    h = admin_headers
    a = client.post("/admin/players", json={"name_en": "Daniil Medvedev"}, headers=h).json()
    b = client.post("/admin/players", json={"name_en": "Alex de Minaur"}, headers=h).json()
    r = client.patch(f"/admin/players/{a['id']}", json={"aliases": ["D. Medvedev", " Медведев Д. "]}, headers=h)
    assert r.status_code == 200 and r.json()["aliases"] == ["d. medvedev", "медведев д."]
    r = client.patch(f"/admin/players/{b['id']}", json={"aliases": ["D. Medvedev"]}, headers=h)
    assert r.status_code == 409
    r = client.patch(f"/admin/players/{a['id']}", json={"aliases": []}, headers=h)
    assert r.json()["aliases"] == []


def test_release_match_back_to_parser(client, admin_headers):
    db = SessionLocal()
    db.add(DailyMatch(id="777", tournament="AO", status="PLANNED", player1="a", player2="b", source="admin", hidden=True))
    db.commit()
    r = client.post("/admin/daily/matches/777/release", headers=admin_headers)
    assert r.status_code == 200, r.text
    r = r.json()
    assert r["source"] == "api"
    db.expire_all()
    assert db.get(DailyMatch, "777").hidden is False
    adm = client.post("/admin/daily/matches", json={"tournament": "AO", "player1": "x", "player2": "y"},
                      headers=admin_headers).json()
    assert client.post(f"/admin/daily/matches/{adm['id']}/release", headers=admin_headers).status_code == 400
    db.close()


def test_dictionary_variants_become_aliases():
    from services.players_import import parse_dictionary_rows
    rows = [["full", "b", "c", "short", "e", "flag", "g", "h", "i", "ru"],
            ["Jannik Sinner", "SINNER Jannik", "ATP", "J. Sinner", "", "ITA", "", "", "", "Синнер"],
            ["Iga Swiatek", "Swiatek I.", "WTA", "I. Swiatek", "", "POL", "Iga Świątek", "", "", "Швёнтек"],
            ["Daniil Medvedev", "", "ATP", "D. Medvedev", "", "", "", "", "", "Медведев"]]
    items = {i["name_en"]: i for i in parse_dictionary_rows(rows)}
    assert items["Jannik Sinner"]["aliases"] == ["SINNER Jannik", "J. Sinner"]
    assert items["Iga Swiatek"]["aliases"] == ["Swiatek I.", "I. Swiatek", "Iga Świątek"]
    assert items["Iga Swiatek"]["name_ru"] == "Швёнтек" and items["Iga Swiatek"]["country"] == "POL"


def test_fetch_now_from_admin(client, admin_headers, monkeypatch):
    import config
    import services.tennis_service as ts
    monkeypatch.setattr(config, "TENNIS_API_KEY", "")
    assert client.post("/admin/daily/fetch", json={}, headers=admin_headers).status_code == 400
    monkeypatch.setattr(config, "TENNIS_API_KEY", "k")
    monkeypatch.setattr(ts, "fetch_from_api", lambda d: [_api(5, "J. Sinner", "T. Fritz", 1, 2, date=d)])
    monkeypatch.setattr(ts, "fetch_live_data", lambda: [])
    r = client.post("/admin/daily/fetch", json={"day": "2027-01-20"}, headers=admin_headers).json()
    assert r["dates"] == ["2027-01-20"] and r["api_total"] == 1 and r["created"] == 1
    assert len(client.get("/admin/daily/matches?day=2027-01-20", headers=admin_headers).json()) == 1


def test_delete_tournament(client, admin_headers):
    from database.models import Tournament, TrueDraw, UserPick
    h = admin_headers
    t = client.post("/admin/tournaments", json={"name": "Удалить меня"}, headers=h).json()
    db = SessionLocal()
    db.add(User(user_id=9, username="u9"))
    db.flush()
    db.add(TrueDraw(tournament_id=t["id"], round="R32", match_number=1, player1="a", player2="b"))
    db.add(UserPick(user_id=9, tournament_id=t["id"], round="R32", match_number=1, player1="a", player2="b",
                    predicted_winner="a"))
    db.commit()
    r = client.delete(f"/admin/tournaments/{t['id']}", headers=h).json()
    assert r["removed"]["true_draw"] == 1 and r["removed"]["user_picks"] == 1
    db.expire_all()
    assert db.get(Tournament, t["id"]) is None
    assert client.delete(f"/admin/tournaments/{t['id']}", headers=h).status_code == 404
    db.close()


def test_daily_name_has_flag():
    from services.daily_admin import display_name
    assert display_name(Player(name_en="Carlos Alcaraz", name_ru="К. Алькарас", country="🇪🇸")) == "🇪🇸 К. Алькарас"
    assert display_name(Player(name_en="Jannik Sinner", country="ITA")) == "🇮🇹 Jannik Sinner"
    assert display_name(Player(name_en="X", name_ru="🇫🇷 Л. Ван Аш", country="FRA")) == "🇫🇷 Л. Ван Аш"
    assert display_name(Player(name_en="D. Medvedev")) == "D. Medvedev"


def test_qualification_label_on_main_draw():
    it = normalize_match(_api(1, "A. Zverev", "T. Fritz", 1, 2, tournament_name="Lyon (France) - Qualification"))
    assert it["tournament"] == "ATP Lyon (France)"


def test_united_cup_singles_only():
    # Так API отдаёт турнир на самом деле (ответ от 29.12.2026): раунда нет, статус будущего матча '1'
    raw = dict(status="1", date="2027-01-01", time="05:00", tournament_round=None, event_qualification=None)
    it = normalize_match(_api(12187599, "D. Prizmic", "A. Shevchenko", 1, 2, tournament_name="ATP United Cup", **raw))
    assert (it["tournament"], it["tour"], it["status"], it["round"]) == ("ATP United Cup", "ATP", "PLANNED", "")
    it = normalize_match(_api(12187601, "D. Vekic", "Y. Putintseva", 3, 4, tournament_name="WTA United Cup",
                              **{**raw, "event_type_type": "Wta Singles"}))
    assert (it["tournament"], it["tour"], it["status"]) == ("WTA United Cup", "WTA", "PLANNED")
    assert normalize_match(_api(1, "Croatia", "Kazakhstan", 5, 6, tournament_name="United Cup Teams",
                                **{**raw, "event_type_type": "Teams Mix"})) is None


def test_api_refusal_is_visible_and_key_is_not(client, admin_headers, monkeypatch, caplog):
    import config
    import services.tennis_service as ts
    monkeypatch.setattr(config, "TENNIS_API_KEY", "sekret")
    monkeypatch.setattr(ts, "TENNIS_API_KEY", "sekret")

    class Refused:
        def json(self):
            return {"error": "1", "result": [{"param": "APIkey", "msg": "Wrong login credentials", "cod": 1004}]}

    monkeypatch.setattr(ts.requests, "get", lambda *a, **k: Refused())
    r = client.post("/admin/daily/fetch", json={"day": "2027-01-20"}, headers=admin_headers)
    assert r.status_code == 502 and "Wrong login credentials" in r.json()["detail"]

    def down(url, params, timeout):
        raise ts.requests.ConnectionError(f"{url}?APIkey={params['APIkey']}")

    monkeypatch.setattr(ts.requests, "get", down)
    r = client.post("/admin/daily/fetch", json={}, headers=admin_headers)
    assert r.status_code == 502 and "sekret" not in r.text and "sekret" not in caplog.text


def test_live_and_schedule_do_not_roll_each_other_back(client, monkeypatch):
    import services.daily_feed as f
    import services.tennis_service as ts
    calls, live, days = [], [], {}
    monkeypatch.setattr(ts, "fetch_from_api", lambda d: calls.append(d) or days.get(d, []))
    monkeypatch.setattr(ts, "fetch_live_data", lambda: calls.append("live") or live)
    now = datetime(2027, 1, 20, 12, 30)
    match = lambda **k: _api(1, "J. Sinner", "T. Fritz", 11, 22, **k)  # noqa: E731
    db = SessionLocal()
    db.add(User(user_id=5, username="u5"))
    db.commit()

    def row():
        db.expire_all()
        m = db.get(DailyMatch, "1")
        return m.status, m.score, m.winner

    assert f.run_daily_live(now) is None and calls == []  # матчей нет — запроса нет
    days["2027-01-20"] = [match()]
    f.run_daily_today(now)
    assert calls == ["2027-01-20"]
    db.add(DailyPick(user_id=5, match_id="1", predicted_winner=1))
    db.commit()
    assert f.run_daily_live(datetime(2027, 1, 20, 9, 0)) is None and calls[1:] == []  # до матча три часа

    live[:] = [match(status="Set 1", event_live="1", scores=[{"score_first": "3", "score_second": "2"}])]
    f.run_daily_live(now)
    assert row() == ("LIVE", "3-2", None)
    days["2027-01-20"] = [match(status="Set 1", event_live="1", scores=[{"score_first": "2", "score_second": "2"}])]
    f.run_daily_today(now)
    assert row() == ("LIVE", "3-2", None)  # счёт из расписания отстал
    calls.clear()
    f.run_daily_today(datetime(2027, 1, 21, 0, 30))
    assert calls == ["2027-01-20", "2027-01-21"]  # матч идёт через полночь

    days["2027-01-20"] = [match(status="Finished", winner="First Player")]
    f.run_daily_today(now)
    assert row() == ("COMPLETED", "6-4", 1)
    assert db.get(DailyLeaderboard, 5).total_points == 1  # очки пришли сразу
    f.run_daily_live(now)
    assert row() == ("COMPLETED", "6-4", 1)  # запоздавший live итог не отменил
    db.close()


def test_schedule_cannot_unstart_match_unless_moved(client):
    db = SessionLocal()
    db.add(DailyMatch(id="1", tournament="AO", status="LIVE", start_time=datetime(2020, 1, 20, 12), player1="a",
                      player2="b", source="api", score="1-0"))
    db.commit()
    apply_feed(db, [normalize_match(_api(1, "A", "B", 1, 2, date="2020-01-20"))], set())
    assert db.get(DailyMatch, "1").status == "LIVE"
    apply_feed(db, [normalize_match(_api(1, "A", "B", 1, 2, date="2099-01-21"))], set())
    assert db.get(DailyMatch, "1").status == "PLANNED"
    db.rollback()
    db.close()


def test_socket_updates_score_and_poll_steps_aside(client, monkeypatch):
    import json

    import pytest

    import services.daily_feed as f
    import services.live_socket as ls
    import services.tennis_service as ts
    monkeypatch.setattr(ls, "_fresh", {})
    now = datetime(2027, 1, 20, 12, 30)
    db = SessionLocal()
    apply_feed(db, [normalize_match(_api(1, "J. Sinner", "T. Fritz", 11, 22))], set())
    db.commit()

    def raw(key, games, **k):
        return _api(key, "J. Sinner", "T. Fritz", 11, 22, status="Set 1", event_live="1", time="09:00",
                    scores=[{"score_first": games, "score_second": "0"}], event_game_result="30 - 15", **k)

    def row():
        db.expire_all()
        m = db.get(DailyMatch, "1")
        return m.status, m.score, m.start_time.hour

    # один матч или список; незнакомый матч и пары не заводим; время начала сокет не меняет
    ls.save(ls.parse(json.dumps([raw(1, "3"), raw(99, "1"), raw(2, "1", event_type_type="Atp Doubles")])))
    assert row() == ("LIVE", "3-0 (30:15)", 12) and db.get(DailyMatch, "99") is None
    ls.save(ls.parse(json.dumps(raw(1, "4"))))
    assert row()[1] == "4-0 (30:15)"

    monkeypatch.setattr(ts, "fetch_live_data", lambda: [raw(1, "2")])
    f.run_daily_live(now)
    assert row()[1] == "4-0 (30:15)"  # отставший опрос не откатил счёт
    ls._fresh.clear()  # сокет замолчал
    monkeypatch.setattr(ts, "fetch_live_data", lambda: [raw(1, "5")])
    f.run_daily_live(now)
    assert row()[1] == "5-0 (30:15)"

    # настоящий ответ API, когда WebSocket нет в тарифе
    with pytest.raises(ls.SocketRefused):
        ls.parse("Your plan is expired or you don't have access to websocket!")
    with pytest.raises(ls.SocketRefused):
        ls.parse(json.dumps("Your plan is expired or you don't have access to websocket!"))
    db.close()
