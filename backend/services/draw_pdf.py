"""Официальная сетка в PDF (Main Draw Singles): файлы ATP (protennislive.com) и WTA (wtafiles.wtatennis.com).

Обе программы рисуют одинаково: слева таблица «номер, посев, ИГРОК, страна», правее колонки победителей по кругам,
границы колонок — тонкие вертикальные линии. Победитель написан чуть выше середины своего матча, счёт чуть ниже,
поэтому матч узнаём по координатам, а не по порядку текста. Сетка на 128 лежит на двух страницах.
"""
from __future__ import annotations

import io
import re
from collections import Counter
from dataclasses import dataclass
from typing import Optional

from services.schedule_pdf import _NOT_OUT, _inside, _join, _lines, _surname

_TAGS = {"WC", "Q", "LL", "PR", "SE", "ALT", "NG", "JR", "ITF", "A", "SR"}
_CUT = re.compile(r"(…|\.\.\.)$")


@dataclass(frozen=True)
class Entry:
    """Строка таблицы. Длинное имя в файле обрезано: 'DAVIDOVICH FOKINA, Al…'."""
    last: str
    first: str
    country: Optional[str]
    seed: Optional[str]      # '1' или WC, Q, LL
    cut: bool = False

    @property
    def name(self) -> str:
        return f"{self.first} {self.last}".strip()


@dataclass
class Result:
    winner: int                      # 1 или 2: сторона матча
    score: Optional[str]             # с точки зрения победителя: '6-4 6-7(4) 6-2'
    status: str = "finished"         # finished | retired | walkover


@dataclass
class DrawSheet:
    empty: bool                              # заглушка: сетка ещё не вышла
    header: str
    entries: list                            # Entry | 'BYE' | None (место квалификанта), сверху вниз
    results: dict[tuple[int, int], Result]   # (круг, матч)
    problems: list[str]                      # победитель написан, но среди игроков матча его нет


def _plain(text: str) -> str:
    import unicodedata
    text = text.replace("ø", "o").replace("Ø", "o").replace("ł", "l").replace("Ł", "l")
    text = unicodedata.normalize("NFKD", text).encode("ascii", "ignore").decode().lower()
    return " ".join(re.sub(r"[^a-z]+", " ", text.replace("'", "")).split())


def _split(words: list[dict]) -> list[dict]:
    """Номер строки, пометка и посев иногда слипаются: '28WC' -> '28', 'WC'; 'WC2' -> 'WC', '2'."""
    out = []
    for w in words:
        m = re.fullmatch(r"(\d{1,3})([A-Za-z]{1,3})", w["text"]) or re.fullmatch(r"([A-Z]{1,3})(\d{1,2})", w["text"])
        if m and (m[1] in _TAGS or m[2].upper() in _TAGS):
            middle = w["x0"] + (w["x1"] - w["x0"]) * len(m[1]) / len(w["text"])
            out += [{**w, "text": m[1], "x1": middle}, {**w, "text": m[2], "x0": middle}]
        else:
            out.append(w)
    return out


def _columns(page) -> list[float]:
    """Правый край таблицы игроков и начала следующих кругов."""
    groups: list[list[dict]] = []
    for r in sorted((r for r in page.rects if r["width"] < 2 and r["height"] > 7), key=lambda r: r["x0"]):
        if groups and r["x0"] - groups[-1][-1]["x0"] < 4:
            groups[-1].append(r)
        else:
            groups.append([r])
    groups = [g for g in groups if g[0]["x0"] > groups[0][0]["x0"] + 100]
    if not groups:
        return []
    # Самая длинная линия — край таблицы игроков. У таблицы посеянных внизу линии короче
    right = max(groups, key=lambda g: sum(r["height"] for r in g))[0]["x0"]
    # Колонки одной ширины. Ширину дают горизонтальные линии первого круга
    steps = Counter(round(r["width"]) for r in page.rects if r["height"] < 2 and abs(r["x0"] - right) < 4 and r["width"] > 40)
    if not steps:
        return []
    common = steps.most_common(1)[0][0]
    exact = [r["width"] for r in page.rects if r["height"] < 2 and abs(r["x0"] - right) < 4 and abs(r["width"] - common) < 1.5]
    step = sum(exact) / len(exact)
    return [right + i * step for i in range(round((page.width - right) / step))]


def _entry(words: list[dict]):
    """Слова строки без номера: посев, имя, страна."""
    marks = []
    while words and (words[0]["text"].isdigit() or words[0]["text"].upper().strip("()") in _TAGS and len(words) > 1
                     and "," not in words[0]["text"]):
        marks.append(words[0]["text"].upper().strip("()"))
        words = words[1:]
    country = None
    if len(words) > 1 and re.fullmatch(r"[A-Z]{3}", words[-1]["text"]):
        country, words = words[-1]["text"], words[:-1]
    text = _join(words)
    if re.fullmatch(r"bye", text, re.I):
        return "BYE"
    if not text or re.fullmatch(r"(qualifier|lucky loser|tb[ad]|alternate|q|ll)[\s/\d]*.*", text, re.I) and "," not in text:
        return None
    last, _, first = text.partition(",")
    cut = bool(_CUT.search(text))
    clean = lambda s: " ".join(_surname(w) for w in _CUT.sub("", s.strip()).split())  # noqa: E731
    seed = next((m for m in marks if m.isdigit()), None) or next(iter(marks), None)
    return Entry(clean(last), clean(first), country, seed, cut)


