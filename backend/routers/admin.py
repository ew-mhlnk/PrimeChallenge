"""API админки: турниры, сетка v2, игроки, журнал. Всё можно вести руками, без Google Sheet."""
from __future__ import annotations

import base64
from datetime import date, datetime, timezone
from typing import Any, List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field
from sqlalchemy import func, or_, text
from sqlalchemy.orm import Session

from database.db import get_db
from database.models import (
    AdminAuditLog,
    FinalsDraw,
    BracketMatch,
    BracketPick,
    Player,
    ScheduleTerm,
    Image,
    Tournament,
    TournamentStatus,
    TrueDraw,
    User,
)
from services import admin_picks, admin_schedule, bracket_v2, bracket_v2_public, draw_check, draw_feed, draw_post, qualifiers, schedule_notify, schedule_post, schedule_sheet
from services.tournament_meta import format_dates, month_label, tournament_year
from utils import cache
from utils.admin_auth import is_admin, issue_token, require_admin, verify_login_widget
from services.team_event import TEAM_TOUR, ensure_teams

def _drop_public_cache(db: Session = Depends(get_db)) -> None:
    """Любая сохранённая правка в админке сбрасывает кэш публичных списков и лидербордов."""
    cache.mark(db, "lb", "tournaments")


router = APIRouter(dependencies=[Depends(_drop_public_cache)])


# ---------- helpers ----------

def _audit(db: Session, admin_id: int, action: str, entity: str, entity_id: Any,
           before: Optional[dict] = None, after: Optional[dict] = None) -> None:
    db.add(AdminAuditLog(admin_user_id=admin_id, action=action, entity=entity,
                         entity_id=str(entity_id) if entity_id is not None else None,
                         before=before, after=after))


def _jsonable(v):
    if isinstance(v, (datetime, date)):
        return v.isoformat()
    if isinstance(v, TournamentStatus):
        return v.value
    return v


def _snapshot(obj, fields) -> dict:
    return {f: _jsonable(getattr(obj, f)) for f in fields}


PLAYER_FIELDS = ("external_key", "name_en", "name_ru", "country", "photo_url", "tour")
TOURNAMENT_FIELDS = ("name", "dates", "status", "type", "tag", "surface", "description", "name_en", "description_en", "month",
                     "image_url", "start", "close", "picks_close_at", "external_key", "defending_champion",
                     "start_date", "end_date", "draw_url", "schedule_url")
MATCH_FIELDS = ("player1_id", "player2_id", "seed1", "seed2", "winner_id", "score", "status",
                "scheduled_at", "locked")


def _player_out(p: Optional[Player], aliases: Optional[list[str]] = None) -> Optional[dict]:
    if p is None:
        return None
    out = {"id": p.id, "external_key": p.external_key, "name_en": p.name_en, "name_ru": p.name_ru,
           "country": p.country, "photo_url": p.photo_url, "tour": p.tour}
    if aliases is not None:
        out["aliases"] = aliases
    return out


def _aliases_map(db: Session, ids: list[int]) -> dict[int, list[str]]:
    from database.models import PlayerAlias
    out: dict[int, list[str]] = {i: [] for i in ids}
    if ids:
        for pid, alias in (db.query(PlayerAlias.player_id, PlayerAlias.alias)
                           .filter(PlayerAlias.player_id.in_(ids)).order_by(PlayerAlias.alias)):
            out[pid].append(alias)
    return out


def _sync_daily_names(db: Session, p: Player) -> None:
    """Имя в матчах Daily хранится текстом: после правки игрока обновляем его там, где он записан по ID."""
    from database.models import DailyMatch
    from services.daily_admin import display_name
    name = display_name(p)
    db.query(DailyMatch).filter(DailyMatch.player1_id == p.id).update({DailyMatch.player1: name},
                                                                      synchronize_session=False)
    db.query(DailyMatch).filter(DailyMatch.player2_id == p.id).update({DailyMatch.player2: name},
                                                                      synchronize_session=False)


# Весь архив из Google-таблицы — это сезон 2026; у части турниров год в датах не записан.
from services.admin_stats import ARCHIVE_SEASON, build_stats  # noqa: E402
from services.prediction_stats import build_prediction_stats  # noqa: E402


def _tournament_out(t: Tournament) -> dict:
    out = {"id": t.id, **_snapshot(t, TOURNAMENT_FIELDS)}
    out.update({"bracket_mode": t.bracket_mode, "picks_close_auto": bool(t.picks_close_auto), "draw_size": t.draw_size, "draw_locked": bool(t.draw_locked),
                "year": tournament_year(t.start_date, t.start, t.dates)
                        or (ARCHIVE_SEASON if t.bracket_mode == "legacy" else None)})
    return out


def _apply_dates(t: Tournament) -> None:
    """dates и month для мини-аппа считаются из start_date/end_date."""
    if t.start_date:
        t.dates = format_dates(t.start_date, t.end_date)
        t.month = month_label(t.start_date)


def _get_tournament(db: Session, tid: int) -> Tournament:
    t = db.get(Tournament, tid)
    if t is None:
        raise HTTPException(404, "Tournament not found")
    return t


def _get_player(db: Session, pid: Optional[int]) -> Optional[Player]:
    p = db.get(Player, pid) if pid is not None else None
    if pid is not None and p is None:
        raise HTTPException(400, f"Player {pid} not found")
    return p


# ---------- auth ----------

class TelegramLogin(BaseModel):
    id: int
    first_name: Optional[str] = None
    last_name: Optional[str] = None
    username: Optional[str] = None
    photo_url: Optional[str] = None
    auth_date: int
    hash: str


_bot_username_cache: dict = {}


@router.get("/auth/config")
def admin_auth_config():
    """Имя бота для Telegram Login Widget (берём у Telegram по токену, кэшируем)."""
    if "username" not in _bot_username_cache:
        import os
        import requests
        try:
            r = requests.get(f"https://api.telegram.org/bot{os.getenv('TELEGRAM_BOT_TOKEN')}/getMe", timeout=10)
            _bot_username_cache["username"] = r.json()["result"]["username"]
        except Exception:
            raise HTTPException(503, "Telegram is unavailable")
    return {"bot_username": _bot_username_cache["username"]}


@router.post("/auth/telegram")
def admin_login(payload: TelegramLogin, db: Session = Depends(get_db)):
    data = verify_login_widget(payload.model_dump())
    if data is None:
        raise HTTPException(403, "Invalid Telegram login")
    if not is_admin(db, payload.id):
        import logging
        logging.getLogger(__name__).warning("Admin login denied for Telegram id %s", payload.id)
        raise HTTPException(403, "Admins only")
    return {"token": issue_token(payload.id), "user_id": payload.id}


@router.get("/me")
def admin_me(admin_id: int = Depends(require_admin), db: Session = Depends(get_db)):
    user = db.get(User, admin_id)
    return {"user_id": admin_id, "first_name": user.first_name if user else None,
            "username": user.username if user else None}


# ---------- players ----------

class PlayerIn(BaseModel):
    name_en: str = Field(min_length=1)
    name_ru: Optional[str] = None
    country: Optional[str] = None
    photo_url: Optional[str] = None
    external_key: Optional[str] = None
    tour: Optional[str] = Field(default=None, pattern="^(ATP|WTA)$")
    aliases: list[str] = []


class PlayerPatch(BaseModel):
    name_en: Optional[str] = None
    name_ru: Optional[str] = None
    country: Optional[str] = None
    photo_url: Optional[str] = None
    external_key: Optional[str] = None
    tour: Optional[str] = Field(default=None, pattern="^(ATP|WTA)$")
    # другие написания имени ('J. Sinner'); список целиком заменяет старый
    aliases: Optional[list[str]] = None


