"""Комнаты друзей: создать, позвать по ссылке, своя таблица по турнирам и сезону.

Код комнаты попадает в ссылку-приглашение (сайт /rooms/<код>, бот ?startapp=room_<код>).
Смотреть комнату можно и без входа (превью для приглашения), вступать и управлять только со входом.
"""
import secrets
from datetime import datetime, timezone
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field
from sqlalchemy import func
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from database import models
from database.db import get_db
from utils.auth import get_current_user, get_optional_user

router = APIRouter()

MAX_ROOMS_PER_OWNER = 10   # сколько комнат один человек может создать
MAX_MEMBERS = 300          # сколько людей в одной комнате
CODE_ALPHABET = "abcdefghjkmnpqrstuvwxyz23456789"  # без похожих символов (l/1, o/0)


class RoomIn(BaseModel):
    name: str = Field(min_length=1, max_length=60)


def _name(u: models.User) -> str:
    return u.username or f"{u.first_name or ''} {u.last_name or ''}".strip() or "Игрок"


def _room(db: Session, code: str) -> models.Room:
    room = db.query(models.Room).filter(models.Room.code == code.lower()).first()
    if not room:
        raise HTTPException(status_code=404, detail="Комната не найдена")
    return room


def _ensure_user(db: Session, user: dict) -> None:
    """Игрок из мини-аппа мог ещё не попасть в users (его создаёт POST /auth/) — создаём сами."""
    if not db.get(models.User, user["id"]):
        db.add(models.User(user_id=user["id"], first_name=user.get("first_name") or "",
                           last_name=user.get("last_name") or None, username=user.get("username") or None))
        db.flush()


def _is_member(db: Session, room_id: int, user_id: int) -> bool:
    return db.query(models.RoomMember.id).filter_by(room_id=room_id, user_id=user_id).first() is not None


def _members_count(db: Session, room_id: int) -> int:
    return db.query(func.count(models.RoomMember.id)).filter_by(room_id=room_id).scalar() or 0


def _card(db: Session, room: models.Room, user_id: int) -> dict:
    owner = db.get(models.User, room.owner_id)
    return {
        "code": room.code,
        "name": room.name,
        "owner_id": room.owner_id,
        "owner_name": _name(owner) if owner else "",
        "members_count": _members_count(db, room.id),
        "is_member": bool(user_id) and _is_member(db, room.id, user_id),
        "is_owner": room.owner_id == user_id,
    }


@router.get("")
def my_rooms(db: Session = Depends(get_db), user: dict = Depends(get_current_user)):
    rooms = (db.query(models.Room)
             .join(models.RoomMember, models.RoomMember.room_id == models.Room.id)
             .filter(models.RoomMember.user_id == user["id"])
             .order_by(models.Room.created_at.desc()).all())
    return [_card(db, r, user["id"]) for r in rooms]


@router.post("")
def create_room(body: RoomIn, db: Session = Depends(get_db), user: dict = Depends(get_current_user)):
    name = body.name.strip()
    if not name:
        raise HTTPException(status_code=422, detail="Название не может быть пустым")
    owned = db.query(func.count(models.Room.id)).filter_by(owner_id=user["id"]).scalar() or 0
    if owned >= MAX_ROOMS_PER_OWNER:
        raise HTTPException(status_code=400, detail=f"Можно создать не больше {MAX_ROOMS_PER_OWNER} комнат")
    _ensure_user(db, user)
    for _ in range(5):
        code = "".join(secrets.choice(CODE_ALPHABET) for _ in range(8))
        room = models.Room(code=code, name=name, owner_id=user["id"])
        db.add(room)
        try:
            db.flush()
            break
        except IntegrityError:
            db.rollback()
            _ensure_user(db, user)
    else:
        raise HTTPException(status_code=500, detail="Не получилось создать комнату, попробуй ещё раз")
    db.add(models.RoomMember(room_id=room.id, user_id=user["id"]))
    db.commit()
    return _card(db, room, user["id"])


@router.get("/{code}")
def room_info(code: str, db: Session = Depends(get_db), user: dict = Depends(get_optional_user)):
    return _card(db, _room(db, code), user["id"])


