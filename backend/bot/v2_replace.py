"""
Замены игроков для турниров v2 (сетка в bracket_matches, прогнозы в bracket_picks по ID игрока).

Бот живёт в отдельном образе и не видит кода API, поэтому здесь чистый SQL. Логика повторяет
админку (POST /admin/matches/{id}/replace): игрок меняется по ID во всей сетке турнира,
прогнозы на него переходят к новому игроку. Очки пересчитывает воркер (recalc_all) в течение
нескольких минут.

Все функции принимают открытое соединение SQLAlchemy и не делают commit: это решает вызывающий.
"""
from sqlalchemy import text


class ReplaceError(Exception):
    """Понятная админу причина, почему замену делать нельзя."""


def is_v2(conn, tid: int) -> bool:
    row = conn.execute(text("SELECT bracket_mode FROM tournaments WHERE id = :tid"), {"tid": tid}).first()
    return bool(row) and row[0] == "v2"


def _label(p) -> str:
    return p.name_ru or p.name_en


def find_in_draw(conn, tid: int, pattern: str):
    """Игроки сетки турнира, у которых имя (англ. или рус.) содержит pattern."""
    return conn.execute(text("""
        SELECT DISTINCT p.id, p.name_en, p.name_ru
        FROM bracket_matches bm
        JOIN players p ON p.id IN (bm.player1_id, bm.player2_id)
        WHERE bm.tournament_id = :tid AND (p.name_en ILIKE :pat OR p.name_ru ILIKE :pat)
        ORDER BY p.id
    """), {"tid": tid, "pat": f"%{pattern.strip()}%"}).all()


def find_player(conn, name: str):
    """Игрок справочника по точному имени (без учёта регистра) или по написанию из player_aliases."""
    n = " ".join(name.split())
    rows = conn.execute(text("""
        SELECT id, name_en, name_ru FROM players
        WHERE lower(name_en) = lower(:n) OR lower(coalesce(name_ru, '')) = lower(:n)
        UNION
        SELECT p.id, p.name_en, p.name_ru FROM player_aliases a JOIN players p ON p.id = a.player_id
        WHERE a.alias = lower(:n)
    """), {"n": n}).all()
    if not rows:
        raise ReplaceError(f"Игрока «{n}» нет в справочнике. Добавь его в админке (раздел «Игроки») и повтори.")
    if len(rows) > 1:
        raise ReplaceError("Под это имя подходят несколько игроков: " + ", ".join(f"{_label(r)} (id {r.id})" for r in rows))
    return rows[0]


def _in_draw(conn, tid: int, pid: int) -> bool:
    return conn.execute(text("""
        SELECT 1 FROM bracket_matches WHERE tournament_id = :tid AND (player1_id = :pid OR player2_id = :pid) LIMIT 1
    """), {"tid": tid, "pid": pid}).first() is not None


def _swap(conn, tid: int, old_id: int, new_id: int) -> tuple[int, int]:
    """Меняет old_id на new_id во всех слотах сетки и в прогнозах. Ручная правка: первый матч игрока
    помечается locked, чтобы автоимпорт не вернул старое имя. Возвращает (слотов, прогнозов)."""
    first = conn.execute(text("""
        SELECT id FROM bracket_matches
        WHERE tournament_id = :tid AND (player1_id = :old OR player2_id = :old)
        ORDER BY round_no LIMIT 1
    """), {"tid": tid, "old": old_id}).first()
    slots = 0
    for col in ("player1_id", "player2_id", "winner_id"):
        slots += conn.execute(text(f"UPDATE bracket_matches SET {col} = :new WHERE tournament_id = :tid AND {col} = :old"),
                              {"tid": tid, "old": old_id, "new": new_id}).rowcount
    picks = conn.execute(text("UPDATE bracket_picks SET player_id = :new WHERE tournament_id = :tid AND player_id = :old"),
                         {"tid": tid, "old": old_id, "new": new_id}).rowcount
    if first:
        conn.execute(text("UPDATE bracket_matches SET locked = true, source = 'manual' WHERE id = :id"), {"id": first[0]})
    return slots, picks


