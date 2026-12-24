'use client';

import { useState } from 'react';
import Link from 'next/link';
import { motion } from 'framer-motion';
import { Tournament } from '@/types';
import { useHapticFeedback } from '@/hooks/useHapticFeedback';
import { surfaceOf } from '@/components/tournament/CalendarCard';
import { plural } from '@/lib/plural';
import { BTN_CHIP, PRESS, SURFACE, SectionHead } from './shared';
import { useNow } from './BracketHero';
import { SeriesState, calendarMonth, datesOf, monthsOf, seasonState } from './season';
import { tr } from '@/lib/lang';
import { daysText } from '@/lib/dates';
import { useT } from '@/hooks/useT';

// «Прогресс сезона»: серии тура отрезками в цвет покрытия, пройденное ярко, остальное приглушено.
// Нажатие на отрезок показывает серию внизу. Уже 1280px подписи под отрезками
// не помещаются, поэтому там название видно только в нижней строке.

const RING = 'outline-none focus-visible:ring-2 focus-visible:ring-pc-text';

function statusOf(s: SeriesState): { label: string; cls: string } {
  if (s.status === 'live') return { label: tr('Идёт', 'Live'), cls: 'bg-pc-lime text-pc-on-accent' };
  if (s.status === 'done') return { label: tr('Пройдено', 'Done'), cls: 'bg-pc-chip text-pc-muted' };
  return { label: tr(`Через ${daysText(s.daysLeft)}`, `In ${daysText(s.daysLeft)}`), cls: 'bg-pc-chip text-pc-text' };
}

export function SeasonProgress({ tournaments }: { tournaments: Tournament[] | null }) {
  const t = useT();
  const { impact, selection } = useHapticFeedback();
  const now = useNow(10 * 60_000);
  // null — показываем текущую серию, число — ту, что выбрал игрок
  const [picked, setPicked] = useState<number | null>(null);

  if (!tournaments) {
    return (
      <section>
        <SectionHead title={t('Прогресс сезона', 'Season progress')} />
        <div className="h-[255px] animate-pulse rounded-[24px] bg-pc-surface md:h-[207px] lg:h-[219px] xl:h-[257px]" />
      </section>
    );
  }

  const season = seasonState(tournaments, now);
  const index = picked ?? season.current;
  const active = season.series[index];
  const status = statusOf(active);
  const surface = surfaceOf(active.surface)!;

  return (
    <section>
      <SectionHead title={t('Прогресс сезона', 'Season progress')} extra={<span className="text-pc-muted/70">{season.year}</span>} />
      <div className={`${SURFACE} rounded-[24px] p-4 md:p-6 lg:px-8`}>
        <div className="flex items-baseline justify-between gap-4">
          <p className="text-[28px] font-bold leading-[34px] tracking-[-0.02em] tabular-nums text-pc-text lg:text-[36px] lg:leading-[42px]">
            {season.percent}%
          </p>
          <p className="text-[14px] font-medium leading-[20px] tabular-nums text-pc-muted">
            {t(`${season.done} из ${season.series.length} серий пройдено`, `${season.done} of ${season.series.length} swings done`)}
          </p>
        </div>

        <div role="group" aria-label={t('Серии сезона', 'Season swings')} className="mt-1 grid grid-cols-8 gap-1 lg:mt-2 lg:gap-2">
          {season.series.map((s, i) => {
            const on = i === index;
            const color = surfaceOf(s.surface)!.color;
            return (
              <button key={s.start} type="button" aria-pressed={on}
                aria-label={`${t(...s.name)}, ${datesOf(s)}, ${statusOf(s).label.toLowerCase()}`}
                onClick={() => { if (!on) selection(); setPicked(i); }}
                className={`group flex h-11 min-w-0 flex-col justify-center rounded-[8px] text-left xl:h-auto xl:justify-start xl:py-3 ${RING}`}>
                <span className="relative block h-2 w-full overflow-hidden rounded-full transition-[filter] duration-150 [@media(hover:hover)]:group-hover:brightness-125">
                  <span className="absolute inset-0 opacity-35" style={{ background: color }} />
                  <span className="absolute inset-y-0 left-0 rounded-full" style={{ background: color, width: `${s.progress * 100}%` }} />
                </span>
                {/* Точка под выбранным отрезком: там, где нет подписей */}
                <span aria-hidden className={`mx-auto mt-1.5 h-1 w-1 rounded-full bg-pc-text transition-opacity duration-150 xl:hidden ${on ? '' : 'opacity-0'}`} />
                <span className="mt-3 hidden text-[12px] font-medium leading-[16px] text-pc-muted/70 xl:block">{monthsOf(s)}</span>
                <span className={`mt-0.5 hidden w-full truncate text-[14px] leading-[20px] transition-colors duration-150 xl:block ${on ? 'font-bold text-pc-text' : 'font-medium text-pc-muted [@media(hover:hover)]:group-hover:text-pc-text'}`}>{t(...s.name)}</span>
              </button>
            );
          })}
        </div>

        <div className="mt-3 flex flex-col gap-4 border-t border-pc-stroke pt-4 md:flex-row md:items-center md:justify-between">
          <div className="min-w-0" aria-live="polite">
            <div className="flex items-center gap-2">
              <h3 className="min-w-0 truncate text-[17px] font-bold leading-[24px] text-pc-text">{t(...active.name)}</h3>
              <span className={`inline-flex h-6 shrink-0 items-center rounded-[6px] px-2 text-[13px] font-semibold leading-[18px] tabular-nums ${status.cls}`}>{status.label}</span>
            </div>
            <p className="mt-1 flex flex-wrap items-center gap-x-3 text-[14px] font-medium leading-[20px] text-pc-muted">
              <span>{datesOf(active)}</span>
              {/* У серий «Грунт» и «Трава» покрытие уже в названии */}
              {surface.label !== t(...active.name) && (
                <span className="flex items-center gap-1.5">
                  <span aria-hidden className="h-2 w-2 rounded-full" style={{ background: surface.color }} />
                  {surface.label}
                </span>
              )}
              {active.tournaments > 0 && <span>{active.tournaments} {t(plural(active.tournaments, 'турнир', 'турнира', 'турниров'), active.tournaments === 1 ? 'tournament' : 'tournaments')}</span>}
            </p>
          </div>
          <motion.div whileTap={PRESS} className="shrink-0">
            <Link href={`/archive?month=${calendarMonth(active)}`} onClick={() => impact('light')}
              className={`flex h-12 items-center justify-center rounded-full px-7 text-[17px] font-bold leading-[22px] ${BTN_CHIP}`}>
              {t('Турниры серии', 'See tournaments')}
            </Link>
          </motion.div>
        </div>
      </div>
    </section>
  );
}
