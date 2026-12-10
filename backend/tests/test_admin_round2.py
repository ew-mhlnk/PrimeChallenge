import base64
from datetime import date

from database.db import SessionLocal
from database.models import TrueDraw
from services.tournament_meta import format_dates, month_label, tournament_year


def test_format_dates():
    assert format_dates(date(2027, 1, 12), date(2027, 1, 26)) == "12–26 января"
    assert format_dates(date(2026, 12, 29), date(2027, 1, 5)) == "29 декабря – 5 января"
    assert format_dates(date(2027, 3, 4), None) == "4 марта"
    assert month_label(date(2027, 1, 12)) == "01.2027"
    assert tournament_year(None, "12.01.2025 10:00", None) == 2025


def test_create_with_dates_sets_month_and_year(client, admin_headers):
    t = client.post("/admin/tournaments", json={"name": "AO", "start_date": "2027-01-12",
                                                "end_date": "2027-01-26", "description": "Шлем"},
                    headers=admin_headers).json()
    assert t["dates"] == "12–26 января" and t["month"] == "01.2027" and t["year"] == 2027
    t = client.patch(f"/admin/tournaments/{t['id']}", json={"start_date": "2027-02-02", "end_date": "2027-02-08"},
                     headers=admin_headers).json()
    assert t["dates"] == "2–8 февраля" and t["month"] == "02.2027"


def test_image_upload_and_serve(client, admin_headers):
    from routers import images
    client.app.include_router(images.router, prefix="/images")
    png = b"\x89PNG\r\n\x1a\nfake"
    r = client.post("/admin/images", json={"content_type": "image/png", "data_base64": base64.b64encode(png).decode()},
                    headers=admin_headers)
    assert r.status_code == 201
    got = client.get(r.json()["path"])
    assert got.status_code == 200 and got.content == png and got.headers["content-type"] == "image/png"
    bad = client.post("/admin/images", json={"content_type": "text/html", "data_base64": "AA=="}, headers=admin_headers)
    assert bad.status_code == 422


def test_legacy_draw(client, admin_headers):
    t = client.post("/admin/tournaments", json={"name": "Old"}, headers=admin_headers).json()
    with SessionLocal() as db:
        db.add_all([
            TrueDraw(tournament_id=t["id"], round="SF", match_number=2, player1="C", player2="D", winner="D",
                     set1="6-3", set2="6-4"),
            TrueDraw(tournament_id=t["id"], round="SF", match_number=1, player1="A", player2="B", winner="A"),
            TrueDraw(tournament_id=t["id"], round="F", match_number=1, player1="A", player2="D", winner="A"),
            TrueDraw(tournament_id=t["id"], round="Champion", match_number=1, player1="A"),
        ])
        db.commit()
    d = client.get(f"/admin/tournaments/{t['id']}/legacy-draw", headers=admin_headers).json()
    assert [r["label"] for r in d["rounds"]] == ["SF", "F"]
    assert [m["position"] for m in d["rounds"][0]["matches"]] == [1, 2]
    assert d["rounds"][0]["matches"][1]["score"] == "6-3 6-4"
    assert d["champion"] == "A"


def test_player_filters_duplicates_and_tour(client, admin_headers):
    h = admin_headers
    a = client.post("/admin/players", json={"name_en": "Felix Auger-Aliassime", "name_ru": "Оже-Альяссим", "country": "CAN"}, headers=h).json()
    b = client.post("/admin/players", json={"name_en": "Félix Auger Aliassime"}, headers=h).json()
    c = client.post("/admin/players", json={"name_en": "Aryna Sabalenka", "name_ru": "Соболенко", "tour": "WTA",
                                            "photo_url": "x"}, headers=h).json()
    d = client.post("/admin/players", json={"name_en": "A. Sabalenka", "name_ru": "Соболенко"}, headers=h).json()
    assert client.get("/admin/players?tour=WTA", headers=h).json()["total"] == 1
    assert client.get("/admin/players?tour=none", headers=h).json()["total"] == 3
    assert client.get("/admin/players?country=CAN", headers=h).json()["items"][0]["id"] == a["id"]
    assert client.get("/admin/players?missing_photo=true", headers=h).json()["total"] == 3
    f = client.get("/admin/players/facets", headers=h).json()
    assert f["tours"] == {"ATP": 0, "WTA": 1, "none": 3} and f["missing_ru"] == 1
    groups = client.get("/admin/players/duplicates", headers=h).json()
    assert sorted(sorted(p["id"] for p in g) for g in groups) == sorted([sorted([a["id"], b["id"]]), sorted([c["id"], d["id"]])])

    # тур по тегу турнира, где игрок есть в сетке
    t = client.post("/admin/tournaments", json={"name": "Montreal", "tag": "ATP", "draw_size": 8}, headers=h).json()
    m = client.get(f"/admin/tournaments/{t['id']}/draw", headers=h).json()["rounds"][0]["matches"][0]
    client.patch(f"/admin/matches/{m['id']}", json={"player1_id": a["id"]}, headers=h)
    assert client.post("/admin/players/guess-tour", headers=h).json()["updated"] == 1
    assert client.get(f"/admin/players?tour=ATP", headers=h).json()["items"][0]["id"] == a["id"]
    assert client.get("/admin/players?in_season=true", headers=h).json()["total"] == 1


def test_tournament_pickers_and_resize(client, admin_headers):
    t = client.post("/admin/tournaments", json={"name": "Resize", "draw_size": 32}, headers=admin_headers).json()
    got = client.get(f"/admin/tournaments/{t['id']}", headers=admin_headers).json()
    assert got["pickers"] == 0
    d = client.post(f"/admin/tournaments/{t['id']}/draw", json={"draw_size": 64}, headers=admin_headers).json()
    assert d["tournament"]["draw_size"] == 64 and len(d["rounds"][0]["matches"]) == 32
