'use client';

import Link from 'next/link';
import { EmptyState, SURFACE } from '@/components/home/shared';
import { useHapticFeedback } from '@/hooks/useHapticFeedback';
import { LockIcon } from '@/components/rooms/Sheet';
import { Avatar } from './Avatar';
import { Podium } from './Podium';
import { useT } from '@/hooks/useT';

// Рейтинг: пьедестал, моя строка и список. Один на все рейтинги: турнир, Большой шлем, Дейли, комнаты.
// Телефон: по очереди, моя строка прилипает под шапкой. Компьютер: пьедестал и моя строка слева, список справа.

export type Standing = {
  key: string | number; rank: number; name: string; score: number;
  sub?: string; me?: boolean; href?: string; locked?: boolean;
};

const ROW = 'flex min-h-[64px] items-center gap-3 px-4 py-2';

function Row({ r, square, mine }: { r: Standing; square?: boolean; mine?: string }) {
  const t = useT();
  return (
    <>
      <span className={`min-w-7 shrink-0 text-center text-[15px] font-bold leading-[20px] tabular-nums ${mine ? 'text-pc-lime' : r.rank <= 3 ? 'text-pc-text' : 'text-pc-muted/70'}`}>{r.rank}</span>
      <Avatar name={r.name} square={square} onChip={!!mine} />
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-1.5 text-[16px] font-semibold leading-[22px]">
          {r.locked && <span className="shrink-0 text-pc-muted opacity-70"><LockIcon /></span>}
          <span className="truncate">{r.name}</span>
          {r.me && !mine && <span className="shrink-0 text-[13px] font-semibold leading-[18px] text-pc-lime">{square ? t('твоя', 'yours') : t('ты', 'you')}</span>}
        </span>
        {(mine || r.sub) && <span className="block truncate text-[13px] leading-[18px] text-pc-muted">{[mine, r.sub].filter(Boolean).join(' · ')}</span>}
      </span>
      <span className="shrink-0 text-[17px] font-bold leading-[22px] tabular-nums">{r.score}</span>
    </>
  );
}

export function Standings({ rows, list = rows, search, searching, square, mineLabel }: {
  rows: Standing[];
  /** Что показать в списке, если он отфильтрован поиском */
  list?: Standing[];
  search?: React.ReactNode;
  searching?: boolean;
  square?: boolean;
  mineLabel?: string;
}) {
  const t = useT();
  const { impact } = useHapticFeedback();
  const tap = () => impact('light');
  // Пока ни у кого нет очков, все делят первое место: пьедестал показывать рано
  const podium = rows.length > 0 && rows[0].score > 0;
  const mine = rows.filter((r) => r.me).sort((a, b) => a.rank - b.rank)[0];
  const aside = podium || !!mine;
  const mineCls = `${ROW} rounded-[20px] bg-pc-chip`;

  return (
    <div className={aside ? 'flex flex-col gap-4 lg:grid lg:grid-cols-12 lg:gap-x-6' : 'flex flex-col gap-4 lg:max-w-[720px]'}>
      {aside && (
        <div className={`${searching ? 'hidden' : 'contents'} lg:sticky lg:top-[104px] lg:col-span-5 lg:flex lg:flex-col lg:gap-6 lg:self-start`}>
          {podium && <Podium top={rows} square={square} />}
          {mine && (
            <div className="sticky top-[var(--head)] z-20 -my-2 bg-pc-base py-2 lg:static lg:my-0 lg:py-0">
              {mine.href
                ? <Link href={mine.href} onClick={tap} className={`${mineCls} outline-none transition-colors duration-150 focus-visible:ring-2 focus-visible:ring-pc-text active:bg-pc-chip-press [@media(hover:hover)]:hover:bg-pc-chip-hover`}><Row r={mine} square={square} mine={mineLabel ?? t('Твоё место', 'Your rank')} /></Link>
                : <div className={mineCls}><Row r={mine} square={square} mine={mineLabel ?? t('Твоё место', 'Your rank')} /></div>}
            </div>
          )}
        </div>
      )}
      <div className="contents lg:col-span-7 lg:block">
        {search && <div className="order-first lg:mb-4">{search}</div>}
        {list.length === 0 ? <EmptyState className="min-h-[120px]" text={t('Никого не нашлось', 'No one found')} /> : (
          <ol className={`${SURFACE} divide-y divide-pc-stroke overflow-hidden rounded-[24px]`}>
            {list.map((r) => (
              <li key={r.key} className={r.me ? 'bg-pc-lime/[0.08]' : ''}>
                {r.href
                  ? <Link href={r.href} onClick={tap} className={`${ROW} outline-none transition-colors duration-150 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-pc-text active:bg-pc-surface-press [@media(hover:hover)]:hover:bg-pc-surface-hover`}><Row r={r} square={square} /></Link>
                  : <div className={ROW}><Row r={r} square={square} /></div>}
              </li>
            ))}
          </ol>
        )}
      </div>
    </div>
  );
}

/** Заглушка той же формы: ступени и строки списка */
export const StandingsSkeleton = () => {
  const t = useT();
  return <div className="flex animate-pulse flex-col gap-4 lg:grid lg:grid-cols-12 lg:gap-x-6" role="status" aria-label={t('Загрузка рейтинга', 'Loading rankings')}>
    <div className="grid h-[256px] grid-cols-3 items-end gap-2 lg:col-span-5 lg:h-[316px] lg:gap-3">
      {['h-[112px] lg:h-[156px]', 'h-[148px] lg:h-[208px]', 'h-[88px] lg:h-[116px]'].map((h) => <div key={h} className={`rounded-[20px] bg-pc-surface lg:rounded-[24px] ${h}`} />)}
    </div>
    <div className="h-[384px] rounded-[24px] bg-pc-surface lg:col-span-7" />
  </div>;
};

/** Экран рейтинга целиком: загрузка, ошибка, пусто или таблица */
export function StandingsState({ loading, failed, onRetry, empty, children }: {
  loading: boolean; failed: boolean; onRetry: () => void; empty: React.ReactNode | null; children: React.ReactNode;
}) {
  const t = useT();
  if (failed) return <EmptyState className="min-h-[220px]" text={t('Не удалось загрузить рейтинг', 'Couldn’t load the rankings')} action={{ label: t('Повторить', 'Try again'), onClick: onRetry }} />;
  if (loading) return <StandingsSkeleton />;
  return <>{empty ?? children}</>;
}
