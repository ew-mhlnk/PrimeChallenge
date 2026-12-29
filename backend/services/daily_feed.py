"""Daily Challenge напрямую из API в базу, без Google-таблицы.

Каждые 2 минуты берём матчи за позавчера..завтра и live, раскладываем по daily_matches:
- source='api'   ведёт парсер (сюда же переходят старые строки source='sheet');
- source='admin' матч поправлен вручную (в админке или /manual в боте), парсер его не трогает;
- hidden         матч скрыт (/block или удаление в админке), данные обновляются, но в игре его нет.

Игроки ищутся в справочнике: по ключу API, по другим написаниям имени (player_aliases),
по имени EN/RU и по 'J. Sinner' -> 'Jannik Sinner'. Кого нет, заводим с английским именем:
в админке он появится в фильтре «без русского имени».
"""
from __future__ import annotations

import asyncio
import logging
from datetime import datetime, timedelta
from typing import Optional

import pytz
from sqlalchemy import func, or_, text
from sqlalchemy.orm import Session

from database.models import DailyMatch, Player, PlayerAlias
from services.daily_admin import display_name, recalc_daily
from services.players_import import add_alias, alias_key

logger = logging.getLogger(__name__)

MSK = pytz.timezone("Europe/Moscow")
KEY_PREFIX = "apitennis:"
AUTO_SOURCES = ("api", "sheet")


class PlayerResolver:
    def __init__(self, db: Session):
        self.db = db
        self.cache: dict[tuple, Optional[Player]] = {}
        self.created: list[str] = []

    def resolve(self, name: str, key: Optional[str], tour: Optional[str]) -> Optional[Player]:
        name = (name or "").strip()
        if not name or name.upper() == "TBD":
            return None
        ck = (alias_key(name), key)
        if ck not in self.cache:
            self.cache[ck] = self._resolve(name, key, tour)
        return self.cache[ck]

    def _resolve(self, name: str, key: Optional[str], tour: Optional[str]) -> Player:
        db = self.db
        ext = f"{KEY_PREFIX}{key}" if key else None
        p = db.query(Player).filter(Player.external_key == ext).first() if ext else None
        if p is None:
            p = self._by_name(name)
        if p is None:
            p = Player(name_en=name, external_key=ext, tour=tour)
            db.add(p)
            db.flush()
            self.created.append(name)
            return p
        if ext and not p.external_key and not db.query(Player.id).filter(Player.external_key == ext).first():
            p.external_key = ext
        if tour and not p.tour:
            p.tour = tour
        add_alias(db, p, name)
        return p

    def _by_name(self, name: str) -> Optional[Player]:
        db = self.db
        key = alias_key(name)
        alias = db.query(PlayerAlias).filter(PlayerAlias.alias == key).first()
        if alias:
            return db.get(Player, alias.player_id)
        exact = (db.query(Player)
                 .filter(or_(func.lower(Player.name_en) == key, func.lower(Player.name_ru) == key))
                 .order_by(Player.id).first())
        if exact:
            return exact
        # 'J. Sinner' / 'J. M. Del Potro' -> имя на J, фамилия Sinner; берём, только если такой один
        parts = key.split(" ")
        initials = []
        while parts and len(parts[0].rstrip(".")) == 1 and parts[0].endswith("."):
            initials.append(parts.pop(0)[0])
        if initials and parts:
            surname = " ".join(parts)
            found = (db.query(Player)
                     .filter(func.lower(Player.name_en).like(f"{initials[0]}% {surname}"))
                     .limit(2).all())
            if len(found) == 1:
                return found[0]
        return None


def feed_dates(now: Optional[datetime] = None) -> list[str]:
    now = now or datetime.now(MSK)
    return [(now + timedelta(days=d)).strftime("%Y-%m-%d") for d in (-2, -1, 0, 1)]


