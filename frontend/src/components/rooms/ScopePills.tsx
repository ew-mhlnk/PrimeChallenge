'use client';

import { useMemo } from 'react';
import useTournaments from '@/hooks/useTournaments';
import { useHapticFeedback } from '@/hooks/useHapticFeedback';
import { Tournament } from '@/types';
import { BTN_CHIP, tourOf } from '@/components/home/shared';
import { useT } from '@/hooks/useT';
import { tournamentName } from '@/lib/names';

export type Scope = number | 'season';

/** За что считаем очки комнаты: сезон или один из последних турниров */
export function ScopePills({ value, onChange }: { value: Scope; onChange: (s: Scope) => void }) {
  const tl = useT();
  const { tournaments } = useTournaments();
  const { impact } = useHapticFeedback();
  // Идущие и прошедшие, свежие первыми
  const tabs = useMemo(() => (tournaments || [])
    .filter((t) => ['ACTIVE', 'CLOSED', 'COMPLETED'].includes(String(t.status).toUpperCase()))
    .sort((a, b) => Number(b.id) - Number(a.id))
    .slice(0, 12), [tournaments]);
  // Мужской и женский турнир часто называются одинаково: тогда добавляем тур
  const label = (t: Tournament) => {
    const tour = tabs.some((x) => x.id !== t.id && x.name === t.name) && !/ATP|WTA/i.test(t.name) && tourOf(t);
    return tour ? `${tournamentName(t.name)} ${tour}` : tournamentName(t.name);
  };
  const options: { id: Scope; label: string }[] = [
    { id: 'season', label: `${tl('Сезон', 'Season')} ${new Date().getFullYear()}` }, ...tabs.map((t) => ({ id: Number(t.id), label: label(t) })),
  ];
  return (
    <div role="group" aria-label={tl('Период', 'Period')} className="scrollbar-hide -mx-4 flex gap-2 overflow-x-auto px-4 py-1 md:-mx-6 md:px-6 lg:mx-0 lg:flex-wrap lg:px-0">
      {options.map((o) => (
        <button key={o.id} type="button" aria-pressed={value === o.id} onClick={() => { impact('light'); onChange(o.id); }}
          className={`h-11 max-w-[260px] shrink-0 truncate rounded-full px-4 text-[15px] font-semibold ${BTN_CHIP} ${value === o.id ? '!bg-pc-text !text-pc-on-accent' : ''}`}>
          {o.label}
        </button>
      ))}
    </div>
  );
}
