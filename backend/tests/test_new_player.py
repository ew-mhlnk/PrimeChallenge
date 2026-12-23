"""Знакомство видят только новички: любой прогноз, в сетке или в Дейли, снимает признак."""
import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from database import models as m
from database.db import SessionLocal

ANN, BOB = 800, 801


@pytest.fixture()
def app(client):
    from routers import users
    from utils.auth import get_current_user
    app = FastAPI()
    app.include_router(users.router, prefix="/users")
    app.dependency_overrides[get_current_user] = lambda: {"id": ANN}
    with SessionLocal() as db:
        db.add_all([m.User(user_id=ANN, first_name="Ann"), m.User(user_id=BOB, first_name="Bob"),
                    m.Tournament(id=31, name="Open", status=m.TournamentStatus.ACTIVE),
                    m.DailyMatch(id="d1", player1="A", player2="B")])
        db.commit()
    return TestClient(app)


def _bracket(uid):
    return m.UserPick(user_id=uid, tournament_id=31, round="F", match_number=1, predicted_winner="A")


def _daily(uid):
    return m.DailyPick(user_id=uid, match_id="d1", predicted_winner=1)


@pytest.mark.parametrize("pick", [_bracket, _daily])
def test_new_until_first_pick(app, pick):
    with SessionLocal() as db:
        db.add(pick(BOB))  # чужой прогноз не считается
        db.commit()
    assert app.get("/users/profile/new").json() == {"new": True}
    with SessionLocal() as db:
        db.add(pick(ANN))
        db.commit()
    assert app.get("/users/profile/new").json() == {"new": False}
