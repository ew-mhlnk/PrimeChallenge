'use client';

import { useState } from 'react';
import { motion } from 'framer-motion';
import { splitFlag } from '@/components/bracket/theme';
import { SPRING } from '@/components/home/shared';
import { useT } from '@/hooks/useT';
import { playerName } from '@/lib/names';

// Строка игрока в карточке матча дня (макет «Дейли карточка»): высота 38, скругление 11,
// кружок 26 и имя Headline 17/22. Выбор подсвечивается лаймом, подсветка переезжает между строками.
// Одна и та же строка на главной («Матчи дня») и на экране Дейли.

export type PickState = 'idle' | 'picked' | 'correct' | 'wrong';

// Кружок: флаг страны, если он есть в имени. Нет флага — кружок из макета: тёмный на лайме, светлый на фоне.
const Avatar = ({ code, onAccent }: { code: string | null; onAccent: boolean }) => {
  const [broken, setBroken] = useState(false);
  if (code && !broken) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={`/flags/${code}.svg`} alt="" width={26} height={26} onError={() => setBroken(true)}
      className="relative size-[26px] shrink-0 rounded-full object-cover shadow-[0_0_0_1px_rgba(11,14,20,0.12)]" />;
  }
  return <span aria-hidden className={`relative size-[26px] shrink-0 rounded-full transition-colors duration-200 ${onAccent ? 'bg-pc-base' : 'bg-[#D9D9D9]'}`} />;
};

export function PickRow({ name, state, layoutId, disabled, onClick, sets = [], point, won, lost }: {
  name: string;
  state: PickState;
  layoutId: string;
  disabled: boolean;
  onClick: () => void;
  /** Геймы по сетам: «6», «7(5)» */
  sets?: string[];
  /** Очки в текущем гейме (LIVE) */
  point?: string;
  /** Матч сыгран: победитель ярче, проигравший приглушён (если строка не выбрана) */
  won?: boolean;
  lost?: boolean;
}) {
  const t = useT();
  const on = state !== 'idle';
  const lime = on && state !== 'wrong';
  const { code, name: clean } = splitFlag(playerName(name));
  const nameCls = lime ? 'text-pc-on-accent' : on ? 'text-pc-text' : won ? 'text-pc-text' : lost ? 'text-pc-muted/60' : 'text-pc-muted';
  const setCls = lime ? 'text-pc-on-accent' : 'text-pc-muted';

  return (
    <button type="button" disabled={disabled} onClick={onClick} aria-pressed={on}
      className={`group relative flex h-[38px] w-full touch-manipulation items-center gap-3 rounded-[11px] px-3 text-left outline-none transition-colors duration-150 focus-visible:ring-2 focus-visible:ring-pc-text disabled:cursor-default ${on ? '' : '[@media(hover:hover)]:enabled:hover:bg-white/[0.06] enabled:active:bg-white/[0.1]'}`}>
      {on && (
        <motion.span layoutId={layoutId} transition={SPRING}
          className={`absolute inset-0 rounded-[11px] transition-colors duration-150 ${state === 'wrong' ? 'bg-pc-live/25' : 'bg-pc-lime [@media(hover:hover)]:group-enabled:group-hover:bg-pc-lime-hover group-enabled:group-active:bg-pc-lime-press'}`} />
      )}
      <Avatar code={code} onAccent={lime} />
      <span className={`relative min-w-0 flex-1 truncate text-[17px] font-semibold leading-[22px] transition-colors duration-200 ${nameCls}`}>
        {clean || playerName(name)}
      </span>
      {/* Итог не только цветом: подпись справа */}
      {state === 'correct' && <span className="relative shrink-0 text-[13px] font-semibold leading-[18px] text-pc-on-accent">{t('Угадал', 'Correct')}</span>}
      {state === 'wrong' && <span className="relative shrink-0 text-[13px] font-semibold leading-[18px] text-pc-text">{t('Мимо', 'Missed')}</span>}
      {(sets.length > 0 || point) && (
        <span className="relative flex shrink-0 items-center gap-1 tabular-nums">
          {sets.map((s, i) => {
            const tb = s.match(/^(\d+)\s*\((.+)\)$/);
            return (
              <span key={i} className={`w-5 text-center text-[15px] font-semibold leading-[20px] ${setCls}`}>
                {tb ? tb[1] : s}
                {tb && <sup className="ml-px text-[10px] opacity-70">{tb[2]}</sup>}
              </span>
            );
          })}
          {point && <span className={`w-6 text-center text-[12px] font-semibold leading-[16px] ${lime ? 'text-pc-on-accent' : 'text-pc-lime'}`}>{point}</span>}
        </span>
      )}
    </button>
  );
}

// «6-4, 7-6(5) (30-15)» → геймы каждого игрока по сетам и очки в текущем гейме
export function parseScore(score?: string) {
  if (!score) return { p1: [] as string[], p2: [] as string[], p1Point: '', p2Point: '' };
  let main = score;
  let p1Point = '';
  let p2Point = '';
  const pts = score.match(/\s*\(([^)]+)\)$/);
  if (pts && !/^\d+$/.test(pts[1])) {
    const parts = pts[1].split(/[-:]/);  // сервер пишет «6-4, 3-2 (30:15)»
    if (parts.length >= 2) { p1Point = parts[0].trim(); p2Point = parts[1].trim(); }
    main = score.replace(pts[0], '');
  }
  const p1: string[] = [];
  const p2: string[] = [];
  main.split(',').map((s) => s.trim()).filter(Boolean).forEach((set) => {
    const parts = set.split('-');
    if (parts.length >= 2) { p1.push(parts[0].trim()); p2.push(parts[parts.length - 1].trim()); }
  });
  return { p1, p2, p1Point, p2Point };
}

// Состояние строки игрока по выбору и итогу матча
export function pickState(status: string, pick: number, winner: number, p: 1 | 2): PickState {
  if (pick !== p) return 'idle';
  if (status === 'COMPLETED' && winner > 0) return winner === p ? 'correct' : 'wrong';
  return 'picked';
}
