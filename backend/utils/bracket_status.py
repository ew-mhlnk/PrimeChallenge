import re
import logging
from typing import Dict, Set, List, Any

logger = logging.getLogger(__name__)

def normalize_name(name: str) -> str:
    """
    Очищает имя от мусора для сравнения.
    """
    if not name: return "tbd"
    n = str(name).lower().strip()
    if n == "tbd": return "tbd"
    if n == "bye": return "bye"
    
    # Убираем скобки, флаги, цифры
    n = re.sub(r'\s*\(.*?\)', '', n)
    n = re.sub(r'[^\w\s\u200b\u200c]', '', n)  # невидимые знаки различают квалифаеров (services/qualifiers.py)
    n = re.sub(r'\d+', '', n)
    n = n.strip().replace(" ", "")
    
    return n if n else "tbd"

def reconstruct_fantasy_bracket(bracket: Dict[str, List[Dict]], user_picks: List, repicks: bool = False) -> Dict[str, List[Dict]]:
    """
    Строит "Фэнтези-сетку".
    Добавлена ЛОГИКА СЛОТОВ для Visual Swap.
    repicks: после сыгранного матча можно было выбрать настоящего победителя (United Cup), тогда в следующем круге
    стоит он, а не тот, на кого игрок ставил раньше.
    """
    picks_map = {}
    for p in user_picks:
        rnd = getattr(p, 'round', None) or p.get('round')
        num = getattr(p, 'match_number', None) or p.get('match_number')
        if rnd and num:
            picks_map[(rnd, num)] = p

    fantasy_winners = {}
    rounds_order = ["R128", "R64", "R32", "R16", "QF", "SF", "F", "Champion"]
    
    for r_idx, r_name in enumerate(rounds_order):
        if r_name not in bracket: continue
        matches = bracket[r_name]
        
        for match in matches:
            m_num = match['match_number']
            
            # 1. Протаскивание
            if r_idx > 0:
                prev_round = rounds_order[r_idx - 1]
                source_1 = (m_num * 2) - 1
                source_2 = (m_num * 2)
                
                fp1 = fantasy_winners.get((prev_round, source_1))
                fp2 = fantasy_winners.get((prev_round, source_2))
                
                picked = picks_map.get((r_name, m_num)) if repicks else None
                picked = picked.predicted_winner if picked else None
                for side, fp in (("player1", fp1), ("player2", fp2)):
                    if fp and not (picked and picked not in (fp1, fp2) and picked == match[side]['name']):
                        match[side]['name'] = fp

            # 2. Обработка Прогноза
            pick_obj = picks_map.get((r_name, m_num))
            predicted_db = None
            
            # Данные о том, кто стоял в слотах В МОМЕНТ ПРОГНОЗА
            orig_p1 = None
            orig_p2 = None

            if pick_obj:
                predicted_db = getattr(pick_obj, 'predicted_winner', None) or (pick_obj.get('predicted_winner') if isinstance(pick_obj, dict) else None)
                orig_p1 = getattr(pick_obj, 'player1', None) or (pick_obj.get('player1') if isinstance(pick_obj, dict) else None)
                orig_p2 = getattr(pick_obj, 'player2', None) or (pick_obj.get('player2') if isinstance(pick_obj, dict) else None)

            current_p1_name = match['player1']['name']
            current_p2_name = match['player2']['name']

            final_predicted_name = None

            if predicted_db:
                db_norm = normalize_name(predicted_db)
                p1_norm = normalize_name(current_p1_name)
                p2_norm = normalize_name(current_p2_name)
                
                # А. Прямое совпадение имени
                if db_norm == p1_norm and p1_norm != "tbd":
                    final_predicted_name = current_p1_name
                elif db_norm == p2_norm and p2_norm != "tbd":
                    final_predicted_name = current_p2_name
                else:
                    # Б. Логика СЛОТОВ (Slot Logic) для Q/LL
                    # Если имя не совпало, проверяем: "А был ли это выбор СЛОТА 1?"
                    
                    # 1. Определяем, какой слот выбрал юзер (на основе старых имен)
                    user_slot = 0
                    if predicted_db == orig_p1: user_slot = 1
                    elif predicted_db == orig_p2: user_slot = 2
                    
                    # 2. Если слот совпал с текущим именем в сетке - бинго!
                    if user_slot == 1 and p1_norm != "tbd":
                        final_predicted_name = current_p1_name
                    elif user_slot == 2 and p2_norm != "tbd":
                        final_predicted_name = current_p2_name
                    else:
                        # Fallback: просто показываем то, что выбрал юзер
                        final_predicted_name = predicted_db
            
            # Авто-проход BYE
            if not final_predicted_name:
                if current_p2_name and normalize_name(current_p2_name) == "bye" and normalize_name(current_p1_name) != "tbd": 
                    final_predicted_name = current_p1_name
                elif current_p1_name and normalize_name(current_p1_name) == "bye" and normalize_name(current_p2_name) != "tbd": 
                    final_predicted_name = current_p2_name
            
            if final_predicted_name:
                fantasy_winners[(r_name, m_num)] = final_predicted_name
                match['predicted_winner'] = final_predicted_name 
            
            # Champion logic
            if r_name == "Champion":
                 w_f = fantasy_winners.get(("F", 1))
                 if w_f:
                     match['player1']['name'] = w_f
                     match['predicted_winner'] = w_f

    return bracket