def _season_player_ids(db: Session):
    """ID игроков, которые есть в сетках турниров из админки или в матчах Daily."""
    from database.models import DailyMatch
    ids = set()
    for col in (BracketMatch.player1_id, BracketMatch.player2_id):
        ids |= {r[0] for r in db.query(col).filter(col.isnot(None)).distinct()}
    for col in (DailyMatch.player1_id, DailyMatch.player2_id):
        ids |= {r[0] for r in db.query(col).filter(col.isnot(None), DailyMatch.hidden.is_(False)).distinct()}
    return ids


@router.get("/players")
def list_players(q: Optional[str] = None, missing_ru: bool = False, missing_photo: bool = False,
                 tour: Optional[str] = Query(None, pattern="^(ATP|WTA|TEAM|none)$"), country: Optional[str] = None,
                 in_season: bool = False, sort: str = Query("name", pattern="^(name|name_ru|newest)$"),
                 limit: int = Query(50, le=500), offset: int = 0,
                 _: int = Depends(require_admin), db: Session = Depends(get_db)):
    if tour == TEAM_TOUR:
        ensure_teams(db)
    query = db.query(Player)
    if tour != TEAM_TOUR:  # страны United Cup лежат в том же справочнике, но игроками не считаются
        query = query.filter(Player.tour.is_distinct_from(TEAM_TOUR), qualifiers.listed())
    if q:
        like = f"%{q.strip()}%"
        from database.models import PlayerAlias
        by_alias = db.query(PlayerAlias.player_id).filter(PlayerAlias.alias.ilike(like))
        query = query.filter(or_(Player.name_en.ilike(like), Player.name_ru.ilike(like), Player.id.in_(by_alias)))
    if missing_ru:
        query = query.filter(or_(Player.name_ru.is_(None), Player.name_ru == ""))
    if missing_photo:
        query = query.filter(or_(Player.photo_url.is_(None), Player.photo_url == ""))
    if tour == "none":
        query = query.filter(Player.tour.is_(None))
    elif tour:
        query = query.filter(Player.tour == tour)
    if country:
        query = query.filter(Player.country == country)
    if in_season:
        query = query.filter(Player.id.in_(_season_player_ids(db) or {-1}))
    order = {"name": Player.name_en, "name_ru": Player.name_ru.asc().nullslast(), "newest": Player.id.desc()}[sort]
    total = query.count()
    items = query.order_by(order).offset(offset).limit(limit).all()
    aliases = _aliases_map(db, [p.id for p in items])
    return {"total": total, "items": [_player_out(p, aliases[p.id]) for p in items]}


@router.get("/players/facets")
def player_facets(_: int = Depends(require_admin), db: Session = Depends(get_db)):
    """Цифры для фильтров: сколько игроков по турам и странам, сколько без перевода и без фото."""
    people = db.query(Player).filter(Player.tour.is_distinct_from(TEAM_TOUR), qualifiers.listed())
    countries = (db.query(Player.country, func.count()).filter(Player.tour.is_distinct_from(TEAM_TOUR), Player.country.isnot(None), Player.country != "")
                 .group_by(Player.country).order_by(func.count().desc()).all())
    tours = dict(db.query(Player.tour, func.count()).group_by(Player.tour).all())
    return {
        "total": people.count(),
        "tours": {"ATP": tours.get("ATP", 0), "WTA": tours.get("WTA", 0), "none": tours.get(None, 0)},
        "countries": [{"country": c, "count": n} for c, n in countries],
        "missing_ru": people.filter(or_(Player.name_ru.is_(None), Player.name_ru == "")).count(),
        "missing_photo": people.filter(or_(Player.photo_url.is_(None), Player.photo_url == "")).count(),
        "in_season": len(_season_player_ids(db)),
    }


@router.get("/players/duplicates")
def player_duplicates(_: int = Depends(require_admin), db: Session = Depends(get_db)):
    """Похожие записи: одинаковое имя без учёта регистра, диакритики и дефисов, либо одинаковое русское имя."""
    from services.players_import import duplicate_groups
    return [[_player_out(p) for p in g] for g in duplicate_groups(db.query(Player).filter(qualifiers.listed()).all())]


@router.post("/players/guess-tour")
def guess_tour(admin_id: int = Depends(require_admin), db: Session = Depends(get_db)):
    """Проставить ATP/WTA тем, у кого тур не указан, по тегам турниров, где игрок встречался."""
    from services.players_import import guess_tours
    changed = guess_tours(db)
    if changed:
        _audit(db, admin_id, "import", "player", None, after={"tour_guessed": changed})
    db.commit()
    return {"updated": changed}


@router.post("/players", status_code=201)
def create_player(body: PlayerIn, admin_id: int = Depends(require_admin), db: Session = Depends(get_db)):
    if body.external_key and db.query(Player).filter_by(external_key=body.external_key).first():
        raise HTTPException(409, "Player with this external_key already exists")
    data = body.model_dump()
    aliases = data.pop("aliases")
    p = Player(**{k: (v.strip() or None) if isinstance(v, str) else v for k, v in data.items()})
    db.add(p)
    db.flush()
    from services.players_import import add_alias
    for al in aliases:
        add_alias(db, p, al)
    _audit(db, admin_id, "create", "player", p.id, after=_snapshot(p, PLAYER_FIELDS))
    db.commit()
    return _player_out(p)


@router.patch("/players/{pid}")
def update_player(pid: int, body: PlayerPatch, admin_id: int = Depends(require_admin),
                  db: Session = Depends(get_db)):
    p = db.get(Player, pid)
    if p is None:
        raise HTTPException(404, "Player not found")
    from database.models import PlayerAlias
    from services.players_import import add_alias, aliases_of
    before = _snapshot(p, PLAYER_FIELDS) | {"aliases": aliases_of(db, pid)}
    data = body.model_dump(exclude_unset=True)
    new_aliases = data.pop("aliases", None)
    for k, v in data.items():
        setattr(p, k, (v.strip() or None) if isinstance(v, str) else v)
    db.flush()
    if new_aliases is not None:
        db.query(PlayerAlias).filter(PlayerAlias.player_id == pid).delete(synchronize_session=False)
        taken = []
        for a in new_aliases:
            if not add_alias(db, p, a) and db.query(PlayerAlias).filter(
                    PlayerAlias.alias == " ".join(a.strip().lower().split()), PlayerAlias.player_id != pid).first():
                taken.append(a)
        if taken:
            db.rollback()
            raise HTTPException(409, f"Уже записано за другим игроком: {', '.join(taken)}")
    if "name_ru" in data or "name_en" in data:
        _sync_daily_names(db, p)
    after = _snapshot(p, PLAYER_FIELDS) | {"aliases": aliases_of(db, pid)}
    _audit(db, admin_id, "update", "player", pid, before, after)
    db.commit()
    return _player_out(p, after["aliases"])


@router.post("/players/import-dictionary")
def import_players_from_sheet(admin_id: int = Depends(require_admin), db: Session = Depends(get_db)):
    """Подтянуть игроков (EN/RU/флаг) из листа DICTIONARY Google-таблицы."""
    from services.players_import import import_players, load_dictionary_rows, parse_dictionary_rows
    try:
        rows = load_dictionary_rows()
    except Exception as e:
        raise HTTPException(502, f"Не удалось прочитать таблицу: {e}")
    result = import_players(db, parse_dictionary_rows(rows))
    _audit(db, admin_id, "import", "player", None, after=result)
    db.commit()
    return result


@router.get("/players/sheet-check")
def players_sheet_check(_: int = Depends(require_admin), db: Session = Depends(get_db)):
    """Чем справочник отличается от листа Players. Ничего не меняет."""
    from services import players_check
    return players_check.check(db)


class SheetNameIn(BaseModel):
    id: int
    name_ru: str
    country: Optional[str] = None


