'use client';

import { AnimatePresence, motion } from 'framer-motion';
import { DailyMatch } from '@/types';
import { useDailyChallenge } from '@/hooks/useDailyChallenge';
import { useHapticFeedback } from '@/hooks/useHapticFeedback';
import { PickRow, pickState } from '@/components/daily/PickRow';
import { EASE_OUT, EmptyState, SURFACE, SectionHead } from './shared';
import { useT } from '@/hooks/useT';

// «Матчи дня»: лента карточек 320×120 на телефоне, колонка справа на компьютере.
// Выбор игрока подсвечивается лаймом; подсветка переезжает между строками.

const MatchCard = ({ m, onPick }: { m: DailyMatch; onPick: (id: string, w: 1 | 2) => void }) => {
  const status = (m.status || 'PLANNED').toUpperCase();
  const pick = Number(m.my_pick);
  const winner = Number(m.winner);
  const state = (p: 1 | 2) => pickState(status, pick, winner, p);
  const locked = status !== 'PLANNED';

  return (
    // На компьютере карточки стоят внутри общей панели, поэтому теряют свой фон и делятся линией
    <div className={`${SURFACE} relative flex w-[320px] shrink-0 snap-start flex-col gap-1 rounded-[23px] px-3 py-5 lg:w-full lg:rounded-none lg:bg-transparent lg:px-0 lg:py-3 lg:shadow-none lg:[&:not(:last-child)]:border-b lg:[&:not(:last-child)]:border-white/[0.06]`}>
      {status === 'LIVE' && (
        <span className="absolute right-3 top-1.5 lg:right-0 lg:top-0.5 rounded-[6px] bg-pc-live px-1.5 text-[10px] font-semibold leading-[14px] text-pc-surface">LIVE</span>
      )}
      <PickRow name={m.player1} state={state(1)} layoutId={`pick-${m.id}`} disabled={locked} onClick={() => onPick(m.id, 1)} />
      <PickRow name={m.player2} state={state(2)} layoutId={`pick-${m.id}`} disabled={locked} onClick={() => onPick(m.id, 2)} />
    </div>
  );
};

// Счётчик «2/8»: цифра выбранных мягко перекатывается при новом выборе
const Counter = ({ done, total }: { done: number; total: number }) => {
  const t = useT();
  return <span className="inline-flex overflow-hidden tabular-nums opacity-60" aria-label={t(`выбрано ${done} из ${total}`, `picked ${done} of ${total}`)}>
    <AnimatePresence mode="popLayout" initial={false}>
      <motion.span key={done}
        initial={{ y: 10, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: -10, opacity: 0 }}
        transition={{ duration: 0.18, ease: EASE_OUT }}>
        {done}
      </motion.span>
    </AnimatePresence>
    /{total}
  </span>;
};

export function DailyStrip() {
  const t = useT();
  const { matches, isLoading, makePick } = useDailyChallenge();
  const { impact } = useHapticFeedback();
  const done = matches.filter((m) => Number(m.my_pick) > 0).length;

  return (
    <section>
      <SectionHead title={t('Матчи дня', 'Today’s matches')} href="/daily" link={t('Все', 'All')} onLink={() => impact('light')}
        extra={matches.length > 0 ? <Counter done={done} total={matches.length} /> : null} />

      {isLoading ? (
        <div className="scrollbar-hide -mx-4 flex gap-3 overflow-hidden px-4 lg:mx-0 lg:block lg:h-[296px] lg:animate-pulse lg:rounded-[24px] lg:bg-pc-surface lg:px-0">
          {[0, 1].map((i) => <div key={i} className="h-[120px] w-[320px] shrink-0 animate-pulse rounded-[20px] bg-pc-surface lg:hidden" />)}
        </div>
      ) : matches.length === 0 ? (
        <EmptyState text={t('Сегодня матчей дня нет', 'No matches today')} className="h-[120px] !rounded-[20px] lg:h-[296px] lg:!rounded-[24px]" />
      ) : (
        // Компьютер: одна панель высотой с «Моей сеткой», внутри своя прокрутка, низ растворяется
        <div className="scrollbar-hide -mx-4 flex snap-x snap-mandatory scroll-px-4 gap-3 overflow-x-auto px-4 md:-mx-6 md:scroll-px-6 md:px-6 lg:mx-0 lg:block lg:h-[296px] lg:snap-none lg:overflow-y-auto lg:overflow-x-hidden lg:overscroll-contain lg:rounded-[24px] lg:bg-pc-surface lg:px-3 lg:pb-8 lg:pt-1 lg:shadow-[0_0_0_1px_rgba(190,215,255,0.08),inset_0_1px_0_0_rgba(255,255,255,0.06)] lg:[mask-image:linear-gradient(to_bottom,black_calc(100%-40px),transparent)]">
          {matches.map((m) => <MatchCard key={m.id} m={m} onPick={makePick} />)}
        </div>
      )}
    </section>
  );
}
