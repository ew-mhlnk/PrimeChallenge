'use client';

import { useCallback, useState } from 'react';
import { createPortal } from 'react-dom';
import Sheet from '@/components/rooms/Sheet';
import { splitFlag } from '@/components/bracket/theme';
import { BTN_CHIP, TEXT_LINK } from '@/components/home/shared';
import { H2HMeeting, H2HScore, useMeetings } from '@/hooks/useH2H';
import { useHapticFeedback } from '@/hooks/useHapticFeedback';
import { useT } from '@/hooks/useT';
import { monthShort } from '@/lib/dates';
import { playerName } from '@/lib/names';

// Личные встречи: плашка «H2H 3:1» на карточке матча и окно со всеми встречами.
// Плашки нет, если игроки ещё не играли друг с другом: лишних кнопок и пустых окон не показываем.

type Opened = H2HScore & { name1: string; name2: string };

/** Плашка. Высота 20, зона нажатия больше: сверху и снизу по 6, чтобы не перехватывать выбор игрока */
export const H2HPill = ({ wins, onOpen, className = '' }: { wins: [number, number]; onOpen: () => void; className?: string }) => {
  const t = useT();
  return (
    <button type="button" onClick={onOpen} aria-haspopup="dialog"
      aria-label={t(`Личные встречи, счёт ${wins[0]}:${wins[1]}`, `Head to head, ${wins[0]}–${wins[1]}`)}
      className={`relative flex h-5 shrink-0 touch-manipulation items-center gap-1 rounded-full px-2 text-[12px] font-semibold leading-[16px] before:absolute before:-inset-x-2 before:-inset-y-1.5 ${BTN_CHIP} ${className}`}>
      <span className="text-pc-muted">H2H</span>
      <span className="tabular-nums">{wins[0]}:{wins[1]}</span>
    </button>
  );
};

/** Окно встреч: open(счёт, имена) открывает, sheet кладём один раз на экран */
export function useH2HSheet() {
  const [opened, setOpened] = useState<Opened | null>(null);
  const { impact } = useHapticFeedback();
  const close = useCallback(() => setOpened(null), []);
  const open = (h: H2HScore, name1: string, name2: string) => { impact('light'); setOpened({ ...h, name1, name2 }); };
  // Портал: сетка едет через transform, внутри неё fixed отсчитывался бы от ленты, а не от экрана
  const sheet = opened && createPortal(<H2HSheet h={opened} onClose={close} />, document.body);
  return { open, sheet };
}

const Side = ({ name, lead }: { name: string; lead: boolean }) => {
  const { code, name: clean } = splitFlag(playerName(name));
  const [broken, setBroken] = useState(false);
  return (
    <div className="flex min-w-0 flex-1 flex-col items-center gap-2 text-center">
      {code && !broken
        // eslint-disable-next-line @next/next/no-img-element
        ? <img src={`/flags/${code}.svg`} alt="" width={40} height={40} onError={() => setBroken(true)} className="size-10 rounded-full object-cover shadow-[0_0_0_1px_rgba(11,14,20,0.12)]" />
        : <span aria-hidden className="size-10 rounded-full bg-pc-chip" />}
      <span className={`line-clamp-2 w-full text-balance break-words text-[15px] font-semibold leading-[20px] ${lead ? 'text-pc-text' : 'text-pc-muted'}`}>{clean}</span>
    </div>
  );
};

// Счёт со стороны победителя встречи: «6-4 7-6⁵». Если геймов нет, счёт по сетам
const Score = ({ m }: { m: H2HMeeting }) => {
  const mine = m.winner - 1;
  if (!m.sets) return m.result ? <>{m.result[mine]}:{m.result[1 - mine]}</> : null;
  return m.sets.map((s, i) => {
    const [a, b] = [s[mine], s[1 - mine]].map((v) => v.match(/^(\d+)(?:\((.+)\))?/));
    // Очки тай-брейка пишут по проигравшему его
    const tb = a?.[2] && b?.[2] ? String(Math.min(Number(a[2]), Number(b[2]))) : a?.[2] || b?.[2];
    return <span key={i}>{a?.[1]}-{b?.[1]}{tb && <sup className="ml-px text-[10px] opacity-70">{tb}</sup>}</span>;
  });
};

const Meeting = ({ m, winner }: { m: H2HMeeting; winner: string }) => {
  const t = useT();
  const [year, month] = m.date.split('-').map(Number);
  const when = year ? `${month ? `${t(monthShort(month - 1).toLowerCase(), monthShort(month - 1))} ` : ''}${year}` : '';
  return (
    <li className="flex min-h-[60px] flex-col justify-center gap-0.5 py-2 [&:not(:last-child)]:border-b [&:not(:last-child)]:border-pc-stroke">
      <span className="flex items-baseline justify-between gap-3">
        <span className="min-w-0 truncate text-[15px] font-semibold leading-[20px]">{splitFlag(playerName(winner)).name}</span>
        <span className="flex shrink-0 gap-2 text-[15px] font-semibold leading-[20px] tabular-nums"><Score m={m} /></span>
      </span>
      <span className="flex justify-between gap-3 text-[13px] leading-[18px] text-pc-muted">
        <span className="min-w-0 truncate">{[m.tournament, m.round].filter(Boolean).join(', ')}</span>
        <span className="shrink-0 tabular-nums">{when}</span>
      </span>
    </li>
  );
};

function H2HSheet({ h, onClose }: { h: Opened; onClose: () => void }) {
  const t = useT();
  const { data, error, mutate } = useMeetings(h);
  const [a, b] = data?.wins ?? h.wins;
  return (
    <Sheet open onClose={onClose} title={t('Личные встречи', 'Head to head')}>
      <div className="flex items-start gap-3">
        <Side name={h.name1} lead={a >= b} />
        <p className="flex h-10 shrink-0 items-center gap-2 text-[28px] font-bold leading-[34px] tracking-[-0.02em] tabular-nums">
          <span className={a >= b ? '' : 'text-pc-muted'}>{a}</span>
          <span aria-hidden className="text-pc-muted">:</span>
          <span className={b >= a ? '' : 'text-pc-muted'}>{b}</span>
        </p>
        <Side name={h.name2} lead={b >= a} />
      </div>
      {data ? (
        <>
          <h3 className="mt-5 text-[13px] font-medium leading-[18px] text-pc-muted">{t('Кто выиграл', 'Winner')}</h3>
          <ul>{data.matches.map((m, i) => <Meeting key={`${m.date}-${i}`} m={m} winner={m.winner === 1 ? h.name1 : h.name2} />)}</ul>
          {/* В API-Tennis нет встреч до 2020 года, поэтому у опытных игроков счёт неполный */}
          <p className="mt-3 text-pretty text-[13px] leading-[18px] text-pc-muted">{t('Учтены матчи с 2020 года', 'Matches since 2020')}</p>
        </>
      ) : error ? (
        <div className="mt-5 text-center text-[15px] leading-[20px] text-pc-muted">
          <p>{t('Не получилось загрузить встречи', 'Couldn’t load the matches')}</p>
          <button type="button" onClick={() => mutate()} className={`mt-1 h-11 rounded-full px-4 font-semibold ${TEXT_LINK}`}>{t('Повторить', 'Retry')}</button>
        </div>
      ) : (
        <div className="mt-[43px]" aria-hidden>
          {Array.from({ length: h.wins[0] + h.wins[1] }, (_, i) => (
            <div key={i} className="flex h-[60px] items-center"><span className="h-9 w-full animate-pulse rounded-[8px] bg-pc-chip/60" /></div>
          ))}
        </div>
      )}
    </Sheet>
  );
}
