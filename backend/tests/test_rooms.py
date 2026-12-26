"""Комнаты: создать, позвать по коду, таблица комнаты по турниру и сезону, права создателя."""
import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from database.db import SessionLocal
from database.models import Tournament, User, UserScore

ANN = {"id": 600, "first_name": "Ann", "last_name": "", "username": "ann"}
BOB = {"id": 601, "first_name": "Bob", "last_name": "", "username": "bob"}
CAT = {"id": 602, "first_name": "Cat", "last_name": "", "username": ""}  # ещё не в users (как из мини-аппа)


@pytest.fixture()
def rooms(client):
    from routers import rooms as r
    from utils.auth import get_current_user, get_optional_user
    current = {"u": ANN}
    app = FastAPI()
    app.include_router(r.router, prefix="/rooms")
    app.dependency_overrides[get_current_user] = lambda: current["u"]
    app.dependency_overrides[get_optional_user] = lambda: current["u"] or {"id": 0, "guest": True}
    with SessionLocal() as db:
        db.add_all([User(user_id=600, first_name="Ann", username="ann"), User(user_id=601, first_name="Bob", username="bob")])
        db.add_all([Tournament(id=901, name="AO", month="01.2026"), Tournament(id=902, name="RG", month="05.2026"),
                    Tournament(id=903, name="AO 25", month="01.2025")])
        db.flush()
        db.add_all([UserScore(user_id=600, tournament_id=901, score=10, correct_picks=5),
                    UserScore(user_id=601, tournament_id=901, score=12, correct_picks=6),
                    UserScore(user_id=600, tournament_id=902, score=8, correct_picks=4),
                    UserScore(user_id=601, tournament_id=903, score=99, correct_picks=50)])
        db.commit()
    return TestClient(app), current


def test_room_flow(rooms):
    api, current = rooms
    room = api.post("/rooms", json={"name": "  Друзья  "}).json()
    code = room["code"]
    assert room["name"] == "Друзья" and room["is_owner"] and room["members_count"] == 1 and len(code) == 8

    # Боб и Кэт заходят по ссылке; Кэт нет в users — создаётся сама; повторный вход не дублирует
    for u in (BOB, CAT, CAT):
        current["u"] = u
        r = api.post(f"/rooms/{code.upper()}/join")
        assert r.status_code == 200 and r.json()["is_member"]
    assert api.get(f"/rooms/{code}").json()["members_count"] == 3
    assert [x["code"] for x in api.get("/rooms").json()] == [code]

    # Сезон 2026: Ann 18, Bob 12 (очки 2025 не считаются), Cat 0
    lb = api.get(f"/rooms/{code}/leaderboard", params={"year": 2026}).json()
    assert [(x["username"], x["score"], x["rank"]) for x in lb["rows"]] == [("ann", 18, 1), ("bob", 12, 2), ("Cat", 0, 3)]
    # Один турнир
    lb = api.get(f"/rooms/{code}/leaderboard", params={"tournament_id": 901}).json()
    assert [(x["username"], x["rank"]) for x in lb["rows"]][:2] == [("bob", 1), ("ann", 2)]

    # Не создатель не может убирать и переименовывать
    current["u"] = BOB
    assert api.delete(f"/rooms/{code}/members/602").status_code == 403
    assert api.patch(f"/rooms/{code}", json={"name": "x"}).status_code == 403
    assert api.post(f"/rooms/{code}/leave").status_code == 200

    # Создатель убирает Кэт, переименовывает, но выйти не может
    current["u"] = ANN
    assert api.delete(f"/rooms/{code}/members/602").status_code == 200
    assert api.patch(f"/rooms/{code}", json={"name": "Клуб"}).json()["name"] == "Клуб"
    assert api.post(f"/rooms/{code}/leave").status_code == 400
    assert api.get(f"/rooms/{code}").json()["members_count"] == 1
    assert api.delete(f"/rooms/{code}").status_code == 200
    assert api.get(f"/rooms/{code}").status_code == 404


def test_guest_sees_invite_preview(rooms):
    api, current = rooms
    code = api.post("/rooms", json={"name": "Друзья"}).json()["code"]
    current["u"] = None
    card = api.get(f"/rooms/{code}").json()
    assert card["name"] == "Друзья" and card["owner_name"] == "ann" and not card["is_member"]


