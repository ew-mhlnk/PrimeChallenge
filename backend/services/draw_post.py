"""Вышла основная сетка: сервер рисует её картинкой и присылает админам пост на проверку.

Зовёт run_draw_feed раз в минуту, сразу после загрузки сеток. В канал отсюда не уходит ничего: публикует бот
(bot/draw_publish.py), когда админ нажал «Опубликовать».

Сетка изменилась до публикации: старые кнопки перестают работать, приходит новый пост. После публикации или отказа
бот о сетке больше не пишет, новый пост можно попросить в админке. Картинку рисует сайт (app/draws/[id]/image).
"""
from __future__ import annotations

import hashlib
import json
import logging
import re
import secrets
from datetime import datetime, timedelta, timezone
from html import escape, unescape
from typing import Optional

from fastapi import HTTPException
from sqlalchemy.orm import Session

from database.models import BracketMatch, DrawPost, DrawPostSettings, Tournament, TournamentStatus, User
from services import player_directory, qualifiers, schedule_post, schedule_sheet
from services.english import _CITIES
from services.prediction_share import SITE, ShareError, _call, _load_image
from services.profile_cabinet import category_of
from services.team_event import is_team_event
from services.tournament_meta import format_dates
from utils.site_auth import bot_id, bot_username

logger = logging.getLogger(__name__)

BEFORE = timedelta(days=5)
QUIET = timedelta(minutes=10)         # сетку правят подряд: новый пост не чаще
MAX_TRIES = 6
PART = 32                             # мест на одной картинке: больше в ленте Telegram не прочитать
SEEDS = 4
SHOW_CHANGES = 15
CAPTION_LIMIT = 1024
BOT = "prime_challenge_bot"
TEMPLATE = """🎾 Сетка турнира {турнир}

ℹ Покрытие: {покрытие}
🏆 Действующий чемпион: {чемпион}

{описание}

👻 Участвуйте в фентези-челлендже, где вы сможете угадать победителя турнира - @{бот} и на сайте {сайт}"""
FIELDS = ("турнир", "покрытие", "чемпион", "описание", "даты", "посев", "бот", "сайт", "ссылка")
# Город в посте стоит в предложном падеже. Остальные города из английского словаря склоняются по окончанию
_WHERE = {"Афины": "Афинах", "Яссы": "Яссах", "Ухань": "Ухани", "Шарлотт": "Шарлотт", "Алматы": "Алматы"}
_ISLANDS = {"Майорка", "Мальорка"}


# ---------- содержание ----------

def _first_round(db: Session, t: Tournament) -> list[BracketMatch]:
    return db.query(BracketMatch).filter_by(tournament_id=t.id, round_no=1).order_by(BracketMatch.position).all()


def _version(matches: list[BracketMatch]) -> str:
    sides = [[(None, None) if p is None or qualifiers.is_qualifier(p) else (p.id, seed)
              for p, seed in ((m.player1, m.seed1), (m.player2, m.seed2))] for m in matches]
    raw = [(a[0], b[0], a[1], b[1], m.status == "bye") for m, (a, b) in zip(matches, sides)]
    return hashlib.sha1(json.dumps(raw).encode()).hexdigest()


def _ready(matches: list[BracketMatch]) -> bool:
    """Пустыми бывают только места квалифаеров. Если пусто больше, сетку ещё не провели или заполнили не до конца."""
    places = sum(1 if m.status == "bye" else 2 for m in matches)
    return places > 0 and sum(p is not None and not qualifiers.is_qualifier(p) for m in matches for p in (m.player1, m.player2)) >= places * 0.6


def where(city: str) -> str:
    """«в Париже», «на Майорке». Незнакомый город не склоняем: пусто."""
    if city not in _CITIES:
        return ""
    form = _WHERE.get(city) or (city[:-1] + "е" if city[-1] in "аяьй" else city if city[-1] in "оуиеэыю" else city + "е")
    return f"{'на' if city in _ISLANDS else 'в'} {form}"


def _tour(t: Tournament) -> str:
    """У Шлемов тег «ТБШ», чья это сетка, видно по названию («Australian Open Ж») или по выбранному турниру API."""
    if m := re.search("ATP|WTA", f"{t.tag or ''} {t.type or ''}", re.I):
        return m[0].upper()
    if m := re.search(r"\s([ЖМ])$", (t.name or "").strip()):
        return "WTA" if m[1] == "Ж" else "ATP"
    m = re.match("ATP|WTA", str((t.draw_feed or {}).get("label") or ""))
    return m[0] if m else ""