def replace_simple(conn, tid: int, old_pattern: str, new_name: str) -> str:
    """Простая замена: старый игрок ищется по части имени среди игроков сетки."""
    found = find_in_draw(conn, tid, old_pattern)
    if not found:
        raise ReplaceError(f"В сетке турнира нет игрока, похожего на «{old_pattern}».")
    if len(found) > 1:
        raise ReplaceError("Нашлось несколько игроков, уточни имя: " + ", ".join(_label(r) for r in found))
    old = found[0]
    new = find_player(conn, new_name)
    if new.id == old.id:
        raise ReplaceError("Это тот же игрок.")
    if _in_draw(conn, tid, new.id):
        raise ReplaceError(f"{_label(new)} уже есть в сетке этого турнира.")
    slots, picks = _swap(conn, tid, old.id, new.id)
    return f"{_label(old)} → {_label(new)}. Мест в сетке: {slots}, прогнозов перенесено: {picks}."


def replace_with_opponent(conn, tid: int, old_pattern: str, opponent: str, new_name: str) -> str:
    """Замена по сопернику: ищем матч первого круга, где играет соперник. Если на месте второго
    игрока кто-то есть и он похож на old_pattern, меняем его по всей сетке. Если место пустое
    (Q / LL ещё не известен), просто ставим туда нового игрока."""
    opp = find_in_draw(conn, tid, opponent)
    if not opp:
        raise ReplaceError(f"В сетке нет соперника «{opponent}».")
    if len(opp) > 1:
        raise ReplaceError("Под соперника подходят несколько игроков: " + ", ".join(_label(r) for r in opp))
    opp_id = opp[0].id
    m = conn.execute(text("""
        SELECT id, player1_id, player2_id FROM bracket_matches
        WHERE tournament_id = :tid AND (player1_id = :pid OR player2_id = :pid)
        ORDER BY round_no LIMIT 1
    """), {"tid": tid, "pid": opp_id}).first()
    side = 2 if m.player1_id == opp_id else 1
    old_id = m.player2_id if side == 2 else m.player1_id
    new = find_player(conn, new_name)
    if _in_draw(conn, tid, new.id):
        raise ReplaceError(f"{_label(new)} уже есть в сетке этого турнира.")
    if old_id is None:
        conn.execute(text(f"UPDATE bracket_matches SET player{side}_id = :new, locked = true, source = 'manual' WHERE id = :id"),
                     {"new": new.id, "id": m.id})
        return f"Пустое место против {_label(opp[0])} заполнено: {_label(new)}. Прогнозов на это место не было."
    old = conn.execute(text("SELECT id, name_en, name_ru FROM players WHERE id = :id"), {"id": old_id}).first()
    pat = old_pattern.strip().lower()
    if pat not in (old.name_en or "").lower() and pat not in (old.name_ru or "").lower():
        raise ReplaceError(f"Против {_label(opp[0])} играет {_label(old)}, а не «{old_pattern}». Проверь имена.")
    slots, picks = _swap(conn, tid, old.id, new.id)
    return f"{_label(old)} → {_label(new)} (соперник {_label(opp[0])}). Мест в сетке: {slots}, прогнозов перенесено: {picks}."


def _round_no(draw_size: int, label: str) -> int:
    rounds, n = [], draw_size
    while n >= 2:
        rounds.append({8: "QF", 4: "SF", 2: "F"}.get(n, f"R{n}"))
        n //= 2
    label = "F" if label == "Champion" else label  # чемпион в v2 = прогноз на финал
    if label not in rounds:
        raise ReplaceError(f"В этой сетке нет раунда {label}. Есть: {', '.join(rounds)}")
    return rounds.index(label) + 1


def edit_one_pick(conn, tid: int, user_id: int, round_label: str, old_name: str, new_name: str) -> str:
    """Поменять один прогноз одного пользователя в раунде."""
    t = conn.execute(text("SELECT draw_size FROM tournaments WHERE id = :tid"), {"tid": tid}).first()
    if not t or not t.draw_size:
        raise ReplaceError("У турнира не задан размер сетки.")
    rno = _round_no(t.draw_size, round_label)
    old = find_player(conn, old_name)
    new = find_player(conn, new_name)
    n = conn.execute(text("""
        UPDATE bracket_picks SET player_id = :new
        WHERE tournament_id = :tid AND user_id = :uid AND round_no = :rno AND player_id = :old
    """), {"new": new.id, "tid": tid, "uid": user_id, "rno": rno, "old": old.id}).rowcount
    if not n:
        raise ReplaceError("Такой прогноз не найден.")
    return f"Прогноз обновлён: {_label(old)} → {_label(new)} ({round_label})."
