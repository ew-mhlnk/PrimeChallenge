import { shownLang, tr } from '@/lib/lang';
import type { Tournament } from '@/types';

// Имена игроков и турниров по-английски. В данных они остаются русскими: имя в сетке служит ключом прогноза.
// Переводим только при показе, по словарю с сервера (backend/services/english.py).

type Names = { players: Record<string, string>; tournaments: Record<string, string> };

const KEY = 'pc_names_en';
const EVENT = 'pc:names';
let names: Names | null = null;
let version = 0;

function put(next: Names) {
  names = next;
  version += 1;
  window.dispatchEvent(new Event(EVENT));
}

export const namesVersion = () => version;
export function onNames(cb: () => void) {
  window.addEventListener(EVENT, cb);
  return () => window.removeEventListener(EVENT, cb);
}

let asked = false;
/** Прошлый словарь показываем сразу, свежий подтягиваем один раз за заход */
export async function loadNames() {
  if (asked) return;
  asked = true;
  try {
    const saved = localStorage.getItem(KEY);
    if (saved) put(JSON.parse(saved));
  } catch { /* приватный режим */ }
  try {
    const r = await fetch('/api/english/names');
    if (!r.ok) throw new Error(String(r.status));
    const next: Names = await r.json();
    put(next);
    try { localStorage.setItem(KEY, JSON.stringify(next)); } catch { /* нет места */ }
  } catch { asked = false; }
}

/** «🇫🇷 Л. Ван Аш» → «л ван аш». Такая же функция name_key есть на сервере, менять только вместе */
const keyOf = (s: string) => s.toLowerCase().replace(/ё/g, 'е').replace(/[^a-zа-я0-9]+/g, ' ').trim();

const RU = 'абвгдежзийклмнопрстуфхцчшщъыьэюя';
const EN = 'a b v g d e zh z i y k l m n o p r s t u f kh ts ch sh shch  y  e yu ya'.split(' ');
const letters = (s: string) => s.replace(/ё/g, 'е').replace(/[а-я]/gi, (c) => {
  const en = EN[RU.indexOf(c.toLowerCase())];
  return c === c.toLowerCase() ? en : en.slice(0, 1).toUpperCase() + en.slice(1);
});

const country = (s: string) => Array.from(s).slice(0, 2).map((c) => (c.codePointAt(0) ?? 0) - 0x1f1e6 + 65)
  .map((c) => (c >= 65 && c <= 90 ? String.fromCharCode(c) : '')).join('');

/** Имя игрока на языке экрана. Флаг спереди и посев в скобках остаются на месте */
export function playerName(raw: string): string {
  if (shownLang() !== 'en' || !/[а-яё]/i.test(raw)) return raw;
  const [, before, name, after] = raw.match(/^([^\p{L}]*)(.*?)(\s*\([^)]*\))?$/u)!;
  const key = keyOf(name);
  const book = names?.players ?? {};
  const en = book[`${country(raw)}|${key}`] ?? book[key] ?? book[`~${key.split(' ').pop()}`] ?? letters(name);
  return before + en + letters(after ?? '');
}

/** Название турнира на языке экрана: «🇦🇺 Аделаида Ж» → «🇦🇺 Adelaide Women» */
export function tournamentName(raw: string): string {
  if (shownLang() !== 'en' || !/[а-яё]/i.test(raw)) return raw;
  return names?.tournaments[raw] ?? raw.replace(/\sЖ$/, ' Women').replace(/\sМ$/, ' Men');
}

/** Описание турнира: английское пишется в админке, пока его нет, показываем русское */
export const descriptionOf = (t: Pick<Tournament, 'description' | 'description_en'>) =>
  tr(t.description, t.description_en || t.description);
