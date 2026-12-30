"""Вкладка «Расписание» в админке и сверка сетки: что показать и что сделать по кнопке."""
from __future__ import annotations

from datetime import date, datetime, timedelta, timezone

from fastapi import HTTPException
from sqlalchemy import or_
from sqlalchemy.orm import Session

from database.models import ScheduleMatch, Tournament
from services import bracket_v2, site_schedule

FIELDS = ("id", "tournament_id", "day", "court", "court_order", "position", "round", "player1", "player2", "kind",
          "side1", "side2", "stage", "not_before", "expected_at", "starts_at", "time_text", "status")
CHANGE_VISIBLE = timedelta(hours=48)


def _iso(v):
    return v.isoformat() if isinstance(v, (date, datetime)) else v


def links_changed(db: Session, t: Tournament, data: dict) -> None:
    """Ссылку поменяли: старое расписание и старая сверка к новой странице не относятся."""
    for f in ("draw_url", "schedule_url"):
        if f in data:
            data[f] = (data[f] or "").strip() or None
            if data[f] and not data[f].lower().startswith(("http://", "https://")):
                raise HTTPException(400, "Ссылка должна начинаться с https://")
    if "schedule_url" in data and data["schedule_url"] != t.schedule_url:
        db.query(ScheduleMatch).filter_by(tournament_id=t.id).delete()
        t.schedule_checked_at = t.schedule_full_at = t.schedule_error = t.schedule_etag = None
    if "draw_url" in data and data["draw_url"] != t.draw_url:
        t.draw_checked_at = t.draw_error = t.draw_diff = None


def check_out(t: Tournament) -> dict:
    diff = t.draw_diff
    if diff and t.draw_size:
        diff = [d | {"round": bracket_v2.round_label(t.draw_size, d["round_no"])} for d in diff]
    return {"id": t.id, "name": t.name, "schedule_url": t.schedule_url, "draw_url": t.draw_url,
            "schedule_auto": bool(site_schedule.schedule_source(t.schedule_url)),
            "draw_auto": bool(site_schedule.draw_source(t.draw_url)),
            "schedule_checked_at": _iso(t.schedule_checked_at), "schedule_error": t.schedule_error,
            "draw_checked_at": _iso(t.draw_checked_at), "draw_error": t.draw_error, "draw_diff": diff}


def check_now(db: Session, t: Tournament) -> dict:
    out = check_out(t)
    if not out["schedule_auto"] and not out["draw_auto"]:
        raise HTTPException(400, "Сервер умеет читать PDF с protennislive.com и wtafiles.wtatennis.com, страницы unitedcup.com и wtatennis.com")
    if out["schedule_auto"]:
        site_schedule.check_schedule(db, t, force=True)
    if out["draw_auto"]:
        site_schedule.check_draw(db, t)
    db.flush()
    return check_out(t)


def schedule_list(db: Session) -> dict:
    today = datetime.now(timezone.utc).date()
    tournaments = (db.query(Tournament)
                   .filter(Tournament.schedule_url.isnot(None),
                           or_(Tournament.end_date.is_(None), Tournament.end_date >= today - timedelta(days=7)))
                   .order_by(Tournament.start_date, Tournament.id).all())
    ids = [t.id for t in tournaments]
    rows = (db.query(ScheduleMatch).filter(ScheduleMatch.tournament_id.in_(ids))
            .order_by(ScheduleMatch.day, ScheduleMatch.tournament_id, ScheduleMatch.court_order,
                      ScheduleMatch.court, ScheduleMatch.position).all()) if ids else []
    fresh = datetime.now(timezone.utc) - CHANGE_VISIBLE
    matches = [{**{f: _iso(getattr(m, f)) for f in FIELDS},
                "changes": m.changes if m.changed_at and m.changed_at >= fresh else None} for m in rows]
    return {"tournaments": [check_out(t) for t in tournaments], "matches": matches}
