"""Официальный Order of Play в PDF: файлы ATP (protennislive.com) и WTA (wtafiles.wtatennis.com).

По одному адресу лежит только последний вышедший день, новый день заменяет старый. Обе программы рисуют таблицу
одинаково: над колонкой корта чёрная полоса, под ней по очереди узкая клетка со временем и высокая клетка с матчем.
Поэтому читаем по рамкам, а не по строкам текста. На совместных турнирах в файле оба тура сразу.
"""
from __future__ import annotations

import io
import re
from dataclasses import dataclass, field
from datetime import date
from typing import Optional

from services.player_directory import iso_country

_DAY = re.compile(r"ORDER OF PLAY\s*[-–]\s*\w+,\s*(?:(\w+) (\d{1,2}),? (\d{4})|(\d{1,2}) (\w+) (\d{4}))", re.I)
_MONTHS = "january february march april may june july august september october november december".split()
_VS = re.compile(r"vs\.?", re.I)
# Матчи не нашего турнира: коляски, юниоры, выставочные
_OTHER = re.compile(r"\b(itf|wheelchair|wc|juniors?|boys|girls|u-?\d\d|sub-?\d\d|legends|exhibition|pro-?am|quads?|cup|rising)\b", re.I)
_SCORE = re.compile(r"\d{1,2}-\d{1,2}(\(\d+\))?|ret\.?|w/o", re.I)
_NOT_OUT = "Tournament Information Not Yet Available"
_SEED = re.compile(r"^\s*(?:\[[^\]]*\]\s*)+")
_COUNTRY = re.compile(r"\s*\(([A-Z]{3})\)\s*$")


@dataclass
class Cell:
    court: str
    court_order: int
    position: int               # номер на корте среди матчей обоих туров
    time_text: Optional[str]
    tour: Optional[str]         # ATP | WTA
    label: str                  # SINGLES FINAL, R32, F, AVAILABLE COURT
    score: str
    side1: list = field(default_factory=list)  # [{name, country}]
    side2: list = field(default_factory=list)
    text: str = ""              # всё, что написано в клетке
    other: bool = False         # юниоры, коляски, доигровка без имён: место на корте занимает, но в расписание не идёт


@dataclass
class Sheet:
    day: Optional[date]
    city: str
    cells: list[Cell]
    empty: bool = False  # файл-заглушка: расписание ещё не вышло


def _court(name: str) -> str:
    """CENTRE COURT -> Centre Court, но RAC, P&G и HSBC остаются как есть."""
    keep = re.compile(r"RAC|I{2,3}|[^AEIOUY]+")
    name = re.sub(r"(?<=[A-Za-z]{3})(?=\d+$)", " ", name)  # COURT6
    return " ".join(w if keep.fullmatch(w) else _surname(w) for w in name.split() if w.upper() != "REVISED")


def _surname(word: str) -> str:
    """ANDREEVA -> Andreeva, MCNALLY -> McNally, O'CONNELL -> O'Connell."""
    if not word.isupper():
        return word
    return re.sub(r"^Mc([a-z])", lambda m: "Mc" + m[1].upper(), re.sub(r"[^\W\d_]+", lambda m: m[0].capitalize(), word))


def _lines(words: list[dict]) -> list[list[dict]]:
    """Слова клетки по строкам. Страна в файлах WTA набрана мельче и стоит чуть ниже строки."""
    out: list[list[dict]] = []
    for w in sorted(words, key=lambda w: (w["bottom"], w["x0"])):
        middle = (w["top"] + w["bottom"]) / 2
        if out and out[-1][0]["top"] - 1 <= middle <= out[-1][0]["bottom"] + 1:
            out[-1].append(w)
        else:
            out.append([w])
    return [sorted(line, key=lambda w: w["x0"]) for line in out]


def _join(words: list[dict]) -> str:
    return " ".join(" ".join(w["text"] for w in words).split())


def _player(line: list[dict]) -> Optional[dict]:
    country = None
    tail = line[-1]
    names = [w for w in line[:-1] if not w["text"].startswith("[")]
    # В файлах WTA страна набрана шрифтом 5,8, а длинное имя ужимают до того же размера
    if len(names) > 1 and re.fullmatch(r"[A-Z]{3}", tail["text"]) and tail["size"] < 6 and iso_country(tail["text"]):
        country, line = tail["text"], line[:-1]
    text = _SEED.sub("", _join(line))
    if re.search(r"\bor$|\bor\b.*\S", text, re.I):
        text = re.sub(r"\s*\([A-Z]{3}\)", "", text)  # соперник ещё не известен, страны разные
    if m := _COUNTRY.search(text):
        country, text = m[1], text[:m.start()]
    name = " ".join(_surname(w) for w in text.split())
    return {"name": name, "country": country} if name else None


def _inside(words: list[dict], x0: float, x1: float, top: float, bottom: float) -> list[dict]:
    return [w for w in words if x0 <= (w["x0"] + w["x1"]) / 2 <= x1 and top <= (w["top"] + w["bottom"]) / 2 <= bottom]


