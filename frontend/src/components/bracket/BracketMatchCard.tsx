'use client';

import { Player } from '@/types';
import { useState } from 'react';
import { Accent, splitFlag } from './theme';
import { tr } from '@/lib/lang';
import { playerName } from '@/lib/names';
import { useT } from '@/hooks/useT';
import { H2HPill } from '@/components/h2h/H2H';

// Карточка матча по макетам 03a/03b/03c: поверхность с двумя строками игроков.
// Отступы по сетке 4/8 и концентрические радиусы: строка 12 + отступ 16 = карточка 28.

export type RowStatus = 'default' | 'selected' | 'correct' | 'incorrect' | 'tbd';

const RING = 'outline-none focus-visible:ring-2 focus-visible:ring-pc-text focus-visible:ring-offset-2 focus-visible:ring-offset-pc-surface';

// «6-3» по сетам → цифры одного игрока и выиграл ли он сет
function setsOf(scores: string[], idx: 0 | 1) {
  return scores
    .filter((s) => s && s.includes('-'))
    .map((s) => {
      const parts = s.split('-');
      const mine = (idx === 0 ? parts[0] : parts[parts.length - 1]).trim();
      const theirs = (idx === 0 ? parts[parts.length - 1] : parts[0]).trim();
      const a = parseInt(mine, 10);
      const b = parseInt(theirs, 10);
      return { value: mine, won: !Number.isNaN(a) && !Number.isNaN(b) && a > b };
    });
}

// «6(8)» → 6 и мелкий тай-брейк
const Digit = ({ value }: { value: string }) => {
  const m = value.match(/^(\d+)\s*\((.+)\)$/);
  if (!m) return <>{value}</>;
  return <>{m[1]}<sup className="ml-px text-[9px] font-semibold">{m[2]}</sup></>;
};

interface RowProps {
  player: Player | { name: string; seed?: number } | null;
  status: RowStatus;
  accent: Accent;
  sets?: { value: string; won: boolean }[];
  hint?: string | null;
  dim?: boolean;
  onClick?: () => void;
}

// Кружок у игрока — флаг его страны (макет 03a). Нет флага — серый кружок из макета.
const Flag = ({ code, onAccent, faded }: { code: string | null; onAccent: boolean; faded: boolean }) => {
  const [broken, setBroken] = useState(false);
  const src = code && !broken ? `/flags/${code}.svg` : onAccent ? '/icons/bracket/avatar-on-accent.svg' : '/icons/bracket/avatar.svg';
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={src} alt="" width={24} height={24} onError={() => setBroken(true)}
      className={`size-6 shrink-0 rounded-full object-cover shadow-[0_0_0_1px_rgba(11,14,20,0.12)] ${faded ? 'opacity-20' : ''}`} />
  );
};

