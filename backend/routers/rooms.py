"""Комнаты друзей: создать, позвать по ссылке, своя таблица по турнирам и сезону.

Код комнаты попадает в ссылку-приглашение (сайт /rooms/<код>, бот ?startapp=room_<код>).
Смотреть комнату можно и без входа (превью для приглашения), вступать и управлять только со входом.
Открытая комната: вступить может любой, она видна в каталоге. Закрытая: вступление по заявке,
создатель одобряет, таблицу видят только участники, в каталоге её нет.
Комната за задания (by_tasks): видна всем в каталоге, но закрыта, войти можно только выполнив задания.
Её создаёт и ведёт админ в админке. Самих заданий пока нет, поэтому вход закрыт всем (см. join_room).
"""
import secrets
from datetime import datetime, timedelta, timezone
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field
from sqlalchemy import func
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from database import models
from database.db import get_db
from utils.admin_auth import require_admin
from utils.auth import get_current_user, get_optional_user
from utils.profanity import has_profanity

router = APIRouter()
admin_router = APIRouter()  # /admin/rooms: жалобы и удаление

MAX_ROOMS_PER_OWNER = 10   # сколько комнат один человек может создать
MAX_MEMBERS = 300          # сколько людей в одной комнате
# Защита от спама
MAX_CREATE_PER_HOUR = 3    # новых комнат в час от одного человека
MAX_JOINS_PER_MINUTE = 5   # вступлений/заявок в минуту от одного человека
MAX_PENDING = 20           # одновременно висящих заявок у одного человека
CODE_ALPHABET = "abcdefghjkmnpqrstuvwxyz23456789"  # без похожих символов (l/1, o/0)


MEMBER, PENDING = "member", "pending"


class RoomIn(BaseModel):
    name: str = Field(min_length=1, max_length=60)
    is_private: bool = False


class ReportIn(BaseModel):
    reason: Optional[str] = Field(None, max_length=200)


class TransferIn(BaseModel):
    user_id: int


def _new_code(db: Session) -> str:
    for _ in range(10):
        code = "".join(secrets.choice(CODE_ALPHABET) for _ in range(8))
        if not db.query(models.Room.id).filter_by(code=code).first():
            return code
    raise HTTPException(status_code=500, detail="Не получилось придумать код, попробуй ещё раз")


def _ago(**kw) -> datetime:
    return datetime.now(timezone.utc) - timedelta(**kw)


class RoomPatch(BaseModel):
    name: Optional[str] = Field(None, min_length=1, max_length=60)
    is_private: Optional[bool] = None


class TaskRoomIn(BaseModel):
    name: str = Field(min_length=1, max_length=60)
    description: Optional[str] = Field(None, max_length=500)
    description_en: Optional[str] = Field(None, max_length=500)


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
    is_owner = _is_owner(room, user_id)
    card = {
        "code": room.code,
        "name": room.name,
        "owner_id": room.owner_id,
        "owner_name": _name(owner) if owner else "",
        "members_count": _members_count(db, room.id),
        "is_private": bool(room.is_private),
        "by_tasks": bool(room.by_tasks),
        "description": room.description,
        "description_en": room.description_en,
        "is_member": status == MEMBER,
        "is_pending": status == PENDING,
        "is_owner": is_owner,
    }
    if is_owner:
        card["requests"] = _requests(db, room.id)
    return card


def _is_owner(room: models.Room, user_id: int) -> bool:
    """Комнатой за задания управляют только из админки, поэтому создателя в приложении у неё нет."""
    return room.owner_id == user_id and not room.by_tasks


