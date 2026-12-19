'use client';

import { Player } from '@/types';
import { Accent } from './theme';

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

const Row = ({ player, status, accent, sets = [], hint, dim, onClick }: RowProps) => {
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
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={status === 'correct' ? '/icons/bracket/avatar-on-accent.svg' : '/icons/bracket/avatar.svg'} alt="" width={24} height={24} className={`shrink-0 ${tbd ? 'opacity-20' : ''}`} />
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="flex min-w-0 items-baseline gap-1.5">
          <span className={`truncate text-[17px] font-semibold leading-[22px] ${status === 'incorrect' ? 'line-through decoration-1' : ''}`}>{tbd ? 'Ждём соперника' : name}</span>
          {!tbd && player?.seed ? <span className="shrink-0 text-[12px] font-semibold leading-[16px] tabular-nums opacity-60">{player.seed}</span> : null}
        </span>
        {hint && <span className="truncate text-[12px] font-semibold leading-[16px]">Прошёл {hint}</span>}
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
}

export const BracketMatchCard = ({
  player1, player2, accent, scores = [],
  p1Status = 'default', p2Status = 'default',
  onP1Click, onP2Click, p1Hint, p2Hint, loser, isChampion = false,
}: CardProps) => (
  <div className="flex flex-col gap-2 rounded-[28px] bg-pc-surface p-4">
    {isChampion && (
      <span className="flex items-center gap-1.5 px-1 text-[13px] font-semibold leading-[18px] text-pc-muted">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/icons/champion-star.svg" alt="" width={16} height={16} />
        Чемпион турнира
      </span>
    )}
    <Row player={player1} status={p1Status} accent={accent} sets={setsOf(scores, 0)} hint={p1Hint} dim={loser === 1} onClick={onP1Click} />
    {!isChampion && (
      <Row player={player2 ?? null} status={p2Status} accent={accent} sets={setsOf(scores, 1)} hint={p2Hint} dim={loser === 2} onClick={onP2Click} />
    )}
  </div>
);

// Пары матчей, ведущие в один матч следующего раунда, связаны скобкой справа (макет 03a)
export const MatchPairs = ({ children, connect }: { children: React.ReactNode[]; connect: boolean }) => {
  const pairs: React.ReactNode[][] = [];
  for (let i = 0; i < children.length; i += 2) pairs.push(children.slice(i, i + 2));
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-3 lg:gap-6 xl:grid-cols-2">
      {pairs.map((p, i) => (
        <div key={i} className={`relative flex flex-col gap-3 ${connect ? 'pr-4' : ''}`}>
          {p}
          {connect && p.length === 2 && (
            <span aria-hidden className="pointer-events-none absolute bottom-[calc(25%-3px)] right-[6px] top-[calc(25%-3px)] w-2.5 rounded-r-[10px] border border-l-0 border-pc-text/70">
              <span className="absolute -right-[5px] top-1/2 size-[9px] -translate-y-1/2 rounded-full bg-pc-text" />
            </span>
          )}
        </div>
      ))}
    </div>
  );
};