const Row = ({ player, status, accent, sets = [], hint, dim, onClick }: RowProps) => {
  const t = useT();
  const { code, name: cleanName } = splitFlag(playerName(player?.name || ''));
  const name = player?.name || 'TBD';
  const tbd = status === 'tbd' || name === 'TBD';
  const onColor = status === 'correct' || status === 'incorrect';

  const bg = tbd ? 'bg-pc-chip/60'
    : status === 'selected' ? accent.grad
    : status === 'correct' ? 'bg-pc-lime'
    : status === 'incorrect' ? 'bg-[#FF6B4A]'
    : 'bg-pc-chip';
  const text = tbd ? 'text-pc-muted/40'
    : status === 'correct' ? 'text-pc-on-accent'
    : status === 'incorrect' ? 'text-pc-on-accent/60'
    : status === 'selected' ? 'text-pc-text'
    : dim ? 'text-pc-muted/60' : 'text-pc-muted';
  const hover = !onClick || tbd ? ''
    : status === 'selected' ? '[@media(hover:hover)]:hover:brightness-110'
    : '[@media(hover:hover)]:hover:bg-pc-chip-hover';

  const Tag = onClick && !tbd ? 'button' : 'div';
  return (
    <Tag
      {...(Tag === 'button' ? { type: 'button' as const, onClick, 'aria-pressed': status === 'selected' } : {})}
      className={`flex h-12 w-full min-w-0 items-center gap-3 rounded-[12px] pl-3 pr-2 text-left transition-[background-color,filter,transform] duration-150 ${bg} ${text} ${hover} ${Tag === 'button' ? `active:scale-[0.98] ${RING}` : ''}`}
    >
      <Flag key={code || "none"} code={tbd ? null : code} onAccent={status === 'correct'} faded={tbd} />
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="flex min-w-0 items-baseline gap-1.5">
          <span className={`truncate text-[17px] font-semibold leading-[22px] ${status === 'incorrect' ? 'line-through decoration-1' : ''}`}>{tbd ? t('Ждём соперника', 'To be decided') : cleanName}</span>
          {!tbd && player?.seed ? <span className="shrink-0 text-[12px] font-semibold leading-[16px] tabular-nums opacity-60">{player.seed}</span> : null}
        </span>
        {hint && <span className="truncate text-[12px] font-semibold leading-[16px]">{accent.team ? t('Дальше:', 'Advanced:') : t('Прошёл', 'Advanced:')} {splitFlag(playerName(hint)).name}</span>}
      </span>
      {sets.length > 0 && (
        <span className="flex shrink-0 tabular-nums">
          {sets.map((s, i) => (
            <span key={i} className={`w-6 text-center text-[15px] leading-[20px] ${s.won ? 'font-bold' : `font-normal ${onColor ? 'text-pc-on-accent/45' : 'opacity-60'}`} ${s.won && onColor ? 'text-pc-on-accent' : ''}`}>
              <Digit value={s.value} />
            </span>
          ))}
        </span>
      )}
    </Tag>
  );
};

interface CardProps {
  player1: Player | null;
  player2?: Player | null;
  accent: Accent;
  scores?: string[];
  p1Status?: RowStatus;
  p2Status?: RowStatus;
  onP1Click?: () => void;
  onP2Click?: () => void;
  p1Hint?: string | null;
  p2Hint?: string | null;
  // Игрок, проигравший реальный матч, приглушён (макет 03c)
  loser?: 1 | 2 | null;
  isChampion?: boolean;
  note?: string | null;
  // Личные встречи: плашка на стыке строк, высоту карточки не меняет
  h2h?: { wins: [number, number]; onOpen: () => void } | null;
}

export const BracketMatchCard = ({
  player1, player2, accent, scores = [],
  p1Status = 'default', p2Status = 'default',
  onP1Click, onP2Click, p1Hint, p2Hint, loser, isChampion = false, note, h2h,
}: CardProps) => (
  <div className="flex flex-col gap-2 rounded-[28px] bg-pc-surface p-4">
    {isChampion && (
      <span className="flex items-center gap-1.5 px-1 text-[13px] font-semibold leading-[18px] text-pc-muted">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/icons/champion-star.svg" alt="" width={16} height={16} />
        {tr('Чемпион турнира', 'Tournament champion')}
      </span>
    )}
    {note && <span className="px-1 text-[13px] font-medium leading-[18px] tabular-nums text-pc-muted">{note}</span>}
    <Row player={player1} status={p1Status} accent={accent} sets={setsOf(scores, 0)} hint={p1Hint} dim={loser === 1} onClick={onP1Click} />
    {!isChampion && h2h && (
      <div className="relative z-10 -mt-2 h-0">
        <H2HPill {...h2h} className="!absolute right-3 top-1 -translate-y-1/2 shadow-[0_0_0_3px_#141923]" />
      </div>
    )}
    {!isChampion && (
      <Row player={player2 ?? null} status={p2Status} accent={accent} sets={setsOf(scores, 1)} hint={p2Hint} dim={loser === 2} onClick={onP2Click} />
    )}
  </div>
);
