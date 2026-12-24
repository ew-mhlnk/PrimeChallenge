// Язык приложения: выбор игрока, иначе язык Telegram, иначе язык браузера. Админка всегда на русском.
// Тексты лежат рядом с местом, где показываются, парой: t('Комнаты', 'Rooms'). В компонентах — useT() из hooks/useT,
// вне компонентов (уведомления, даты, ошибки) — tr().

export type Lang = 'ru' | 'en';
/** Текст на двух языках для списков и констант: t(...pair) */
export type Pair = readonly [ru: string, en: string];
export type Tr = <A, B>(ru: A, en: B) => A | B;

export const toLang = (v: unknown): Lang => (v === 'en' ? 'en' : 'ru');

const KEY = 'pc_lang';
const OLD_KEY = 'pc_predictions_lang';  // здесь лежал выбор, пока на двух языках был только опрос
const EVENT = 'pc:lang';
// Кому русский текст понятнее английского. Такой же список в backend/bot/bot.py
const RU_LANGS = /^(ru|be|uk|kk|ky|uz|tg|hy|az)\b/i;
// Страницы сайта на русском ищут в поиске, поэтому роботам показываем их как есть
const ROBOTS = /bot|crawl|spider|slurp|lighthouse/i;

let current: Lang | null = null;

/** Язык из параметров запуска: SDK Telegram грузится позже первого экрана */
function telegramCode(): string | undefined {
  const ready = window.Telegram?.WebApp?.initDataUnsafe?.user?.language_code;
  if (ready) return ready;
  try {
    const data = new URLSearchParams(window.location.hash.slice(1)).get('tgWebAppData');
    return data ? JSON.parse(new URLSearchParams(data).get('user') || '{}').language_code : undefined;
  } catch { return undefined; }
}

function detect(): Lang {
  try {
    const saved = localStorage.getItem(KEY) || localStorage.getItem(OLD_KEY);
    if (saved) return toLang(saved);
  } catch { /* приватный режим */ }
  if (ROBOTS.test(navigator.userAgent)) return 'ru';
  return RU_LANGS.test(telegramCode() || navigator.language || 'ru') ? 'ru' : 'en';
}

export function getLang(): Lang {
  if (typeof window === 'undefined') return 'ru';
  const path = window.location.pathname;
  if (path === '/en') return 'en';
  if (path === '/login' || path.startsWith('/admin')) return 'ru';
  return (current ??= detect());
}

export function setLang(lang: Lang) {
  current = lang;
  try { localStorage.setItem(KEY, lang); } catch { /* приватный режим */ }
  window.dispatchEvent(new Event(EVENT));
}

export function onLang(cb: () => void) {
  window.addEventListener(EVENT, cb);
  return () => window.removeEventListener(EVENT, cb);
}

const RU: Tr = (ru) => ru;
const EN: Tr = (_, en) => en;

// Язык, на котором сейчас рисуется экран. Его ставит useT(): при гидратации первый кадр обязан совпасть
// с серверным, то есть быть русским, и функции вроде untilText() должны вернуть то же, что вернули на сервере.
let shown: Lang = 'ru';
export function show(lang: Lang): Tr {
  shown = lang;
  return lang === 'en' ? EN : RU;
}
export const shownLang = () => shown;

export const tr: Tr = (ru, en) => (shown === 'en' ? en : ru);

/** Скрыть русскую страницу, пока она не станет английской (components/LangRoot.tsx). Стоит в <head> */
export const LANG_WAIT = `(function(){try{var l=localStorage.${KEY}||localStorage.${OLD_KEY};` +
  `if(l?l==='en':!(${RU_LANGS}.test(navigator.language||'ru')||${ROBOTS}.test(navigator.userAgent)))` +
  `if(!/^\\/(admin|login|en)(\\/|$)/.test(location.pathname))document.documentElement.classList.add('lang-wait')}catch(e){}})()`;
