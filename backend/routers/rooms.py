"""Комнаты друзей: создать, позвать по ссылке, своя таблица по турнирам и сезону.

Код комнаты попадает в ссылку-приглашение (сайт /rooms/<код>, бот ?startapp=room_<код>).
Смотреть комнату можно и без входа (превью для приглашения), вступать и управлять только со входом.
Открытая комната: вступить может любой, она видна в каталоге. Закрытая: вступление по заявке,
создатель одобряет, таблицу видят только участники, в каталоге её нет.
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
from utils.profanity import has_profanity

router = APIRouter()

MAX_ROOMS_PER_OWNER = 10   # сколько комнат один человек может создать
MAX_MEMBERS = 300          # сколько людей в одной комнате
CODE_ALPHABET = "abcdefghjkmnpqrstuvwxyz23456789"  # без похожих символов (l/1, o/0)


MEMBER, PENDING = "member", "pending"


class RoomIn(BaseModel):
    name: str = Field(min_length=1, max_length=60)
    is_private: bool = False


class RoomPatch(BaseModel):
    name: Optional[str] = Field(None, min_length=1, max_length=60)
    is_private: Optional[bool] = None


def _clean_name(raw: str) -> str:
    name = " ".join(raw.split())
    if not name:
        raise HTTPException(status_code=422, detail="Название не может быть пустым")
    if has_profanity(name):
        raise HTTPException(status_code=422, detail="В названии есть недопустимые слова, придумай другое")
    return name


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


def _status(db: Session, room_id: int, user_id: int) -> Optional[str]:
    """member, pending (заявка) или None"""
    if not user_id:
        return None
    row = db.query(models.RoomMember.status).filter_by(room_id=room_id, user_id=user_id).first()
    return row[0] if row else None


def _is_member(db: Session, room_id: int, user_id: int) -> bool:
    return _status(db, room_id, user_id) == MEMBER


def _members_count(db: Session, room_id: int) -> int:
    return db.query(func.count(models.RoomMember.id)).filter_by(room_id=room_id, status=MEMBER).scalar() or 0


def _requests(db: Session, room_id: int) -> list[dict]:
    users = (db.query(models.User)
             .join(models.RoomMember, models.RoomMember.user_id == models.User.user_id)
             .filter(models.RoomMember.room_id == room_id, models.RoomMember.status == PENDING)
             .order_by(models.RoomMember.joined_at).all())
    return [{"user_id": u.user_id, "username": _name(u)} for u in users]


def _card(db: Session, room: models.Room, user_id: int) -> dict:
    owner = db.get(models.User, room.owner_id)
    status = _status(db, room.id, user_id)
    is_owner = room.owner_id == user_id
    card = {
        "code": room.code,
        "name": room.name,
        "owner_id": room.owner_id,
        "owner_name": _name(owner) if owner else "",
        "members_count": _members_count(db, room.id),
        "is_private": bool(room.is_private),
        "is_member": status == MEMBER,
        "is_pending": status == PENDING,
        "is_owner": is_owner,
    }
    if is_owner:
        card["requests"] = _requests(db, room.id)
    return card


def _own(room: models.Room, user: dict, what: str) -> None:
    if room.owner_id != user["id"]:
        raise HTTPException(status_code=403, detail=f"{what} может только создатель")


@router.get("")
def my_rooms(db: Session = Depends(get_db), user: dict = Depends(get_current_user)):
    rooms = (db.query(models.Room)
             .join(models.RoomMember, models.RoomMember.room_id == models.Room.id)
             .filter(models.RoomMember.user_id == user["id"])
             .order_by(models.Room.created_at.desc()).all())
    return [_card(db, r, user["id"]) for r in rooms]


@router.get("/public")
def public_rooms(
    q: str = Query("", max_length=60),
    db: Session = Depends(get_db),
    user: dict = Depends(get_optional_user),
):
    """Каталог открытых комнат: самые большие сверху, можно искать по названию."""
    members = (db.query(models.RoomMember.room_id, func.count(models.RoomMember.id).label("n"))
               .filter(models.RoomMember.status == MEMBER)
               .group_by(models.RoomMember.room_id).subquery())
    query = (db.query(models.Room)
             .join(members, members.c.room_id == models.Room.id)
             .filter(models.Room.is_private.is_(False)))
    if q.strip():
        query = query.filter(models.Room.name.ilike(f"%{q.strip()}%"))
    rooms = query.order_by(members.c.n.desc(), models.Room.created_at.desc()).limit(30).all()
    return [_card(db, r, user["id"]) for r in rooms]


@router.post("")
def create_room(body: RoomIn, db: Session = Depends(get_db), user: dict = Depends(get_current_user)):
    name = _clean_name(body.name)
    owned = db.query(func.count(models.Room.id)).filter_by(owner_id=user["id"]).scalar() or 0
    if owned >= MAX_ROOMS_PER_OWNER:
        raise HTTPException(status_code=400, detail=f"Можно создать не больше {MAX_ROOMS_PER_OWNER} комнат")
    _ensure_user(db, user)
    for _ in range(5):
        code = "".join(secrets.choice(CODE_ALPHABET) for _ in range(8))
        room = models.Room(code=code, name=name, owner_id=user["id"], is_private=body.is_private)
        db.add(room)
        try:
            db.flush()
            break
        except IntegrityError:
            db.rollback()
            _ensure_user(db, user)
    else:
        raise HTTPException(status_code=500, detail="Не получилось создать комнату, попробуй ещё раз")
    db.add(models.RoomMember(room_id=room.id, user_id=user["id"], status=MEMBER))
    db.commit()
    return _card(db, room, user["id"])


@router.get("/{code}")
def room_info(code: str, db: Session = Depends(get_db), user: dict = Depends(get_optional_user)):
    return _card(db, _room(db, code), user["id"])


@router.post("/{code}/join")
def join_room(code: str, db: Session = Depends(get_db), user: dict = Depends(get_current_user)):
    """Открытая — сразу в комнате; закрытая — заявка, ждёт создателя."""
    room = _room(db, code)
    if _status(db, room.id, user["id"]) is None:
        if _members_count(db, room.id) >= MAX_MEMBERS:
            raise HTTPException(status_code=400, detail="В комнате уже максимум участников")
        _ensure_user(db, user)
        db.add(models.RoomMember(room_id=room.id, user_id=user["id"],
                                 status=PENDING if room.is_private else MEMBER))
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
def update_room(code: str, body: RoomPatch, db: Session = Depends(get_db), user: dict = Depends(get_current_user)):
    room = _room(db, code)
    _own(room, user, "Менять комнату")
    if body.name is not None:
        room.name = _clean_name(body.name)
    if body.is_private is not None:
        room.is_private = body.is_private
        if not body.is_private:  # открыли комнату — все ждущие заявки принимаем
            db.query(models.RoomMember).filter_by(room_id=room.id, status=PENDING).update({"status": MEMBER})
    db.commit()
    return _card(db, room, user["id"])


@router.post("/{code}/requests/{member_id}/approve")
def approve_request(code: str, member_id: int, db: Session = Depends(get_db), user: dict = Depends(get_current_user)):
    room = _room(db, code)
    _own(room, user, "Принимать заявки")
    if _members_count(db, room.id) >= MAX_MEMBERS:
        raise HTTPException(status_code=400, detail="В комнате уже максимум участников")
    n = db.query(models.RoomMember).filter_by(room_id=room.id, user_id=member_id, status=PENDING) \
          .update({"status": MEMBER})
    if not n:
        raise HTTPException(status_code=404, detail="Заявка не найдена")
    db.commit()
    return _card(db, room, user["id"])


@router.delete("/{code}/requests/{member_id}")
def decline_request(code: str, member_id: int, db: Session = Depends(get_db), user: dict = Depends(get_current_user)):
    room = _room(db, code)
    _own(room, user, "Отклонять заявки")
    db.query(models.RoomMember).filter_by(room_id=room.id, user_id=member_id, status=PENDING).delete()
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
    card = _card(db, room, user["id"])
    if room.is_private and not card["is_member"]:
        # закрытая комната: таблицу видят только участники
        return {"room": card, "season": None, "tournament_id": tournament_id, "rows": [], "hidden": True}
    members = (db.query(models.User)
               .join(models.RoomMember, models.RoomMember.user_id == models.User.user_id)
               .filter(models.RoomMember.room_id == room.id, models.RoomMember.status == MEMBER).all())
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
    return {"room": card, "season": season, "tournament_id": tournament_id, "rows": rows, "hidden": False}
