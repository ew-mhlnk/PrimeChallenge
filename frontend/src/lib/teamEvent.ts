import type { BracketMatch } from '@/types';
import { shownLang, tr } from '@/lib/lang';

// United Cup: играют страны, и у каждого матча своё закрытие. Те же правила на сервере: backend/services/team_event.py

export const isTeamEvent = (t: { type?: string | null }) => /united cup/i.test(t.type || '');

/** Матч начался или сыгран. Время закрытия приходит только у United Cup, у остальных турниров матч открыт, пока открыта сетка. */
export const matchClosed = (m: BracketMatch) => !!m.closes_at && Date.now() >= new Date(m.closes_at).getTime();

/** Кто идёт дальше: в сыгранном матче настоящий победитель, иначе выбор игрока. */
export const advancing = (m?: BracketMatch) => (m && matchClosed(m) && m.actual_winner) || m?.predicted_winner || null;

/** Подпись над матчем: до какого времени открыт прогноз (по часам игрока). */
export function closeNote(m: BracketMatch): string | null {
  if (!m.closes_at) return null;
  if (m.actual_winner) return tr('Матч сыгран', 'Match finished');
  if (matchClosed(m)) return tr('Матч начался, прогноз закрыт', 'Match started, picks closed');
  const when = new Date(m.closes_at).toLocaleString(shownLang() === 'en' ? 'en-GB' : 'ru-RU', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });
  return tr(`Прогноз открыт до ${when.replace(' в ', ', ')}`, `Pick by ${when.replace(' at ', ', ')}`);
}
