"""Фильтр мата и оскорблений для названий (комнаты и т.п.).

Ловит обходы: «х у й», «х.у.й», латиницу вместо кириллицы (xyй), цифры (3 → з, 0 → о),
повторы букв («хууууй»). Проверяет слова целиком от начала (с приставками),
чтобы не задевать обычные слова вроде «корабля», «хлеб», «мандарин», «страхуй».
"""
import re

# Латиница и цифры, похожие на русские буквы (только для слов, где есть кириллица или они смешаны)
_LOOKALIKE = str.maketrans({
    "a": "а", "b": "в", "c": "с", "e": "е", "h": "н", "k": "к", "m": "м", "o": "о",
    "p": "р", "t": "т", "x": "х", "y": "у", "u": "и", "r": "г", "3": "з", "0": "о",
    "6": "б", "@": "а", "$": "с", "ё": "е",
})

_PFX = r"(?:на|по|за|от|отъ|вы|до|раз|рас|разъ|при|про|об|объ|у|о|не|ни|под|подъ|пере|недо|съ|въ|вз|изъ|долбо|мозго)?"

# Русские корни: слово целиком, с возможной приставкой
_RU = re.compile(
    r"^" + _PFX + r"(?:"
    r"ху[йеияю]|хуе|пи[зс]д|пезд|пзд|еб(?:$|а|у|л|н|т|и|е|ы|ок|ло|ись|ище)"
    r"|бля|бляд|блят|мудак|мудил|мудач|мудо|мудозв"
    r"|сук[аиуе]$|сучк|сучар|сучь"
    r"|г[ао]ндон|пид[оа]р|пидр|педик[аи]?$|педераст|пидрил"
    r"|шлюх|шалав|залуп|дроч|манд[ауеы]$|мандав"
    r"|жоп|гавн|говн|сран|срат|ссан|ссыкл|дерьм"
    r"|хер(?:ня|ов|а$|$)|нахер|похер"
    r"|уеб|уёб|ебл"
    r"|нацист|гитлер|хайль|зигхайл|фашист"
    r"|даун$|дебил|идиот|урод|чмо$|чмош|лох$|лохи$|лошар|тупорыл|шмар"
    r")"
)

# Латиница: мат английский и русский транслитом
_EN = re.compile(
    r"(?:fuck|fck|fuk|motherf|shit|bitch|^cunt|whore|slut|nigg|fagg|asshole|dickhead|retard"
    r"|^xy[ijuye]|^xu[yij]|^huy|^huj|^hue|pizd|^blya|^blyat|^suka$|^eba[lt]|^pidor|^pidar|^mudak|^gandon|^zalup|^hitler|^nazi)"
)

# Слова, внутри которых «плохие» корни встречаются честно
_SAFE = {"страхуй", "страхую", "застрахуй", "оскорбля", "корабля", "употребля", "ебола",
         "сукно", "сукна", "лохматый", "лохань", "дебилизм"}


def _collapse(w: str) -> str:
    return re.sub(r"(.)\1+", r"\1", w)


def _words(text: str) -> list[str]:
    raw = re.findall(r"[a-zа-яё0-9@$]+", text.lower())
    # «х у й», «х.у.й»: подряд идущие одиночные символы склеиваем в одно слово
    out: list[str] = []
    buf = ""
    for w in raw:
        if len(w) == 1:
            buf += w
            continue
        if buf:
            out.append(buf)
            buf = ""
        out.append(w)
    if buf:
        out.append(buf)
    return out


def has_profanity(text: str) -> bool:
    for w in _words(text or ""):
        variants = {w, _collapse(w)}
        latin_only = re.fullmatch(r"[a-z0-9@$]+", w) is not None
        if latin_only:
            if any(_EN.search(v) for v in variants):
                return True
            continue
        for v in list(variants):
            ru = v.translate(_LOOKALIKE)
            variants |= {ru, _collapse(ru)}
        for v in variants:
            if any(safe in v for safe in _SAFE):
                continue
            if _RU.match(v):
                return True
    return False