def fetch_feed(dates: list[str], live: bool = True, stats: Optional[dict] = None,
               errors: Optional[list] = None) -> tuple[list[dict], set[str]]:
    """Матчи из API в нашем виде. dates_with_data: дни, по которым API что-то вернул
    (только по ним можно чистить исчезнувшие матчи). errors: сюда складываем отказы API."""
    from services.tennis_service import ApiTennisError, fetch_from_api, fetch_live_data, normalize_match

    items: dict[str, dict] = {}
    dates_with_data: set[str] = set()
    for d in dates:
        try:
            raws = fetch_from_api(d) or []
        except ApiTennisError as e:
            logger.error(f"Daily feed {d}: {e}")
            if errors is not None:
                errors.append(str(e))
            continue
        if stats is not None:
            stats[d] = len(raws)
        for raw in raws:
            it = normalize_match(raw)
            if it:
                items[it["id"]] = it
                dates_with_data.add(d)
    try:
        for raw in (fetch_live_data() or []) if live else []:
            it = normalize_match(raw)
            if it:
                items[it["id"]] = it
    except Exception as e:  # live необязателен
        logger.error(f"Live fetch error: {e}")
    return list(items.values()), dates_with_data


def apply_feed(db: Session, items: list[dict], dates_with_data: set[str]) -> dict:
    resolver = PlayerResolver(db)
    created = updated = skipped = 0
    seen = set()
    for it in items:
        seen.add(it["id"])
        m = db.get(DailyMatch, it["id"])
        if m is not None and m.source == "admin":
            skipped += 1
            continue
        p1 = resolver.resolve(it["p1"], it.get("p1_key"), it.get("tour"))
        p2 = resolver.resolve(it["p2"], it.get("p2_key"), it.get("tour"))
        fields = dict(
            tournament=it["tournament"], status=it["status"], round=it["round"], start_time=it["start_time"],
            player1=display_name(p1) if p1 else (it["p1"] or "TBD"),
            player2=display_name(p2) if p2 else (it["p2"] or "TBD"),
            player1_id=p1.id if p1 else None, player2_id=p2.id if p2 else None,
            score=it["score"], winner=it["winner"], source="api",
        )
        if m is None:
            db.add(DailyMatch(id=it["id"], **fields))
            created += 1
        else:
            for k, v in fields.items():
                setattr(m, k, v)
            updated += 1
    db.flush()

    removed = _clean_missing(db, seen, dates_with_data)
    recalc_daily(db)
    return {"created": created, "updated": updated, "skipped_manual": skipped, "removed": removed,
            "new_players": resolver.created}


def _clean_missing(db: Session, seen: set[str], dates_with_data: set[str]) -> int:
    """Матч пропал из API за день, по которому API ответил: обычно его перенесли под другим ID.
    Удаляем, но только если на него ещё никто не ставил. Тормоз: если API вернул подозрительно мало, не чистим."""
    if not dates_with_data:
        return 0
    days = sorted(dates_with_data)
    candidates = (db.query(DailyMatch)
                  .filter(DailyMatch.source.in_(AUTO_SOURCES),
                          func.to_char(DailyMatch.start_time, "YYYY-MM-DD").in_(days))
                  .all())
    if len(candidates) > 20 and len([c for c in candidates if c.id in seen]) < len(candidates) * 0.5:
        logger.warning(f"Daily feed: API вернул мало матчей ({len(seen)}), чистку пропускаю")
        return 0
    missing = [c.id for c in candidates if c.id not in seen]
    if not missing:
        return 0
    with_picks = {mid for (mid,) in db.execute(
        text("SELECT DISTINCT match_id FROM daily_picks WHERE match_id = ANY(:ids)"), {"ids": missing})}
    to_delete = [mid for mid in missing if mid not in with_picks]
    if to_delete:
        db.query(DailyMatch).filter(DailyMatch.id.in_(to_delete)).delete(synchronize_session=False)
    return len(to_delete)


def run_daily_feed() -> Optional[dict]:
    from database.db import SessionLocal

    items, dates_with_data = fetch_feed(feed_dates())
    if not items:
        return None
    db = SessionLocal()
    try:
        result = apply_feed(db, items, dates_with_data)
        db.commit()
        if result["new_players"]:
            logger.info(f"Daily feed: новые игроки {result['new_players']}")
        logger.info(f"Daily feed: {result}")
        return result
    except Exception as e:
        db.rollback()
        logger.error(f"Daily feed error: {e}")
        return None
    finally:
        db.close()


async def sync_daily_feed() -> None:
    loop = asyncio.get_running_loop()
    await loop.run_in_executor(None, run_daily_feed)