def _own(room: models.Room, user: dict, what: str) -> None:
    if not _is_owner(room, user["id"]):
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
    """Каталог: комнаты за задания, потом открытые от больших к маленьким. Можно искать по названию."""
    members = (db.query(models.RoomMember.room_id, func.count(models.RoomMember.id).label("n"))
               .filter(models.RoomMember.status == MEMBER)
               .group_by(models.RoomMember.room_id).subquery())
    query = (db.query(models.Room)
             .outerjoin(members, members.c.room_id == models.Room.id)
             .filter(models.Room.by_tasks.is_(True)
                     | (models.Room.is_private.is_(False) & members.c.n.isnot(None))))
    if q.strip():
        query = query.filter(models.Room.name.ilike(f"%{q.strip()}%"))
    rooms = query.order_by(models.Room.by_tasks.desc(), func.coalesce(members.c.n, 0).desc(), models.Room.created_at.desc()).limit(30).all()
    return [_card(db, r, user["id"]) for r in rooms]


@router.get("/rating")
def rooms_rating(
    tournament_id: Optional[int] = Query(None, description="Рейтинг по одному турниру; без него — сезон"),
    year: Optional[int] = Query(None, description="Год сезона, по умолчанию текущий"),
    db: Session = Depends(get_db),
    user: dict = Depends(get_optional_user),
):
    """Рейтинг комнат: сумма очков всех участников комнаты за турнир или сезон.

    Комната попадает в рейтинг, если хоть один участник играл. Средний балл — на сыгравшего.
    """
    q = (db.query(models.RoomMember.room_id,
                  func.coalesce(func.sum(models.UserScore.score), 0),
                  func.coalesce(func.sum(models.UserScore.correct_picks), 0),
                  func.count(func.distinct(models.UserScore.user_id)))
         .join(models.UserScore, models.UserScore.user_id == models.RoomMember.user_id)
         .filter(models.RoomMember.status == MEMBER))
    if tournament_id is not None:
        q = q.filter(models.UserScore.tournament_id == tournament_id)
        season = None
    else:
        season = year or datetime.now(timezone.utc).year
        q = q.join(models.Tournament, models.Tournament.id == models.UserScore.tournament_id) \
             .filter(models.Tournament.month.like(f"%.{season}"))
    sums = {rid: (int(s), int(c), int(n)) for rid, s, c, n in q.group_by(models.RoomMember.room_id).all() if n}

    mine = set()
    if user["id"]:
        mine = {rid for (rid,) in db.query(models.RoomMember.room_id)
                .filter_by(user_id=user["id"], status=MEMBER).all()}
    rooms = {r.id: r for r in db.query(models.Room).filter(models.Room.id.in_(list(sums) or [0])).all()}
    counts = dict(db.query(models.RoomMember.room_id, func.count(models.RoomMember.id))
                  .filter(models.RoomMember.room_id.in_(list(sums) or [0]), models.RoomMember.status == MEMBER)
                  .group_by(models.RoomMember.room_id).all())

    rows = []
    for rid, (score, correct, played) in sums.items():
        r = rooms.get(rid)
        if not r:
            continue
        rows.append({"code": r.code, "name": r.name, "is_private": bool(r.is_private),
                     "by_tasks": bool(r.by_tasks), "members_count": int(counts.get(rid, 0)), "played": played,
                     "score": score, "correct_picks": correct, "avg": round(score / played, 1),
                     "is_mine": rid in mine})
    rows.sort(key=lambda x: (-x["score"], -x["avg"], x["name"].lower()))
    rank, prev = 0, None
    for i, x in enumerate(rows):
        if x["score"] != prev:
            rank, prev = i + 1, x["score"]
        x["rank"] = rank
    top = rows[:100]
    extra = [x for x in rows[100:] if x["is_mine"]]  # свои комнаты видно, даже если они ниже сотни
    return {"season": season, "tournament_id": tournament_id, "rows": top + extra, "total": len(rows)}


def _add_room(db: Session, user: dict, **fields) -> models.Room:
    for _ in range(5):
        room = models.Room(code=_new_code(db), owner_id=user["id"], **fields)
        db.add(room)
        try:
            db.flush()
            return room
        except IntegrityError:
            db.rollback()
            _ensure_user(db, user)
    raise HTTPException(status_code=500, detail="Не получилось создать комнату, попробуй ещё раз")


