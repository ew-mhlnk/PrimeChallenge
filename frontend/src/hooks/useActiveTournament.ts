'use client';

import { getAuthSync } from '@/lib/auth';
import { requireLogin } from '@/lib/loginPrompt';
import { useState, useEffect, useRef } from 'react';
import toast from 'react-hot-toast';
import { Tournament, BracketMatch } from '@/types';
import { pickRound, useSetSavedBracket } from '@/hooks/useTournament';

type BracketRoundMap = { [roundName: string]: BracketMatch[]; };
type PickPayload = {
  tournament_id: number; round: string; match_number: number; predicted_winner: string;
};

// Полная структура сетки: недостающие матчи следующих раундов добавляем пустыми
function ensureStructure(base: BracketRoundMap, rList: string[], tId: number): BracketRoundMap {
  const newB: BracketRoundMap = JSON.parse(JSON.stringify(base));
  for (let i = 0; i < rList.length; i++) {
    const rName = rList[i];
    if (!newB[rName]) newB[rName] = [];
    const count = rName === 'Champion' ? 1 : (i === 0 ? newB[rName].length : Math.ceil(newB[rList[i-1]].length / 2));
    for (let m = 1; m <= count; m++) {
        if (!newB[rName].find((x) => x.match_number === m)) {
            newB[rName].push({
                id: `${tId}_${rName}_${m}`, match_number: m, round: rName,
                player1: { name: 'TBD' }, player2: { name: 'TBD' },
                predicted_winner: null, actual_winner: null, source_matches: []
            });
        }
    }
    newB[rName].sort((a, b) => a.match_number - b.match_number);
  }
  return newB;
}

// «Протаскивание»: победитель матча встаёт в следующий раунд
function propagate(bState: BracketRoundMap, rList: string[], cRound: string, mNum: number, wName: string | null, isRestoring = false) {
  const idx = rList.indexOf(cRound);
  if (idx === -1 || idx === rList.length - 1) return;
  const nRound = rList[idx + 1];

  if (nRound === 'Champion') {
      const cm = bState['Champion']?.find((m) => m.match_number === 1);
      if (cm) { cm.player1 = { name: wName || 'TBD' }; cm.predicted_winner = wName; }
      return;
  }

  const nNum = Math.ceil(mNum / 2);
  const isP1 = mNum % 2 !== 0; 
  const nm = bState[nRound]?.find((m) => m.match_number === nNum);

  if (nm) {
    const target = isP1 ? 'player1' : 'player2';
    nm[target] = { name: wName || 'TBD' };
    
    if (isRestoring) {
        if (nm.predicted_winner) {
            propagate(bState, rList, nRound, nNum, nm.predicted_winner, true);
        }
    } 
    else {
        if (nm.predicted_winner && nm.predicted_winner !== wName) {
            nm.predicted_winner = null;
            propagate(bState, rList, nRound, nNum, null, false);
        }
    }
  }
}

// Сетка для экрана: первый раунд с сервера, дальше игроки по прогнозам
function buildUserBracket(data: Tournament): BracketRoundMap {
  const rList = data.rounds || [];
  const userB = ensureStructure(data.bracket || {}, rList, data.id);
  for (let i = 1; i < rList.length; i++) {
      const rName = rList[i];
      if (userB[rName]) {
          userB[rName].forEach((m) => {
              m.player1 = { name: 'TBD' };
              m.player2 = { name: 'TBD' };
          });
      }
  }

  for (let i = 0; i < rList.length; i++) {
    const rName = rList[i];
    if (!userB[rName]) continue;
    
    userB[rName].forEach((m) => {
        if (i === 0) {
             if (m.player1?.name === 'Bye' && m.player2?.name && m.player2.name !== 'TBD') {
                 const w = m.player2.name; 
                 m.predicted_winner = w; 
                 propagate(userB, rList, rName, m.match_number, w, true);
             } else if (m.player2?.name === 'Bye' && m.player1?.name && m.player1.name !== 'TBD') {
                 const w = m.player1.name; 
                 m.predicted_winner = w; 
                 propagate(userB, rList, rName, m.match_number, w, true);
             }
        }
        if (m.predicted_winner) {
            propagate(userB, rList, rName, m.match_number, m.predicted_winner, true);
        }
    });
  }
  return userB;
}

const isBye = (name?: string) => name === 'Bye';
const isPlayer = (name?: string | null): name is string => !!name && name !== 'TBD' && name !== 'Bye';

/**
 * Свежая сетка с сервера плюс выбор, который игрок ещё не сохранил. Прогноз остаётся, если игрок по-прежнему
 * стоит в этом матче; снявшийся выпадает из всех следующих кругов. lost — выпал ли хоть один прогноз.
 */
