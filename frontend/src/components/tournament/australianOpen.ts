import { Tournament } from '@/types';

// Australian Open: свой фон (Figma 73:229) для карточки календаря и блока на главной.
export const isAustralianOpen = (t: Pick<Tournament, 'name'>) => /australian\s+open|чемпионат австралии/i.test(t.name || '');

// Градиент слева направо и узор, прижатый к правому краю с выходом на 11px; лишнее обрезает скругление.
// Размеры узора даны для карточки высотой 140. Блок повыше увеличивает его через --ao-scale.
const px = (n: number) => `calc(${n}px * var(--ao-scale, 1))`;
export const AO_BG = {
  backgroundImage: "url('/images/slams/australian-open.webp'), linear-gradient(to right, #038ACC 0%, #1542A9 51.056%, #1C2F8D 70.67%)",
  backgroundPosition: `right ${px(-11)} top ${px(-17)}, 0 0`,
  backgroundSize: `${px(218)} ${px(184)}, 100% 100%`,
  backgroundRepeat: 'no-repeat',
};

// Старт основной сетки 2027 года: воскресенье, 17 января (melbournepark.com.au).
// Запасная дата, пока турнир с будущей датой старта не заведён в календаре.
const NEXT_START = '17.01.2027';

const dayOf = (s?: string): Date | null => {
  const m = s?.match(/^(\d{1,2})\.(\d{1,2})\.(\d{4})/);
  return m ? new Date(Number(m[3]), Number(m[2]) - 1, Number(m[1])) : null;
};

/** Ближайший Australian Open и сколько календарных дней до него; null, если он уже начался. */
export function nextAustralianOpen(tournaments: Tournament[], now: number): { start: Date; days: number } | null {
  const d = new Date(now);
  const today = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const upcoming = (dates: (Date | null)[]) =>
    dates.filter((x): x is Date => !!x && x.getTime() >= today).sort((a, b) => a.getTime() - b.getTime())[0];
  const start = upcoming(tournaments.filter(isAustralianOpen).map((t) => dayOf(t.start))) ?? upcoming([dayOf(NEXT_START)]);
  // Округление убирает час, который добавляет или отнимает перевод часов
  return start ? { start, days: Math.round((start.getTime() - today) / 86_400_000) } : null;
}