@router.post("/{code}/join")
def join_room(code: str, db: Session = Depends(get_db), user: dict = Depends(get_current_user)):
    room = _room(db, code)
    if not _is_member(db, room.id, user["id"]):
        if _members_count(db, room.id) >= MAX_MEMBERS:
            raise HTTPException(status_code=400, detail="В комнате уже максимум участников")
        _ensure_user(db, user)
        db.add(models.RoomMember(room_id=room.id, user_id=user["id"]))
        try:
            db.commit()
        except IntegrityError:  # нажал «вступить» дважды
            db.rollback()
    return _card(db, room, user["id"])


@router.post("/{code}/leave")
def leave_room(code: str, db: Session = Depends(get_db), user: dict = Depends(get_current_user)):
    room = _room(db, code)
    if room.owner_id == user["id"]:
        raise HTTPException(status_code=400, detail="Создатель не может выйти: удали комнату или оставь её")
    db.query(models.RoomMember).filter_by(room_id=room.id, user_id=user["id"]).delete()
    db.commit()
    return {"ok": True}


@router.patch("/{code}")
def rename_room(code: str, body: RoomIn, db: Session = Depends(get_db), user: dict = Depends(get_current_user)):
    room = _room(db, code)
    if room.owner_id != user["id"]:
        raise HTTPException(status_code=403, detail="Менять комнату может только создатель")
    room.name = body.name.strip() or room.name
    db.commit()
    return _card(db, room, user["id"])


@router.delete("/{code}")
def delete_room(code: str, db: Session = Depends(get_db), user: dict = Depends(get_current_user)):
    room = _room(db, code)
    if room.owner_id != user["id"]:
        raise HTTPException(status_code=403, detail="Удалить комнату может только создатель")
    db.query(models.RoomMember).filter_by(room_id=room.id).delete()
    db.delete(room)
    db.commit()
    return {"ok": True}


@router.delete("/{code}/members/{member_id}")
def remove_member(code: str, member_id: int, db: Session = Depends(get_db), user: dict = Depends(get_current_user)):
    room = _room(db, code)
    if room.owner_id != user["id"]:
        raise HTTPException(status_code=403, detail="Убирать участников может только создатель")
    if member_id == room.owner_id:
        raise HTTPException(status_code=400, detail="Создателя убрать нельзя")
    db.query(models.RoomMember).filter_by(room_id=room.id, user_id=member_id).delete()
    db.commit()
    return {"ok": True}


@router.get("/{code}/leaderboard")
def room_leaderboard(
    code: str,
    tournament_id: Optional[int] = Query(None, description="Таблица одного турнира; без него — сезон"),
    year: Optional[int] = Query(None, description="Год сезона, по умолчанию текущий"),
    db: Session = Depends(get_db),
    user: dict = Depends(get_optional_user),
):
    """Таблица комнаты: все участники (и с нулём очков), место с учётом равенства очков."""
    room = _room(db, code)
    members = (db.query(models.User)
               .join(models.RoomMember, models.RoomMember.user_id == models.User.user_id)
               .filter(models.RoomMember.room_id == room.id).all())
    ids = [m.user_id for m in members]

    q = db.query(models.UserScore.user_id,
                 func.coalesce(func.sum(models.UserScore.score), 0),
                 func.coalesce(func.sum(models.UserScore.correct_picks), 0)) \
        .filter(models.UserScore.user_id.in_(ids or [0]))
    if tournament_id is not None:
        q = q.filter(models.UserScore.tournament_id == tournament_id)
        season = None
    else:
        season = year or datetime.now(timezone.utc).year
        # месяц турнира хранится как "MM.YYYY"
        q = q.join(models.Tournament, models.Tournament.id == models.UserScore.tournament_id) \
             .filter(models.Tournament.month.like(f"%.{season}"))
    sums = {uid: (int(s), int(c)) for uid, s, c in q.group_by(models.UserScore.user_id).all()}

    rows = [{"user_id": m.user_id, "username": _name(m),
             "score": sums.get(m.user_id, (0, 0))[0], "correct_picks": sums.get(m.user_id, (0, 0))[1],
             "is_owner": m.user_id == room.owner_id, "is_me": m.user_id == user["id"]}
            for m in members]
    rows.sort(key=lambda r: (-r["score"], -r["correct_picks"], r["username"].lower()))
    rank, prev = 0, None
    for i, r in enumerate(rows):
        if (r["score"], r["correct_picks"]) != prev:
            rank, prev = i + 1, (r["score"], r["correct_picks"])
        r["rank"] = rank
    return {"room": _card(db, room, user["id"]), "season": season, "tournament_id": tournament_id, "rows": rows}
