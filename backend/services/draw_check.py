"""Сверка нашей сетки с официальной: что отличается, сообщение админам и кнопка «Взять из PDF».

Содержимое файла draw_feed запоминает в Tournament.draw_feed["seen"], поэтому сравниваем в любой момент и без запросов:
админ поправил матч, и отличие сразу пропало. Сама сетка отсюда меняется только по кнопке.
"""
from __future__ import annotations

import logging
from datetime import datetime, timedelta, timezone
from html import escape
from typing import Optional

from fastapi import HTTPException
from sqlalchemy.orm import Session

from database.models import BracketMatch, BracketPick, DrawPost, Player, Tournament, TournamentStatus, User
from services import bracket_v2, bracket_v2_public
from services.player_directory import _NOT_PLAYER
from services.prediction_share import SITE, ShareError, _call
from services.site_schedule import _tokens
from utils import cache

logger = logging.getLogger(__name__)

QUIET = timedelta(minutes=10)   # сетку сейчас правят руками: дождёмся, пока закончат
SHOW = 15


def _matches(db: Session, t: Tournament) -> list[BracketMatch]:
    return (db.query(BracketMatch).filter_by(tournament_id=t.id)
            .order_by(BracketMatch.round_no, BracketMatch.position).all())


def _placeholder(p: Optional[Player]) -> bool:
    return p is not None and bool(_NOT_PLAYER.search(p.name_en) or _NOT_PLAYER.search(p.name_ru or ""))


def differences(db: Session, t: Tournament, matches: Optional[list[BracketMatch]] = None) -> list[dict]:
    """Отличия по порядку сетки. quiet: итог матча, которого у нас ещё нет. В админке он виден, но писать о нём незачем."""
    feed = t.draw_feed or {}
    seen = feed.get("seen")
    if not seen or feed.get("off") or len(seen["slots"]) != t.draw_size:
        return []
    matches = _matches(db, t) if matches is None else matches
    ids = {i for m in matches for i in (m.player1_id, m.player2_id, m.winner_id) if i}
    ids |= {s["id"] for s in seen["slots"] if isinstance(s, dict)}
    players = {p.id: p for p in db.query(Player).filter(Player.id.in_(ids))} if ids else {}
    name = lambda i: (players[i].name_ru or players[i].name_en) if i in players else "игрок удалён"  # noqa: E731
    out: list[dict] = []

    def add(m: BracketMatch, side: int, kind: str, ours: str, theirs: str, sign: str, quiet: bool = False) -> None:
        out.append({"key": f"{m.round_no}.{m.position}.{side}:{kind}:{sign}", "match_id": m.id, "kind": kind, "side": side,
                    "label": f"{bracket_v2.round_label(t.draw_size, m.round_no)}, матч {m.position}",
                    "ours": ours, "theirs": theirs, "quiet": quiet})

    wins = {(r, p): w for r, p, w, *_ in seen["wins"]}
    for m in matches:
        if m.round_no == 1:
            for side in (1, 2):
                there = seen["slots"][2 * m.position - 3 + side]
                here, seed = getattr(m, f"player{side}_id"), getattr(m, f"seed{side}")
                empty = "bye" if m.status == "bye" else "пусто"
                if there is None:
                    continue  # место квалифаера: в источнике ещё не известно, кто там
                if there == "bye":
                    if here or m.status != "bye":
                        add(m, side, "bye", name(here) if here else empty, "bye", f"{here}")
                elif here is None or here != there["id"] and sorted(_tokens(name_en(players, here))) != sorted(_tokens(there["name"])):
                    shown = name(there["id"]) if there["id"] in players else there["name"]
                    add(m, side, "player", name(here) if here else empty, f"{there['seed']} {shown}" if there["seed"] else shown,
                        f"{here}>{there['id']}")
                elif (seed or "").strip() != (there["seed"] or ""):
                    add(m, side, "seed", f"{name(here)}, {seed or 'без посева'}", there["seed"] or "без посева", f"{seed}>{there['seed']}")
        won = wins.get((m.round_no, m.position))
        if won in (m.player1_id, m.player2_id) and won and won != m.winner_id:
            add(m, 0, "winner", f"победитель {name(m.winner_id)}" if m.winner_id else "нет победителя", f"победитель {name(won)}",
                f"{m.winner_id}>{won}", quiet=m.winner_id is None)
    return out


