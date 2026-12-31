"""Английские названия для сайта: имена игроков и турниров.

Имена в сетках и в Daily хранятся текстом и служат ключом прогноза, поэтому ответы API остаются русскими,
а английский интерфейс переводит их при показе по этому словарю (frontend/src/lib/names.ts).
"""
from __future__ import annotations

import re

from sqlalchemy.orm import Session

from database.models import Player, PlayerAlias, Tournament
from services.player_directory import directory, iso_country

_CYRILLIC = re.compile(r"[а-яё]", re.I)
# В рейтинговом списке латиницей фамилия впереди, а по-русски (как на листе Players) впереди имя
_GIVEN_FIRST = {"Bu Yunchaokete", "Wang Xinyu", "Wang Xiyu", "Shi Han"}


def name_key(name: str) -> str:
    """'🇫🇷 Л. Ван Аш' → 'л ван аш'. Такая же функция стоит на сайте, менять только вместе."""
    return re.sub(r"[^a-zа-я0-9]+", " ", name.lower().replace("ё", "е")).strip()


def _initial(word: str) -> bool:
    return len(word.rstrip(".")) == 1


def _forms(ru: str, en: str) -> list[tuple[str, str]]:
    """Как игрока могли записать по-русски → как написать его по-английски: полностью и с инициалом."""
    ru_words, en_words = ru.split(), en.split()
    pairs = [(ru, en)]
    if len(ru_words) > 1 and len(en_words) > 1 and not _initial(ru_words[0]):
        short = lambda first, rest: f"{first[0]}. {' '.join(rest)}"  # noqa: E731
        pairs.append((short(ru_words[0], ru_words[1:]), en if _initial(en_words[0]) else short(en_words[0], en_words[1:])))
    return pairs


def _surname_first(ru: str, en: str) -> list[tuple[str, str]]:
    """У китайских игроков фамилия впереди, но в сетке их пишут и как всех: «Ц. Чжэн» → «Q. Zheng»."""
    ru_words, en_words = ru.split(), en.split()
    if len(ru_words) != 2 or len(en_words) != 2 or _initial(ru_words[0]):
        return []
    return _forms(f"{ru_words[1]} {ru_words[0]}", f"{en_words[1]} {en_words[0]}")


def player_names(db: Session) -> dict[str, str]:
    """{ключ имени: имя по-английски}. Если ключ подходит разным людям, он дополнен страной: 'RU|а иванова'."""
    book = directory(db)
    found: dict[tuple[str, str], str] = {}
    clashes: set[tuple[str, str]] = set()

    def add(country: str, pairs: list[tuple[str, str]], level: dict[tuple[str, str], str]) -> None:
        for ru, en in pairs:
            key = (country, name_key(ru))
            if not key[1] or not _CYRILLIC.search(ru):
                continue
            if level.setdefault(key, en) != en:
                clashes.add(key)

    # Правка в админке важнее: сначала справочник, потом рейтинговый список
    own: dict[tuple[str, str], str] = {}
    # Прежние русские имена: в старых сетках они остались текстом
    before: dict[tuple[str, str], set[str]] = {}
    aliases: dict[int, list[str]] = {}
    for pid, alias in db.query(PlayerAlias.player_id, PlayerAlias.alias):
        if _CYRILLIC.search(alias):
            aliases.setdefault(pid, []).append(alias)
    for p in db.query(Player).order_by(Player.id):
        if not p.name_ru or not p.name_en:
            continue
        row = next((r for side in book["by_key"].values() if (r := side.get(f"p{p.id}"))), None)
        ru = re.sub(r"[^\w\s.'’-]", "", p.name_ru).strip()
        ru_short = bool(ru) and _initial(ru.split()[0])
        en = p.name_en.strip()
        if row and _initial(en.split()[0]) and not ru_short:
            en = row["en"]
        if ru_short and not _initial(en.split()[0]) and len(en.split()) > 1:
            en = _forms(en, en)[1][1]
        country = iso_country(p.country) or iso_country(p.name_ru)
        add(country, _forms(ru, en) if ru else [], own)
        for alias in aliases.get(p.id, []):
            short = _initial(alias.split()[0]) and not _initial(en.split()[0]) and len(en.split()) > 1
            before.setdefault((country, name_key(alias)), set()).add(_forms(en, en)[1][1] if short else en)
    listed: dict[tuple[str, str], str] = {}
    for side in book["players"].values():
        for r in side:
            if not _CYRILLIC.search(r["name"]):
                continue
            en = " ".join(reversed(r["en"].split())) if r["en"] in _GIVEN_FIRST else r["en"]
            pairs = _forms(r["name"], en)
            if r["country"] in ("CN", "TW", "HK", "KR"):
                pairs += _surname_first(r["name"], en)
            add(r["country"], pairs, listed)
    found = {**{key: next(iter(names)) for key, names in before.items() if len(names) == 1}, **listed, **own}

    by_name: dict[str, dict[str, str]] = {}
    for (country, key), en in found.items():
        if (country, key) not in clashes:
            by_name.setdefault(key, {})[country] = en
    out: dict[str, str] = {}
    surnames: dict[str, set[str]] = {}
    for key, options in by_name.items():
        for en in options.values():
            if " " in key and " " in en:
                surnames.setdefault(key.split()[-1], set()).add(en.split()[-1])
        if len(set(options.values())) == 1:
            out[key] = next(iter(options.values()))
        else:
            out.update({f"{country}|{key}": en for country, en in options.items() if country})
    # Имя записали иначе («Т. Этчеверри», а в справочнике «Томас Мартин Этчеверри»): хватит фамилии, если она одна
    out.update({f"~{key}": next(iter(names)) for key, names in surnames.items() if len(names) == 1 and len(key) > 2})
    return out


