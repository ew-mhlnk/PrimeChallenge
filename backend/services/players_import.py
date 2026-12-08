"""Наполнение справочника игроков из листа DICTIONARY Google-таблицы.

Колонки листа (как их читает tennis_service.load_dictionary_from_sheets):
A — полное имя EN, D — короткое имя EN, F — флаг, J — имя RU.
Игрок ищется по имени EN без учёта регистра. Уже заполненные в админке поля не перезаписываются.
"""
from __future__ import annotations

from sqlalchemy import func
from sqlalchemy.orm import Session

from database.models import Player


def parse_dictionary_rows(rows: list[list[str]]) -> list[dict]:
    """Кроме основных колонок берём все варианты имени из строки (у ATP, WTA и API игрок пишется по-разному).
    Вариантом считается ячейка с буквами, кроме флага (F) и русского имени (J), которая встречается
    только в одной строке: значения вроде 'ATP' или страны повторяются у многих и в варианты не попадают."""
    def cells(row):
        return [c.strip() if c else "" for c in row]

    seen_in = {}
    for n, row in enumerate(rows[1:]):
        for v in {alias_key(c) for c in cells(row) if c}:
            seen_in.setdefault(v, set()).add(n)

    out, seen = [], set()
    for n, row in enumerate(rows[1:]):
        c = cells(row)
        cell = lambda i: c[i] if len(c) > i else ""  # noqa: E731
        name_en = cell(0) or cell(3)
        if not name_en or name_en.lower() in seen:
            continue
        seen.add(name_en.lower())
        item = {"name_en": name_en, "name_ru": cell(9) or None, "country": cell(5) or None}
        variants = []
        for i, v in enumerate(c):
            k = alias_key(v)
            if i in (5, 9) or not v or k == alias_key(name_en) or len(k) < 4:
                continue
            if not any(ch.isalpha() for ch in v) or len(seen_in.get(k, ())) > 1:
                continue
            if k not in {alias_key(x) for x in variants}:
                variants.append(v)
        if variants:
            item["aliases"] = variants
        out.append(item)
    return out


# ---------- другие написания имени ----------

def alias_key(name: str | None) -> str:
    return " ".join((name or "").strip().lower().split())


def add_alias(db: Session, player: Player, name: str) -> bool:
    """Запомнить написание имени за игроком. Если оно уже чьё-то или совпадает с основным именем, ничего не делаем."""
    from database.models import PlayerAlias
    key = alias_key(name)
    if not key or key in (alias_key(player.name_en), alias_key(player.name_ru)):
        return False
    if db.query(PlayerAlias.id).filter(PlayerAlias.alias == key).first():
        return False
    if db.query(Player.id).filter(Player.id != player.id, (func.lower(Player.name_en) == key)
                                  | (func.lower(Player.name_ru) == key)).first():
        return False  # так зовут другого игрока
    db.add(PlayerAlias(player_id=player.id, alias=key))
    db.flush()
    return True


def aliases_of(db: Session, player_id: int) -> list[str]:
    from database.models import PlayerAlias
    return [a for (a,) in db.query(PlayerAlias.alias).filter(PlayerAlias.player_id == player_id)
            .order_by(PlayerAlias.alias)]


def import_players(db: Session, items: list[dict]) -> dict:
    created = updated = unchanged = 0
    for it in items:
        it = dict(it)
        aliases = it.pop("aliases", [])
        p = db.query(Player).filter(func.lower(Player.name_en) == it["name_en"].lower()).first()
        if p is None:
            p = Player(**it)
            db.add(p)
            db.flush()
            for a in aliases:
                add_alias(db, p, a)
            created += 1
            continue
        for a in aliases:
            add_alias(db, p, a)
        changed = False
        for k in ("name_ru", "country"):
            if it.get(k) and not getattr(p, k):
                setattr(p, k, it[k])
                changed = True
        if changed:
            updated += 1
        else:
            unchanged += 1
    return {"created": created, "updated": updated, "unchanged": unchanged, "total": len(items)}