@router.post("")
def create_room(body: RoomIn, db: Session = Depends(get_db), user: dict = Depends(get_current_user)):
    name = _clean_name(body.name)
    owned = db.query(func.count(models.Room.id)).filter_by(owner_id=user["id"], by_tasks=False).scalar() or 0
    if owned >= MAX_ROOMS_PER_OWNER:
        raise HTTPException(status_code=400, detail=f"Можно создать не больше {MAX_ROOMS_PER_OWNER} комнат")
    recent = db.query(func.count(models.Room.id)) \
        .filter(models.Room.owner_id == user["id"], models.Room.by_tasks.is_(False),
                models.Room.created_at > _ago(hours=1)).scalar() or 0
    if recent >= MAX_CREATE_PER_HOUR:
        raise HTTPException(status_code=429, detail="Слишком много новых комнат подряд, попробуй через час")
    _ensure_user(db, user)
    room = _add_room(db, user, name=name, is_private=body.is_private)
    db.add(models.RoomMember(room_id=room.id, user_id=user["id"], status=MEMBER))
    db.commit()
    return _card(db, room, user["id"])


@router.get("/{code}")
def room_info(code: str, db: Session = Depends(get_db), user: dict = Depends(get_optional_user)):
    return _card(db, _room(db, code), user["id"])


@router.post("/{code}/join")
def join_room(code: str, db: Session = Depends(get_db), user: dict = Depends(get_current_user)):
    """Открытая — сразу в комнате; закрытая — заявка, ждёт создателя; за задания — пока закрыта для всех."""
    room = _room(db, code)
    if _status(db, room.id, user["id"]) is None:
        if room.by_tasks:  # здесь появится проверка заданий: выполнены — статус MEMBER, без заявки
            raise HTTPException(status_code=403, detail="Вход за задания ещё не открыт")
        if _members_count(db, room.id) >= MAX_MEMBERS:
            raise HTTPException(status_code=400, detail="В комнате уже максимум участников")
        mine = db.query(models.RoomMember).filter(models.RoomMember.user_id == user["id"])
        if mine.filter(models.RoomMember.joined_at > _ago(minutes=1)).count() >= MAX_JOINS_PER_MINUTE:
            raise HTTPException(status_code=429, detail="Слишком часто, подожди минуту")
        if room.is_private and mine.filter(models.RoomMember.status == PENDING).count() >= MAX_PENDING:
            raise HTTPException(status_code=429, detail="У тебя уже много заявок без ответа, дождись решения по ним")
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
    if _is_owner(room, user["id"]):
        raise HTTPException(status_code=400, detail="Создатель не может выйти: сначала передай комнату другому участнику или удали её")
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


@router.post("/{code}/transfer")
def transfer_room(code: str, body: TransferIn, db: Session = Depends(get_db), user: dict = Depends(get_current_user)):
    """Передать комнату другому участнику; бывший создатель остаётся участником и может выйти."""
    room = _room(db, code)
    _own(room, user, "Передать комнату")
    if body.user_id == user["id"] or not _is_member(db, room.id, body.user_id):
        raise HTTPException(status_code=400, detail="Передать можно только другому участнику комнаты")
    room.owner_id = body.user_id
    db.commit()
    return _card(db, room, user["id"])


@router.post("/{code}/new-link")
def new_link(code: str, db: Session = Depends(get_db), user: dict = Depends(get_current_user)):
    """Новая ссылка-приглашение: старая перестаёт работать."""
    room = _room(db, code)
    _own(room, user, "Менять ссылку")
    room.code = _new_code(db)
    db.commit()
    return _card(db, room, user["id"])


@router.post("/{code}/report")
def report_room(code: str, body: ReportIn, db: Session = Depends(get_db), user: dict = Depends(get_current_user)):
    room = _room(db, code)
    if room.owner_id == user["id"]:
        raise HTTPException(status_code=400, detail="На свою комнату жаловаться нельзя")
    _ensure_user(db, user)
    if not db.query(models.RoomReport.id).filter_by(room_id=room.id, reporter_id=user["id"]).first():
        db.add(models.RoomReport(room_id=room.id, reporter_id=user["id"], reason=(body.reason or "").strip()[:200] or None))
        db.commit()
    return {"ok": True}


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
    _own(room, user, "Удалить комнату")
    db.query(models.RoomMember).filter_by(room_id=room.id).delete()
    db.delete(room)
    db.commit()
    return {"ok": True}


