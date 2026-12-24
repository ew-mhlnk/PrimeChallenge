'use client';

import { useEffect, useRef } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { EASE_OUT } from '../home/shared';
import { Accent, roundLabel } from './theme';
import { useT } from '@/hooks/useT';

// Вкладки раундов (макет 03a): открытый раунд белый с текстом цвета тура,
// остальные на поверхности. Вкладка заливается цветом тура по мере заполнения раунда, у готового появляется галочка.

const RING = 'outline-none focus-visible:ring-2 focus-visible:ring-pc-text focus-visible:ring-offset-2 focus-visible:ring-offset-pc-base';

export default function RoundTabs({ rounds, selected, onSelect, accent, filled = {} }: {
  rounds: string[];
  selected: string;
  onSelect: (r: string) => void;
  accent: Accent;
  /** Доля заполненных матчей раунда, от 0 до 1 */
  filled?: Record<string, number>;
}) {
  const t = useT();
  const ref = useRef<HTMLDivElement>(null);

  // Открытая вкладка всегда в зоне видимости, даже если раундов много
  useEffect(() => {
    const box = ref.current;
    const el = box?.querySelector<HTMLElement>('[aria-selected="true"]');
    if (box && el) box.scrollTo({ left: el.offsetLeft - (box.clientWidth - el.clientWidth) / 2, behavior: 'smooth' });
  }, [selected]);

  return (
    <div ref={ref} role="tablist" aria-label={t('Раунды', 'Rounds')}
      className="relative -mx-4 flex gap-2 overflow-x-auto px-4 py-4 [scrollbar-width:none] lg:mx-0 lg:flex-wrap lg:overflow-visible lg:px-0 [&::-webkit-scrollbar]:hidden">
      {rounds.map((r) => {
        const active = r === selected;
        const share = filled[r] ?? 0;
        const done = !active && share >= 1;
        const look = active
          ? `bg-pc-text ${accent.text}`
          : 'bg-pc-surface text-pc-text [@media(hover:hover)]:hover:bg-pc-surface-hover active:bg-pc-surface-press';
        return (
          <button key={r} type="button" role="tab" aria-selected={active} onClick={() => onSelect(r)}
            className={`relative flex h-10 min-w-24 shrink-0 items-center justify-center gap-1.5 overflow-hidden rounded-full px-4 text-[15px] font-semibold leading-[20px] shadow-[0_0_0_1px_rgba(190,215,255,0.08)] transition-[background-color,color,filter,transform] duration-150 active:scale-[0.97] ${look} ${RING}`}>
            {/* На открытой белой вкладке заливка бледная, чтобы её не спутать с готовым раундом */}
            <span aria-hidden className={`absolute inset-0 rounded-full transition-[transform,opacity] duration-[400ms] ease-[cubic-bezier(0.23,1,0.32,1)] motion-reduce:transition-none ${accent.fill} ${active ? 'opacity-[0.14]' : ''}`}
              style={{ transform: `translateX(${(share - 1) * 100}%)` }} />
            <span className="relative">{roundLabel(r)}</span>
            <AnimatePresence initial={false}>
              {done && (
                <motion.svg key="check" width="12" height="12" viewBox="0 0 24 24" fill="none" role="img" aria-label={t('заполнен', 'complete')} className="relative" exit={{ opacity: 0, transition: { duration: 0 } }}>
                  <motion.path d="M4 12l5 5L20 6" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round"
                    initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 0.25, ease: EASE_OUT }} />
                </motion.svg>
              )}
            </AnimatePresence>
          </button>
        );
      })}
    </div>
  );
}
