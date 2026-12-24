import { Tournament } from '@/types';
import type { Pair } from '@/lib/lang';
import { monthOf, monthShort } from '@/lib/dates';

// Серии сезона: отрезки тура, у каждого своё покрытие. Даты сверены с календарём ATP и WTA.
// Раз в год сюда добавляется новый сезон, прошедший остаётся на 100%, пока его не сменит следующий.

/** Даты ГГГГ-ММ-ДД включительно; surface читает surfaceOf из карточки календаря. */
export type Series = { name: Pair; start: string; end: string; surface: string };

const SEASONS: { year: number; series: Series[] }[] = [
  {
    year: 2027,
    series: [
      { name: ['Австралия', 'Australia'], start: '2027-01-01', end: '2027-01-31', surface: 'Хард' },
      { name: ['Ближний Восток', 'Middle East'], start: '2027-01-31', end: '2027-02-28', surface: 'Хард' },
      { name: ['Солнечный дубль', 'Sunshine Double'], start: '2027-03-03', end: '2027-03-28', surface: 'Хард' },
      { name: ['Грунт', 'Clay'], start: '2027-03-29', end: '2027-06-06', surface: 'Грунт' },
      { name: ['Трава', 'Grass'], start: '2027-06-07', end: '2027-07-11', surface: 'Трава' },
      { name: ['Летний хард', 'Summer hard courts'], start: '2027-07-12', end: '2027-09-12', surface: 'Хард' },
      { name: ['Азия и Европа', 'Asia and Europe'], start: '2027-09-12', end: '2027-11-07', surface: 'Хард' },
      // Шарлотт, 10–14 ноября, и Турин; дату конца Турина ATP ещё не объявил, взята третья неделя ноября
      { name: ['Итоговые', 'Finals'], start: '2027-11-10', end: '2027-11-21', surface: 'Хард' },
    ],
  },
];

const DAY = 86_400_000;
const utc = (iso: string) => Date.parse(`${iso}T00:00:00Z`);
const daysBetween = (a: string, b: string) => Math.round((utc(b) - utc(a)) / DAY);

/** Календарный день пользователя: ГГГГ-ММ-ДД */
export function dayKey(now: number): string {
  const d = new Date(now);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** Какая доля отрезка прошла к началу дня today: 0..1 (последний день засчитывается, когда закончился) */
const passed = (start: string, end: string, today: string) =>
  Math.min(1, Math.max(0, daysBetween(start, today) / (daysBetween(start, end) + 1)));

export type SeriesState = Series & {
  status: 'done' | 'live' | 'next';
  progress: number;
  /** Дней до старта, 0 у начавшихся */
  daysLeft: number;
  /** Турниров в календаре приложения (мужской и женский считаются отдельно) */
  tournaments: number;
};

export function seasonState(tournaments: Tournament[], now: number) {
  const today = dayKey(now);
  // Сезон меняется, когда заканчивается предыдущий
  const season = SEASONS.find((s) => s.series[s.series.length - 1].end >= today) ?? SEASONS[SEASONS.length - 1];
  const { year, series } = season;
  const last = series.length - 1;

  const counts = series.map(() => 0);
  for (const t of tournaments) {
    const m = t.start?.match(/^(\d{1,2})\.(\d{1,2})\.(\d{4})/);
    if (!m || Number(m[3]) !== year) continue;
    const start = `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
    const i = series.findLastIndex((s) => s.start <= start);
    if (i >= 0) counts[i]++;
  }

  const states = series.map((s, i): SeriesState => ({
    ...s,
    status: today > s.end ? 'done' : today >= s.start ? 'live' : 'next',
    progress: passed(s.start, s.end, today),
    daysLeft: Math.max(0, daysBetween(today, s.start)),
    tournaments: counts[i],
  }));
  const current = states.findIndex((s) => s.status !== 'done');

  return {
    year,
    series: states,
    done: states.filter((s) => s.status === 'done').length,
    /** Идущая серия, в паузе ближайшая, после сезона последняя */
    current: current < 0 ? last : current,
    percent: Math.floor(passed(series[0].start, series[last].end, today) * 100),
  };
}

const parts = (iso: string) => ({ m: Number(iso.slice(5, 7)) - 1, d: Number(iso.slice(8)) });

/** «1–31 января», «31 января – 28 февраля» */
export function datesOf({ start, end }: Series): string {
  const a = parts(start), b = parts(end);
  return a.m === b.m ? `${a.d}–${b.d} ${monthOf(b.m)}` : `${a.d} ${monthOf(a.m)} – ${b.d} ${monthOf(b.m)}`;
}

/** «Янв», «Мар – Июн» */
export function monthsOf({ start, end }: Series): string {
  const a = parts(start), b = parts(end);
  return a.m === b.m ? monthShort(a.m) : `${monthShort(a.m)} – ${monthShort(b.m)}`;
}

/** Месяц для адреса календаря: «02.2027». Серия, которая стартует в последний день месяца, открывает следующий */
export function calendarMonth({ start }: Series): string {
  const next = new Date(utc(start) + DAY).toISOString();
  return `${next.slice(5, 7)}.${next.slice(0, 4)}`;
}
