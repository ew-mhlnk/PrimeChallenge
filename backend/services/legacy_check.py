"""Пробелы в сетках архивных турниров (true_draw): матчи без победителя, пустые места, нет чемпиона."""
from __future__ import annotations

ROUNDS = ["R128", "R64", "R32", "R16", "QF", "SF", "F"]
ISSUE_LABELS = {
    "no_draw": "сетки нет совсем",
    "no_winner": "не отмечен победитель",
    "half_empty": "одно место в матче пустое",
    "winner_mismatch": "победитель не из этой пары",
    "no_champion": "нет чемпиона",
}


def _filled(v) -> bool:
    return bool((v or "").strip())


def _bye(v) -> bool:
    return (v or "").strip().lower() == "bye"


def _same(a, b) -> bool:
    return " ".join((a or "").lower().split()) == " ".join((b or "").lower().split())


def draw_gaps(rows) -> list[dict]:
    """rows: записи true_draw одного турнира. Возвращает список проблем по матчам."""
    by_round: dict[str, list] = {}
    champion = None
    for r in rows:
        rnd = (r.round or "").strip()
        if rnd == "Champion":
            champion = r.player1 or r.winner
            continue
        by_round.setdefault(rnd, []).append(r)
    rounds = [rd for rd in ROUNDS if any(_filled(m.player1) or _filled(m.player2) for m in by_round.get(rd, []))]
    if not rounds:
        return [{"issue": "no_draw", "round": None, "match": None}]

    issues = []
    first = rounds[0]
    for rd in rounds:
        for m in sorted(by_round[rd], key=lambda x: x.match_number or 0):
            p1, p2 = _filled(m.player1), _filled(m.player2)
            base = {"round": rd, "match": m.match_number, "player1": m.player1 or None, "player2": m.player2 or None,
                    "winner": m.winner or None}
            if not p1 and not p2:
                continue
            if p1 != p2:
                if rd != first:  # в первом круге пустое место — это обычно bye
                    issues.append(base | {"issue": "half_empty"})
                continue
            if _bye(m.player1) or _bye(m.player2):
                continue
            if not _filled(m.winner):
                issues.append(base | {"issue": "no_winner"})
            elif not (_same(m.winner, m.player1) or _same(m.winner, m.player2)):
                issues.append(base | {"issue": "winner_mismatch"})
    if "F" in rounds and not _filled(champion):
        issues.append({"issue": "no_champion", "round": "F", "match": 1})
    return issues
