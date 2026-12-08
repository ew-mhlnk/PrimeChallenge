import base64
from datetime import date

from database.db import SessionLocal
from database.models import TrueDraw
from services.tournament_meta import format_dates, month_label, tournament_year


def test_format_dates():
    assert format_dates(date(2027, 1, 12), date(2027, 1, 26)) == "12–26 января"
    assert format_dates(date(2026, 12, 29), date(2027, 1, 5)) == "29 декабря – 5 января"
    assert format_dates(date(2027, 3, 4), None) == "4 марта"
    assert month_label(date(2027, 1, 12)) == "Январь"
    assert tournament_year(None, "12.01.2025 10:00", None) == 2025


def test_create_with_dates_sets_month_and_year(client, admin_headers):
    t = client.post("/admin/tournaments", json={"name": "AO", "start_date": "2027-01-12",
                                                "end_date": "2027-01-26", "description": "Шлем"},
                    headers=admin_headers).json()
    assert t["dates"] == "12–26 января" and t["month"] == "Январь" and t["year"] == 2027
    t = client.patch(f"/admin/tournaments/{t['id']}", json={"start_date": "2027-02-02", "end_date": "2027-02-08"},
                     headers=admin_headers).json()
    assert t["dates"] == "2–8 февраля" and t["month"] == "Февраль"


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
