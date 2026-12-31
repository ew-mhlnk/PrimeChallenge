"""Админка Daily Challenge: матчи дня ведутся руками, таблица больше не нужна."""
from __future__ import annotations

import uuid
from datetime import date, datetime, time, timedelta
from typing import Literal, Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field
from sqlalchemy import extract, func
from sqlalchemy.orm import Session

from database.db import get_db
from database.models import AdminAuditLog, DailyMatch, DailyPick, Player
from services.daily_admin import display_name, find_player, parse_lines, recalc_daily
from utils.admin_auth import require_admin

router = APIRouter()

STATUSES = ("PLANNED", "LIVE", "COMPLETED", "CANCELLED")
FIELDS = ("tournament", "round", "start_time", "status", "player1", "player2", "player1_id", "player2_id",
          "score", "winner", "source", "hidden")


def _j(v):
    return v.isoformat() if isinstance(v, (datetime, date)) else v


def _snap(m: DailyMatch) -> dict:
    return {f: _j(getattr(m, f)) for f in FIELDS}


def _audit(db: Session, admin_id: int, action: str, mid: str, before=None, after=None) -> None:
    db.add(AdminAuditLog(admin_user_id=admin_id, action=action, entity="daily_match", entity_id=mid,
                         before=before, after=after))


def _out(m: DailyMatch, picks: int = 0) -> dict:
    return {"id": m.id, "tournament": m.tournament, "round": m.round,
            "start_time": m.start_time.isoformat(timespec="minutes") if m.start_time else None,
            "status": m.status, "player1": m.player1, "player2": m.player2,
            "player1_id": m.player1_id, "player2_id": m.player2_id,
            "score": m.score, "winner": m.winner, "source": m.source, "picks": picks}


def _picks_count(db: Session, ids: list[str]) -> dict[str, int]:
    if not ids:
        return {}
    rows = (db.query(DailyPick.match_id, func.count(DailyPick.id))
            .filter(DailyPick.match_id.in_(ids)).group_by(DailyPick.match_id).all())
    return dict(rows)


def _get(db: Session, mid: str) -> DailyMatch:
    m = db.get(DailyMatch, mid)
    if m is None or m.hidden:
        raise HTTPException(404, "Матч не найден")
    return m


def _set_player(db: Session, m: DailyMatch, side: int, pid: Optional[int], name: Optional[str]) -> None:
    if pid is not None:
        p = db.get(Player, pid)
        if p is None:
            raise HTTPException(400, f"Игрок {pid} не найден")
        setattr(m, f"player{side}_id", p.id)
        setattr(m, f"player{side}", display_name(p))
    elif name is not None:
        n = name.strip()
        p = find_player(db, n) if n else None
        setattr(m, f"player{side}_id", p.id if p else None)
        setattr(m, f"player{side}", n)


def _normalize(m: DailyMatch) -> None:
    """Те же правила, что были в таблице: есть победитель -> матч завершён; LIVE -> победителя ещё нет."""
    if m.status == "LIVE":
        m.winner = None
    elif m.winner in (1, 2):
        m.status = "COMPLETED"
    elif m.status == "COMPLETED":
        pass  # завершён без победителя: покажем предупреждение в админке


# ---------- список и фильтры ----------

@router.get("/matches")
def list_matches(day: Optional[date] = None, tournament: Optional[str] = None, year: Optional[int] = None,
                 status: Optional[str] = None, q: Optional[str] = None, limit: int = Query(500, le=2000),
                 _: int = Depends(require_admin), db: Session = Depends(get_db)):
    query = db.query(DailyMatch).filter(DailyMatch.hidden.is_(False))
    if day:
        start = datetime.combine(day, time.min)
        query = query.filter(DailyMatch.start_time >= start, DailyMatch.start_time < start + timedelta(days=1))
    if tournament:
        query = query.filter(DailyMatch.tournament == tournament)
    if year:
        query = query.filter(extract("year", DailyMatch.start_time) == year)
    if status:
        query = query.filter(DailyMatch.status == status)
    if q:
        like = f"%{q.strip()}%"
        query = query.filter((DailyMatch.player1.ilike(like)) | (DailyMatch.player2.ilike(like)))
    rows = query.order_by(DailyMatch.start_time.asc().nullslast(), DailyMatch.id).limit(limit).all()
    counts = _picks_count(db, [m.id for m in rows])
    return [_out(m, counts.get(m.id, 0)) for m in rows]