def name_en(players: dict[int, Player], pid: int) -> str:
    return players[pid].name_en if pid in players else ""


# ---------- «Взять из PDF» ----------

def _swap_in(db: Session, t: Tournament, path: dict, m: BracketMatch, old: int, new: int, move_picks: bool) -> None:
    """Вместо старого игрока новый на всём его пути по сетке. Идём по местам, а не по ID: «Квалифаер» бывает сразу на нескольких."""
    position = m.position
    for r in range(1, bracket_v2.rounds_count(t.draw_size) + 1):
        slot = path[r, position]
        for col in ("player1_id", "player2_id", "winner_id"):
            if getattr(slot, col) == old:
                setattr(slot, col, new)
        if move_picks:
            db.query(BracketPick).filter_by(tournament_id=t.id, round_no=r, position=position, player_id=old).update(
                {"player_id": new}, synchronize_session=False)
        position = (position + 1) // 2


def apply(db: Session, t: Tournament, keys: list[str]) -> list[BracketMatch]:
    """Исправить выбранные отличия. Коммитит вызывающий. Возвращает изменённые матчи."""
    matches = _matches(db, t)
    known = {d["key"]: d for d in differences(db, t, matches)}
    if not keys or any(k not in known for k in keys):
        raise HTTPException(409, "Сетка уже изменилась. Обнови страницу и посмотри отличия ещё раз")
    todo = [known[k] for k in known if k in set(keys)]
    seen, by_id = t.draw_feed["seen"], {m.id: m for m in matches}
    path = {(m.round_no, m.position): m for m in matches}
    there = lambda m, side: seen["slots"][2 * m.position - 3 + side]  # noqa: E731
    now = {(m.position, n): getattr(m, f"player{n}_id") for m in matches if m.round_no == 1 for n in (1, 2)}
    after = dict(now)
    for d in todo:
        if d["kind"] in ("player", "bye"):
            m = by_id[d["match_id"]]
            new = there(m, d["side"])
            after[m.position, d["side"]] = new["id"] if d["kind"] == "player" else None
    for place, new in after.items():
        twin = next((p for p, i in after.items() if i == new and p != place), None)
        if new and new != now[place]:
            if db.get(Player, new) is None:
                raise HTTPException(409, "Этого игрока больше нет в справочнике. Нажми «Обновить сейчас» в настройках турнира")
            if twin:
                raise HTTPException(409, f"{_name(db, new)} у нас стоит ещё и в матче {twin[0]}. Исправь это место вместе с ним")

    closed = bracket_v2_public.effective_status(t) in ("CLOSED", "COMPLETED")
    touched: dict[int, BracketMatch] = {}
    for d in todo:
        m, side = by_id[d["match_id"]], d["side"]
        touched[m.id] = m
        if d["kind"] == "seed":
            setattr(m, f"seed{side}", there(m, side)["seed"])
        elif d["kind"] in ("player", "bye"):
            old, new = now[m.position, side], after[m.position, side]
            if m.status == "bye":
                bracket_v2.set_result(db, m, None, None, "scheduled")
            held = db.get(Player, old) if old else None
            # Снялся, вместо него другой: новый занимает весь его путь. Переставили местами: путь начинается заново
            if old and new and (_placeholder(held) or old not in after.values()):
                _swap_in(db, t, path, m, old, new, closed or _placeholder(held))
            else:
                bracket_v2.set_players(db, m, *((new, m.player2_id) if side == 1 else (m.player1_id, new)))
            setattr(m, f"seed{side}", there(m, side)["seed"] if new else None)
        db.flush()
    for m in touched.values():
        if m.round_no == 1 and "bye" in (there(m, 1), there(m, 2)) and (m.player1_id is None) != (m.player2_id is None):
            bracket_v2.set_result(db, m, m.player1_id or m.player2_id, None, "bye")
    results = {(r, p): rest for r, p, *rest in seen["wins"]}
    for d in todo:
        m = by_id[d["match_id"]]
        if d["kind"] == "winner":
            from services.draw_feed import bracket_score
            won, score, status = results[m.round_no, m.position]
            if won in (m.player1_id, m.player2_id):
                bracket_v2.set_result(db, m, won, bracket_score(score, flip=won != m.player1_id), status)
                db.flush()
    for m in touched.values():
        m.source = "manual"
    db.flush()
    bracket_v2_public.recalc_scores(db, t)
    cache.mark(db, "lb", "tournaments")
    return list(touched.values())