def test_private_room_requests(rooms):
    api, current = rooms
    code = api.post("/rooms", json={"name": "Только свои", "is_private": True}).json()["code"]

    # Боб просится: он ещё не участник, таблица ему не видна, в каталоге комнаты нет
    current["u"] = BOB
    r = api.post(f"/rooms/{code}/join").json()
    assert r["is_pending"] and not r["is_member"] and r["members_count"] == 1
    lb = api.get(f"/rooms/{code}/leaderboard").json()
    assert lb["hidden"] and lb["rows"] == []
    assert api.get("/rooms/public").json() == []
    assert api.post(f"/rooms/{code}/requests/601/approve").status_code == 403

    # Создатель видит заявку и принимает
    current["u"] = ANN
    card = api.get(f"/rooms/{code}").json()
    assert [x["user_id"] for x in card["requests"]] == [601]
    card = api.post(f"/rooms/{code}/requests/601/approve").json()
    assert card["members_count"] == 2 and card["requests"] == []

    # Кэт просится, создатель отклоняет
    current["u"] = CAT
    api.post(f"/rooms/{code}/join")
    current["u"] = ANN
    assert api.delete(f"/rooms/{code}/requests/602").json()["requests"] == []

    # Комнату открыли: появилась в каталоге, ждущие заявки приняты
    current["u"] = CAT
    api.post(f"/rooms/{code}/join")
    current["u"] = ANN
    card = api.patch(f"/rooms/{code}", json={"is_private": False}).json()
    assert not card["is_private"] and card["members_count"] == 3
    assert [x["code"] for x in api.get("/rooms/public", params={"q": "свои"}).json()] == [code]


def test_room_name_filter(rooms):
    api, _ = rooms
    for bad in ("Х у й", "заебали", "fuck club", "пиздец"):
        r = api.post("/rooms", json={"name": bad})
        assert r.status_code == 422, bad
    code = api.post("/rooms", json={"name": "Корабля и Хлеб"}).json()["code"]
    assert api.patch(f"/rooms/{code}", json={"name": "сука"}).status_code == 422


def test_transfer_new_link_report_admin(rooms, admin_headers):
    from routers import rooms as r
    api, current = rooms
    api.app.include_router(r.admin_router, prefix="/admin/rooms")
    code = api.post("/rooms", json={"name": "Друзья"}).json()["code"]
    current["u"] = BOB
    api.post(f"/rooms/{code}/join")

    # Передать можно только участнику; после передачи бывший создатель может выйти
    current["u"] = ANN
    assert api.post(f"/rooms/{code}/transfer", json={"user_id": 602}).status_code == 400
    card = api.post(f"/rooms/{code}/transfer", json={"user_id": 601}).json()
    assert card["owner_id"] == 601 and not card["is_owner"]
    assert api.post(f"/rooms/{code}/leave").status_code == 200

    # Новая ссылка: старый код больше не работает
    current["u"] = BOB
    new = api.post(f"/rooms/{code}/new-link").json()["code"]
    assert new != code and api.get(f"/rooms/{code}").status_code == 404

    # Жалоба: одна от человека, своя комната нельзя
    assert api.post(f"/rooms/{new}/report", json={}).status_code == 400
    current["u"] = ANN
    for _ in range(2):
        assert api.post(f"/rooms/{new}/report", json={"reason": "спам"}).status_code == 200

    # Админка видит жалобу и удаляет комнату; без прав — нельзя
    current["u"] = None
    assert api.get("/admin/rooms").status_code == 401
    lst = api.get("/admin/rooms", headers=admin_headers).json()
    assert lst[0]["code"] == new and lst[0]["reports"] == 1 and lst[0]["reasons"] == ["спам"]
    assert api.delete(f"/admin/rooms/{new}", headers=admin_headers).status_code == 200
    assert api.get(f"/rooms/{new}").status_code == 404


def test_spam_limits(rooms):
    api, current = rooms
    codes = [api.post("/rooms", json={"name": f"Комната {i}"}).json()["code"] for i in range(3)]
    assert api.post("/rooms", json={"name": "Ещё одна"}).status_code == 429
    current["u"] = BOB
    for c in codes:
        api.post(f"/rooms/{c}/join")
    current["u"] = ANN
    more = []
    # у Энн 3 комнаты за час — больше не даст; заводим комнаты от Кэт и проверяем лимит вступлений Боба
    current["u"] = CAT
    more = [api.post("/rooms", json={"name": f"Кэт {i}"}).json()["code"] for i in range(3)]
    current["u"] = BOB
    assert [api.post(f"/rooms/{c}/join").status_code for c in more] == [200, 200, 429]