def load_dictionary_rows() -> list[list[str]]:
    from config import GOOGLE_SHEET_ID
    from services.tennis_service import get_google_client

    client = get_google_client()
    if not client:
        raise RuntimeError("Нет доступа к Google-таблице")
    return client.open_by_key(GOOGLE_SHEET_ID).worksheet("DICTIONARY").get_all_values()


# ---------- порядок в справочнике ----------

def _norm(name: str | None) -> str:
    """'Félix Auger-Aliassime' -> 'felix auger aliassime'."""
    import unicodedata
    if not name:
        return ""
    s = unicodedata.normalize("NFKD", name)
    s = "".join(ch for ch in s if not unicodedata.combining(ch)).lower().replace("ё", "е")
    s = "".join(ch if ch.isalnum() else " " for ch in s)
    return " ".join(s.split())


def duplicate_groups(players: list[Player]) -> list[list[Player]]:
    """Группы записей, похожих на одного человека: совпадает нормализованное EN-имя
    (регистр, диакритика, дефисы, порядок слов) или русское имя."""
    parent = {p.id: p.id for p in players}

    def find(x):
        while parent[x] != x:
            parent[x] = parent[parent[x]]
            x = parent[x]
        return x

    def union(a, b):
        parent[find(a)] = find(b)

    seen: dict[str, int] = {}
    for p in players:
        keys = {"en:" + " ".join(sorted(_norm(p.name_en).split()))}
        if p.name_ru and _norm(p.name_ru):
            keys.add("ru:" + _norm(p.name_ru))
        for k in keys:
            if k in seen:
                union(p.id, seen[k])
            else:
                seen[k] = p.id
    groups: dict[int, list[Player]] = {}
    for p in players:
        groups.setdefault(find(p.id), []).append(p)
    return sorted([sorted(g, key=lambda p: p.id) for g in groups.values() if len(g) > 1],
                  key=lambda g: g[0].name_en.lower())


def _tag_tour(tag: str | None, name: str | None) -> str | None:
    text = f"{tag or ''} {name or ''}".upper()
    if "WTA" in text:
        return "WTA"
    if "ATP" in text:
        return "ATP"
    return None


def guess_tours(db: Session) -> int:
    """Тур (ATP/WTA) для игроков без него: по тегам турниров, где игрок встречался
    (новые сетки по ID, архивные сетки и Daily по имени). Берётся тур, который встречается чаще."""
    from collections import Counter, defaultdict

    from database.models import BracketMatch, DailyMatch, Tournament, TrueDraw

    todo = db.query(Player).filter(Player.tour.is_(None)).all()
    if not todo:
        return 0
    by_name: dict[str, Player] = {}
    for p in todo:
        for n in (p.name_en, p.name_ru):
            if n and _norm(n):
                by_name.setdefault(_norm(n), p)
    votes: dict[int, Counter] = defaultdict(Counter)
    tours = {t.id: _tag_tour(t.tag, t.name) for t in db.query(Tournament).all()}

    for m in db.query(BracketMatch).all():
        tour = tours.get(m.tournament_id)
        for pid in (m.player1_id, m.player2_id):
            if tour and pid:
                votes[pid][tour] += 1
    for r in db.query(TrueDraw.tournament_id, TrueDraw.player1, TrueDraw.player2).all():
        tour = tours.get(r[0])
        for name in r[1:]:
            p = by_name.get(_norm(name))
            if tour and p:
                votes[p.id][tour] += 1
    for m in db.query(DailyMatch).filter(DailyMatch.hidden.is_(False)).all():
        tour = _tag_tour(None, m.tournament)
        if not tour:
            continue
        for pid, name in ((m.player1_id, m.player1), (m.player2_id, m.player2)):
            p_id = pid or (by_name.get(_norm(name)).id if by_name.get(_norm(name)) else None)
            if p_id:
                votes[p_id][tour] += 1

    changed = 0
    for p in todo:
        c = votes.get(p.id)
        if c:
            p.tour = c.most_common(1)[0][0]
            changed += 1
    return changed
