import { useSyncExternalStore } from 'react';
import { Lang, toLang } from '@/lib/predictionsText';

// Язык предсказаний: выбор игрока, иначе язык Telegram, иначе язык браузера. Остальное приложение пока только на русском.
const KEY = 'pc_predictions_lang';
const EVENT = 'pc:predictions-lang';
// Кому русский текст понятнее английского
const RU_LANGS = /^(ru|be|uk|kk|ky|uz|tg|hy|az)\b/i;

let chosen: Lang | null = null;

function read(): Lang {
  if (chosen) return chosen;
  try {
    const saved = localStorage.getItem(KEY);
    if (saved) return toLang(saved);
  } catch { /* приватный режим */ }
  const code = window.Telegram?.WebApp?.initDataUnsafe?.user?.language_code || navigator.language || 'ru';
  return RU_LANGS.test(code) ? 'ru' : 'en';
}

function subscribe(cb: () => void) {
  window.addEventListener(EVENT, cb);
  return () => window.removeEventListener(EVENT, cb);
}

export function setPredictionsLang(lang: Lang) {
  chosen = lang;
  try { localStorage.setItem(KEY, lang); } catch { /* приватный режим */ }
  window.dispatchEvent(new Event(EVENT));
}

export const usePredictionsLang = (): Lang => useSyncExternalStore(subscribe, read, () => 'ru');