class SheetNamesIn(BaseModel):
    items: list[SheetNameIn] = Field(min_length=1, max_length=3000)


@router.post("/players/sheet-check")
def players_sheet_apply(body: SheetNamesIn, admin_id: int = Depends(require_admin), db: Session = Depends(get_db)):
    """Записать имена с листа. Берём только то, что лист предлагает и сейчас: он мог измениться, пока админ смотрел."""
    from services import players_check
    now = players_check.check(db)
    offered = {(i["id"], o["name_ru"], o["country"]) for i in now["fix"] + now["doubt"] for o in i["options"]}
    updated = 0
    for item in {i.id: i for i in body.items}.values():
        if (item.id, item.name_ru, item.country) not in offered:
            continue
        p = db.get(Player, item.id)
        before = _snapshot(p, PLAYER_FIELDS)
        players_check.apply(db, p, item.name_ru, item.country)
        _sync_daily_names(db, p)
        _audit(db, admin_id, "update", "player", p.id, before, _snapshot(p, PLAYER_FIELDS))
        updated += 1
    db.commit()
    return {"updated": updated, "skipped": len(body.items) - updated}


@router.get("/players/from-schedule")
def players_from_schedule(_: int = Depends(require_admin), db: Session = Depends(get_db)):
    """Кто есть в расписании, но не в справочнике (или заведён без русского имени)."""
    from services import players_new
    return [i | {"player": _player_out(i["player"]), "similar": [_player_out(p) for p in i["similar"]]}
            for i in players_new.candidates(db)]


