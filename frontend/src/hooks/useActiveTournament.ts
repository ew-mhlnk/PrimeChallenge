'use client';

import { api, ApiError } from '@/lib/api';
import { requireLogin } from '@/lib/loginPrompt';
import { useCallback, useState, useEffect, useRef } from 'react';
import toast from 'react-hot-toast';
import { Tournament, BracketMatch } from '@/types';
import { pickRound, useSetSavedBracket } from '@/hooks/useTournament';
import { tr } from '@/lib/lang';
import { advancing, matchClosed } from '@/lib/teamEvent';

export type BracketRoundMap = { [roundName: string]: BracketMatch[]; };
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
  // United Cup: в сыгранных матчах дальше идёт настоящий победитель, а выбор вылетевшей страны снимается
  if (Object.values(data.bracket || {}).flat().some((m) => m.closes_at)) return mergeUnsaved(data, data.bracket!).bracket;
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
    const winnerOf = (n: number) => ({ name: advancing(prev?.find((x) => x.match_number === n)) || 'TBD' });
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
      } else if (!matchClosed(m)) {  // в закрытом матче остаётся то, что сохранено на сервере
        m.predicted_winner = isPlayer(mine) && (mine === p1 || mine === p2) ? mine : null;
      }
      if (isPlayer(mine) && m.predicted_winner !== mine) lost = true;
    });
  });
  return { bracket: merged, lost };
}

/** Матч, в котором есть кого выбирать: проход без соперника (Bye) в счёт не идёт. */
export const isPlayable = (m: BracketMatch) => !isBye(m.player1?.name) && !isBye(m.player2?.name);

/** Сколько матчей круга заполнено. Champion следует из финала и сам не считается. */
export function roundProgress(bracket: BracketRoundMap, round: string) {
  const ms = round === 'Champion' ? [] : (bracket[round] || []).filter((m) => isPlayable(m) && (!!m.predicted_winner || !matchClosed(m)));
  return { picked: ms.filter((m) => !!m.predicted_winner).length, total: ms.length };
}

export function bracketProgress(bracket: BracketRoundMap, rounds: string[]) {
  return rounds.map((r) => roundProgress(bracket, r))
    .reduce((a, b) => ({ picked: a.picked + b.picked, total: a.total + b.total }), { picked: 0, total: 0 });
}

const SAVE_DELAY_MS = 1000;  // ждём, пока игрок выбирает подряд, и сохраняем одним запросом

/** idle — в этот заход ещё ничего не меняли. */
export type SaveStatus = 'idle' | 'saving' | 'saved' | 'error';

