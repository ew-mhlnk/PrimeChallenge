import { getAuthSync, inTelegram } from '@/lib/auth';

// Гость может всё смотреть; когда он пытается сделать прогноз, показываем окно «Войди, чтобы участвовать».
const EVENT = 'pc:ask-login';

export function isGuest(): boolean {
  if (typeof window === 'undefined') return false;
  return !getAuthSync() && !inTelegram();
}

export function askLogin(reason?: string) {
  window.dispatchEvent(new CustomEvent(EVENT, { detail: reason || '' }));
}

/** true, если можно продолжать; иначе показывает окно входа и возвращает false. */
export function requireLogin(reason?: string): boolean {
  if (!isGuest()) return true;
  askLogin(reason);
  return false;
}

export function onAskLogin(cb: (reason: string) => void) {
  const h = (e: Event) => cb((e as CustomEvent<string>).detail);
  window.addEventListener(EVENT, h);
  return () => window.removeEventListener(EVENT, h);
}

/** Перейти на вход и вернуться на текущую страницу после него. */
export function goLogin() {
  sessionStorage.setItem('pc_login_next', window.location.pathname + window.location.search);
  window.location.href = '/login';
}
