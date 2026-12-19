'use client';

import { AnimatePresence, motion } from 'framer-motion';
import { DailyMatch } from '@/types';
import { useDailyChallenge } from '@/hooks/useDailyChallenge';
import { useHapticFeedback } from '@/hooks/useHapticFeedback';
import { EASE_OUT, SPRING, SURFACE, SectionHead } from './shared';

// «Матчи дня»: лента карточек 320×120 на телефоне, колонка справа на компьютере.
// Выбор игрока подсвечивается лаймом; подсветка переезжает между строками.

type RowState = 'idle' | 'picked' | 'correct' | 'wrong';

const Row = ({ name, state, layoutId, disabled, onClick }: {
  name: string; state: RowState; layoutId: string; disabled: boolean; onClick: () => void;
}) => {
  const on = state !== 'idle';
  return (
    <button type="button" disabled={disabled} onClick={onClick}
      aria-pressed={on}
      className={`group relative flex h-[38px] w-full touch-manipulation items-center gap-3 rounded-[11px] px-3 text-left outline-none transition-colors duration-150 focus-visible:ring-2 focus-visible:ring-pc-text disabled:cursor-default ${on ? '' : '[@media(hover:hover)]:enabled:hover:bg-white/[0.06] enabled:active:bg-white/[0.1]'}`}>
      {on && (
        <motion.span layoutId={layoutId} transition={SPRING}
          className={`absolute inset-0 rounded-[11px] transition-colors duration-150 ${state === 'wrong' ? 'bg-pc-live/25' : 'bg-pc-lime [@media(hover:hover)]:group-enabled:group-hover:bg-pc-lime-hover group-enabled:group-active:bg-pc-lime-press'}`} />
      )}
      <span aria-hidden className={`relative h-[26px] w-[26px] shrink-0 rounded-full transition-colors duration-200 ${on && state !== 'wrong' ? 'bg-pc-base' : 'bg-[#D9D9D9]'}`} />
      <span className={`relative min-w-0 truncate text-[17px] font-semibold leading-[22px] transition-colors duration-200 ${on && state !== 'wrong' ? 'text-pc-on-accent' : on ? 'text-pc-text' : 'text-pc-muted'}`}>
        {name}
      </span>
      {/* Итог не только цветом: подпись справа */}
      {state === 'correct' && <span className="relative ml-auto shrink-0 text-[13px] font-semibold text-pc-on-accent">Угадал</span>}
      {state === 'wrong' && <span className="relative ml-auto shrink-0 text-[13px] font-semibold text-pc-text">Мимо</span>}
    </button>
  );
};

const MatchCard = ({ m, onPick }: { m: DailyMatch; onPick: (id: string, w: 1 | 2) => void }) => {
  const status = (m.status || 'PLANNED').toUpperCase();
  const pick = Number(m.my_pick) as 0 | 1 | 2;
  const winner = Number(m.winner);
  const state = (p: 1 | 2): RowState => {
    if (pick !== p) return 'idle';
    if (status === 'COMPLETED' && winner > 0) return winner === p ? 'correct' : 'wrong';
    return 'picked';
  };
  const locked = status !== 'PLANNED';

  return (
    // На компьютере карточки стоят внутри общей панели, поэтому теряют свой фон и делятся линией
    <div className={`${SURFACE} relative flex w-[320px] shrink-0 snap-start flex-col gap-1 rounded-[23px] px-3 py-5 lg:w-full lg:rounded-none lg:bg-transparent lg:px-0 lg:py-3 lg:shadow-none lg:[&:not(:last-child)]:border-b lg:[&:not(:last-child)]:border-white/[0.06]`}>
      {status === 'LIVE' && (
        <span className="absolute right-3 top-1.5 lg:right-0 lg:top-0.5 rounded-[6px] bg-pc-live px-1.5 text-[10px] font-semibold leading-[14px] text-pc-surface">LIVE</span>
      )}
      <Row name={m.player1} state={state(1)} layoutId={`pick-${m.id}`} disabled={locked} onClick={() => onPick(m.id, 1)} />
      <Row name={m.player2} state={state(2)} layoutId={`pick-${m.id}`} disabled={locked} onClick={() => onPick(m.id, 2)} />
    </div>
  );
};

// Счётчик «2/8»: цифра выбранных мягко перекатывается при новом выборе
const Counter = ({ done, total }: { done: number; total: number }) => (
  <span className="inline-flex overflow-hidden tabular-nums opacity-60" aria-label={`выбрано ${done} из ${total}`}>
    <AnimatePresence mode="popLayout" initial={false}>
      <motion.span key={done}
        initial={{ y: 10, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: -10, opacity: 0 }}
        transition={{ duration: 0.18, ease: EASE_OUT }}>
        {done}
      </motion.span>
    </AnimatePresence>
    /{total}
  </span>
);

export function DailyStrip() {
  const { matches, isLoading, makePick } = useDailyChallenge();
  const { impact } = useHapticFeedback();
  const done = matches.filter((m) => Number(m.my_pick) > 0).length;

  return (
    <section>
      <SectionHead title="Матчи дня" href="/daily" link="Все" onLink={() => impact('light')}
        extra={matches.length > 0 ? <Counter done={done} total={matches.length} /> : null} />

      {isLoading ? (
        <div className="scrollbar-hide -mx-4 flex gap-3 overflow-hidden px-4 lg:mx-0 lg:block lg:h-[296px] lg:animate-pulse lg:rounded-[24px] lg:bg-pc-surface lg:px-0">
          {[0, 1].map((i) => <div key={i} className="h-[120px] w-[320px] shrink-0 animate-pulse rounded-[20px] bg-pc-surface lg:hidden" />)}
        </div>
      ) : matches.length === 0 ? (
        <div className={`${SURFACE} flex h-[120px] items-center justify-center rounded-[20px] px-6 lg:h-[296px] lg:rounded-[24px] text-center text-[15px] font-medium leading-[20px] text-pc-muted`}>
          Сегодня матчей дня нет
        </div>
      ) : (
        // Компьютер: одна панель высотой с «Моей сеткой», внутри своя прокрутка, низ растворяется
        <div className="scrollbar-hide -mx-4 flex snap-x snap-mandatory scroll-px-4 gap-3 overflow-x-auto px-4 md:-mx-6 md:scroll-px-6 md:px-6 lg:mx-0 lg:block lg:h-[296px] lg:snap-none lg:overflow-y-auto lg:overflow-x-hidden lg:overscroll-contain lg:rounded-[24px] lg:bg-pc-surface lg:px-3 lg:pb-8 lg:pt-1 lg:shadow-[0_0_0_1px_rgba(190,215,255,0.08),inset_0_1px_0_0_rgba(255,255,255,0.06)] lg:[mask-image:linear-gradient(to_bottom,black_calc(100%-40px),transparent)]">
          {matches.map((m) => <MatchCard key={m.id} m={m} onPick={makePick} />)}
        </div>
      )}
    </section>
  );
}