export function useActiveTournament(tournament: Tournament) {
  const id = tournament.id.toString();
  const rounds = tournament.rounds || [];
  const setSavedBracket = useSetSavedBracket(id);

  const [bracket, setBracketState] = useState<BracketRoundMap>(() => buildUserBracket(tournament));
  // Вернулся к начатой сетке — открываем круг, где ещё есть что выбрать
  const [chosenRound, setSelectedRound] = useState<string | null>(() => {
    if (!bracketProgress(bracket, rounds).picked) return null;
    return rounds.find((r) => { const p = roundProgress(bracket, r); return p.picked < p.total; }) ?? null;
  });
  // Круги могут появиться, когда экран уже открыт (сетку создали позже турнира)
  const selectedRound = pickRound(rounds, chosenRound, tournament.starting_round);
  const [saveStatus, setSaveStatus] = useState<SaveStatus>('idle');

  const shown = useRef(tournament);
  // Сетка на экране: сохранение берёт её отсюда, даже если экран уже закрыли
  const current = useRef(bracket);
  const setBracket = useCallback((next: BracketRoundMap) => { current.current = next; setBracketState(next); }, []);
  // Номер последней правки и номер последней сохранённой. Не равны — на экране есть несохранённый выбор.
  const edits = useRef(0);
  const savedEdits = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const saving = useRef<Promise<boolean> | null>(null);

  // Запросы идут по одному: выбор, сделанный во время сохранения, уходит следом
  const save = useCallback(async (): Promise<boolean> => {
    setSaveStatus('saving');
    try {
      while (edits.current !== savedEdits.current) {
        const savingEdits = edits.current;
        const sent = current.current;
        const picks: PickPayload[] = Object.values(sent).flat().filter((m) => m.predicted_winner).map((m) => ({
          tournament_id: Number(id), round: m.round, match_number: Number(m.match_number), predicted_winner: String(m.predicted_winner),
        }));
        // keepalive: запрос дойдёт, даже если приложение сразу закрыли
        await api('/api/picks/bulk', { method: 'POST', body: JSON.stringify(picks), keepalive: true, resend: () => true });
        savedEdits.current = savingEdits;
        // Пока сохраняли, выбор мог измениться: в кэш кладём только то, что совпадает с экраном
        if (edits.current === savingEdits) setSavedBracket(sent, bracketProgress(sent, Object.keys(sent)));
      }
      setSaveStatus('saved');
      toast.dismiss('bracket-save');  // сообщение об ошибке больше не правда
      return true;
    } catch (e) {
      console.error('Save error:', e);
      setSaveStatus('error');
      const status = e instanceof ApiError ? e.status : 0;
      const text = (e as Error).message;
      if (text === 'Tournament is closed') {
        toast.error(tr('Прогнозы уже закрыты. Последний выбор не сохранился.', 'Picks are closed. Your last pick wasn’t saved.'), { id: 'bracket-save' });
      } else if (status === 401 || status === 403) {
        toast.error(tr('Сессия истекла. Обнови страницу, чтобы продолжить.', 'Your session has expired. Refresh the page to continue.'), { id: 'bracket-save' });
      } else {
        toast.error(status === 400 ? text : tr('Нет связи. Последний выбор пока не сохранён.', 'No connection. Your last pick isn’t saved yet.'), { id: 'bracket-save' });
      }
      return false;
    } finally {
      saving.current = null;
    }
  }, [id, setSavedBracket]);

  /** Сохранить сетку сейчас, не дожидаясь паузы. true — всё, что на экране, лежит на сервере. */
  const saveNow = useCallback((): Promise<boolean> => {
    clearTimeout(timer.current);
    if (saving.current) return saving.current;
    if (edits.current === savedEdits.current) return Promise.resolve(true);
    saving.current = save();
    return saving.current;
  }, [save]);

  const saveSoon = useCallback(() => {
    clearTimeout(timer.current);
    timer.current = setTimeout(saveNow, SAVE_DELAY_MS);
  }, [saveNow]);

  // Не ждём паузу, если игрок уходит с экрана или сворачивает приложение. Связь вернулась — пробуем снова
  useEffect(() => {
    const onHide = () => { if (document.visibilityState === 'hidden') saveNow(); };
    document.addEventListener('visibilitychange', onHide);
    window.addEventListener('pagehide', saveNow);
    window.addEventListener('online', saveNow);
    return () => {
      document.removeEventListener('visibilitychange', onHide);
      window.removeEventListener('pagehide', saveNow);
      window.removeEventListener('online', saveNow);
      saveNow();
    };
  }, [saveNow]);

  // Пришли свежие данные: показываем их, а несохранённый выбор переносим в новую сетку
  useEffect(() => {
    if (shown.current === tournament) return;
    shown.current = tournament;
    if (edits.current === savedEdits.current) {
      setBracket(buildUserBracket(tournament));
      return;
    }
    const { bracket: merged, lost } = mergeUnsaved(tournament, current.current);
    setBracket(merged);
    edits.current += 1;  // сетка другая: то, что сейчас уходит на сервер, уже не последнее
    saveSoon();
    if (lost) toast(tr('Состав сетки изменился. Проверь свои прогнозы.', 'The draw has changed. Check your picks.'), { id: 'bracket-changed' });
  }, [tournament, setBracket, saveSoon]);

  /** Выбрать победителя. Возвращает новую сетку или null, если ничего не изменилось. */
  const handlePick = (round: string, matchId: string, player: string): BracketRoundMap | null => {
    if (!isPlayer(player)) return null;
    if (!requireLogin(tr('Чтобы заполнить сетку и получать очки, нужен аккаунт.', 'You need an account to fill in brackets and earn points.'))) return null;

    const next: BracketRoundMap = JSON.parse(JSON.stringify(current.current));
    const m = next[round]?.find((x) => x.id === matchId);
    if (!m || !isPlayable(m) || matchClosed(m) || m.predicted_winner === player) return null;
    m.predicted_winner = player;
    propagate(next, rounds, round, m.match_number, player, false);

    edits.current += 1;
    setBracket(next);
    saveSoon();
    return next;
  };

  return { bracket, selectedRound, setSelectedRound, rounds, handlePick, saveNow, saveStatus };
}