def enrich_bracket_with_status(bracket: Dict[str, List[Dict]], true_draws: List) -> Dict[str, List[Dict]]:
    """
    Раскрашивает сетку.
    ВКЛЮЧЕНА ЛОГИКА СЛОТОВ (чтобы совпадала с калькулятором очков).
    """
    eliminated_players: Set[str] = set()
    real_winners_map = {}
    real_match_players = {}

    for td in true_draws:
        # Извлекаем данные (поддержка dict и object)
        winner = getattr(td, 'winner', None) or (td.get('winner') if isinstance(td, dict) else None)
        p1 = getattr(td, 'player1', None) or (td.get('player1') if isinstance(td, dict) else None)
        p2 = getattr(td, 'player2', None) or (td.get('player2') if isinstance(td, dict) else None)
        rnd = getattr(td, 'round', None) or (td.get('round') if isinstance(td, dict) else None)
        mn = getattr(td, 'match_number', None) or (td.get('match_number') if isinstance(td, dict) else None)

        key = f"{rnd}_{mn}"
        w_norm = normalize_name(winner)
        p1_norm = normalize_name(p1)
        p2_norm = normalize_name(p2)

        if w_norm not in ["tbd", "bye"]:
            real_winners_map[key] = w_norm
            if p1_norm not in ["tbd", "bye"] and p1_norm != w_norm: eliminated_players.add(p1_norm)
            if p2_norm not in ["tbd", "bye"] and p2_norm != w_norm: eliminated_players.add(p2_norm)
        
        real_match_players[key] = {
            "p1_norm": p1_norm, "p2_norm": p2_norm, "w_norm": w_norm,
            "real_p1": p1, "real_p2": p2
        }

    rounds_order = ["R128", "R64", "R32", "R16", "QF", "SF", "F", "Champion"]

    for r_name in rounds_order:
        if r_name not in bracket: continue
        
        for match in bracket[r_name]:
            match_key = f"{r_name}_{match['match_number']}"
            
            # Прогноз (уже нормализован в reconstruct, но тут берем как текст)
            pick_raw = match.get("predicted_winner")
            pick_norm = normalize_name(pick_raw)
            
            # Текущие игроки в сетке (на фронте)
            up1_norm = normalize_name(match['player1']['name'])
            up2_norm = normalize_name(match['player2']['name'])
            
            # Реальные данные матча
            real_data = real_match_players.get(match_key)
            rp1_norm = real_data["p1_norm"] if real_data else "tbd"
            rp2_norm = real_data["p2_norm"] if real_data else "tbd"
            real_winner_norm = real_data["w_norm"] if real_data else "tbd"

            # Статус слота
            def get_slot_status(u_norm, r_norm):
                if u_norm == "tbd": return "PENDING"
                if u_norm == "bye": return "CORRECT"
                if u_norm == r_norm: return "CORRECT"
                if u_norm in eliminated_players: return "INCORRECT"
                if r_norm == "tbd": return "PENDING"
                return "INCORRECT"

            p1_stat = get_slot_status(up1_norm, rp1_norm)
            p2_stat = get_slot_status(up2_norm, rp2_norm)

            m_stat = "PENDING"
            
            if pick_norm == "tbd": m_stat = "NO_PICK"
            elif pick_norm == "bye": m_stat = "CORRECT"
            elif real_winner_norm != "tbd":
                # === ЛОГИКА СРАВНЕНИЯ ===
                is_win = False
                
                # 1. По Имени
                if pick_norm == real_winner_norm:
                    is_win = True
                else:
                    # 2. По Слоту (Slot Fallback)
                    # Если имена разные, но позиции совпадают!
                    # pick_norm - кого мы видим в сетке (благодаря reconstruct это скорее всего "правильное" имя)
                    # Но если reconstruct не справился, попробуем понять по позициям.
                    
                    user_slot = 0
                    if pick_norm == up1_norm: user_slot = 1
                    elif pick_norm == up2_norm: user_slot = 2
                    
                    winner_slot = 0
                    if real_winner_norm == rp1_norm: winner_slot = 1
                    elif real_winner_norm == rp2_norm: winner_slot = 2
                    
                    if user_slot != 0 and user_slot == winner_slot:
                        is_win = True

                if is_win:
                    m_stat = "CORRECT"
                else:
                    m_stat = "INCORRECT"
            else:
                if pick_norm in eliminated_players: m_stat = "INCORRECT"
                else: m_stat = "PENDING"

            match["player1_status"] = p1_stat
            match["player2_status"] = p2_stat
            match["real_player1"] = real_data["real_p1"] if real_data else "TBD"
            match["real_player2"] = real_data["real_p2"] if real_data else "TBD"
            match["status"] = m_stat
            match["is_eliminated"] = (m_stat == "INCORRECT")

    return bracket