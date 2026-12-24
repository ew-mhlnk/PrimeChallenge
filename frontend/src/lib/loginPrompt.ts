import { getAuthSync, inTelegram } from '@/lib/auth';

type Ask = { reason: string; lang: 'ru' | 'en' };

// Гость может всё смотреть; когда он пытается сделать прогноз, показываем окно «Войди, чтобы участвовать».
const EVENT = 'pc:ask-login';

export function isGuest(): boolean {
  if (typeof window === 'undefined') return false;
  return !getAuthSync() && !inTelegram();
}

export function askLogin(reason = '', lang: Ask['lang'] = 'ru') {
  window.dispatchEvent(new CustomEvent<Ask>(EVENT, { detail: { reason, lang } }));
}

/** true, если можно продолжать; иначе показывает окно входа и возвращает false. */
export function requireLogin(reason?: string, lang?: Ask['lang']): boolean {
  if (!isGuest()) return true;
  askLogin(reason, lang);
  return false;
}

export function onAskLogin(cb: (ask: Ask) => void) {
  const h = (e: Event) => cb((e as CustomEvent<Ask>).detail);
  window.addEventListener(EVENT, h);
  return () => window.removeEventListener(EVENT, h);
}

/** Перейти на вход и вернуться на текущую страницу после него. */
export const goLogin = () => openLogin('/login');

export function openLogin(page: '/login' | '/en') {
  sessionStorage.setItem('pc_login_next', window.location.pathname + window.location.search);
  window.location.href = page;
}
