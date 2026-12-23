import { api } from '@/lib/api';
import { currentUserId, waitAuth } from '@/lib/auth';

// Знакомство и подсказки для новичков. Новичок — тот, кто ещё не сделал ни одного прогноза (GET /users/profile/new).
// Ответ запоминаем в браузере: после первого прогноза сервер скажет «не новичок», а остальные подсказки ещё нужны.

export type OnboardingStep = 'intro' | 'bracket' | 'daily';

const STEPS: OnboardingStep[] = ['intro', 'bracket', 'daily'];
const seenKey = (s: OnboardingStep) => `pc_onb_seen_${s}`;
const whoKey = () => `pc_onb_${currentUserId() ?? 'guest'}`;

// Память вкладки на случай, если localStorage недоступен: подсказка не должна возвращаться после закрытия
const memory = new Map<string, string>();
const read = (k: string) => {
  try { return localStorage.getItem(k) ?? memory.get(k) ?? null; } catch { return memory.get(k) ?? null; }
};
const write = (k: string, v: string | null) => {
  if (v === null) memory.delete(k); else memory.set(k, v);
  try { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch { /* хватит памяти вкладки */ }
};

export const markSeen = (step: OnboardingStep) => write(seenKey(step), '1');

/** Показать знакомство и подсказки заново (кнопка в правилах). */
export function restartOnboarding() {
  STEPS.forEach((s) => write(seenKey(s), null));
  write(whoKey(), 'new');
}

let asking: Promise<boolean> | null = null;

async function isNew(step: OnboardingStep): Promise<boolean> {
  const auth = await waitAuth();
  const known = read(whoKey());
  if (known) return known === 'new';
  // Гостя с главной встречает свой блок со входом, поэтому окно знакомства ему не показываем, только подсказки
  if (!auth) return step !== 'intro';
  asking ??= api<{ new: boolean }>('/api/users/profile/new')
    .then((r) => { write(whoKey(), r.new ? 'new' : 'old'); return r.new; })
    .finally(() => { asking = null; });
  return asking;
}

/** Нужно ли показать шаг. Нет ответа от сервера — не показываем, спросим в следующий раз. */
export async function needsStep(step: OnboardingStep): Promise<boolean> {
  if (read(seenKey(step))) return false;
  try { return await isNew(step); } catch { return false; }
}
