"""Места квалифаеров в сетке. На экране везде просто «Квалифаер», а внутри у каждого места свой игрок.

Прогноз хранится по ID игрока, поэтому на каждое место первого круга есть своя запись: external_key = 'qualifier:<место>'.
Приложение различает игроков по имени, поэтому к слову «Квалифаер» дописан номер места невидимыми знаками.
Стала известна фамилия: игрок встаёт на это место, и прогнозы на квалифаера переходят к нему (swap_in).
"""
from __future__ import annotations

import re
from typing import Optional

from sqlalchemy import or_, text
from sqlalchemy.orm import Session

from database.models import BracketMatch, BracketPick, Player, Tournament
from services import bracket_v2

KEY = "qualifier:"
TOUR = "Q"
RU, EN = "Квалифаер", "Qualifier"
_WORD = re.compile(r"(qualifier|квалифа[йи]?ер|квалификант)(ка)?[\s\-#№]*\d*", re.I)
_ZERO, _ONE = "\u200b", "\u200c"  # невидимые знаки: номер места в двоичном виде


def is_qualifier(p: Optional[Player]) -> bool:
    return p is not None and ((p.external_key or "").startswith(KEY) or any(
        _WORD.fullmatch((n or "").strip()) for n in (p.name_en, p.name_ru)))


def place_of(m: BracketMatch, side: int) -> int:
    return 2 * m.position - 2 + side


def label(p: Player) -> str:
    """Имя для мини-аппа: выглядит как «Квалифаер», но у каждого места своё."""
    place = (p.external_key or "").removeprefix(KEY)
    return RU + "".join(_ONE if c == "1" else _ZERO for c in f"{int(place):b}") if place.isdigit() else RU


def place_in(name: str) -> Optional[int]:
    marks = name.strip().removeprefix(RU)
    return int("".join("1" if c == _ONE else "0" for c in marks), 2) if marks and set(marks) <= {_ZERO, _ONE} else None


def own(db: Session, place: int) -> int:
    """ID квалифаера этого места. Запись, заведённую раньше руками, оставляем в справочнике как первую."""
    found = db.query(Player.id).filter(Player.external_key == f"{KEY}{place}").scalar()
    if found:
        return found
    db.execute(text("SELECT pg_advisory_xact_lock(724602)"))  # тот же замок, что у всех, кто заводит игроков
    have = {k: i for k, i in db.query(Player.external_key, Player.id).filter(Player.external_key.like(f"{KEY}%"))}
    for n in {1, place}:
        if f"{KEY}{n}" in have:
            continue
        p = None
        if n == 1:
            words = (EN, EN.lower(), RU, RU.lower())
            p = (db.query(Player).filter(Player.external_key.is_(None), or_(Player.name_en.in_(words), Player.name_ru.in_(words)))
                 .order_by(Player.id).first())
        if p is None:
            p = Player()
            db.add(p)
        p.external_key, p.name_en, p.name_ru, p.tour = f"{KEY}{n}", EN, RU, TOUR
        db.flush()
        have[f"{KEY}{n}"] = p.id
    return have[f"{KEY}{place}"]


def listed():
    """Условие для справочника: «Квалифаер» в нём один, остальные места служебные."""
    return Player.external_key.is_(None) | Player.external_key.notlike(f"{KEY}%") | (Player.external_key == f"{KEY}1")


def swap_in(db: Session, t: Tournament, path: dict, m: BracketMatch, old: int, new: int, move_picks: bool) -> None:
    """Вместо старого игрока новый на всём его пути по сетке, начиная с этого матча. Идём по местам, а не по ID:
    раньше один и тот же «Квалифаер» мог стоять на нескольких."""
    position = m.position
    for r in range(m.round_no, bracket_v2.rounds_count(t.draw_size) + 1):
        slot = path[r, position]
        for col in ("player1_id", "player2_id", "winner_id") if r > m.round_no else ("winner_id",):
            if getattr(slot, col) == old:
                setattr(slot, col, new)
        if move_picks:
            db.query(BracketPick).filter_by(tournament_id=t.id, round_no=r, position=position, player_id=old).update(
                {"player_id": new}, synchronize_session=False)
        position = (position + 1) // 2


def separate(db: Session, t: Tournament, matches: list[BracketMatch]) -> bool:
    """Каждому месту, где стоит «Квалифаер», свой игрок. На экране ничего не меняется."""
    first = [m for m in matches if m.round_no == 1]
    ids = {i for m in first for i in (m.player1_id, m.player2_id) if i}
    who = {p.id for p in db.query(Player).filter(Player.id.in_(ids)) if is_qualifier(p)} if ids else set()
    path = {(m.round_no, m.position): m for m in matches}
    changed = False
    for m in first:
        for side in (1, 2):
            old = getattr(m, f"player{side}_id")
            if old in who and old != (new := own(db, place_of(m, side))):
                swap_in(db, t, path, m, old, new, True)
                setattr(m, f"player{side}_id", new)
                changed = True
    if changed:
        db.flush()
    return changed