def _rows(words: list[dict], right: float) -> list[tuple[int, float, list[dict]]]:
    """Строки таблицы: номер, середина по высоте, слова. Номера идут подряд, на этом таблица и кончается."""
    table = [w for w in words if (w["x0"] + w["x1"]) / 2 < right]
    first = min((w["x0"] for w in table if w["text"] in ("1", "65")), default=0)
    out: list[tuple[int, float, list[dict]]] = []
    for w in sorted((w for w in table if w["text"].isdigit() and w["x1"] < first + 14), key=lambda w: w["top"]):
        n, middle = int(w["text"]), (w["top"] + w["bottom"]) / 2
        if n != (out[-1][0] + 1 if out else n) or not out and n not in (1, 65):
            continue
        line = [x for x in table if x is not w and abs((x["top"] + x["bottom"]) / 2 - middle) < 3]
        out.append((n, middle, sorted(line, key=lambda x: x["x0"])))
    return out


def _score(words: list[dict]) -> tuple[Optional[str], str]:
    """'64 67⁵ 62' и '64 67(5) 62' -> '6-4 6-7(5) 6-2'."""
    if not words:
        return None, "finished"
    text = _join(words).lower()
    if re.search(r"walk|w[/.]?o", text):
        return None, "walkover"
    status = "retired" if re.search(r"ret|def|abd", text) else "finished"
    big = max(w["size"] for w in words)
    sets: list[str] = []
    for w in words:
        s = w["text"].strip(",")
        if w["size"] < big - 0.8 and s.isdigit() and sets:
            sets[-1] = re.sub(r"\(\d*\)$", "", sets[-1]) + f"({s})"
        elif m := re.fullmatch(r"(\d)(\d)(?:\((\d+)\))?", s):
            sets.append(f"{m[1]}-{m[2]}" + (f"({m[3]})" if m[3] else ""))
        elif m := re.fullmatch(r"\[?(\d{1,2})-(\d{1,2})\]?", s):
            sets.append(f"{m[1]}-{m[2]}")
        elif s.isdigit():
            return None, status  # непонятный счёт лучше не показать
    if status == "finished" and not _adds_up(sets):
        return None, status
    return " ".join(sets) or None, status


def _adds_up(sets: list[str]) -> bool:
    """Доигранный матч: победитель взял два сета, последний в том числе. Иначе счёт прочитан не весь."""
    won = [int(a) > int(b) for a, b in (re.sub(r"\(.*", "", s).split("-") for s in sets)]
    return len(won) in (2, 3) and sum(won) == 2 and won[-1]


_STATUS = re.compile(r"ret\.?|def\.?|abd\.?|walkover|w[/.]?o\.?", re.I)


def _phrases(words: list[dict]) -> list[list[dict]]:
    """Слова одной строки, стоящие рядом. Длинное имя вылезает в соседнюю колонку, поэтому режем по пробелам, а не по линиям."""
    middle = lambda w: (w["top"] + w["bottom"]) / 2  # noqa: E731
    out: list[list[dict]] = []
    for w in sorted(words, key=lambda w: w["x0"]):
        for f in out:
            last = f[-1]
            near = -2 < w["x0"] - last["x1"] < 7
            same = abs(w["size"] - f[0]["size"]) < 0.5 and abs(middle(w) - middle(f[0])) < 1.5
            power = w["text"].isdigit() and 0.3 < f[0]["size"] - w["size"] < 2 and 0.5 < middle(f[0]) - middle(w) < 4  # 67⁴
            if near and (same or power and last["text"][-1].isdigit()):
                f.append(w)
                break
        else:
            out.append([w])
    return out


def _letters(line: list[dict]) -> bool:
    return any(re.search(r"[^\W\d_]", w["text"]) and not _STATUS.fullmatch(w["text"]) for w in line)


def _is(e, text: str) -> bool:
    """'G. Mpetshi Perricard 5', 'Xin. Wang 30' — это тот же игрок, что в таблице?"""
    if not isinstance(e, Entry):
        return False
    text = re.sub(r"\s*[\[(]?\b(\d+|WC|Q|LL|PR|SE|ALT)\b[\])]?\s*$", "", text)
    cut = bool(_CUT.search(text))
    m = re.match(r"((?:[^\s.]+\.[\s-]*)*)(.*)", _CUT.sub("", text))
    first, last = _plain(m[1]), _plain(m[2])
    mine, given = _plain(e.last), _plain(e.first)
    if not last:
        return False
    same = (cut and mine.startswith(last) or last == mine or e.cut and not given and last.startswith(mine)
            or not cut and mine.startswith(last + " ")            # длинная фамилия перенесена: 'A. Davidovich / Fokina'
            or not given and mine.split()[0] == last.split()[0])  # 'MARISTANY GUIOMAR ZULETA DE REALES' без запятой
    return same and (not first or not given or given.startswith(first) or given[0] == first[0] and len(first.split()[0]) == 1)