class NewPlayerIn(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    ru: str = Field(min_length=1, max_length=120)
    tour: Optional[str] = Field(default=None, pattern="^(ATP|WTA)$")


@router.post("/players/from-schedule")
def add_player_from_schedule(body: NewPlayerIn, admin_id: int = Depends(require_admin), db: Session = Depends(get_db)):
    from services import players_new
    p, new = players_new.add(db, body.name, body.ru, body.tour)
    _sync_daily_names(db, p)
    _audit(db, admin_id, "create" if new else "update", "player", p.id, after=_snapshot(p, PLAYER_FIELDS))
    db.commit()
    return _player_out(p)


class SamePlayerIn(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    player_id: int


@router.post("/players/from-schedule/link")
def link_player_from_schedule(body: SamePlayerIn, admin_id: int = Depends(require_admin), db: Session = Depends(get_db)):
    """Игрок уже есть под другим написанием: запоминаем и это."""
    from services import players_new
    p = players_new.link(db, body.name, body.player_id)
    _audit(db, admin_id, "update", "player", p.id, after={"alias": body.name})
    db.commit()
    return _player_out(p)


@router.post("/players/{source_id}/merge-into/{target_id}")
def merge_players(source_id: int, target_id: int, admin_id: int = Depends(require_admin),
                  db: Session = Depends(get_db)):
    """Дубль: один человек под двумя записями. Всё переводим на target, source удаляем."""
    if source_id == target_id:
        raise HTTPException(400, "Same player")
    src, dst = db.get(Player, source_id), db.get(Player, target_id)
    if src is None or dst is None:
        raise HTTPException(404, "Player not found")
    for col in (BracketMatch.player1_id, BracketMatch.player2_id, BracketMatch.winner_id):
        db.query(BracketMatch).filter(col == source_id).update({col: target_id}, synchronize_session=False)
    db.query(BracketPick).filter(BracketPick.player_id == source_id).update(
        {BracketPick.player_id: target_id}, synchronize_session=False)
    from database.models import DailyMatch
    for col in (DailyMatch.player1_id, DailyMatch.player2_id):
        db.query(DailyMatch).filter(col == source_id).update({col: target_id}, synchronize_session=False)
    from services.player_directory import move_answers
    move_answers(db, source_id, target_id)
    # написания имени дубля теперь ведут на target: парсер больше не заведёт его заново
    from database.models import PlayerAlias
    from services.players_import import add_alias
    src_names = [src.name_en, src.name_ru] + [a for (a,) in db.query(PlayerAlias.alias)
                                               .filter(PlayerAlias.player_id == source_id)]
    db.query(PlayerAlias).filter(PlayerAlias.player_id == source_id).delete(synchronize_session=False)
    db.flush()
    for f in PLAYER_FIELDS:  # заполняем пустые поля target данными source
        if not getattr(dst, f) and getattr(src, f):
            value = getattr(src, f)
            if f == "external_key":
                src.external_key = None
                db.flush()
            setattr(dst, f, value)
    _audit(db, admin_id, "merge", "player", target_id, before=_snapshot(src, PLAYER_FIELDS) | {"id": source_id},
           after=_snapshot(dst, PLAYER_FIELDS))
    db.delete(src)
    db.flush()
    for n in src_names:
        if n:
            add_alias(db, dst, n)
    _sync_daily_names(db, dst)
    db.commit()
    return _player_out(dst)


# ---------- tournaments ----------

class TournamentIn(BaseModel):
    name: str = Field(min_length=1)
    dates: Optional[str] = None
    type: Optional[str] = None
    tag: Optional[str] = None
    surface: Optional[str] = None
    description: Optional[str] = None
    name_en: Optional[str] = None
    description_en: Optional[str] = None
    month: Optional[str] = None
    image_url: Optional[str] = None
    picks_close_at: Optional[datetime] = None
    external_key: Optional[str] = None
    defending_champion: Optional[str] = None
    start_date: Optional[date] = None
    end_date: Optional[date] = None
    draw_url: Optional[str] = None
    schedule_url: Optional[str] = None
    draw_size: Optional[int] = None


class TournamentPatch(BaseModel):
    name: Optional[str] = None
    dates: Optional[str] = None
    status: Optional[TournamentStatus] = None
    type: Optional[str] = None
    tag: Optional[str] = None
    surface: Optional[str] = None
    description: Optional[str] = None
    name_en: Optional[str] = None
    description_en: Optional[str] = None
    month: Optional[str] = None
    image_url: Optional[str] = None
    picks_close_at: Optional[datetime] = None
    external_key: Optional[str] = None
    defending_champion: Optional[str] = None
    start_date: Optional[date] = None
    end_date: Optional[date] = None
    draw_url: Optional[str] = None
    schedule_url: Optional[str] = None


@router.get("/tournaments")
def list_tournaments(mode: Optional[str] = None, _: int = Depends(require_admin), db: Session = Depends(get_db)):
    q = db.query(Tournament)
    if mode:
        q = q.filter(Tournament.bracket_mode == mode)
    return [_tournament_out(t) for t in q.order_by(Tournament.id.desc()).all()]


@router.get("/tournaments/{tid}")
def get_tournament(tid: int, _: int = Depends(require_admin), db: Session = Depends(get_db)):
    out = _tournament_out(_get_tournament(db, tid))
    # Сколько людей уже сделали прогноз: от этого зависит, можно ли пересоздать сетку и как строго спрашивать при удалении
    out["pickers"] = db.execute(text("""
        SELECT count(DISTINCT user_id) FROM (
            SELECT user_id FROM bracket_picks WHERE tournament_id = :t
            UNION ALL SELECT user_id FROM user_picks WHERE tournament_id = :t
            UNION ALL SELECT user_id FROM finals_picks WHERE tournament_id = :t) p"""), {"t": tid}).scalar() or 0
    return out


@router.get("/tournaments/{tid}/picks")
def tournament_picks(tid: int, _: int = Depends(require_admin), db: Session = Depends(get_db)):
    """Кто сделал прогноз на турнир. Админу видно и до закрытия прогнозов, игрокам чужие сетки в это время закрыты."""
    return admin_picks.picks_list(db, _get_tournament(db, tid))


@router.get("/tournaments/{tid}/picks/{user_id}")
def tournament_user_picks(tid: int, user_id: int, _: int = Depends(require_admin), db: Session = Depends(get_db)):
    t = _get_tournament(db, tid)
    user = db.get(User, user_id)
    if user is None:
        raise HTTPException(404, "Участник не найден")
    return admin_picks.user_picks(db, t, user)


@router.post("/tournaments", status_code=201)
def create_tournament(body: TournamentIn, admin_id: int = Depends(require_admin), db: Session = Depends(get_db)):
    data = body.model_dump()
    draw_size = data.pop("draw_size")
    # id задаём сами: старые турниры из таблицы заносились с явными id, sequence мог отстать.
    next_id = (db.query(func.max(Tournament.id)).scalar() or 0) + 1
    t = Tournament(id=next_id, status=TournamentStatus.PLANNED, bracket_mode="v2", **data)
    _apply_dates(t)
    db.add(t)
    db.flush()
    if draw_size:
        try:
            bracket_v2.create_empty_draw(db, t, draw_size)
        except ValueError as e:
            raise HTTPException(400, str(e))
    _audit(db, admin_id, "create", "tournament", t.id, after=_tournament_out(t))
    db.commit()
    return _tournament_out(t)


def _minute(dt: Optional[datetime]) -> Optional[datetime]:
    if dt is None:
        return None
    return (dt if dt.tzinfo else dt.replace(tzinfo=timezone.utc)).astimezone(timezone.utc).replace(second=0, microsecond=0)


@router.patch("/tournaments/{tid}")
def update_tournament(tid: int, body: TournamentPatch, admin_id: int = Depends(require_admin),
                      db: Session = Depends(get_db)):
    t = _get_tournament(db, tid)
    data = body.model_dump(exclude_unset=True)
    legacy = t.bracket_mode == "legacy"
    if legacy:
        # Архив: правим только карточку. Сетка, прогнозы и очки участников не трогаются,
        # поэтому категорию, от которой зависят очки за круг, менять нельзя.
        from utils.score_calculator import get_tournament_weights
        data.pop("picks_close_at", None)  # статус менять можно: на очки он не влияет
        weights_before = get_tournament_weights(t)
        probe = type("T", (), {"type": data.get("type", t.type), "tag": data.get("tag", t.tag)})()
        if get_tournament_weights(probe) != weights_before:
            raise HTTPException(409, "У архивного турнира нельзя менять категорию так, чтобы изменились очки "
                                     "за круг: результаты участников пересчитались бы")
    before = _tournament_out(t)
    if "picks_close_at" in data:
        # Форма шлёт время и тогда, когда его не меняли, с точностью до минуты: это ещё не правка админа
        if _minute(data["picks_close_at"]) == _minute(t.picks_close_at):
            data.pop("picks_close_at")
        else:
            data["picks_close_auto"] = False
    admin_schedule.links_changed(db, t, data)
    for k, v in data.items():
        setattr(t, k, v)
    _apply_dates(t)
    if legacy:
        t.card_locked = True  # таблица больше не перезапишет карточку
    _audit(db, admin_id, "update", "tournament", tid, before, _tournament_out(t))
    db.flush()
    if not legacy:
        bracket_v2_public.recalc_scores(db, t)  # категория турнира влияет на очки за круг
    db.commit()
    return _tournament_out(t)


@router.delete("/tournaments/{tid}")
def delete_tournament(tid: int, admin_id: int = Depends(require_admin), db: Session = Depends(get_db)):
    """Удалить турнир целиком: сетку, прогнозы, очки и таблицу лидеров по нему. Восстановить нельзя,
    в журнале правок остаётся снимок карточки турнира и сколько всего удалено."""
    from sqlalchemy import text as sql
    t = _get_tournament(db, tid)
    before = _tournament_out(t)
    removed = {}
    for table in ("bracket_picks", "bracket_matches", "user_picks", "true_draw", "user_scores", "leaderboard",
                  "finals_picks", "finals_draw"):
        removed[table] = db.execute(sql(f"DELETE FROM {table} WHERE tournament_id = :tid"), {"tid": tid}).rowcount
    db.execute(sql("DELETE FROM tournaments WHERE id = :tid"), {"tid": tid})
    _audit(db, admin_id, "delete", "tournament", tid, before, {"removed": removed})
    db.commit()
    return {"ok": True, "removed": removed}


# ---------- расписание и сверка сетки с сайтом тура ----------

@router.get("/schedule")
def site_schedule_all(_: int = Depends(require_admin), db: Session = Depends(get_db)):
    return admin_schedule.schedule_list(db)


@router.get("/schedule/post")
def schedule_post_text(day: date, tournament_id: Optional[int] = None,
                       _: int = Depends(require_admin), db: Session = Depends(get_db)):
    """Готовый пост дня для Telegram и ВК и список имён, которых нет по-русски."""
    return schedule_post.build_post(db, day, tournament_id)


class ScheduleTermIn(BaseModel):
    en: str = Field(min_length=1, max_length=120)
    ru: str = Field(max_length=120)  # пусто: забыть своё написание


@router.put("/schedule/terms")
def save_schedule_term(body: ScheduleTermIn, admin_id: int = Depends(require_admin), db: Session = Depends(get_db)):
    key, ru = schedule_post.term_key(body.en), " ".join(body.ru.split())
    if not key:
        raise HTTPException(400, "Пустое имя")
    old = db.get(ScheduleTerm, key)
    _audit(db, admin_id, "update", "schedule_term", key, {"ru": old.ru} if old else None, {"ru": ru or None})
    if ru:
        db.merge(ScheduleTerm(key=key, ru=ru))
    elif old:
        db.delete(old)
    db.commit()
    return {"ok": True}


@router.get("/schedule/notify")
def schedule_notify_state(admin_id: int = Depends(require_admin), db: Session = Depends(get_db)):
    user = db.get(User, admin_id)
    return {"on": bool(user and user.notify_schedule)}


class ScheduleNotifyIn(BaseModel):
    on: bool


@router.put("/schedule/notify")
def schedule_notify_set(body: ScheduleNotifyIn, admin_id: int = Depends(require_admin), db: Session = Depends(get_db)):
    """Уведомления о расписании в бот, каждый админ включает себе сам."""
    from services.prediction_share import ShareError
    try:
        on = schedule_notify.set_enabled(db, admin_id, body.on)
    except ShareError as e:
        raise HTTPException(409, f"Бот не смог написать тебе. Открой его в Telegram, нажми «Старт» и попробуй ещё раз. ({e})")
    db.commit()
    return {"on": on}


@router.get("/schedule/sheet")
def schedule_sheet_state(_: int = Depends(require_admin), db: Session = Depends(get_db)):
    return schedule_sheet.state_out(db)


class ScheduleSheetIn(BaseModel):
    url: str = Field(max_length=500)
    tab: str = Field(min_length=1, max_length=100)
    enabled: bool


@router.put("/schedule/sheet")
def schedule_sheet_set(body: ScheduleSheetIn, admin_id: int = Depends(require_admin), db: Session = Depends(get_db)):
    """Куда писать расписание. Включили: первая запись сразу, дальше после каждой проверки сайтов."""
    old = schedule_sheet.state_out(db)
    schedule_sheet.configure(db, body.url, body.tab, body.enabled)
    _audit(db, admin_id, "update", "schedule_sheet", 1, {"tab": old["tab"], "enabled": old["enabled"]},
           {"tab": body.tab, "enabled": body.enabled})
    db.commit()
    schedule_sheet.run(db)
    return schedule_sheet.state_out(db)


@router.post("/schedule/sheet/sync")
def schedule_sheet_sync(_: int = Depends(require_admin), db: Session = Depends(get_db)):
    schedule_sheet.run(db)
    return schedule_sheet.state_out(db)


@router.get("/tournaments/{tid}/site-check")
def site_check_state(tid: int, _: int = Depends(require_admin), db: Session = Depends(get_db)):
    return admin_schedule.check_out(_get_tournament(db, tid))


@router.post("/tournaments/{tid}/site-check")
def site_check_now(tid: int, _: int = Depends(require_admin), db: Session = Depends(get_db)):
    """Проверить сайт сейчас, не дожидаясь очереди."""
    t = _get_tournament(db, tid)
    out = admin_schedule.check_now(db, t)
    db.commit()
    return out


# ---------- сетка из API-Tennis ----------

class DrawFeedLink(BaseModel):
    tournament_key: Optional[str] = Field(default=None, pattern=r"^\d+$")  # null = отвязать
    label: Optional[str] = None


class DrawFeedAuto(BaseModel):
    on: bool


@router.get("/draw-feed/tournaments")
def draw_feed_tournaments(_: int = Depends(require_admin)):
    """Одиночные турниры ATP и WTA из API-Tennis: из них админ выбирает, чью сетку загружать."""
    return draw_feed.api_tournaments()


@router.get("/tournaments/{tid}/draw-feed")
def draw_feed_state(tid: int, _: int = Depends(require_admin), db: Session = Depends(get_db)):
    return draw_feed.state_out(db, _get_tournament(db, tid))


@router.put("/tournaments/{tid}/draw-feed")
def draw_feed_link(tid: int, body: DrawFeedLink, admin_id: int = Depends(require_admin), db: Session = Depends(get_db)):
    """Выбрать запасной турнир в API-Tennis и сразу загрузить сетку. Дальше её обновляет воркер."""
    t = _get_tournament(db, tid)
    before = {"external_key": t.external_key}
    draw_feed.link(t, body.tournament_key, body.label)
    _audit(db, admin_id, "update", "tournament", tid, before, {"external_key": t.external_key})
    db.commit()
    if body.tournament_key:
        draw_feed.refresh(db, t, force=True)
    return draw_feed.state_out(db, t)


@router.post("/tournaments/{tid}/draw-feed")
def draw_feed_now(tid: int, _: int = Depends(require_admin), db: Session = Depends(get_db)):
    t = _get_tournament(db, tid)
    draw_feed.ensure_source(t)
    draw_feed.refresh(db, t, force=True)
    return draw_feed.state_out(db, t)


@router.put("/tournaments/{tid}/draw-feed/auto")
def draw_feed_auto(tid: int, body: DrawFeedAuto, admin_id: int = Depends(require_admin), db: Session = Depends(get_db)):
    """Выключить: воркер больше не трогает ни игроков, ни результаты этой сетки."""
    t = _get_tournament(db, tid)
    before = {"draw_feed_off": bool((t.draw_feed or {}).get("off"))}
    draw_feed.switch(t, body.on)
    _audit(db, admin_id, "update", "tournament", tid, before, {"draw_feed_off": not body.on})
    db.commit()
    return draw_feed.state_out(db, t)


class DrawFeedApply(BaseModel):
    keys: list[str] = Field(min_length=1, max_length=400)


@router.post("/tournaments/{tid}/draw-feed/apply")
def draw_feed_apply(tid: int, body: DrawFeedApply, admin_id: int = Depends(require_admin), db: Session = Depends(get_db)):
    """Взять из официальной сетки отмеченные отличия (services/draw_check.py)."""
    t = _get_tournament(db, tid)
    before = {m.id: _snapshot(m, MATCH_FIELDS) for m in db.query(BracketMatch).filter_by(tournament_id=tid)}
    for m in draw_check.apply(db, t, body.keys):
        _audit(db, admin_id, "update", "match", m.id, before[m.id], _snapshot(m, MATCH_FIELDS))
    db.commit()
    return _draw_out(db, t)


# ---------- пост с сеткой для канала ----------

@router.get("/draw-posts")
def draw_posts_state(admin_id: int = Depends(require_admin), db: Session = Depends(get_db)):
    return draw_post.settings_out(db, admin_id)


class DrawPostsIn(BaseModel):
    on: bool
    channel: str = Field(max_length=200)
    template: str = Field(max_length=800)


@router.put("/draw-posts")
def draw_posts_set(body: DrawPostsIn, admin_id: int = Depends(require_admin), db: Session = Depends(get_db)):
    """Канал и текст общие, сообщения в бот каждый админ включает себе сам."""
    from services.prediction_share import ShareError
    before = draw_post.settings_out(db, admin_id)
    draw_post.configure(db, body.channel, body.template)
    try:
        draw_post.set_enabled(db, admin_id, body.on)
    except ShareError as e:
        raise HTTPException(409, f"Бот не смог написать тебе. Открой его в Telegram, нажми «Старт» и попробуй ещё раз. ({e})")
    db.flush()
    after = draw_post.settings_out(db, admin_id)
    _audit(db, admin_id, "update", "draw_posts", 1, *({k: x[k] for k in ("channel", "template")} for x in (before, after)))
    db.commit()
    return after


@router.get("/tournaments/{tid}/draw-post")
def draw_post_state(tid: int, _: int = Depends(require_admin), db: Session = Depends(get_db)):
    return draw_post.state_out(db, _get_tournament(db, tid))


@router.post("/tournaments/{tid}/draw-post")
def draw_post_send(tid: int, admin_id: int = Depends(require_admin), db: Session = Depends(get_db)):
    """Прислать пост в бот тому, кто нажал. В канал он уйдёт только по кнопке под постом."""
    t = _get_tournament(db, tid)
    draw_post.resend(db, t, admin_id)
    return draw_post.state_out(db, t)


# ---------- draw ----------

class DrawCreate(BaseModel):
    draw_size: int


class MatchPatch(BaseModel):
    player1_id: Optional[int] = None
    player2_id: Optional[int] = None
    seed1: Optional[str] = None
    seed2: Optional[str] = None
    scheduled_at: Optional[datetime] = None
    locked: Optional[bool] = None


class MatchResult(BaseModel):
    winner_id: Optional[int] = None  # null = снять результат
    score: Optional[str] = None
    status: Optional[str] = Field(default=None, pattern="^(scheduled|finished|bye|walkover|retired)$")


def _draw_out(db: Session, t: Tournament) -> dict:
    matches = (db.query(BracketMatch).filter_by(tournament_id=t.id)
               .order_by(BracketMatch.round_no, BracketMatch.position).all())
    ids = {pid for m in matches for pid in (m.player1_id, m.player2_id, m.winner_id) if pid}
    players = {p.id: p for p in db.query(Player).filter(Player.id.in_(ids)).all()} if ids else {}
    rounds: dict[int, dict] = {}
    for m in matches:
        r = rounds.setdefault(m.round_no, {"round_no": m.round_no,
                                           "label": bracket_v2.round_label(t.draw_size, m.round_no),
                                           "matches": []})
        r["matches"].append({
            "id": m.id, "position": m.position,
            "player1": _player_out(players.get(m.player1_id)), "seed1": m.seed1,
            "player2": _player_out(players.get(m.player2_id)), "seed2": m.seed2,
            "winner_id": m.winner_id, "score": m.score, "status": m.status,
            "scheduled_at": _jsonable(m.scheduled_at), "locked": m.locked, "source": m.source,
        })
    champ = bracket_v2.champion_id(db, t)
    return {"tournament": _tournament_out(t), "rounds": list(rounds.values()),
            "champion": _player_out(players.get(champ)) if champ else None,
            "issues": bracket_v2.draw_issues(matches, players), "differences": draw_check.differences(db, t, matches),
            "compared_with": ((t.draw_feed or {}).get("seen") or {}).get("where")}


@router.get("/tournaments/{tid}/draw")
def get_draw(tid: int, _: int = Depends(require_admin), db: Session = Depends(get_db)):
    t = _get_tournament(db, tid)
    if not t.draw_size:
        raise HTTPException(404, "Draw not created")
    return _draw_out(db, t)


@router.post("/tournaments/{tid}/draw", status_code=201)
def create_draw(tid: int, body: DrawCreate, admin_id: int = Depends(require_admin), db: Session = Depends(get_db)):
    t = _get_tournament(db, tid)
    if t.bracket_mode == "legacy":
        raise HTTPException(409, "Legacy tournament is managed by Google Sheet")
    if db.query(BracketMatch).filter_by(tournament_id=tid).first():
        if db.query(BracketPick).filter_by(tournament_id=tid).first():
            raise HTTPException(409, "Draw has picks already; edit slots instead")
        db.query(BracketMatch).filter_by(tournament_id=tid).delete()
    try:
        bracket_v2.create_empty_draw(db, t, body.draw_size)
    except ValueError as e:
        raise HTTPException(400, str(e))
    _audit(db, admin_id, "create", "draw", tid, after={"draw_size": body.draw_size})
    db.commit()
    return _draw_out(db, t)


def _get_match(db: Session, mid: int) -> BracketMatch:
    m = db.get(BracketMatch, mid)
    if m is None:
        raise HTTPException(404, "Match not found")
    return m


@router.patch("/matches/{mid}")
def update_match(mid: int, body: MatchPatch, admin_id: int = Depends(require_admin), db: Session = Depends(get_db)):
    m = _get_match(db, mid)
    before = _snapshot(m, MATCH_FIELDS)
    data = body.model_dump(exclude_unset=True)
    if "player1_id" in data or "player2_id" in data:
        p1 = data.pop("player1_id", m.player1_id)
        p2 = data.pop("player2_id", m.player2_id)
        new = [_get_player(db, p1), _get_player(db, p2)]
        if m.round_no == 1:  # «Квалифаер» в списке один, а у каждого места свой
            p1, p2 = (qualifiers.own(db, qualifiers.place_of(m, n)) if qualifiers.is_qualifier(p) else pid
                      for n, (p, pid) in enumerate(zip(new, (p1, p2)), 1))
        if p1 is not None and p1 == p2:
            raise HTTPException(400, "Same player on both sides")
        if m.round_no == 1:  # стала известна фамилия: прогнозы на квалифаера переходят к игроку
            t, rows = db.get(Tournament, m.tournament_id), db.query(BracketMatch).filter_by(tournament_id=m.tournament_id).all()
            there = {i for x in rows if x.round_no == 1 for i in (x.player1_id, x.player2_id)}
            for n, pid in ((1, p1), (2, p2)):
                old = getattr(m, f"player{n}_id")
                if old and pid and pid != old and pid not in there and qualifiers.is_qualifier(db.get(Player, old)):
                    qualifiers.swap_in(db, t, {(x.round_no, x.position): x for x in rows}, m, old, pid, True)
                    setattr(m, f"player{n}_id", pid)
        bracket_v2.set_players(db, m, p1, p2)
    for k, v in data.items():
        setattr(m, k, v)
    if "locked" not in data:
        m.locked = True  # ручная правка главнее автоимпорта
    if m.source != draw_feed.CLEARED or (m.player1_id, m.player2_id) != (before["player1_id"], before["player2_id"]):
        m.source = "manual"
    _audit(db, admin_id, "update", "match", mid, before, _snapshot(m, MATCH_FIELDS))
    db.flush()
    bracket_v2_public.recalc_scores(db, db.get(Tournament, m.tournament_id))
    db.commit()
    return _draw_out(db, db.get(Tournament, m.tournament_id))


class ReplaceIn(BaseModel):
    side: int = Field(ge=1, le=2)
    new_player_id: int
    transfer_picks: bool = True  # прогнозы на снявшегося переходят к заменившему
    seed: Optional[str] = None  # например LL или Q


@router.post("/matches/{mid}/replace")
def replace_player(mid: int, body: ReplaceIn, admin_id: int = Depends(require_admin), db: Session = Depends(get_db)):
    """Игрок снялся после закрытия прогнозов, на его место встал LL/Q. Меняем его во всей сетке турнира
    по ID; прогнозы участников на него переходят к новому игроку (как замена в боте), очки пересчитываются."""
    m = _get_match(db, mid)
    old_id = m.player1_id if body.side == 1 else m.player2_id
    if old_id is None:
        raise HTTPException(400, "На этом месте нет игрока, просто выбери его в поле «Игрок»")
    if qualifiers.is_qualifier(_get_player(db, body.new_player_id)) and m.round_no == 1:
        body.new_player_id = qualifiers.own(db, qualifiers.place_of(m, body.side))
    if body.new_player_id == old_id:
        raise HTTPException(400, "Это тот же игрок")
    tid = m.tournament_id
    in_draw = db.query(BracketMatch.id).filter(
        BracketMatch.tournament_id == tid,
        or_(BracketMatch.player1_id == body.new_player_id, BracketMatch.player2_id == body.new_player_id)).first()
    if in_draw:
        raise HTTPException(409, "Новый игрок уже есть в сетке этого турнира")
    slots, picks = bracket_v2.replace_player(db, tid, old_id, body.new_player_id, body.transfer_picks)
    db.refresh(m)
    if body.seed is not None:
        setattr(m, f"seed{body.side}", body.seed.strip() or None)
    m.locked, m.source = True, "manual"
    _audit(db, admin_id, "update", "match", mid, {"replaced_player_id": old_id},
           {"player_id": body.new_player_id, "slots": slots, "picks_moved": picks, "seed": body.seed})
    db.flush()
    t = db.get(Tournament, tid)
    bracket_v2_public.recalc_scores(db, t)
    db.commit()
    return _draw_out(db, t) | {"replaced": {"slots": slots, "picks_moved": picks}}


@router.post("/matches/{mid}/result")
def set_match_result(mid: int, body: MatchResult, admin_id: int = Depends(require_admin),
                     db: Session = Depends(get_db)):
    m = _get_match(db, mid)
    before = _snapshot(m, MATCH_FIELDS)
    try:
        bracket_v2.set_result(db, m, body.winner_id, body.score, body.status)
    except ValueError as e:
        raise HTTPException(400, str(e))
    m.locked = True
    m.source = "manual" if m.winner_id else draw_feed.CLEARED
    _audit(db, admin_id, "result", "match", mid, before, _snapshot(m, MATCH_FIELDS))
    db.flush()
    bracket_v2_public.recalc_scores(db, db.get(Tournament, m.tournament_id))  # очки игроков сразу
    db.commit()
    return _draw_out(db, db.get(Tournament, m.tournament_id))


LEGACY_ROUNDS = ["R128", "R64", "R32", "R16", "QF", "SF", "F"]


@router.post("/tournaments/legacy/sync-draws")
def sync_legacy_draws(admin_id: int = Depends(require_admin), db: Session = Depends(get_db)):
    """Подтянуть с листов Google-таблицы сетки тех архивных турниров, у которых сетки в базе ещё нет.
    Турниры, у которых сетка уже есть, не трогаются: листы в таблице переиспользуются под новые турниры,
    и перечитывание затёрло бы архив чужой сеткой. Итоговые турниры читаются своим парсером."""
    import os
    from database.db import engine
    from services import finals_service
    from services.sync_service import get_google_sheets_client, legacy_draw_size, sync_one_legacy_draw
    from utils.score_calculator import update_tournament_leaderboard
    try:
        sheet = get_google_sheets_client().open_by_key(os.getenv("GOOGLE_SHEET_ID"))
    except Exception as e:
        raise HTTPException(502, f"Нет доступа к Google-таблице: {e}")

    results = []
    for t in db.query(Tournament).filter(Tournament.bracket_mode == "legacy").order_by(Tournament.id).all():
        item = {"id": t.id, "name": t.name, "sheet_name": t.sheet_name}
        sheet_name = (t.sheet_name or "").strip()
        if not sheet_name:
            results.append(item | {"ok": False, "reason": "в таблице tournaments у турнира не указан лист"})
            continue
        has_draw = db.query(TrueDraw.id).filter(TrueDraw.tournament_id == t.id, TrueDraw.round != "Champion",
                                                func.coalesce(TrueDraw.player1, "") != "").first()
        has_finals = db.query(FinalsDraw.id).filter(FinalsDraw.tournament_id == t.id).first()
        if has_draw or has_finals:
            results.append(item | {"ok": True, "skipped": True})
            continue
        try:
            if finals_service.is_finals(t):
                rows = sheet.worksheet(sheet_name).get_all_values()
                finals_service.apply_finals_sheet(t, rows, db)
                db.commit()
                stages = db.query(FinalsDraw).filter(FinalsDraw.tournament_id == t.id).count()
                results.append(item | {"ok": True, "finals_stages": stages})
                continue
            with engine.connect() as conn:
                res = sync_one_legacy_draw(conn, sheet, t.id, sheet_name,
                                           legacy_draw_size(t.starting_round, t.type, t.tag))
            if res["ok"] and not res["matches"]:
                res = {"ok": False, "reason": f"на листе «{sheet_name}» нет игроков в колонках кругов (R32, R16, QF…)"}
            if res["ok"]:
                update_tournament_leaderboard(t.id, db)
            results.append(item | {k: v for k, v in res.items() if k != "champion"})
        except Exception as e:
            db.rollback()
            results.append(item | {"ok": False, "reason": str(e) or e.__class__.__name__})
    _audit(db, admin_id, "import", "tournament", None,
           after={"legacy_draws": {"ok": sum(r["ok"] for r in results), "failed": sum(not r["ok"] for r in results)}})
    db.commit()
    return results


class LegacyMatchPatch(BaseModel):
    player1: Optional[str] = None
    player2: Optional[str] = None
    winner: Optional[int] = Field(default=None, ge=0, le=2)  # 1 или 2; 0 снимает победителя
    score: Optional[str] = None  # "6-4 3-6 7-6(5)"


def _clean(v: Optional[str]) -> str:
    return " ".join((v or "").split())


@router.patch("/tournaments/{tid}/legacy-draw/{round_name}/{match_number}")
def patch_legacy_match(tid: int, round_name: str, match_number: int, body: LegacyMatchPatch,
                       admin_id: int = Depends(require_admin), db: Session = Depends(get_db)):
    """Правка матча архивной сетки. Победитель сам проходит в следующий круг (если место пустое или там
    стоял прежний победитель), победитель финала становится чемпионом. Очки участников пересчитываются,
    а таблица больше не перезаписывает сетку этого турнира."""
    from utils.score_calculator import update_tournament_leaderboard
    t = _get_tournament(db, tid)
    if t.bracket_mode != "legacy":
        raise HTTPException(409, "Это не архивный турнир")
    if round_name not in LEGACY_ROUNDS:
        raise HTTPException(400, "Неизвестный круг")
    m = db.query(TrueDraw).filter_by(tournament_id=tid, round=round_name, match_number=match_number).first()
    if m is None:
        m = TrueDraw(tournament_id=tid, round=round_name, match_number=match_number)
        db.add(m)
    before = {"player1": m.player1, "player2": m.player2, "winner": m.winner,
              "score": " ".join(x for x in (m.set1, m.set2, m.set3, m.set4, m.set5) if x)}
    data = body.model_dump(exclude_unset=True)
    old_winner = m.winner
    if "player1" in data:
        m.player1 = _clean(data["player1"])
    if "player2" in data:
        m.player2 = _clean(data["player2"])
    if "score" in data:
        sets = (data["score"] or "").replace(",", " ").split()[:5]
        m.set1, m.set2, m.set3, m.set4, m.set5 = (sets + [None] * 5)[:5]
    if "winner" in data:
        w = data["winner"]
        if w in (1, 2) and not _clean(m.player1 if w == 1 else m.player2):
            raise HTTPException(400, "На этом месте нет игрока")
        m.winner = (m.player1 if w == 1 else m.player2) if w in (1, 2) else None
    elif old_winner and old_winner not in (m.player1, m.player2):
        m.winner = None  # игрока, который был победителем, заменили
    db.flush()

    if m.winner != old_winner:
        rows = {r.round for r in db.query(TrueDraw.round).filter(TrueDraw.tournament_id == tid)}
        later = [r for r in LEGACY_ROUNDS[LEGACY_ROUNDS.index(round_name) + 1:] if r in rows]
        if round_name == "F":
            champ = db.query(TrueDraw).filter_by(tournament_id=tid, round="Champion", match_number=1).first()
            if m.winner:
                if champ is None:
                    champ = TrueDraw(tournament_id=tid, round="Champion", match_number=1)
                    db.add(champ)
                champ.player1 = champ.winner = m.winner
            elif champ is not None:
                db.delete(champ)
        elif later:
            nxt_no = (match_number + 1) // 2
            nxt = db.query(TrueDraw).filter_by(tournament_id=tid, round=later[0], match_number=nxt_no).first()
            if nxt is None:
                nxt = TrueDraw(tournament_id=tid, round=later[0], match_number=nxt_no)
                db.add(nxt)
            side = "player1" if match_number % 2 == 1 else "player2"
            current = _clean(getattr(nxt, side))
            if not current or (old_winner and current == _clean(old_winner)):
                setattr(nxt, side, m.winner or "")

    t.draw_locked = True
    _audit(db, admin_id, "update", "match", m.id, before,
           {"round": round_name, "match": match_number, "player1": m.player1, "player2": m.player2,
            "winner": m.winner, "score": " ".join(x for x in (m.set1, m.set2, m.set3, m.set4, m.set5) if x)})
    db.commit()
    update_tournament_leaderboard(tid, db)
    db.commit()
    return legacy_draw(tid, admin_id, db)


@router.post("/tournaments/{tid}/legacy-draw/unlock")
def unlock_legacy_draw(tid: int, admin_id: int = Depends(require_admin), db: Session = Depends(get_db)):
    """Снова брать сетку с листа таблицы (правки, сделанные в админке, при следующем синке перезапишутся)."""
    t = _get_tournament(db, tid)
    t.draw_locked = False
    _audit(db, admin_id, "update", "tournament", tid, {"draw_locked": True}, {"draw_locked": False})
    db.commit()
    return _tournament_out(t)


@router.get("/tournaments/legacy/gaps")
def legacy_gaps(_: int = Depends(require_admin), db: Session = Depends(get_db)):
    """Пробелы в сетках архива: по каждому турниру с проблемами список матчей и что не так.
    Итоговые турниры (Finals) не проверяются: у них не сетка, а группы."""
    from services import finals_service
    from services.legacy_check import ISSUE_LABELS, draw_gaps
    rows_by_t: dict[int, list] = {}
    for r in db.query(TrueDraw).all():
        rows_by_t.setdefault(r.tournament_id, []).append(r)
    out = []
    for t in db.query(Tournament).filter(Tournament.bracket_mode == "legacy").order_by(Tournament.id).all():
        if finals_service.is_finals(t):
            continue
        issues = draw_gaps(rows_by_t.get(t.id, []))
        if issues:
            for i in issues:
                i["label"] = ISSUE_LABELS[i["issue"]]
            out.append({"id": t.id, "name": t.name, "dates": t.dates, "issues": issues})
    return out


@router.get("/tournaments/{tid}/legacy-draw")
def legacy_draw(tid: int, _: int = Depends(require_admin), db: Session = Depends(get_db)):
    """Сетка архивного турнира (таблица true_draw), только для просмотра."""
    _get_tournament(db, tid)
    rows = db.query(TrueDraw).filter(TrueDraw.tournament_id == tid).all()
    by_round: dict[str, list] = {}
    for r in rows:
        by_round.setdefault((r.round or "").strip(), []).append(r)
    rounds = []
    for label in LEGACY_ROUNDS:
        items = sorted(by_round.get(label, []), key=lambda r: r.match_number or 0)
        if not items:
            continue
        rounds.append({"label": label, "matches": [{
            "position": r.match_number,
            "player1": r.player1, "player2": r.player2, "winner": r.winner,
            "score": " ".join(s for s in (r.set1, r.set2, r.set3, r.set4, r.set5) if s and s.strip()),
        } for r in items]})
    champion = next((r.player1 or r.winner for r in by_round.get("Champion", [])), None)
    finals = [{"stage": f.stage, "title": f.title, "players": f.players or [], "winners": f.winners or [],
               "columns": f.columns or [], "table_rows": f.table_rows or []}
              for f in sorted(db.query(FinalsDraw).filter(FinalsDraw.tournament_id == tid).all(),
                              key=lambda f: ["GROUP_A", "GROUP_B", "SF", "F"].index(f.stage)
                              if f.stage in ("GROUP_A", "GROUP_B", "SF", "F") else 9)]
    return {"rounds": rounds, "champion": champion, "finals": finals}


class FinalsResultsIn(BaseModel):
    group_a: List[str] = []          # кто вышел из группы A (0–2)
    group_b: List[str] = []
    sf_players: List[str] = []       # 4 полуфиналиста: [пара 1, пара 1, пара 2, пара 2]
    sf_winners: List[Optional[str]] = []  # победитель каждой пары или null
    champion: Optional[str] = None


@router.put("/tournaments/{tid}/finals")
def set_finals_results(tid: int, body: FinalsResultsIn, admin_id: int = Depends(require_admin),
                       db: Session = Depends(get_db)):
    """Результаты итогового турнира из админки. После этого лист таблицы этот турнир больше не перезаписывает
    (draw_locked); очки участников пересчитываются сразу."""
    from services import finals_service as fs
    t = _get_tournament(db, tid)
    draws = {d.stage: d for d in db.query(FinalsDraw).filter(FinalsDraw.tournament_id == tid).all()}
    if "GROUP_A" not in draws or "GROUP_B" not in draws:
        raise HTTPException(409, "У турнира нет групп: сначала подтяни его из таблицы")
    before = {k: {"players": d.players, "winners": d.winners} for k, d in draws.items()}

    def pick(values, pool, label, limit):
        out = []
        for v in values:
            if not v or not v.strip():
                continue
            p = fs.find_player(v, pool)
            if not p:
                raise HTTPException(400, f"{label}: «{v}» нет среди участников")
            if p not in out:
                out.append(p)
        if len(out) > limit:
            raise HTTPException(400, f"{label}: можно выбрать не больше {limit}")
        return out

    draws["GROUP_A"].winners = pick(body.group_a, draws["GROUP_A"].players, "Группа A", 2)
    draws["GROUP_B"].winners = pick(body.group_b, draws["GROUP_B"].players, "Группа B", 2)

    everyone = (draws["GROUP_A"].players or []) + (draws["GROUP_B"].players or [])
    sf_players = [(fs.find_player(v, everyone) if v and v.strip() else "") for v in (body.sf_players + [""] * 4)[:4]]
    if any(v and v.strip() and not p for v, p in zip(body.sf_players, sf_players)):
        raise HTTPException(400, "Полуфинал: такого игрока нет в группах")
    named = [p for p in sf_players if p]
    if len(set(named)) != len(named):
        raise HTTPException(400, "Полуфинал: один игрок стоит дважды")
    sf_winners = []
    for i, w in enumerate((body.sf_winners + [None, None])[:2]):
        if w and w.strip():
            p = fs.find_player(w, [x for x in sf_players[2 * i:2 * i + 2] if x])
            if not p:
                raise HTTPException(400, f"Полуфинал {i + 1}: победитель должен быть из этой пары")
            sf_winners.append(p)
    champion = []
    if body.champion and body.champion.strip():
        p = fs.find_player(body.champion, sf_winners)
        if not p:
            raise HTTPException(400, "Чемпион должен быть из победителей полуфиналов")
        champion = [p]

    for stage, title in (("SF", "Полуфинал"), ("F", "Финал")):
        if stage not in draws:
            draws[stage] = FinalsDraw(tournament_id=tid, stage=stage, title=title, players=[], columns=[],
                                      table_rows=[], winners=[], opens_at=None, closes_at=None)
            db.add(draws[stage])
    draws["SF"].players = sf_players
    draws["SF"].winners = sf_winners
    draws["F"].winners = champion

    t.draw_locked = True  # лист таблицы больше не перезапишет
    _audit(db, admin_id, "update", "finals", tid, before,
           {k: {"players": d.players, "winners": d.winners} for k, d in draws.items()})
    db.flush()
    fs.recalculate_finals(t, db)
    db.commit()
    return legacy_draw(tid, admin_id, db)


class ImageUpload(BaseModel):
    content_type: str = Field(pattern="^image/(png|jpeg|webp|gif|svg\\+xml)$")
    data_base64: str


MAX_IMAGE_BYTES = 5 * 1024 * 1024


@router.post("/images", status_code=201)
def upload_image(body: ImageUpload, admin_id: int = Depends(require_admin), db: Session = Depends(get_db)):
    try:
        raw = base64.b64decode(body.data_base64, validate=True)
    except Exception:
        raise HTTPException(400, "Bad image data")
    if len(raw) > MAX_IMAGE_BYTES:
        raise HTTPException(413, "Картинка больше 5 МБ")
    img = Image(content_type=body.content_type, data=raw)
    db.add(img)
    db.flush()
    _audit(db, admin_id, "create", "image", img.id, after={"bytes": len(raw), "content_type": body.content_type})
    db.commit()
    return {"id": img.id, "path": f"/images/{img.id}"}


# ---------- users / audit ----------

@router.post("/users/{user_id}/role")
def set_role(user_id: int, role: str = Query(pattern="^(user|admin)$"), admin_id: int = Depends(require_admin),
             db: Session = Depends(get_db)):
    u = db.get(User, user_id)
    if u is None:
        raise HTTPException(404, "User not found")
    if user_id == admin_id and role != "admin":
        raise HTTPException(400, "Cannot remove your own admin role")
    before = {"role": u.role}
    u.role = role
    _audit(db, admin_id, "role", "user", user_id, before, {"role": role})
    db.commit()
    return {"user_id": user_id, "role": role}


@router.get("/stats")
def stats(_: int = Depends(require_admin), db: Session = Depends(get_db)):
    """Статистика для страницы «Статистика»: активность по неделям, турниры, Daily."""
    return build_stats(db)


@router.get("/predictions")
def predictions_stats(_: int = Depends(require_admin), db: Session = Depends(get_db)):
    """Страница «Предсказания»: кто на сколько вопросов опроса на сезон ответил."""
    return build_prediction_stats(db)


@router.get("/audit")
def audit_log(limit: int = Query(100, le=1000), entity: Optional[str] = None,
              _: int = Depends(require_admin), db: Session = Depends(get_db)):
    q = db.query(AdminAuditLog)
    if entity:
        q = q.filter(AdminAuditLog.entity == entity)
    rows = q.order_by(AdminAuditLog.id.desc()).limit(limit).all()
    return [{"id": r.id, "admin_user_id": r.admin_user_id, "action": r.action, "entity": r.entity,
             "entity_id": r.entity_id, "before": r.before, "after": r.after,
             "created_at": _jsonable(r.created_at)} for r in rows]


# ---------- Daily Challenge ----------
from routers import admin_daily  # noqa: E402

router.include_router(admin_daily.router, prefix="/daily")