function mergeUnsaved(data: Tournament, local: BracketRoundMap): { bracket: BracketRoundMap; lost: boolean } {
  const rList = data.rounds || [];
  const merged = ensureStructure(data.bracket || {}, rList, data.id);
  let lost = false;
  rList.forEach((round, i) => {
    const prev = i > 0 ? merged[rList[i - 1]] : null;
    const winnerOf = (n: number) => ({ name: prev?.find((x) => x.match_number === n)?.predicted_winner || 'TBD' });
    merged[round].forEach((m) => {
      if (round === 'Champion') {
        m.player1 = winnerOf(1);
        m.predicted_winner = isPlayer(m.player1.name) ? m.player1.name : null;
        return;
      }
      if (prev) {
        m.player1 = winnerOf(m.match_number * 2 - 1);
        m.player2 = winnerOf(m.match_number * 2);
      }
      const p1 = m.player1?.name, p2 = m.player2?.name;
      const mine = local[round]?.find((x) => x.match_number === m.match_number)?.predicted_winner;
      if (i === 0 && isBye(p1) !== isBye(p2)) {
        const passed = isBye(p1) ? p2 : p1;
        m.predicted_winner = isPlayer(passed) ? passed : null;
      } else {
        m.predicted_winner = isPlayer(mine) && (mine === p1 || mine === p2) ? mine : null;
      }
      if (isPlayer(mine) && m.predicted_winner !== mine) lost = true;
    });
  });
  return { bracket: merged, lost };
}

export function useActiveTournament(tournament: Tournament) {
  const id = tournament.id.toString();
  const rounds = tournament.rounds || [];
  const setSavedBracket = useSetSavedBracket(id);

  const [bracket, setBracket] = useState<BracketRoundMap>(() => buildUserBracket(tournament));
  const [chosenRound, setSelectedRound] = useState<string | null>(null);
  // Круги могут появиться, когда экран уже открыт (сетку создали позже турнира)
  const selectedRound = pickRound(rounds, chosenRound, tournament.starting_round);
  const [saveStatus, setSaveStatus] = useState<'idle' | 'loading' | 'success'>('idle');

  const shown = useRef(tournament);
  // Номер последней правки и номер последней сохранённой. Не равны — на экране есть несохранённый выбор.
  const edits = useRef(0);
  const savedEdits = useRef(0);

  // Пришли свежие данные: показываем их, а несохранённый выбор переносим в новую сетку
  useEffect(() => {
    if (shown.current === tournament) return;
    shown.current = tournament;
    if (edits.current === savedEdits.current) {
      setBracket(buildUserBracket(tournament));
      return;
    }
    const { bracket: merged, lost } = mergeUnsaved(tournament, bracket);
    setBracket(merged);
    if (lost) toast('Состав сетки изменился. Проверьте свои прогнозы.', { id: 'bracket-changed' });
  }, [tournament, bracket]);

  const handlePick = (round: string, matchId: string, player: string) => {
    if (!player || player === 'Bye' || player === 'TBD') return;
    if (!requireLogin('Чтобы заполнить сетку и получать очки, нужен аккаунт.')) return;

    edits.current += 1;
    setBracket((prev) => {
      const nb: BracketRoundMap = JSON.parse(JSON.stringify(prev));
      const m = nb[round]?.find((x) => x.id === matchId);
      
      if (m) {
        if (m.player1?.name === 'Bye' || m.player2?.name === 'Bye') return prev;
        m.predicted_winner = player;
        propagate(nb, rounds, round, m.match_number, player, false);
      }
      return nb;
    });
  };

  // --- SAVE ---
  const savePicks = async () => {
    if (!requireLogin()) return;
    setSaveStatus('loading');
    const savingEdits = edits.current;
    
    // Берем свежий initData перед отправкой
    const initData = getAuthSync();
    if (!initData) {
        toast.error('Ошибка авторизации. Перезагрузка...');
        setTimeout(() => window.location.reload(), 1500);
        setSaveStatus('idle');
        return;
    }
    
    const picks: PickPayload[] = [];
    Object.keys(bracket).forEach(r => bracket[r].forEach((m) => {
        if (m.predicted_winner) {
            picks.push({ 
                tournament_id: parseInt(id, 10), 
                round: m.round, 
                match_number: Number(m.match_number), 
                predicted_winner: String(m.predicted_winner) 
            });
        }
    }));

    if (picks.length === 0) {
        toast('Вы ничего не выбрали!', { icon: '🤔' });
        setSaveStatus('idle');
        return;
    }
    
    try {
        const res = await fetch('/api/picks/bulk', { 
            method: 'POST', 
            headers: { 'Content-Type': 'application/json', 'Authorization': initData }, 
            body: JSON.stringify(picks) 
        });

        if (!res.ok) {
            if (res.status === 401 || res.status === 403) {
                throw new Error('AUTH_EXPIRED');
            }
            if (res.status === 400) {
                const err = await res.json();
                throw new Error(err.detail || 'Ошибка сохранения');
            }
            throw new Error('Ошибка сервера');
        }

        savedEdits.current = savingEdits;
        setSavedBracket(bracket);
        setSaveStatus('success');
        setTimeout(() => setSaveStatus('idle'), 2000);
        
        if (window.Telegram?.WebApp?.HapticFeedback) {
            window.Telegram.WebApp.HapticFeedback.notificationOccurred('success');
        }

    } catch (err) {
        const e = err as Error;
        console.error("Save error:", e);
        setSaveStatus('idle');
        
        if (e.message === 'AUTH_EXPIRED') {
            toast.error('Сессия истекла. Обновляю...', { duration: 2000 });
            setTimeout(() => window.location.reload(), 2000);
        } else {
            toast.error(e.message || 'Не удалось сохранить');
        }
    }
  };

  return { bracket, selectedRound, setSelectedRound, rounds, handlePick, savePicks, saveStatus };
}
