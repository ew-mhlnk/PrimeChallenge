"""Замены игроков в боте для v2-турниров: по ID в сетке и в прогнозах."""
import os
import sys

import pytest

from database.db import SessionLocal, engine
from database import models as m

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "bot"))
import v2_replace as v2  # noqa: E402


def _seed():
    with SessionLocal() as db:
        db.add(m.User(user_id=700, first_name="Ann"))
        db.add_all([m.Player(id=1, name_en="Sinner", name_ru="Синнер"), m.Player(id=2, name_en="Draper"),
                    m.Player(id=3, name_en="Rune"), m.Player(id=4, name_en="Fritz"), m.Player(id=5, name_en="Lucky Loser"),
                    m.Player(id=6, name_en="Qualy Guy")])
        db.add(m.Tournament(id=20, name="V2", bracket_mode="v2", draw_size=4))
        db.add(m.Tournament(id=21, name="Legacy"))
        db.flush()
        db.add_all([m.BracketMatch(tournament_id=20, round_no=1, position=1, player1_id=1, player2_id=2),
                    m.BracketMatch(tournament_id=20, round_no=1, position=2, player1_id=3, player2_id=None),
                    m.BracketMatch(tournament_id=20, round_no=2, position=1)])
        db.add_all([m.BracketPick(user_id=700, tournament_id=20, round_no=1, position=1, player_id=2),
                    m.BracketPick(user_id=700, tournament_id=20, round_no=2, position=1, player_id=2)])
        db.commit()


def _picks():
    with SessionLocal() as db:
        return sorted((p.round_no, p.player_id) for p in db.query(m.BracketPick).filter_by(tournament_id=20))


def test_simple_replace_moves_slots_and_picks(client):
    _seed()
    with engine.connect() as conn:
        assert v2.is_v2(conn, 20) and not v2.is_v2(conn, 21)
        msg = v2.replace_simple(conn, 20, "drap", "lucky loser")
        conn.commit()
    assert "Draper → Lucky Loser" in msg and "прогнозов перенесено: 2" in msg
    assert _picks() == [(1, 5), (2, 5)]
    with SessionLocal() as db:
        first = db.query(m.BracketMatch).filter_by(tournament_id=20, round_no=1, position=1).one()
        assert first.player2_id == 5 and first.locked and first.source == "manual"


def test_errors_are_explained(client):
    _seed()
    with engine.connect() as conn:
        with pytest.raises(v2.ReplaceError, match="нет в справочнике"):
            v2.replace_simple(conn, 20, "Draper", "Nobody")
        with pytest.raises(v2.ReplaceError, match="уже есть в сетке"):
            v2.replace_simple(conn, 20, "Draper", "Rune")
        with pytest.raises(v2.ReplaceError, match="нет игрока"):
            v2.replace_simple(conn, 20, "Zverev", "Fritz")


def test_opponent_fills_empty_slot_and_checks_name(client):
    _seed()
    with engine.connect() as conn:
        msg = v2.replace_with_opponent(conn, 20, "Q", "Rune", "Qualy Guy")
        conn.commit()
        assert "Пустое место" in msg
        with pytest.raises(v2.ReplaceError, match="а не"):
            v2.replace_with_opponent(conn, 20, "Fritz", "Синнер", "Fritz")
    with SessionLocal() as db:
        assert db.query(m.BracketMatch).filter_by(tournament_id=20, position=2, round_no=1).one().player2_id == 6


def test_edit_one_pick_by_round_label(client):
    _seed()
    with engine.connect() as conn:
        msg = v2.edit_one_pick(conn, 20, 700, "Champion", "Draper", "Синнер")  # чемпион = прогноз на финал
        conn.commit()
        assert "Draper → Синнер" in msg
        with pytest.raises(v2.ReplaceError, match="нет раунда"):
            v2.edit_one_pick(conn, 20, 700, "R64", "Draper", "Sinner")
    assert _picks() == [(1, 2), (2, 1)]