_CITIES = dict(pair.split(":") for pair in (
    "Абу-Даби:Abu Dhabi|Аделаида:Adelaide|Акапулько:Acapulco|Алматы:Almaty|Афины:Athens|Бад-Хомбург:Bad Homburg|"
    "Базель:Basel|Барселона:Barcelona|Берлин:Berlin|Богота:Bogota|Бостад:Bastad|Брисбен:Brisbane|Брюссель:Brussels|"
    "Буэнос-Айрес:Buenos Aires|Бухарест:Bucharest|Вашингтон:Washington|Вена:Vienna|Гамбург:Hamburg|Галле:Halle|"
    "Гвадалахара:Guadalajara|Гонконг:Hong Kong|Гуанчжоу:Guangzhou|Гштаад:Gstaad|Даллас:Dallas|Делрей-Бич:Delray Beach|"
    "Доха:Doha|Дубай:Dubai|Женева:Geneva|Индиан-Уэллс:Indian Wells|Истборн:Eastbourne|Кицбюэль:Kitzbuhel|"
    "Клуж-Напока:Cluj-Napoca|Лион:Lyon|Линц:Linz|Лондон:London|Лос-Кабос:Los Cabos|Мадрид:Madrid|Майами:Miami|"
    "Майорка:Mallorca|Мальорка:Mallorca|Манила:Manila|Марракеш:Marrakech|Марсель:Marseille|Мельбурн:Melbourne|Мемфис:Memphis|"
    "Мерида:Merida|Мец:Metz|Монпелье:Montpellier|Монреаль:Montreal|Монте-Карло:Monte Carlo|Монтеррей:Monterrey|Мюнхен:Munich|"
    "Нинбо:Ningbo|Ноттингем:Nottingham|Окленд:Auckland|Осака:Osaka|Остин:Austin|Острава:Ostrava|Париж:Paris|Пекин:Beijing|"
    "Прага:Prague|Рабат:Rabat|Рим:Rome|Рио-де-Жанейро:Rio de Janeiro|Роттердам:Rotterdam|Руан:Rouen|Сан-Паулу:Sao Paulo|"
    "Сантьяго:Santiago|Сеул:Seoul|Сингапур:Singapore|Стокгольм:Stockholm|Страсбург:Strasbourg|Токио:Tokyo|Торонто:Toronto|"
    "Турин:Turin|Уинстон-Сейлем:Winston-Salem|Умаг:Umag|Ухань:Wuhan|Ханчжоу:Hangzhou|Хертогенбос:'s-Hertogenbosch|"
    "Хобарт:Hobart|Хьюстон:Houston|Цинциннати:Cincinnati|Чарльстон:Charleston|Ченнаи:Chennai|Чэнду:Chengdu|Шанхай:Shanghai|"
    "Шарлотт:Charlotte|Штутгарт:Stuttgart|Эр-Рияд:Riyadh|Эшторил:Estoril|Яссы:Iasi"
).split("|"))
_CITY = re.compile(rf"\b(?:{'|'.join(sorted(map(re.escape, _CITIES), key=len, reverse=True))})\b")


def tournament_name(name: str) -> str:
    """'🇦🇺 Аделаида Ж' → '🇦🇺 Adelaide Women'. Незнакомое слово остаётся как есть: его пишут в админке в поле «Название на английском»."""
    text = _CITY.sub(lambda m: _CITIES[m.group()], name.strip())
    return re.sub(r"\s(Ж|М)$", lambda m: " Women" if m.group(1) == "Ж" else " Men", text)


def tournament_names(db: Session) -> dict[str, str]:
    """{название: название по-английски} только там, где они отличаются. Написанное в админке важнее словаря."""
    out: dict[str, str] = {}
    for name, name_en in db.query(Tournament.name, Tournament.name_en).order_by(Tournament.id):
        if name and name_en:
            out[name] = name_en
        elif name and _CYRILLIC.search(name):
            out.setdefault(name, tournament_name(name))
    return out