def parse(data: bytes) -> DrawSheet:
    import pdfplumber  # только в воркере и по кнопке, чтобы API не держал его в памяти

    entries: list = []
    header, empty, problems = "", False, []
    seen: list[tuple[int, int, str, list[dict]]] = []  # круг, матч, победитель, слова счёта
    champion, final_score = "", []
    with pdfplumber.open(io.BytesIO(data)) as pdf:
        for page in pdf.pages:
            words = _split(page.extract_words(x_tolerance=1.5, y_tolerance=2, extra_attrs=["size"]))
            empty = empty or _NOT_OUT.lower() in _join(words).lower()
            cols = _columns(page)
            rows = _rows(words, cols[0]) if cols else []
            if len(rows) < 8 or rows[0][0] != len(entries) + 1:
                continue
            header = header or " ".join(_join(line) for line in _lines([w for w in words if w["bottom"] < rows[0][1] - 5]))
            entries += [_entry(line) for _, _, line in rows]
            phrases = _phrases([w for w in words if (w["x0"] + w["x1"]) / 2 > cols[0]])
            ys = [y for _, y, _ in rows]
            gap = (ys[-1] - ys[0]) / (len(ys) - 1)
            r = 1
            while 2 ** r <= len(rows) and r <= len(cols):
                here = [f for f in phrases if cols[r - 1] - 3 < f[0]["x0"] < cols[r - 1] + 14]
                for p in range(len(rows) // 2 ** r):
                    span = ys[p * 2 ** r:(p + 1) * 2 ** r]
                    middle = (span[0] + span[-1]) / 2
                    # Имя и счёт прижаты к линии матча; до соседних матчей первого круга — две строки таблицы
                    mid = lambda f: (f[0]["top"] + f[0]["bottom"]) / 2  # noqa: E731
                    name = [f for f in here if _letters(f) and middle - max(gap * 1.05, 9) <= mid(f) <= middle]
                    if name:
                        below = [f for f in here if not _letters(f) and middle < mid(f) <= middle + max(gap * 1.05, 11)]
                        low = max(map(mid, below), default=0)
                        # Посев длинного имени перенесён на свою строку: одно число над счётом
                        score = [w for f in below if not (len(f) == 1 and f[0]["text"].isdigit() and mid(f) < low - 5) for w in f]
                        seen.append((r, rows[0][0] // 2 ** r + p + 1, _join(max(name, key=mid)), score))
                r += 1
            # «Champion» на сетке в две страницы: отдельной рамкой, под словом имя
            for w in words:
                if w["text"].lower() == "champion" and w["x0"] > cols[-1] - 90 and not champion:
                    # Рамка напечатана дважды в одном месте. Имя бывает в две строки, под ним счёт, ниже призовые
                    box = {(x["text"], round(x["x0"]), round(x["top"])): x for x in words
                           if x["x0"] > w["x0"] - 45 and 0 < x["top"] - w["bottom"] < 45}
                    floor = min((x["top"] for x in box.values() if x["text"].lower() == "prize"), default=1e9) - 3
                    inside = sorted((x for x in box.values() if x["top"] < floor), key=lambda x: x["x0"])
                    champion = _join([x for x in inside if _letters([x])])
                    figures = [x for x in inside if x["text"][0].isdigit()]
                    line = min((x["top"] for x in figures), default=0)
                    final_score = [x for x in figures if x["top"] < line + 4] + [x for x in inside if _STATUS.fullmatch(x["text"])]
    results: dict[tuple[int, int], Result] = {}
    size = len(entries)
    standing = {(0, i + 1): e if e != "BYE" else None for i, e in enumerate(entries)}
    for r, p, name, score in sorted(seen, key=lambda s: s[:2]):
        sides = standing.get((r - 1, 2 * p - 1)), standing.get((r - 1, 2 * p))
        hit = [i for i, e in enumerate(sides, 1) if _is(e, name)]
        if len(hit) != 1:
            problems.append(f"круг {r}, матч {p}: {name}")
            continue
        standing[(r, p)] = sides[hit[0] - 1]
        if r == 1 and "BYE" in entries[2 * p - 2:2 * p]:
            continue
        text, status = _score(score)
        results[(r, p)] = Result(hit[0], text, status)
    if champion and size == 128:
        sides = standing.get((6, 1)), standing.get((6, 2))
        said = set(_plain(champion).split())
        # Длинное имя обрезано, поэтому сравниваем, сколько слов совпало
        same = [len(said & set(_plain(e.name).split())) if e else 0 for e in sides]
        if same[0] != same[1]:
            hit = [1 if same[0] > same[1] else 2]
            results[(7, 1)] = Result(hit[0], *_score(final_score))
        else:
            problems.append(f"чемпион: {champion}")
    return DrawSheet(empty and not entries, header, entries, results, problems)
