// Авторизация для двух миров:
// - мини-апп в Telegram: заголовок Authorization = initData (как было);
// - сайт в браузере: вход через Telegram-виджет или Яндекс, наш токен в localStorage,
//   заголовок Authorization = "Bearer <token>".
// Все запросы берут заголовок отсюда, поэтому страницы не различают, где их открыли.

const TOKEN_KEY = 'pc_site_token';
const USER_KEY = 'pc_site_user';

export type SiteUser = { id: number; first_name: string; last_name?: string; username?: string; photo_url?: string };

/** Открыто ли внутри Telegram (у мини-аппа есть подписанные initData). */
export function inTelegram(): boolean {
  if (typeof window === 'undefined') return false;
  if (window.Telegram?.WebApp?.initData) return true;
  // Скрипт Telegram ещё грузится, но Telegram уже передал данные в адресе
  return /tgWebAppData=/.test(window.location.hash || '');
}

export function getSiteToken(): string | null {
  if (typeof window === 'undefined') return null;
  try { return localStorage.getItem(TOKEN_KEY); } catch { return null; }
}

export function getSiteUser(): SiteUser | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem(USER_KEY);
    return raw ? (JSON.parse(raw) as SiteUser) : null;
  } catch { return null; }
}

export function saveSiteSession(token: string, user: SiteUser) {
  localStorage.setItem(TOKEN_KEY, token);
  localStorage.setItem(USER_KEY, JSON.stringify(user));
}

export function logout() {
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(USER_KEY);
}

/** Заголовок Authorization прямо сейчас: initData в Telegram, Bearer-токен на сайте, иначе ''. */
export function getAuthSync(): string {
  if (typeof window === 'undefined') return '';
  const initData = window.Telegram?.WebApp?.initData;
  if (initData) return initData;
  const token = getSiteToken();
  return token ? `Bearer ${token}` : '';
}

/** То же, но в Telegram подождать, пока скрипт отдаст initData (до 2 секунд). */
export async function waitAuth(): Promise<string> {
  for (let i = 0; i < 20; i++) {
    const v = getAuthSync();
    if (v && (!inTelegram() || window.Telegram?.WebApp?.initData)) return v;
    if (!inTelegram() && getSiteToken() === null && i >= 3) return '';
    await new Promise((r) => setTimeout(r, 100));
  }
  return getAuthSync();
}

/** ID текущего игрока: из Telegram или из входа на сайте. */
export function currentUserId(): number | null {
  if (typeof window === 'undefined') return null;
  return window.Telegram?.WebApp?.initDataUnsafe?.user?.id || getSiteUser()?.id || null;
}