def _name(db: Session, pid: int) -> str:
    p = db.get(Player, pid)
    return p.name_ru or p.name_en


# ---------- сообщение админам ----------

def _listed(rows: list[str]) -> str:
    more = [f"и ещё {len(rows) - SHOW}"] if len(rows) > SHOW else []
    return "\n".join(f"• {escape(x)}" for x in rows[:SHOW] + more)


def _message(t: Tournament, fresh: list[dict], total: int, filled: list[str]) -> str:
    where = t.draw_feed["seen"]["where"]
    title = escape(f"{t.name} {t.tag}" if t.tag and t.tag not in t.name else t.name)
    parts = []
    if fresh:
        parts.append(f"✏️ <b>Сетка отличается от {where}</b>\n{title}\n"
                     + _listed([f"{d['label']}: в {where} {d['theirs']}, у нас {d['ours']}" for d in fresh]))
        rest = f" Всего отличий: {total}." if total > len(fresh) else ""
        parts.append(f'Сам я ничего не менял.{rest} <a href="{SITE}/admin/tournaments/{t.id}">Посмотреть и поправить</a>')
    if filled:
        parts.append((f"🎾 <b>В сетку добавлены игроки</b>\n{title}\n" if not fresh else "Пустые места заполнены:\n") + _listed(filled))
    return "\n\n".join(parts)


def _notify(db: Session, t: Tournament, users: list[int], now: datetime) -> None:
    matches = _matches(db, t)
    diffs = [d for d in differences(db, t, matches) if not d["quiet"]]
    feed = t.draw_feed or {}
    told, filled = feed.get("told") or [], feed.get("filled") or []
    fresh = [d for d in diffs if d["key"] not in told]
    post = db.get(DrawPost, t.id)
    if filled and post and post.state in ("new", "sent") and now.date() <= t.start_date + timedelta(days=1):
        filled = []  # придёт новый пост с сеткой, в нём написано, что изменилось
    if fresh:
        places = [s for s in feed["seen"]["slots"] if isinstance(s, dict)]
        ours = sum(bool(p) for m in matches if m.round_no == 1 for p in (m.player1_id, m.player2_id))
        last = max((m.updated_at for m in matches if m.locked and m.updated_at), default=None)
        if ours < len(places) * 0.6 or last and now - last < QUIET:
            return  # сетку ещё заполняют
    delivered = False
    if fresh or filled:
        text = _message(t, fresh, len(diffs), filled)
        for user_id in users:
            try:
                _call("sendMessage", {"chat_id": user_id, "text": text, "parse_mode": "HTML", "disable_web_page_preview": "true"})
                delivered = True
            except ShareError as e:  # один админ закрыл бота, остальным пишем
                logger.error(f"draw check {user_id}: {e}")
        if not delivered:
            return
    keys = [d["key"] for d in diffs]  # исправленное забываем: появится снова, напишем снова
    if delivered or keys != told or feed.get("filled"):
        # Пока слали, админ мог выключить обновление: берём состояние заново
        t = db.query(Tournament).filter_by(id=t.id).populate_existing().with_for_update().one()
        t.draw_feed = {**(t.draw_feed or {}), "told": keys, "filled": []}
    db.commit()


def run(db: Session, now: Optional[datetime] = None) -> None:
    now = now or datetime.now(timezone.utc)
    users = [i for (i,) in db.query(User.user_id).filter(User.notify_draws.is_(True), User.user_id > 0)]
    if not users:
        return
    ids = [i for (i,) in db.query(Tournament.id).filter(
        Tournament.bracket_mode == "v2", Tournament.status != TournamentStatus.COMPLETED, Tournament.draw_size.isnot(None),
        Tournament.end_date >= now.date() - timedelta(days=1)).order_by(Tournament.start_date, Tournament.id)]
    for tid in ids:
        try:
            t = db.get(Tournament, tid)
            if (t.draw_feed or {}).get("seen") and not t.draw_feed.get("off"):
                _notify(db, t, users, now)
        except Exception as e:  # один турнир не должен останавливать остальные
            db.rollback()
            logger.error(f"[T{tid}] draw check: {type(e).__name__}: {e}")