def test_rooms_rating(rooms):
    api, current = rooms
    big = api.post("/rooms", json={"name": "Большая"}).json()["code"]   # Ann + Bob
    current["u"] = BOB
    api.post(f"/rooms/{big}/join")
    solo = api.post("/rooms", json={"name": "Боб один"}).json()["code"]  # только Bob
    current["u"] = CAT
    api.post("/rooms", json={"name": "Пустая"})                          # никто не играл — не в рейтинге

    # Сезон 2026: Большая = Ann 18 + Bob 12 = 30, Боб один = 12
    current["u"] = ANN
    res = api.get("/rooms/rating", params={"year": 2026}).json()
    assert [(x["name"], x["score"], x["played"], x["avg"], x["rank"], x["is_mine"]) for x in res["rows"]] == [
        ("Большая", 30, 2, 15.0, 1, True), ("Боб один", 12, 1, 12.0, 2, False)]
    # Турнир 902: играла только Ann
    res = api.get("/rooms/rating", params={"tournament_id": 902}).json()
    assert [(x["code"], x["score"]) for x in res["rows"]] == [(big, 8)]
    # Гость тоже видит
    current["u"] = None
    assert api.get("/rooms/rating", params={"year": 2026}).json()["total"] == 2


def test_task_room(rooms, admin_headers):
    """Комната за задания: видна всем в каталоге, но войти, посмотреть таблицу и управлять ей из приложения нельзя."""
    from routers import rooms as r
    api, current = rooms
    api.app.include_router(r.admin_router, prefix="/admin/rooms")
    open_code = api.post("/rooms", json={"name": "Открытая"}).json()["code"]
    # Игрок такую комнату сделать не может: лишнее поле не действует, в админку его не пускают
    assert not api.post("/rooms", json={"name": "Хитрая", "by_tasks": True}).json()["by_tasks"]
    body = {"name": "  Розыгрыш  AO ", "description": " Призы ", "description_en": ""}
    assert api.post("/admin/rooms", json=body).status_code == 401
    assert api.post("/admin/rooms", json={**body, "name": "пиздец"}, headers=admin_headers).status_code == 422

    room = api.post("/admin/rooms", json=body, headers=admin_headers).json()
    code = room["code"]
    assert room["name"] == "Розыгрыш AO" and room["by_tasks"] and room["is_private"] and room["members_count"] == 0
    assert room["description"] == "Призы" and room["description_en"] is None

    # В каталоге первая, хотя в ней никого; ищется по названию; гость тоже видит
    for u in (BOB, None):
        current["u"] = u
        assert [x["code"] for x in api.get("/rooms/public").json()][0] == code
        assert [x["code"] for x in api.get("/rooms/public", params={"q": "розыгрыш"}).json()] == [code]
        assert api.get(f"/rooms/{code}/leaderboard").json()["hidden"]

    # Войти нельзя, следов не остаётся
    current["u"] = BOB
    assert api.post(f"/rooms/{code}/join").status_code == 403
    assert api.get(f"/rooms/{code}").json()["members_count"] == 0 and api.get("/rooms").json() == []

    # Даже админ, создавший комнату, не откроет её кнопками из приложения
    current["u"] = {"id": 1, "first_name": "Admin"}
    assert not api.get(f"/rooms/{code}").json()["is_owner"]
    assert api.patch(f"/rooms/{code}", json={"is_private": False}).status_code == 403
    assert api.delete(f"/rooms/{code}").status_code == 403
    assert api.post(f"/rooms/{code}/join").status_code == 403

    # Правит и удаляет админка; обычные комнаты там не правятся
    new = {"name": "Розыгрыш RG", "description": None, "description_en": "Prizes"}
    assert api.patch(f"/admin/rooms/{open_code}", json=new, headers=admin_headers).status_code == 400
    card = api.patch(f"/admin/rooms/{code}", json=new, headers=admin_headers).json()
    assert (card["name"], card["description"], card["description_en"]) == ("Розыгрыш RG", None, "Prizes")
    assert api.delete(f"/admin/rooms/{code}", headers=admin_headers).status_code == 200
    assert api.get(f"/rooms/{code}").status_code == 404
