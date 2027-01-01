"""Приём сеток закрывается сам к первому матчу основной сетки."""
from datetime import date, datetime, timedelta, timezone

import pytest

from database.db import SessionLocal
from database.models import BracketMatch, DailyMatch, Player, ScheduleMatch, Tournament, TournamentStatus
from services.bracket_v2_public import effective_status
from services.picks_close import run_picks_close

UTC = timezone.utc
NOW = datetime(2027, 1, 2, 12, 0, tzinfo=UTC)
FIRST = datetime(2027, 1, 3, 1, 0, tzinfo=UTC)  # 11:00 в Брисбене
OP = "https://wtafiles.wtatennis.com/pdf/draws/2027/800/OP.pdf"


@pytest.fixture()
def db(client):
    with SessionLocal() as s:
        yield s


def tournament(db, **kw):
    fields = dict(name="🇦🇺 Брисбен", tag="WTA", type="WTA 500", draw_size=4, status=TournamentStatus.ACTIVE,
                  bracket_mode="v2", start_date=date(2027, 1, 3), end_date=date(2027, 1, 10), schedule_url=OP) | kw
    t = Tournament(**fields)
    people = [Player(name_en=n) for n in ("Anna Kalinskaya", "Maya Joint", "Emma Navarro", "Kimberly Birrell")]
    db.add_all([t, *people])
    db.flush()
    ids = [p.id for p in people]
    db.add_all([BracketMatch(tournament_id=t.id, round_no=1, position=1, player1_id=ids[0], player2_id=ids[1]),
                BracketMatch(tournament_id=t.id, round_no=1, position=2, player1_id=ids[2], player2_id=ids[3])])
    db.commit()
    return t, ids


def planned(db, t, at, a, b, stage, kind="singles", status="planned"):
    m = ScheduleMatch(tournament_id=t.id, key=f"{a}-{b}-{kind}", day=at.date(), court="1", court_order=0, position=1, player1=a,
                      player2=b, kind=kind, side1=[{"name": a}], side2=[{"name": b}], stage=stage, expected_at=at, status=status)
    db.add(m)
    db.commit()
    return m


def run(db, t, now=NOW):
    run_picks_close(now)
    db.expire_all()
    return t.picks_close_at


def test_first_main_draw_match(db):
    t, _ = tournament(db)
    planned(db, t, FIRST - timedelta(hours=20), "Olivia Gadecki", "Noma Noha Akugue", "Q")
    planned(db, t, FIRST - timedelta(hours=1), "X Y", "Z W", "R16", kind="doubles")
    assert run(db, t) is None and effective_status(t, NOW) == "ACTIVE"  # вышла только квалификация: приём открыт
    planned(db, t, FIRST + timedelta(hours=2), "Emma Navarro", "Kimberly Birrell", "R32")
    first = planned(db, t, FIRST, "Anna Kalinskaya", "Maya Joint", "R32")
    assert run(db, t) == FIRST and t.picks_close_auto
    assert effective_status(t, FIRST - timedelta(seconds=1)) == "ACTIVE" and effective_status(t, FIRST) == "CLOSED"

    first.expected_at = FIRST + timedelta(hours=1)  # сдвинули до начала: время едет следом
    db.commit()
    assert run(db, t) == FIRST + timedelta(hours=1)
    first.expected_at = FIRST + timedelta(hours=5)  # уже закрылись: сами не открываемся
    db.commit()
    assert run(db, t, FIRST + timedelta(hours=1, minutes=1)) == FIRST + timedelta(hours=1)


def test_atp_file_has_no_stages(db):
    """Круг не подписан: квалификация отличается только тем, что такой пары в первом круге нет."""
    t, _ = tournament(db, tag="ATP", schedule_url="https://www.protennislive.com/posting/2027/339/op.pdf")
    planned(db, t, FIRST - timedelta(hours=3), "Anna Kalinskaya", "Emma Navarro", None)  # обе в сетке, но пара не наша
    planned(db, t, FIRST, "Joint Maya", "A. Kalinskaya", None)
    assert run(db, t) == FIRST


def test_match_started_early(db):
    t, ids = tournament(db)
    planned(db, t, FIRST, "Anna Kalinskaya", "Maya Joint", "R32")
    assert run(db, t) == FIRST
    early = FIRST - timedelta(minutes=30)
    m = DailyMatch(id="1", status="PLANNED", start_time=datetime(2027, 1, 3, 4, 0), player1_id=ids[1], player2_id=ids[0])
    db.add(m)
    db.commit()
    assert run(db, t, early) == FIRST
    m.status = "LIVE"
    db.commit()
    assert run(db, t, early + timedelta(seconds=20)) == early and effective_status(t, early + timedelta(seconds=20)) == "CLOSED"


def test_daily_time_only_without_tour_file(db):
    """У Шлемов PDF с расписанием нет, время берём из Дейли. Там, где файл есть, ждём его."""
    t, ids = tournament(db)
    db.add(DailyMatch(id="1", status="PLANNED", start_time=datetime(2027, 1, 3, 4, 0), player1_id=ids[0], player2_id=ids[1]))
    db.add(DailyMatch(id="2", status="PLANNED", start_time=datetime(2027, 1, 3, 2, 0), player1_id=ids[0], player2_id=ids[2]))
    db.commit()
    assert run(db, t) is None
    t.schedule_url, t.tag = None, "ТБШ"
    db.commit()
    assert run(db, t) == FIRST


def test_not_for_team_event_or_finished(db):
    t, _ = tournament(db, type="United Cup")
    planned(db, t, FIRST, "Anna Kalinskaya", "Maya Joint", "QF")
    assert run(db, t) is None
    t.type, t.status = "WTA 500", TournamentStatus.COMPLETED
    db.commit()
    assert run(db, t) is None


def test_admin_time_wins(client, admin_headers, db):
    t, _ = tournament(db)
    planned(db, t, FIRST, "Anna Kalinskaya", "Maya Joint", "R32")

    def patch(**body):
        r = client.patch(f"/admin/tournaments/{t.id}", json=body, headers=admin_headers)
        assert r.status_code == 200
        return r.json()
    run(db, t)
    assert patch(picks_close_at=FIRST.isoformat(), surface="Хард")["picks_close_auto"]  # время то же: это не правка
    mine = FIRST - timedelta(hours=2)
    assert not patch(picks_close_at=mine.isoformat())["picks_close_auto"]
    assert run(db, t) == mine
    assert patch(picks_close_at=None)["picks_close_at"] is None  # очистили: снова ставит сервер
    assert run(db, t) == FIRST and t.picks_close_auto