def _champion(names: schedule_post.Names, raw: Optional[str], tour: str) -> str:
    """В карточке пишут «А. Соболенко», в пост нужно имя целиком. Подходят двое или никто: оставляем как есть."""
    text = " ".join((raw or "").split())
    if not re.search("[A-Za-zА-Яа-яЁё]", text):
        return ""
    m = re.fullmatch(r"([А-ЯЁ])\. ([^()]+)", text)
    if not m:
        return text
    key = lambda s: s.lower().replace("ё", "е")  # noqa: E731
    side = {key(r["name"]) for r in names.sides.get(player_directory.SIDE.get(tour, ""), names.sheet).rows}
    for fits in (lambda n: n.partition(" ")[2] == key(m[2]), lambda n: n.endswith(" " + key(m[2]))):
        found = {r["name"] for r in names.sheet.rows if key(r["name"])[0] == key(m[1]) and fits(key(r["name"]))}
        if len(found) > 1:
            found = {n for n in found if key(n) in side}
        if len(found) == 1:
            return found.pop()
    return text


def build_card(db: Session, t: Tournament, matches: list[BracketMatch]) -> dict:
    names, tour = schedule_post.Names(db), _tour(t)
    slots = []
    for m in matches:
        for p, seed in ((m.player1, m.seed1), (m.player2, m.seed2)):
            if p is None or qualifiers.is_qualifier(p):
                kind = "bye" if m.status == "bye" else "q"
                slots.append({"kind": kind, "seed": "", "name": "", "country": "", "text": "BYE" if kind == "bye" else "Квалифаер"})
                continue
            text = names.player({"name": p.name_en, "country": p.country, "player_id": p.id}, tour)
            mark = re.match("[\U0001F1E6-\U0001F1FF]{2}", text)
            slots.append({"kind": "player", "id": p.id, "seed": seed or "", "name": text[2:].strip() if mark else text, "text": text,
                          "country": "".join(chr(ord(c) - 0x1F1E6 + 65) for c in mark[0]) if mark else ""})
    flag = re.search("[\U0001F1E6-\U0001F1FF]{2}", t.name or "")
    name, category = schedule_sheet._name(t), schedule_sheet._category(t)
    mark = f"{flag[0]} " if flag else ""
    if category_of(t) == "ТБШ":  # у Шлемов две сетки с одним названием
        who = {"ATP": ", мужчины", "WTA": ", женщины"}.get(tour, "")
        title, category = f"Большого шлема {mark}{name}{who}", f"ТБШ{who}"
    elif place := where(name):
        title = f"{category} {place.split()[0]} {mark}{place.split(' ', 1)[1]}".strip()
    else:
        title = f"{category} {mark}{name}".strip()
    return {"name": name, "title": title, "category": category, "tour": tour, "surface": (t.surface or "").strip(),
            "champion": _champion(names, t.defending_champion, tour), "description": (t.description or "").strip(),
            "country": "".join(chr(ord(c) - 0x1F1E6 + 65) for c in flag[0]) if flag else "",
            "dates": format_dates(t.start_date, t.end_date) or t.dates or "", "slots": slots,
            "missing": [m["en"] for m in names.missing.values()]}