def _cell(words: list[dict], box: dict, atp_file: bool) -> dict:
    inner = _inside(words, box["x0"], box["x1"], box["top"], box["bottom"])
    split = box["top"] + (10 if atp_file else 16.3)  # строка с туром и стадией
    head = sorted((w for w in inner if (w["top"] + w["bottom"]) / 2 < split), key=lambda w: w["x0"])
    lines = _lines([w for w in inner if (w["top"] + w["bottom"]) / 2 >= split])
    tour = next((w["text"] for w in head if w["text"] in ("ATP", "WTA") and w["x0"] < box["x0"] + 20), None)
    rest = [w for w in head if not (w["text"] == tour and w["x0"] < box["x0"] + 20)]
    score = [w for w in rest if w["size"] > 7 or _SCORE.fullmatch(w["text"])]
    out = {"tour": tour, "score": _join(score), "label": _join([w for w in rest if w not in score]),
           "side1": [], "side2": [], "text": " ".join(map(_join, lines))}
    cut = next((i for i, line in enumerate(lines) if _VS.fullmatch(_join(line))), None)
    if cut is not None:
        for name, part in (("side1", lines[:cut]), ("side2", lines[cut + 1:])):
            out[name] = _side([p for p in map(_player, part) if p])
    out["other"] = bool(_OTHER.search(out["label"])) or not (out["side1"] and out["side2"])
    return out


def _side(people: list[dict]) -> list[dict]:
    """«Биррелл or Крейчикова»: соперник станет известен после матча. Собираем варианты в одну строку."""
    names = " ".join(p["name"] for p in people)
    if not re.search(r"\bor\b", names, re.I):
        return people
    options = [x.strip() for x in re.split(r"\bor\b", names, flags=re.I) if x.strip()]
    return [{"name": "TBD", "country": None, "options": options}]


def _date(text: str) -> Optional[date]:
    m = _DAY.search(text)
    if not m:
        return None
    month, day, year = (m[1], m[2], m[3]) if m[1] else (m[5], m[4], m[6])
    try:
        return date(int(year), _MONTHS.index(month.lower()) + 1, int(day))
    except ValueError:
        return None


def parse(data: bytes) -> Sheet:
    import pdfplumber  # только в воркере и по кнопке, чтобы API не держал его в памяти

    day, city, cells, empty = None, "", [], False
    courts: dict[str, int] = {}
    counts: dict[str, int] = {}
    with pdfplumber.open(io.BytesIO(data)) as pdf:
        for page in pdf.pages:
            words = page.extract_words(x_tolerance=1.5, y_tolerance=2, extra_attrs=["size"])
            top_lines = [_join(line) for line in _lines([w for w in words if w["top"] < page.height / 3])]
            empty = empty or _NOT_OUT.lower() in "\n".join(_join(line) for line in _lines(words)).lower()
            day = day or _date("\n".join(top_lines))
            title = next((w["bottom"] for w in words if w["text"] == "PLAY" and w["top"] < page.height / 3), 0)
            if not city:
                city = next((x for x in top_lines[1:7] if re.fullmatch(r"[^\d|$€]+,\s*[^\d|$€]+", x)),
                            next((x for x in top_lines[1:2] if re.fullmatch(r"[A-Z .'-]+", x)), ""))  # бывает просто MIAMI
            black = [r for r in page.rects if r["fill"] and r["height"] < 6 and r["width"] > 40
                     and tuple(r["non_stroking_color"] or ()) in ((0, 0, 0), (0,))]
            # Файлы ATP бывают и альбомные, уменьшенные, поэтому узнаём их не по размерам, а по стране в скобках: (AUS)
            atp_file = any(re.fullmatch(r"\([A-Z]{3}\)", w["text"]) for w in words if w["top"] > title)
            boxes = [r for r in page.rects if r["stroke"] and not r["fill"] and r["width"] > 40]
            bars = [b for b in black if any(abs(r["x0"] - b["x0"]) < 3 and abs(r["x1"] - b["x1"]) < 3
                                            and -1 < r["top"] - b["bottom"] < 4 for r in boxes)]
            for bar in sorted(bars, key=lambda b: (round(b["top"]), b["x0"])):
                below = [b["top"] for b in bars if b["top"] > bar["bottom"]]
                above = max([r["bottom"] for r in boxes if r["bottom"] < bar["top"]] + [title])
                court = _join([w for line in _lines(_inside(words, bar["x0"], bar["x1"], above, bar["top"])) for w in line])
                court = _court(court) or "Корт не указан"
                courts.setdefault(court, len(courts))
                column = sorted((r for r in boxes if abs(r["x0"] - bar["x0"]) < 3 and abs(r["x1"] - bar["x1"]) < 3
                                 and bar["bottom"] - 1 < r["top"] < min(below, default=page.height)), key=lambda r: r["top"])
                shown = None
                for box in column:
                    if box["height"] < 20:
                        shown = _join(sorted(_inside(words, box["x0"], box["x1"], box["top"], box["bottom"]),
                                             key=lambda w: w["x0"])) or None
                        continue
                    got = _cell(words, box, atp_file=atp_file)
                    # Церемония или перерыв времени матча не занимают, недоигранный финал («tbf») занимает
                    pause = re.search(r"ceremony|presentation|\bmins?\b|break", got["text"], re.I)
                    if got["side1"] or (re.search(r"\btbf\b|\bfinal\b", got["text"], re.I) and not pause):
                        counts[court] = counts.get(court, 0) + 1
                        cells.append(Cell(court=court, court_order=courts[court], position=counts[court],
                                          time_text=shown, **got))
                    shown = None
    return Sheet(day, city, cells, empty)
