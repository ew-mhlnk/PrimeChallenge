"""Поля карточки турнира, которые раньше вводились руками в таблице, теперь считаются из дат."""
from __future__ import annotations

import re
from datetime import date
from typing import Optional

MONTHS_NOM = ["Январь", "Февраль", "Март", "Апрель", "Май", "Июнь", "Июль", "Август",
              "Сентябрь", "Октябрь", "Ноябрь", "Декабрь"]
MONTHS_GEN = ["января", "февраля", "марта", "апреля", "мая", "июня", "июля", "августа",
              "сентября", "октября", "ноября", "декабря"]


def format_dates(start: Optional[date], end: Optional[date]) -> Optional[str]:
    """12–26 января · 29 декабря – 5 января"""
    if not start:
        return None
    if not end or end == start:
        return f"{start.day} {MONTHS_GEN[start.month - 1]}"
    if start.month == end.month and start.year == end.year:
        return f"{start.day}–{end.day} {MONTHS_GEN[end.month - 1]}"
    return f"{start.day} {MONTHS_GEN[start.month - 1]} – {end.day} {MONTHS_GEN[end.month - 1]}"


def month_label(start: Optional[date]) -> Optional[str]:
    """Месяц в формате календаря мини-аппа: 'MM.YYYY' (как в колонке month старой таблицы)."""
    return f"{start.month:02d}.{start.year}" if start else None


def tournament_year(start_date: Optional[date], start: Optional[str], dates: Optional[str]) -> Optional[int]:
    """Год турнира: из start_date, иначе из строки start ('dd.mm.yyyy …'), иначе из dates."""
    if start_date:
        return start_date.year
    for s in (start, dates):
        if s:
            m = re.search(r"(20\d\d)", s)
            if m:
                return int(m.group(1))
    return None
