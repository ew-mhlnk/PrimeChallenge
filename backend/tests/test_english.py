"""Английский интерфейс: словарь имён, поля турнира, язык игрока."""
from unittest.mock import patch

import pytest

from database.db import SessionLocal
from database.models import Player, User
from services.english import name_key, tournament_name


@pytest.fixture()
def api(client):
    from routers import auth, english, tournaments
    client.app.include_router(english.router, prefix="/english")
    client.app.include_router(tournaments.router)
    client.app.include_router(auth.router, prefix="/auth")
    return client


def _names(api):
    from utils import cache
    cache.clear_local()
    return api.get("/english/names").json()


def test_players_in_every_spelling(api):
    with SessionLocal() as db:
        db.add_all([Player(name_en="A. Tikhonova", name_ru="🇷🇺 А. Тихонова", country="🇷🇺", tour="WTA"),
                    Player(name_en="Gael Monfils", name_ru="Гаэль Монфис", country="FRA", tour="ATP")])
        db.commit()
    names = _names(api)["players"]
    assert names[name_key("🇷🇺 А. Тихонова")] == "A. Tikhonova"
    assert names[name_key("Гаэль Монфис")] == "Gael Monfils"
    assert names[name_key("🇫🇷 Г. Монфис")] == "G. Monfils"
    # из рейтингового списка, даже если в справочнике игрока нет
    assert names[name_key("Арина Соболенко")] == "Aryna Sabalenka"
    assert names[name_key("🇨🇳 Ц. Чжэн")] == "Q. Zheng"
    assert names["~монфис"] == "Monfils"


def test_same_russian_name_needs_country(api):
    with SessionLocal() as db:
        db.add_all([Player(name_en="Anna Petrova", name_ru="А. Петрова", country="RUS", tour="WTA"),
                    Player(name_en="Olena Petrova", name_ru="А. Петрова", country="UKR", tour="WTA")])
        db.commit()
    names = _names(api)["players"]
    assert "а петрова" not in names
    assert names["RU|а петрова"] == "A. Petrova" and names["UA|а петрова"] == "O. Petrova"


def test_tournament_names_and_description(api, admin_headers):
    assert tournament_name("🇦🇺 Аделаида Ж") == "🇦🇺 Adelaide Women"
    assert tournament_name("🇫🇷 Roland Garros М") == "🇫🇷 Roland Garros Men"
    created = api.post("/admin/tournaments", headers=admin_headers, json={
        "name": "🇷🇺 Казань", "description": "Турнир", "description_en": "A tournament"}).json()
    assert _names(api)["tournaments"]["🇷🇺 Казань"] == "🇷🇺 Казань"
    api.patch(f"/admin/tournaments/{created['id']}", headers=admin_headers, json={"name_en": "🇷🇺 Kazan"})
    assert _names(api)["tournaments"]["🇷🇺 Казань"] == "🇷🇺 Kazan"
    card = api.get("/tournaments").json()[0]
    assert card["description"] == "Турнир" and card["description_en"] == "A tournament"
    assert api.get(f"/tournament/{created['id']}").json()["description_en"] == "A tournament"


def test_language_is_remembered(api):
    def login(**body):
        with patch("routers.auth.verify_telegram_data", return_value={"id": 55, "first_name": "Ann"}):
            assert api.post("/auth/", json={"initData": "x", **body}).status_code == 200
        with SessionLocal() as db:
            return db.get(User, 55).lang

    assert login(lang="en") == "en"
    assert login() == "en"  # старая версия сайта языка не присылает
    assert login(lang="ru") == "ru"