@router.delete("/{code}/members/{member_id}")
def remove_member(code: str, member_id: int, db: Session = Depends(get_db), user: dict = Depends(get_current_user)):
    room = _room(db, code)
    _own(room, user, "Убирать участников")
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
             "is_owner": _is_owner(room, m.user_id), "is_me": m.user_id == user["id"]}
            for m in members]
    rows.sort(key=lambda r: (-r["score"], -r["correct_picks"], r["username"].lower()))
    rank, prev = 0, None
    for i, r in enumerate(rows):
        if (r["score"], r["correct_picks"]) != prev:
            rank, prev = i + 1, (r["score"], r["correct_picks"])
        r["rank"] = rank
    return {"room": card, "season": season, "tournament_id": tournament_id, "rows": rows, "hidden": False}


# ---------- Админка: комнаты с жалобами, удаление, комнаты за задания ----------

@admin_router.get("")
def admin_rooms(q: str = Query("", max_length=60), db: Session = Depends(get_db), _: int = Depends(require_admin)):
    """Все комнаты: с жалобами сверху."""
    reports = (db.query(models.RoomReport.room_id, func.count(models.RoomReport.id).label("n"))
               .group_by(models.RoomReport.room_id).subquery())
    query = db.query(models.Room, func.coalesce(reports.c.n, 0)).outerjoin(reports, reports.c.room_id == models.Room.id)
    if q.strip():
        query = query.filter(models.Room.name.ilike(f"%{q.strip()}%") | (models.Room.code == q.strip().lower()))
    rows = query.order_by(func.coalesce(reports.c.n, 0).desc(), models.Room.created_at.desc()).limit(200).all()
    out = []
    for room, n in rows:
        card = _card(db, room, 0)
        reasons = [r for (r,) in db.query(models.RoomReport.reason)
                   .filter(models.RoomReport.room_id == room.id, models.RoomReport.reason.isnot(None))
                   .order_by(models.RoomReport.created_at.desc()).limit(5).all()]
        out.append({**card, "reports": int(n), "reasons": reasons,
                    "created_at": room.created_at.isoformat() if room.created_at else None})
    return out


def _task_fields(body: TaskRoomIn) -> dict:
    return {"name": _clean_name(body.name),
            "description": (body.description or "").strip() or None,
            "description_en": (body.description_en or "").strip() or None}


@admin_router.post("")
def admin_create_task_room(body: TaskRoomIn, db: Session = Depends(get_db), admin_id: int = Depends(require_admin)):
    """Комната за задания. Админ в неё не вступает: в розыгрыше и таблице только игроки."""
    fields = _task_fields(body)
    user = {"id": admin_id}
    _ensure_user(db, user)
    room = _add_room(db, user, is_private=True, by_tasks=True, **fields)
    db.commit()
    return _card(db, room, 0)


@admin_router.patch("/{code}")
def admin_update_task_room(code: str, body: TaskRoomIn, db: Session = Depends(get_db), _: int = Depends(require_admin)):
    room = _room(db, code)
    if not room.by_tasks:
        raise HTTPException(status_code=400, detail="Менять здесь можно только комнаты за задания")
    for k, v in _task_fields(body).items():
        setattr(room, k, v)
    db.commit()
    return _card(db, room, 0)


@admin_router.post("/{code}/dismiss")
def admin_dismiss(code: str, db: Session = Depends(get_db), _: int = Depends(require_admin)):
    """Жалобы разобраны, комната в порядке."""
    room = _room(db, code)
    db.query(models.RoomReport).filter_by(room_id=room.id).delete()
    db.commit()
    return {"ok": True}


@admin_router.delete("/{code}")
def admin_delete(code: str, db: Session = Depends(get_db), _: int = Depends(require_admin)):
    room = _room(db, code)
    db.delete(room)
    db.commit()
    return {"ok": True}
