'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { EmptyState, SURFACE } from '@/components/home/shared';
import { surfaceOf } from '@/components/tournament/CalendarCard';
import { useHapticFeedback } from '@/hooks/useHapticFeedback';
import type { Cabinet, DailyDay, HistoryRow } from './Cabinet';

// Дашборд профиля: плитки разного цвета и размера. Все турнирные плитки считаются из истории,
// поэтому переключатель сезона меняет их разом. Дейли живёт отдельно: последние 16 недель.

const FOCUS = 'outline-none focus-visible:ring-2 focus-visible:ring-pc-text focus-visible:ring-offset-2 focus-visible:ring-offset-pc-base';
const MONTHS = ['янв', 'фев', 'мар', 'апр', 'май', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек'];
const MONTHS_GEN = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'];
const SURFACES = ['Хард', 'Грунт', 'Трава'];
const ON_SURFACE: Record<string, string> = { 'Хард': 'на харде', 'Грунт': 'на грунте', 'Трава': 'на траве' };
// Цвет покрытия один на всё приложение, берём его из календаря турниров
const surfaceColor = (s: string) => surfaceOf(s)!.color;
const CATEGORIES = ['ТБШ', '1000', '500', '250', 'Итоговые'];
// Категории не занимают цвета покрытий: синий, оранжевый и зелёный здесь не используем
const CATEGORY_COLOR: Record<string, string> = { 'ТБШ': '#B8F227', '1000': '#A78BFA', '500': '#F2F5FA', '250': '#6B7688', 'Итоговые': '#F472B6' };

const num = (n: number) => n.toLocaleString('ru-RU');
const pct = (v: number | null) => (v === null ? '—' : `${Math.round(v)}%`);
export const plural = (n: number, one: string, few: string, many: string) => {
  const a = n % 10, b = n % 100;
  if (a === 1 && b !== 11) return one;
  return a >= 2 && a <= 4 && (b < 12 || b > 14) ? few : many;
};

function summarize(rows: HistoryRow[]) {
  const decided = rows.reduce((s, h) => s + h.decided, 0);
  const correct = rows.reduce((s, h) => s + Math.min(h.correct, h.decided), 0);
  const points = rows.reduce((s, h) => s + h.points, 0);
  return { tournaments: rows.length, decided, correct, points, accuracy: decided ? (correct * 100) / decided : null };
}

const TileTitle = ({ children, className = '' }: { children: React.ReactNode; className?: string }) => (
  <h3 className={`text-[15px] font-semibold leading-[20px] ${className}`}>{children}</h3>
);

/** Лаймовая плитка: точность по последним турнирам, столбик можно выбрать */
function AccuracyTile({ rows }: { rows: HistoryRow[] }) {
  const { impact } = useHapticFeedback();
  const [picked, setPicked] = useState<number | null>(null);
  const total = summarize(rows);
  const bars = rows.filter((h) => h.accuracy !== null)
    .sort((a, b) => (a.start || '').localeCompare(b.start || '') || a.tournament_id - b.tournament_id)
    .slice(-14);
  const cur = bars.find((h) => h.tournament_id === picked);

  return (
    <section className="col-span-2 flex flex-col rounded-[24px] bg-pc-lime p-5 text-pc-on-accent lg:col-span-7 lg:p-6">
      <div aria-live="polite">
        <TileTitle className="truncate">{cur ? cur.name : 'Точность прогнозов'}</TileTitle>
        <p className="mt-1 text-[48px] font-bold leading-[52px] tracking-[-0.03em]">{pct(cur ? cur.accuracy : total.accuracy)}</p>
        <p className="mt-1 text-[13px] font-medium leading-[18px]">
          {cur
            ? `${Math.min(cur.correct, cur.decided)} из ${cur.decided}${cur.rank ? ` · ${cur.rank} место из ${cur.participants}` : ''}`
            : total.decided ? `Угадано ${num(total.correct)} из ${num(total.decided)}` : 'Появится, когда сыграют первые матчи твоей сетки'}
        </p>
      </div>
      {bars.length > 0 && (
        <div className="mt-5 flex gap-2 lg:mt-auto lg:gap-3 lg:pt-5" role="group" aria-label="Точность по последним турнирам">
          {bars.map((h, i) => {
            const on = h.tournament_id === picked;
            const m = h.start ? Number(h.start.slice(5, 7)) - 1 : -1;
            return (
              <button key={h.tournament_id} type="button" aria-pressed={on}
                aria-label={`${h.name}: ${pct(h.accuracy)}`} title={`${h.name}: ${pct(h.accuracy)}`}
                onClick={() => { impact('light'); setPicked(on ? null : h.tournament_id); }}
                className={`min-w-0 max-w-[56px] flex-1 flex-col items-center rounded-[14px] outline-none focus-visible:ring-2 focus-visible:ring-pc-base focus-visible:ring-offset-2 focus-visible:ring-offset-pc-lime ${i < bars.length - 8 ? 'hidden lg:flex' : 'flex'}`}>
                <span className={`relative block h-[148px] w-full overflow-hidden rounded-[14px] transition-colors duration-150 ${on ? 'bg-pc-base/30' : 'bg-pc-base/[0.14]'}`}>
                  <span className={`absolute inset-x-0 bottom-0 rounded-[14px] bg-pc-base transition-opacity duration-150 ${picked !== null && !on ? 'opacity-50' : ''}`}
                    style={{ height: `${h.accuracy}%` }} />
                </span>
                <span className={`mt-2 text-[12px] leading-[16px] ${on ? 'font-bold' : 'font-medium'}`}>{m >= 0 ? MONTHS[m] : '·'}</span>
              </button>
            );
          })}
        </div>
      )}
    </section>
  );
}

/** Покрытия тремя кольцами, у каждого свой цвет */
function SurfaceTile({ rows }: { rows: HistoryRow[] }) {
  const data = SURFACES.map((s) => ({ s, ...summarize(rows.filter((h) => h.surface === s)) }));
  const played = data.filter((d) => d.tournaments > 0);
  // Как на сервере: по точности, если решённых прогнозов достаточно, иначе по среднему за турнир
  const enough = played.filter((d) => d.decided >= 10);
  const best = enough.length
    ? enough.reduce((a, b) => ((b.accuracy ?? 0) > (a.accuracy ?? 0) ? b : a))
    : played.length ? played.reduce((a, b) => (b.points / b.tournaments > a.points / a.tournaments ? b : a)) : null;
  const radius = [62, 45, 28];

  return (
    <section className={`${SURFACE} col-span-2 flex flex-col rounded-[24px] p-5 text-pc-text lg:col-span-5 lg:p-6`}>
      <TileTitle className="text-pc-muted">Покрытия</TileTitle>
      <p className="mt-1 text-balance text-[28px] font-bold leading-[34px] tracking-[-0.02em]">
        {best ? `Лучше всего ${ON_SURFACE[best.s]}` : 'Пока не ясно'}
      </p>
      <div className="mt-5 flex items-center justify-between gap-4 lg:mt-auto">
        <ul className="flex min-w-0 flex-1 flex-col gap-3">
          {data.map((d) => (
            <li key={d.s} className="flex items-start gap-2.5">
              <span className="mt-[5px] h-3 w-3 shrink-0 rounded-full" style={{ background: surfaceColor(d.s) }} aria-hidden />
              <span className="min-w-0">
                <span className="block text-[16px] font-semibold leading-[22px]">{d.s} {d.accuracy !== null && pct(d.accuracy)}</span>
                <span className="block text-[13px] leading-[18px] text-pc-muted">
                  {d.tournaments ? `${d.tournaments} ${plural(d.tournaments, 'турнир', 'турнира', 'турниров')}` : 'ещё не играл'}
                </span>
              </span>
            </li>
          ))}
        </ul>
        <svg viewBox="0 0 140 140" className="h-[148px] w-[148px] shrink-0 -rotate-90 lg:h-[184px] lg:w-[184px]" aria-hidden>
          {data.map((d, i) => {
            const len = 2 * Math.PI * radius[i];
            return (
              <g key={d.s} fill="none" strokeWidth="13">
                <circle cx="70" cy="70" r={radius[i]} stroke={surfaceColor(d.s)} strokeOpacity="0.2" />
                {!!d.accuracy && <circle cx="70" cy="70" r={radius[i]} stroke={surfaceColor(d.s)} strokeLinecap="round"
                  strokeDasharray={`${(len * d.accuracy) / 100} ${len}`} />}
              </g>
            );
          })}
        </svg>
      </div>
    </section>
  );
}

/** Белая плитка: лучшее место в завершённом турнире */
function BestPlaceTile({ rows }: { rows: HistoryRow[] }) {
  const { impact } = useHapticFeedback();
  const best = rows.filter((h) => h.done && h.rank)
    .sort((a, b) => a.rank! - b.rank! || b.participants - a.participants)[0];
  const cls = 'col-span-1 flex min-h-[172px] min-w-0 flex-col rounded-[24px] bg-pc-text p-4 text-pc-on-accent lg:col-span-3 lg:p-5';
  if (!best) {
    return (
      <section className={cls}>
        <TileTitle>Лучшее место</TileTitle>
        <p className="mt-auto text-pretty text-[13px] font-medium leading-[18px]">Появится, когда завершится твой первый турнир</p>
      </section>
    );
  }
  return (
    <Link href={`/leaderboard/tournaments/${best.tournament_id}`} onClick={() => impact('light')}
      className={`${cls} transition-colors duration-150 active:bg-pc-muted [@media(hover:hover)]:hover:bg-white ${FOCUS}`}>
      <span className="flex items-start justify-between gap-2">
        <TileTitle>Лучшее место</TileTitle>
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-pc-lime" aria-hidden>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><path d="M7 17L17 7M8 7h9v9" /></svg>
        </span>
      </span>
      <span className="mt-auto text-[44px] font-bold leading-[48px] tracking-[-0.03em]">{best.rank}</span>
      <span className="text-[13px] font-medium leading-[18px]">из {num(best.participants)}</span>
      <span className="truncate text-[13px] font-medium leading-[18px]">{best.name}</span>
    </Link>
  );
}

/** Плитка со штриховкой: как часто игрок попадает в тройку */
function PodiumTile({ rows }: { rows: HistoryRow[] }) {
  const done = rows.filter((h) => h.done && h.rank && h.participants >= 2);
  const top = done.filter((h) => h.rank! <= 3).length;
  const share = done.length ? (top * 100) / done.length : 0;
  return (
    <section className="relative col-span-1 flex min-h-[172px] min-w-0 flex-col overflow-hidden rounded-[24px] bg-pc-chip p-4 lg:col-span-3 lg:p-5">
      <span className="absolute inset-y-0 left-0 rounded-r-[12px]" aria-hidden
        style={{ width: `${share}%`, display: share ? undefined : 'none',
          background: 'repeating-linear-gradient(135deg, rgba(190,215,255,0.2) 0 3px, rgba(190,215,255,0.06) 3px 8px)' }} />
      <TileTitle className="relative text-pc-text">В тройке лучших</TileTitle>
      <p className="relative mt-auto text-[44px] font-bold leading-[48px] tracking-[-0.03em] text-pc-text">{top}</p>
      <p className="relative text-[13px] font-medium leading-[18px] text-pc-muted">
        {done.length ? `из ${done.length} ${plural(done.length, 'завершённого', 'завершённых', 'завершённых')}` : 'нет завершённых турниров'}
      </p>
      {done.length > 0 && <p className="relative text-[13px] font-medium leading-[18px] text-pc-muted">{pct(share)} турниров</p>}
    </section>
  );
}

/** Сколько точек из 100 достаётся каждой категории (сумма всегда ровно 100) */
function dots(values: number[]): number[] {
  const sum = values.reduce((a, b) => a + b, 0);
  if (!sum) return values.map(() => 0);
  const raw = values.map((v) => (v * 100) / sum);
  const out = raw.map(Math.floor);
  const order = raw.map((v, i) => [v - out[i], i]).sort((a, b) => b[0] - a[0]);
  for (let k = 0, left = 100 - out.reduce((a, b) => a + b, 0); k < left; k++) out[order[k][1]]++;
  return out;
}

/** Откуда очки: 100 точек, поделённых между категориями турниров */
function PointsTile({ rows }: { rows: HistoryRow[] }) {
  const parts = CATEGORIES.map((c) => ({ c, points: summarize(rows.filter((h) => h.category === c)).points }));
  const share = dots(parts.map((p) => p.points));
  const cells = parts.flatMap((p, i) => Array<string>(share[i]).fill(CATEGORY_COLOR[p.c]));
  const total = parts.reduce((s, p) => s + p.points, 0);
  return (
    <section className={`${SURFACE} col-span-2 flex flex-col rounded-[24px] p-5 lg:col-span-6`}>
      <div className="flex items-baseline justify-between gap-3">
        <TileTitle className="text-pc-muted">Откуда очки</TileTitle>
        <p className="text-[20px] font-bold leading-[26px] tracking-[-0.01em]">{num(total)}</p>
      </div>
      <div className="mt-4 grid grid-cols-[repeat(20,minmax(0,1fr))] gap-1" aria-hidden>
        {Array.from({ length: 100 }, (_, i) => (
          // Заполняем столбиками сверху вниз, чтобы категории шли полосами слева направо
          <span key={i} className="h-3 rounded-[3px] bg-pc-chip lg:h-3.5" style={{ background: cells[(i % 20) * 5 + Math.floor(i / 20)] }} />
        ))}
      </div>
      {total > 0 ? (
        <ul className="mt-4 flex flex-wrap gap-x-4 gap-y-1.5">
          {parts.filter((p) => p.points > 0).map((p) => (
            <li key={p.c} className="flex items-center gap-1.5 text-[13px] leading-[18px] text-pc-muted">
              <span className="h-2.5 w-2.5 rounded-[3px]" style={{ background: CATEGORY_COLOR[p.c] }} aria-hidden />
              {p.c} <span className="font-semibold text-pc-text">{num(p.points)}</span>
            </li>
          ))}
        </ul>
      ) : <p className="mt-4 text-[13px] leading-[18px] text-pc-muted">Очки появятся после первых сыгранных матчей</p>}
    </section>
  );
}

/** Матрица «покрытие × категория»: строка в цвете покрытия, чем ярче, тем точнее */
function MatrixTile({ rows }: { rows: HistoryRow[] }) {
  const unknown = rows.filter((h) => !h.surface).length;
  return (
    <section className={`${SURFACE} col-span-2 flex flex-col rounded-[24px] p-5 lg:col-span-7 lg:p-6`}>
      <TileTitle className="text-pc-muted">Точность по категориям</TileTitle>
      <table className="-mx-1 mt-3 w-[calc(100%+8px)] table-fixed border-separate border-spacing-1 text-center lg:flex-1">
        <thead>
          <tr>
            <th className="w-[52px]"><span className="sr-only">Покрытие</span></th>
            {CATEGORIES.map((c) => <th key={c} scope="col" className="pb-1 text-[12px] font-medium leading-[16px] text-pc-muted">{c === 'Итоговые' ? 'Итог.' : c}</th>)}
          </tr>
        </thead>
        <tbody>
          {SURFACES.map((s) => (
            <tr key={s}>
              <th scope="row" className="text-left text-[13px] font-medium leading-[18px] text-pc-muted">{s}</th>
              {CATEGORIES.map((c) => {
                const x = summarize(rows.filter((h) => h.surface === s && h.category === c));
                const alpha = x.accuracy === null ? 0 : 0.15 + (x.accuracy / 100) * 0.65;
                return (
                  <td key={c} title={x.tournaments ? `${x.tournaments} ${plural(x.tournaments, 'турнир', 'турнира', 'турниров')}, угадано ${x.correct} из ${x.decided}` : 'Не играл'}
                    className={`h-12 rounded-[10px] text-[15px] font-semibold tabular-nums ${alpha ? 'text-pc-text' : 'text-pc-muted/60'}`}
                    style={{ background: alpha ? `${surfaceColor(s)}${Math.round(alpha * 255).toString(16).padStart(2, '0')}` : 'rgba(35,42,56,0.5)' }}>
                    {x.accuracy !== null ? pct(x.accuracy) : x.tournaments ? '…' : '—'}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
      {unknown > 0 && <p className="mt-2 text-[12px] leading-[16px] text-pc-muted">Без покрытия: {unknown} {plural(unknown, 'турнир', 'турнира', 'турниров')}, в таблицу не вошли</p>}
    </section>
  );
}

const WEEKS = 16;
const isoShift = (iso: string, days: number) => {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
};
const dayTitle = (iso: string) => `${Number(iso.slice(8))} ${MONTHS_GEN[Number(iso.slice(5, 7)) - 1]}`;

/** Дейли: календарь угаданных матчей по дням, строки — дни недели с понедельника */
function DailyTile({ days, points, accuracy }: { days: DailyDay[]; points: number; accuracy: number | null }) {
  const [sel, setSel] = useState<number | null>(null);
  const byDate = useMemo(() => new Map(days.map((d) => [d.date, d])), [days]);
  // Дни матчей на сервере московские
  const today = new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Moscow' });
  const weekday = (new Date(`${today}T00:00:00Z`).getUTCDay() + 6) % 7;
  const first = isoShift(today, -weekday - (WEEKS - 1) * 7);
  const count = (WEEKS - 1) * 7 + weekday + 1;
  const cells = Array.from({ length: count }, (_, i) => isoShift(first, i));
  const cur = sel === null ? null : cells[sel];
  const info = cur ? byDate.get(cur) : undefined;

  const onKey = (e: React.KeyboardEvent) => {
    const step = { ArrowUp: -1, ArrowDown: 1, ArrowLeft: -7, ArrowRight: 7 }[e.key];
    if (!step) return;
    e.preventDefault();
    setSel((v) => Math.min(count - 1, Math.max(0, v === null ? count - 1 : v + step)));
  };

  return (
    <section className={`${SURFACE} col-span-2 flex flex-col rounded-[24px] p-5 lg:col-span-5 lg:p-6`}>
      <TileTitle className="text-pc-muted">Дейли</TileTitle>
      <div className="mt-1 flex gap-6">
        <p className="text-[28px] font-bold leading-[34px] tracking-[-0.02em]">{num(points)}
          <span className="ml-1.5 text-[15px] font-medium tracking-normal text-pc-muted">{plural(points, 'очко', 'очка', 'очков')}</span></p>
        {accuracy !== null && <p className="text-[28px] font-bold leading-[34px] tracking-[-0.02em]">{pct(accuracy)}
          <span className="ml-1.5 text-[15px] font-medium tracking-normal text-pc-muted">точность</span></p>}
      </div>
      <div tabIndex={0} role="group" aria-label="Угаданные матчи Дейли по дням, 16 недель. Стрелки выбирают день"
        onKeyDown={onKey} onPointerLeave={(e) => { if (e.pointerType === 'mouse') setSel(null); }}
        className={`mt-4 grid grid-flow-col grid-rows-7 rounded-[6px] ${FOCUS}`}
        style={{ gridTemplateColumns: `repeat(${WEEKS}, minmax(0, 1fr))` }}>
        {cells.map((iso, i) => {
          const d = byDate.get(iso);
          const bg = !d ? undefined : d.correct === 0 ? 'rgba(201,208,220,0.35)' : `rgba(184,242,39,${d.correct >= 4 ? 1 : d.correct >= 2 ? 0.65 : 0.38})`;
          return (
            <span key={iso} className="p-[2px]" onClick={() => setSel(i)} onPointerEnter={(e) => { if (e.pointerType === 'mouse') setSel(i); }}>
              <span className={`block h-4 rounded-[4px] bg-pc-chip ${sel === i ? 'ring-2 ring-pc-text' : ''}`} style={{ background: bg }} />
            </span>
          );
        })}
      </div>
      <div className="mt-3 flex min-h-[18px] flex-wrap items-center justify-between gap-x-4 gap-y-1 text-[13px] leading-[18px] text-pc-muted">
        <span aria-live="polite">
          {cur ? `${dayTitle(cur)}: ${info ? `угадано ${info.correct} из ${info.total}` : 'без прогнозов'}` : days.length ? `С ${dayTitle(first)}` : 'Угадывай матчи дня, и клетки загорятся'}
        </span>
        <span className="flex items-center gap-1" aria-label="Чем ярче клетка, тем больше угадано">
          0
          {['rgba(201,208,220,0.35)', 'rgba(184,242,39,0.38)', 'rgba(184,242,39,0.65)', '#B8F227'].map((c) => <span key={c} className="h-3 w-3 rounded-[3px]" style={{ background: c }} aria-hidden />)}
          4+
        </span>
      </div>
    </section>
  );
}

export function Dashboard({ cabinet }: { cabinet: Cabinet }) {
  const { impact } = useHapticFeedback();
  const [year, setYear] = useState<number | null>(null);
  const { history, summary } = cabinet;
  const years = useMemo(() => [...new Set(history.map((h) => h.year).filter((y): y is number => !!y))].sort((a, b) => b - a), [history]);
  const rows = useMemo(() => (year ? history.filter((h) => h.year === year) : history), [history, year]);

  return (
    <section aria-label="Статистика">
      {years.length > 1 && (
        <div className="-mx-4 mb-3 overflow-x-auto px-4 scrollbar-hide md:-mx-6 md:px-6 lg:mx-0 lg:px-0">
          <div role="group" aria-label="Сезон" className="inline-flex min-w-full rounded-full bg-pc-surface p-1 lg:min-w-0">
            {[null, ...years].map((y) => (
              <button key={y ?? 'all'} type="button" aria-pressed={year === y} onClick={() => { impact('light'); setYear(y); }}
                className={`h-11 flex-1 whitespace-nowrap rounded-full px-5 text-[15px] font-semibold leading-[20px] transition-colors duration-150 ${FOCUS} ${year === y ? 'bg-pc-lime text-pc-on-accent' : 'text-pc-muted [@media(hover:hover)]:hover:text-pc-text'}`}>
                {y ?? 'Всё время'}
              </button>
            ))}
          </div>
        </div>
      )}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-12 lg:gap-4">
        {rows.length === 0 ? (
          <EmptyState className="col-span-2 min-h-[220px] lg:col-span-7" text="Заполни первую сетку, и здесь появится статистика"
            action={{ label: 'К турнирам', href: '/archive' }} />
        ) : (
          <>
            <AccuracyTile key={year ?? 'all'} rows={rows} />
            <SurfaceTile rows={rows} />
            <BestPlaceTile rows={rows} />
            <PodiumTile rows={rows} />
            <PointsTile rows={rows} />
            <MatrixTile rows={rows} />
          </>
        )}
        <DailyTile days={cabinet.daily_days || []} points={summary.daily_points} accuracy={summary.daily_accuracy} />
      </div>
    </section>
  );
}
