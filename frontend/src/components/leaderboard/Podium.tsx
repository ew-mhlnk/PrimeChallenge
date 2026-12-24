import Link from 'next/link';
import { plural } from '@/lib/plural';
import { Avatar } from './Avatar';
import type { Standing } from './Standings';
import { useT } from '@/hooks/useT';

// Пьедестал: три ступени цветами плиток профиля — лайм, белый, чип.
// Цвет и высота ступени идут от места в рейтинге, поэтому при равных очках ступени одинаковые.
const STEP = [
  'h-[148px] bg-pc-lime text-pc-on-accent lg:h-[208px]',
  'h-[112px] bg-pc-text text-pc-on-accent lg:h-[156px]',
  'h-[88px] bg-pc-chip text-pc-text lg:h-[116px]',
];
const COLUMN = ['col-start-2', 'col-start-1', 'col-start-3'];
const FOCUS = 'outline-none focus-visible:ring-2 focus-visible:ring-pc-text focus-visible:ring-offset-2 focus-visible:ring-offset-pc-base';

export function Podium({ top, square }: { top: Standing[]; square?: boolean }) {
  const t = useT();
  return (
    <ol aria-label={t('Первые места', 'Top places')} className="grid grid-cols-3 items-end gap-2 lg:gap-3">
      {top.slice(0, 3).map((r, i) => {
        const place = Math.min(r.rank, 3);
        const body = (
          <>
            <Avatar name={r.name} size={place === 1 ? 'lg' : 'md'} square={square} />
            <span className="mt-2 w-full truncate text-center text-[15px] font-semibold leading-[20px]">{r.name}</span>
            <span className={`mt-3 flex w-full flex-col justify-between rounded-[20px] p-3 lg:rounded-[24px] lg:p-4 ${STEP[place - 1]}`}>
              <span className={`font-bold tracking-[-0.02em] ${place === 1 ? 'text-[48px] leading-[48px] lg:text-[64px] lg:leading-[64px]' : 'text-[28px] leading-[34px] lg:text-[40px] lg:leading-[44px]'}`}>
                <span className="sr-only">{t('Место', 'Rank')} </span>{r.rank}
              </span>
              <span className="truncate text-[13px] font-medium leading-[18px] lg:text-[15px] lg:leading-[20px]">
                <span className="text-[15px] font-bold tabular-nums lg:text-[17px]">{r.score}</span><span className="max-[359px]:sr-only"> {t(plural(r.score, 'очко', 'очка', 'очков'), r.score === 1 ? 'point' : 'points')}</span>
              </span>
            </span>
          </>
        );
        const cls = `flex min-w-0 flex-col items-center rounded-[20px] ${FOCUS}`;
        return (
          <li key={r.key} className={`row-start-1 min-w-0 ${COLUMN[i]}`}>
            {r.href ? <Link href={r.href} className={`login-press ${cls}`}>{body}</Link> : <div className={cls}>{body}</div>}
          </li>
        );
      })}
    </ol>
  );
}
