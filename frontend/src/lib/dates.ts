import { shownLang, tr } from '@/lib/lang';
import { plural } from '@/lib/plural';

// Даты и сроки на языке экрана. В английском день стоит перед месяцем, как в русском: «17 January».

const EN = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const RU = ['Январь', 'Февраль', 'Март', 'Апрель', 'Май', 'Июнь', 'Июль', 'Август', 'Сентябрь', 'Октябрь', 'Ноябрь', 'Декабрь'];
const RU_OF = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'];

export const locale = () => tr('ru-RU', 'en-GB');

/** Месяц 0..11: «Январь» */
export const monthName = (m: number) => tr(RU, EN)[m];
/** «17 января» → часть «января» */
export const monthOf = (m: number) => tr(RU_OF, EN)[m];
/** «Янв» */
export const monthShort = (m: number) => monthName(m).slice(0, 3);
/** Дни недели с понедельника: «Пн» */
export const weekDays = () => tr(['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'], ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su']);

export const daysText = (n: number) => tr(`${n} ${plural(n, 'день', 'дня', 'дней')}`, `${n} ${n === 1 ? 'day' : 'days'}`);

const STEMS = ['янв', 'фев', 'мар', 'апр', 'ма', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек'];

/** Даты турнира приходят готовой строкой: «26 окт - 1 ноя», «31 января – 6 февраля» */
export function datesText(raw?: string | null): string {
  if (!raw || shownLang() !== 'en') return raw || '';
  return raw.replace(/[а-яё]+/gi, (word) => {
    const w = word.toLowerCase();
    const m = STEMS.findIndex((s, i) => w.startsWith(s) && (i !== 4 || /^ма[йя]$/.test(w)));
    if (m < 0) return word;
    return w.length > 3 || m === 4 ? EN[m] : EN[m].slice(0, 3);
  });
}