def parts_of(card: dict) -> int:
    return max(1, len(card["slots"]) // PART)


def _length(html: str) -> int:
    """Как считает Telegram: без разметки, в знаках UTF-16 (флаг занимает четыре)."""
    return len(unescape(re.sub(r"<[^>]+>", "", html)).encode("utf-16-le")) // 2


def _fill(template: str, values: dict[str, str]) -> str:
    """Строку, в которой подставить нечего, убираем целиком: «Действующий чемпион: » без имени не нужен."""
    lines = []
    for line in escape(template, quote=False).split("\n"):
        used = [x.lower() for x in re.findall(r"\{(\w+)\}", line)]
        if all(values.get(x, "?") for x in used):
            lines.append(re.sub(r"\{(\w+)\}", lambda m: values.get(m[1].lower(), m[0]), line))
    return re.sub(r"\n{3,}", "\n\n", "\n".join(lines)).strip()


def caption(card: dict, tid: int, template: Optional[str]) -> tuple[str, list[str]]:
    """HTML для Telegram и чего в нём не хватает."""
    template = template or TEMPLATE
    seeds = sorted((int(s["seed"]), s["text"]) for s in card["slots"] if s["seed"].isdigit())[:SEEDS]
    bot = bot_username() or BOT
    values = {"турнир": escape(card["title"]), "даты": escape(card["dates"]), "покрытие": escape(card["surface"].lower()),
              "чемпион": escape(card["champion"]), "описание": escape(card["description"], quote=False),
              "посев": "\n".join(f"{n}. {escape(text)}" for n, text in seeds), "бот": bot, "сайт": SITE.removeprefix("https://"),
              "ссылка": f'<a href="https://t.me/{bot}?startapp=t_{tid}">Сделать прогноз на сетку</a>'}
    used = {x.lower() for x in re.findall(r"\{(\w+)\}", template)}
    notes = [f"нет поля «{x}»" for x in FIELDS if x in used and not values[x]]
    text = _fill(template, values)
    sentences = re.split(r"(?<=[.!?…])\s+", card["description"])
    if _length(text) > CAPTION_LIMIT and "описание" in used:
        notes.append("описание длинное, последние предложения не поместились")
        while _length(text) > CAPTION_LIMIT and sentences:
            sentences.pop()
            text = _fill(template, {**values, "описание": escape(" ".join(sentences), quote=False)})
    return text, notes


# ---------- черновик ----------

def _changes(old: list[dict], new: list[dict]) -> list[str]:
    """Чем сетка отличается от той, что была в прошлом посте. Правка имени или перевода изменением не считается."""
    if len(old) != len(new):
        return [f"Размер сетки: {len(old)} → {len(new)}"]
    who = lambda s: (s["kind"], s.get("id") or s["text"])  # noqa: E731
    show = lambda s: f"{s['text']} ({s['seed']})" if s["seed"] else s["text"]  # noqa: E731
    out = []
    for i, (a, b) in enumerate(zip(old, new)):
        same = who(a) == who(b) if "id" in a or a["kind"] != "player" else a["kind"] == b["kind"] and a["text"] == b["text"]
        if not same or a["seed"] != b["seed"]:
            out.append(f"матч {i // 2 + 1}: {show(a)} → {show(b)}")
    return out


def _refresh(db: Session, t: Tournament, force: bool = False) -> Optional[DrawPost]:
    """Привести строку поста к нынешней сетке. None: показывать пока нечего."""
    matches = _first_round(db, t)
    if not _ready(matches):
        return None
    version = _version(matches)
    post = db.query(DrawPost).filter_by(tournament_id=t.id).with_for_update().first()
    if post and post.version == version and not force:
        return post
    if post is None:
        post = DrawPost(tournament_id=t.id, state="new", drafts={}, tries=0)
        db.add(post)
    card, old = build_card(db, t, matches), post.card
    if old and post.version != version:
        # Прошлый пост не дошёл: сравниваем всё ещё с тем, который админ видел
        base = old["slots"] if post.state != "new" else old.get("before")
        if base:
            card["before"], card["changes"] = base, _changes(base, card["slots"])
    elif old and post.state == "new":
        card.update({k: old[k] for k in ("before", "changes") if k in old})
    post.version, post.card = version, card
    if force or post.state in ("new", "sent"):
        post.token, post.state, post.drafts = secrets.token_hex(6), "new", {}
        post.tries, post.tried_at, post.error, post.published_at, post.published_by = 0, None, None, None, None
    return post


def _images(post: DrawPost) -> list[bytes]:
    out = []
    for part in range(1, parts_of(post.card) + 1):
        image = _load_image(f"/draws/{post.tournament_id}/image?token={post.token}&part={part}")
        if image is None:
            raise ShareError("сайт не отдал картинку")
        out.append(image)
    return out


def _control(db: Session, post: DrawPost, notes: list[str]) -> tuple[str, list]:
    cfg = db.get(DrawPostSettings, 1)
    changes = post.card.get("changes") or []
    lines = ["✏️ <b>Сетка изменилась, новый пост выше</b>" if changes else "🎾 <b>Сетка готова, пост выше</b>"]
    if changes:
        more = [f"и ещё {len(changes) - SHOW_CHANGES}"] if len(changes) > SHOW_CHANGES else []
        lines.append("\n".join(f"• {escape(x)}" for x in changes[:SHOW_CHANGES] + more))
    if notes:
        lines.append(f"Проверь текст: {escape('; '.join(notes))}. Поправь <a href=\"{SITE}/admin/tournaments/{post.tournament_id}?tab=settings\">карточку "
                     "турнира</a> и нажми там «Прислать пост в бота».")
    if post.card["missing"]:
        lines.append(f"Без русского имени: {escape(', '.join(post.card['missing'][:10]))}.")
    lines.append("Другой текст: ответь на пост сообщением с новым текстом.")
    if not (cfg and cfg.channel):
        album = "все картинки поста" if parts_of(post.card) > 1 else "пост"
        lines.append(f"В канал: перешли {album} и выбери «Скрыть имя отправителя».")
        return "\n\n".join(lines), []
    key = f"{post.tournament_id}:{post.token}"
    return "\n\n".join(lines), [[{"text": f"✅ Опубликовать в «{(cfg.channel_title or cfg.channel)[:40]}»", "callback_data": f"draw:pub:{key}"}],
                                [{"text": "Не публиковать", "callback_data": f"draw:skip:{key}"}]]


def _send(user_id: int, images: list[bytes], text: str, control: str, buttons: list) -> list[int]:
    if len(images) == 1:
        sent = [_call("sendPhoto", {"chat_id": user_id, "caption": text, "parse_mode": "HTML"},
                      {"photo": ("draw.jpg", images[0], "image/jpeg")})]
    else:
        media = [{"type": "photo", "media": f"attach://p{i}", **({"caption": text, "parse_mode": "HTML"} if i == 0 else {})}
                 for i in range(len(images))]
        sent = _call("sendMediaGroup", {"chat_id": user_id, "media": json.dumps(media)},
                     {f"p{i}": (f"draw{i}.jpg", image, "image/jpeg") for i, image in enumerate(images)})
    _call("sendMessage", {"chat_id": user_id, "text": control, "parse_mode": "HTML", "disable_web_page_preview": "true",
                          **({"reply_markup": json.dumps({"inline_keyboard": buttons})} if buttons else {})})
    return sorted(m["message_id"] for m in sent)


def deliver(db: Session, post: DrawPost, users: list[int], now: datetime) -> None:
    """Прислать пост на проверку. До вызова строка должна быть в базе: картинку сайт рисует по ней. Коммитит сам."""
    tid, token, drafts, errors = post.tournament_id, post.token, {}, []
    cfg = db.get(DrawPostSettings, 1)
    text, notes = caption(post.card, tid, cfg.template if cfg else None)
    control, buttons = _control(db, post, notes)
    title = post.card["title"]
    last = post.tries + 1 >= MAX_TRIES
    db.commit()  # пока ждём Telegram, строку не держим
    try:
        images = _images(post)
    except ShareError as e:
        images, errors = None, [str(e)]
    for user_id in users:
        try:
            if images:
                drafts[str(user_id)] = _send(user_id, images, text, control, buttons)
            elif last:
                _call("sendMessage", {"chat_id": user_id, "text": f"🎾 Вышла сетка: {title}\n\nКартинку нарисовать не получилось. Пост можно "
                                      f"запросить ещё раз: {SITE}/admin/tournaments/{tid}?tab=settings"})
        except ShareError as e:  # один админ закрыл бота, остальным пишем
            errors.append(str(e))
    post = db.query(DrawPost).filter_by(tournament_id=tid, token=token).populate_existing().with_for_update().first()
    if post is None:  # пока слали, сетка успела смениться
        db.commit()
        return
    post.tries, post.tried_at = post.tries + 1, now
    post.error = "; ".join(errors)[:300] or None
    if drafts:
        post.drafts, post.sent_at = {**post.drafts, **drafts}, now
        if post.state == "new":  # админ мог нажать кнопку раньше, чем мы сюда дошли
            post.state = "sent"
    db.commit()


def _recipients(db: Session) -> list[int]:
    return [i for (i,) in db.query(User.user_id).filter(User.notify_draws.is_(True), User.user_id > 0)]


def _should_send(post: DrawPost, t: Tournament, now: datetime) -> bool:
    if post.state != "new" or post.tries >= MAX_TRIES or now.date() > t.start_date + timedelta(days=1):
        return False
    if post.tried_at:
        return now - post.tried_at >= timedelta(minutes=2 ** (post.tries - 1))
    return post.sent_at is None or now - post.sent_at >= QUIET


def run(db: Session, now: Optional[datetime] = None) -> None:
    now = now or datetime.now(timezone.utc)
    today = now.date()
    users = _recipients(db)
    if not users:
        return
    ids = [i for (i,) in db.query(Tournament.id).filter(
        Tournament.bracket_mode == "v2", Tournament.status != TournamentStatus.COMPLETED,
        Tournament.start_date <= today + BEFORE, Tournament.end_date >= today - timedelta(days=1)).order_by(Tournament.start_date, Tournament.id)]
    for tid in ids:
        try:
            t = db.get(Tournament, tid)
            if is_team_event(t) or not (t.draw_feed or {}).get("loaded_at"):
                continue
            post = _refresh(db, t)
            db.commit()
            if post and _should_send(post, t, now):
                deliver(db, post, users, now)
        except Exception as e:  # один турнир не должен останавливать остальные
            db.rollback()
            logger.error(f"[T{tid}] draw post: {type(e).__name__}: {e}")


# ---------- админка ----------

def resend(db: Session, t: Tournament, user_id: int) -> None:
    """Кнопка «Прислать пост»: собрать заново (с новыми именами и текстом) и прислать тому, кто нажал."""
    if t.bracket_mode != "v2" or is_team_event(t):
        raise HTTPException(409, "Пост собирается только для обычной сетки сезона")
    post = _refresh(db, t, force=True)
    if post is None:
        raise HTTPException(409, "Сетка ещё не заполнена")
    db.commit()
    now = datetime.now(timezone.utc)
    deliver(db, post, [user_id], now)
    post = db.get(DrawPost, t.id, populate_existing=True)
    if str(user_id) not in post.drafts:
        raise HTTPException(502, f"Прислать не получилось: {post.error or 'попробуй ещё раз'}")


def set_enabled(db: Session, user_id: int, on: bool) -> None:
    """ShareError: бот не может написать."""
    user = db.get(User, user_id)
    if user is None:
        raise ShareError("Сначала открой мини-апп под этим аккаунтом")
    if on and not user.notify_draws:
        _call("sendMessage", {"chat_id": user_id, "text": "Готово. Когда выйдет основная сетка, пришлю сюда картинку и пост на проверку."})
    user.notify_draws = on


def _channel_id(raw: str) -> str:
    raw = raw.strip()
    m = re.fullmatch(r"(?:(?:https?://)?(?:t|telegram)\.me/(?:s/)?|@)?([A-Za-z]\w{3,31})/?", raw)
    if m:
        return f"@{m[1]}"
    if re.fullmatch(r"-100\d{5,}", raw):
        return raw
    raise HTTPException(400, "Нужна ссылка вида https://t.me/имя_канала. Для закрытого канала подойдёт его числовой ID, он начинается с -100")


def configure(db: Session, channel: str, template: str) -> None:
    cfg = db.get(DrawPostSettings, 1) or DrawPostSettings(id=1)
    wanted = _channel_id(channel) if channel.strip() else None
    if wanted and wanted != cfg.channel:
        try:
            chat = _call("getChat", {"chat_id": wanted})
            if chat.get("type") != "channel":
                raise HTTPException(400, "Это не канал")
            me = _call("getChatMember", {"chat_id": wanted, "user_id": bot_id()})
        except ShareError as e:
            raise HTTPException(409, f"Бот не видит канал. Добавь его в администраторы канала с правом публиковать и сохрани ещё раз. ({e})")
        if me.get("status") != "administrator" or not me.get("can_post_messages"):
            raise HTTPException(409, "Бот есть в канале, но не может публиковать. Дай ему право «Публикация сообщений» и сохрани ещё раз")
        cfg.channel_title = (chat.get("title") or "")[:200]
    cfg.channel = wanted
    text = template.replace("\r\n", "\n").strip()
    unknown = [x for x in re.findall(r"\{(\w+)\}", text) if x.lower() not in FIELDS]
    if unknown:
        raise HTTPException(400, f"Не знаю, что подставить вместо {{{unknown[0]}}}")
    cfg.template = text if text and text != TEMPLATE else None
    db.add(cfg)


def settings_out(db: Session, user_id: int) -> dict:
    cfg, user = db.get(DrawPostSettings, 1), db.get(User, user_id)
    return {"on": bool(user and user.notify_draws), "channel": cfg.channel if cfg else None, "channel_title": cfg.channel_title if cfg else None,
            "template": (cfg.template if cfg else None) or TEMPLATE, "default_template": TEMPLATE, "fields": list(FIELDS),
            "bot": bot_username()}


def state_out(db: Session, t: Tournament) -> dict:
    post = db.get(DrawPost, t.id, populate_existing=True)
    iso = lambda d: d.isoformat() if d else None  # noqa: E731
    return {"state": post.state if post else None, "sent_at": iso(post.sent_at) if post else None,
            "published_at": iso(post.published_at) if post else None, "error": post.error if post else None}
