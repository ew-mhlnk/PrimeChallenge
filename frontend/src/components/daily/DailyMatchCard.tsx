'use client';

import { DailyMatch } from '@/types';
import { SURFACE, TourTag, tourOf } from '@/components/home/shared';
import { H2HPill } from '@/components/h2h/H2H';
import { PickRow, parseScore, pickState } from './PickRow';
import { tournamentName } from '@/lib/names';
import { courtName, stageName } from '@/lib/court';
import { useT } from '@/hooks/useT';

// Карточка матча дня по макету «Дейли карточка» (Figma: Clean → Дейли карточка / Выбор, Live, Завершён).
// 408×140 на телефоне: отступ 16, шапка 16 (тег тура, турнир, справа время или статус), под ней 12 и две строки по 38 через 4.

const Status = ({ status, time }: { status: string; time: string }) => {
  const t = useT();
  if (status === 'LIVE') {
    return <span className="rounded-[6px] bg-pc-live px-1.5 text-[12px] font-semibold leading-[20px] text-pc-surface">LIVE</span>;
  }
  if (status === 'COMPLETED') return <span className="text-[12px] font-semibold leading-[16px] text-pc-muted">{t('Завершён', 'Finished')}</span>;
  if (status === 'CANCELLED') return <span className="text-[12px] font-semibold leading-[16px] text-pc-live">{t('Отменён', 'Cancelled')}</span>;
  return <span className="text-[12px] font-semibold leading-[16px] tabular-nums text-pc-muted">{time}</span>;
};

export const DailyMatchCard = ({ match, onPick, onH2H }: {
  match: DailyMatch; onPick: (id: string, w: 1 | 2) => void; onH2H?: (m: DailyMatch) => void;
}) => {
  const t = useT();
  const status = (match.status || 'PLANNED').toUpperCase();
  const pick = Number(match.my_pick);
  const winner = Number(match.winner);
  const done = status === 'COMPLETED' && winner > 0;
  const { p1, p2, p1Point, p2Point } = parseScore(match.score);
  const locked = status !== 'PLANNED';
  const tour = tourOf({ name: match.tournament } as Parameters<typeof tourOf>[0]);
  // Тег уже говорит, ATP это или WTA: из названия приставку убираем («ATP Брисбен» → «Брисбен»)
  const title = tour ? (match.tournament || '').replace(/^\s*(ATP|WTA)\s*[-–:·]?\s*/i, '') || match.tournament : match.tournament;
  const notBefore = match.place?.not_before;
  const time = notBefore ? t(`не раньше ${notBefore}`, `not before ${notBefore}`)
    : match.start_time && match.start_time !== '--:--' ? match.start_time : '';
  const where = match.place && [stageName(match.place), courtName(match.place.court)].filter(Boolean).join(' · ');

  return (
    <article className={`${SURFACE} flex flex-col rounded-[25px] px-4 pb-[22px] pt-4`}>
      <header className="mb-3 flex h-5 items-center gap-2">
        <TourTag tour={tour} />
        <span className="min-w-0 flex-1 truncate text-[12px] font-semibold leading-[16px] text-pc-muted">{tournamentName(title || '')}</span>
        {match.h2h && onH2H && <H2HPill wins={match.h2h.wins} onOpen={() => onH2H(match)} />}
        <Status status={status} time={time} />
      </header>
      {where && <p className="-mt-2 mb-3 truncate text-[12px] font-medium leading-[16px] text-pc-muted/70">{where}</p>}
      <div className="flex flex-col gap-1">
        <PickRow name={match.player1} state={pickState(status, pick, winner, 1)} layoutId={`daily-${match.id}`}
          disabled={locked} onClick={() => onPick(match.id, 1)} sets={p1} point={status === 'LIVE' ? p1Point : ''}
          won={done && winner === 1} lost={done && winner === 2} />
        <PickRow name={match.player2} state={pickState(status, pick, winner, 2)} layoutId={`daily-${match.id}`}
          disabled={locked} onClick={() => onPick(match.id, 2)} sets={p2} point={status === 'LIVE' ? p2Point : ''}
          won={done && winner === 2} lost={done && winner === 1} />
      </div>
    </article>
  );
};
