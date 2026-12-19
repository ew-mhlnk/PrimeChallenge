'use client';

import { useEffect, useRef } from 'react';
import { Accent, roundLabel } from './theme';

// Вкладки раундов (макет 03a): открытый раунд белый с текстом цвета тура,
// заполненный целиком залит цветом тура, остальные на поверхности.

const RING = 'outline-none focus-visible:ring-2 focus-visible:ring-pc-text focus-visible:ring-offset-2 focus-visible:ring-offset-pc-base';

export default function RoundTabs({ rounds, selected, onSelect, accent, done = {} }: {
  rounds: string[];
  selected: string;
  onSelect: (r: string) => void;
  accent: Accent;
  done?: Record<string, boolean>;
}) {
  const ref = useRef<HTMLDivElement>(null);

  // Открытая вкладка всегда в зоне видимости, даже если раундов много
  useEffect(() => {
    const box = ref.current;
    const el = box?.querySelector<HTMLElement>('[aria-selected="true"]');
    if (box && el) box.scrollTo({ left: el.offsetLeft - (box.clientWidth - el.clientWidth) / 2, behavior: 'smooth' });
  }, [selected]);

  return (
    <div ref={ref} role="tablist" aria-label="Раунды"
      className="relative -mx-4 flex gap-2 overflow-x-auto px-4 py-4 [scrollbar-width:none] lg:mx-0 lg:flex-wrap lg:overflow-visible lg:px-0 [&::-webkit-scrollbar]:hidden">
      {rounds.map((r) => {
        const active = r === selected;
        const filled = !active && done[r];
        const look = active
          ? `bg-pc-text ${accent.text}`
          : filled
            ? `${accent.fill} text-pc-text [@media(hover:hover)]:hover:brightness-110`
            : 'bg-pc-surface text-pc-text [@media(hover:hover)]:hover:bg-pc-surface-hover active:bg-pc-surface-press';
        return (
          <button key={r} type="button" role="tab" aria-selected={active} onClick={() => onSelect(r)}
            className={`flex h-10 min-w-24 shrink-0 items-center justify-center gap-1.5 rounded-full px-4 text-[15px] font-semibold leading-[20px] shadow-[0_0_0_1px_rgba(190,215,255,0.08)] transition-[background-color,color,filter,transform] duration-150 active:scale-[0.97] ${look} ${RING}`}>
            {roundLabel(r)}
            {filled && (
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" aria-label="заполнен"><path d="M20 6L9 17l-5-5" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" /></svg>
            )}
          </button>
        );
      })}
    </div>
  );
}