@router.get("/summary")
def summary(_: int = Depends(require_admin), db: Session = Depends(get_db)):
    """Для фильтров: турниры с годом и числом матчей, годы, и дни с матчами."""
    visible = DailyMatch.hidden.is_(False)
    y = extract("year", DailyMatch.start_time)
    t_rows = (db.query(DailyMatch.tournament, y, func.count(), func.min(DailyMatch.start_time), func.max(DailyMatch.start_time))
              .filter(visible).group_by(DailyMatch.tournament, y).all())
    tournaments = sorted(
        [{"name": n or "", "year": int(yr) if yr else None, "count": c,
          "first": _j(a), "last": _j(b)} for n, yr, c, a, b in t_rows],
        key=lambda t: (-(t["year"] or 0), t["first"] or "", t["name"]))
    d = func.date(DailyMatch.start_time)
    days = [{"day": _j(dd), "count": c, "open": o}
            for dd, c, o in db.query(d, func.count(), func.count().filter(DailyMatch.status != "COMPLETED"))
            .filter(visible, DailyMatch.start_time.isnot(None)).group_by(d).order_by(d).all()]
    years = sorted({t["year"] for t in tournaments if t["year"]}, reverse=True)
    return {"tournaments": tournaments, "years": years, "days": days}


# ---------- создание ----------

class MatchIn(BaseModel):
    tournament: str = Field(min_length=1)
    round: Optional[str] = None
    start_time: Optional[datetime] = None  # время по Москве, без часового пояса, как было в таблице
    player1_id: Optional[int] = None
    player2_id: Optional[int] = None
    player1: Optional[str] = None
    player2: Optional[str] = None


def _new_id() -> str:
    return "adm-" + uuid.uuid4().hex[:10]


@router.post("/matches", status_code=201)
def create_match(body: MatchIn, admin_id: int = Depends(require_admin), db: Session = Depends(get_db)):
    m = DailyMatch(id=_new_id(), tournament=body.tournament.strip(), round=(body.round or "").strip() or None,
                   start_time=body.start_time.replace(tzinfo=None) if body.start_time else None,
                   status="PLANNED", source="admin", hidden=False)
    _set_player(db, m, 1, body.player1_id, body.player1 or "")
    _set_player(db, m, 2, body.player2_id, body.player2 or "")
    if not m.player1 or not m.player2:
        raise HTTPException(400, "Нужны оба игрока")
    db.add(m)
    db.flush()
    _audit(db, admin_id, "create", m.id, after=_snap(m))
    db.commit()
    return _out(m)


class BulkIn(BaseModel):
    tournament: str = Field(min_length=1)
    round: Optional[str] = None
    day: date
    text: str
    dry_run: bool = False


@router.post("/matches/bulk")
def bulk_create(body: BulkIn, admin_id: int = Depends(require_admin), db: Session = Depends(get_db)):
    """Список строк вида '12:30 Синнер - Алькарас'. dry_run=true только показывает, что получится."""
    parsed = parse_lines(body.text)
    preview, errors = [], []
    for item in parsed:
        if "error" in item:
            errors.append({"line": item["line"], "text": item["error"]})
            continue
        p1, p2 = find_player(db, item["p1"]), find_player(db, item["p2"])
        hh, mm = item["time"] or (0, 0)
        if not (0 <= hh < 24 and 0 <= mm < 60):
            errors.append({"line": item["line"], "text": f"{hh}:{mm:02d}"})
            continue
        preview.append({"line": item["line"], "start_time": datetime.combine(body.day, time(hh, mm)),
                        "player1": display_name(p1) if p1 else item["p1"], "player1_id": p1.id if p1 else None,
                        "player2": display_name(p2) if p2 else item["p2"], "player2_id": p2.id if p2 else None})
    if body.dry_run or errors:
        return {"created": [], "preview": [{**p, "start_time": _j(p["start_time"])} for p in preview], "errors": errors}
    created = []
    for p in preview:
        m = DailyMatch(id=_new_id(), tournament=body.tournament.strip(), round=(body.round or "").strip() or None,
                       start_time=p["start_time"], status="PLANNED", source="admin", hidden=False,
                       player1=p["player1"], player1_id=p["player1_id"], player2=p["player2"], player2_id=p["player2_id"])
        db.add(m)
        db.flush()
        _audit(db, admin_id, "create", m.id, after=_snap(m))
        created.append(_out(m))
    db.commit()
    return {"created": created, "preview": [], "errors": []}


# ---------- правка ----------

class MatchPatch(BaseModel):
    tournament: Optional[str] = None
    round: Optional[str] = None
    start_time: Optional[datetime] = None
    player1_id: Optional[int] = None
    player2_id: Optional[int] = None
    player1: Optional[str] = None
    player2: Optional[str] = None
    status: Optional[Literal["PLANNED", "LIVE", "COMPLETED", "CANCELLED"]] = None
    score: Optional[str] = None
    winner: Optional[int] = Field(default=None, ge=0, le=2)  # 0 = снять победителя


@router.patch("/matches/{mid}")
def patch_match(mid: str, body: MatchPatch, admin_id: int = Depends(require_admin), db: Session = Depends(get_db)):
    m = _get(db, mid)
    before = _snap(m)
    data = body.model_dump(exclude_unset=True)
    if "tournament" in data and data["tournament"]:
        m.tournament = data["tournament"].strip()
    if "round" in data:
        m.round = (data["round"] or "").strip() or None
    if "start_time" in data:
        m.start_time = data["start_time"].replace(tzinfo=None) if data["start_time"] else None
    for side in (1, 2):
        if f"player{side}_id" in data or f"player{side}" in data:
            _set_player(db, m, side, data.get(f"player{side}_id"), data.get(f"player{side}"))
    if "score" in data:
        m.score = (data["score"] or "").strip() or None
    if "status" in data and data["status"]:
        m.status = data["status"]
        if data["status"] in ("PLANNED", "CANCELLED") and "winner" not in data:
            m.winner = None
    if "winner" in data:
        m.winner = data["winner"] or None
        if m.winner is None and m.status == "COMPLETED" and "status" not in data:
            m.status = "PLANNED"
    _normalize(m)
    m.source = "admin"  # с этого момента таблица матч не перезаписывает
    _audit(db, admin_id, "update", m.id, before, _snap(m))
    db.flush()
    recalc_daily(db)
    db.commit()
    return _out(m, _picks_count(db, [m.id]).get(m.id, 0))


@router.delete("/matches/{mid}")
def delete_match(mid: str, admin_id: int = Depends(require_admin), db: Session = Depends(get_db)):
    """Матч прячется (и не вернётся из таблицы), прогнозы на него удаляются."""
    m = _get(db, mid)
    before = _snap(m)
    removed = db.query(DailyPick).filter(DailyPick.match_id == mid).delete(synchronize_session=False)
    m.hidden = True
    m.source = "admin"
    _audit(db, admin_id, "delete", m.id, before, {"hidden": True, "picks_removed": removed})
    db.flush()
    recalc_daily(db)
    db.commit()
    return {"ok": True, "picks_removed": removed}


@router.post("/matches/{mid}/release")
def release_match(mid: str, admin_id: int = Depends(require_admin), db: Session = Depends(get_db)):
    """Вернуть матч парсеру: дальше счёт и статус снова обновляются из API (как /unblock в боте).
    Скрытый матч тоже возвращается в игру."""
    m = db.get(DailyMatch, mid)
    if m is None:
        raise HTTPException(404, "Матч не найден")
    if mid.startswith("adm-"):
        raise HTTPException(400, "Матч создан в админке, у парсера его нет")
    before = _snap(m)
    m.source, m.hidden = "api", False
    _audit(db, admin_id, "update", m.id, before, _snap(m))
    db.flush()
    recalc_daily(db)
    db.commit()
    return _out(m, _picks_count(db, [m.id]).get(m.id, 0))


class FetchIn(BaseModel):
    day: Optional[date] = None  # пусто: как по расписанию, позавчера..завтра и live


@router.post("/fetch")
def fetch_from_api(body: FetchIn, admin_id: int = Depends(require_admin), db: Session = Depends(get_db)):
    """Подтянуть матчи из API-tennis прямо сейчас, не дожидаясь расписания."""
    from config import TENNIS_API_KEY
    from services.daily_feed import apply_feed, feed_dates, fetch_feed
    if not TENNIS_API_KEY:
        raise HTTPException(400, "Не задан TENNIS_API_KEY в переменных окружения backend")
    dates = [body.day.isoformat()] if body.day else feed_dates()
    raw_counts: dict[str, int] = {}
    errors: list[str] = []
    items, with_data = fetch_feed(dates, live=body.day is None, stats=raw_counts, errors=errors)
    if errors and not items:
        raise HTTPException(502, errors[0])
    result = apply_feed(db, items, with_data) if items else {"created": 0, "updated": 0, "skipped_manual": 0,
                                                             "removed": 0, "hidden": 0, "unwanted_with_picks": [],
                                                             "new_players": []}
    db.add(AdminAuditLog(admin_user_id=admin_id, action="import", entity="daily_match", entity_id=None,
                         after={"dates": dates, **result}))
    db.commit()
    return {"dates": dates, "api_total": sum(raw_counts.values()), "matches": len(items), **result}
