import { plural } from '@/lib/plural';
import { tr } from '@/lib/lang';

/** Метка на карточке комнаты; accent — то, что ждёт действия */
export const RoomTag = ({ accent, children }: { accent?: boolean; children: React.ReactNode }) => (
  <span className={`inline-flex h-6 shrink-0 items-center rounded-[6px] px-2 text-[13px] font-semibold leading-[18px] ${accent ? 'bg-pc-lime text-pc-on-accent' : 'bg-pc-chip text-pc-text'}`}>{children}</span>
);

export const requestsText = (n: number) => tr(`${n} ${plural(n, 'заявка', 'заявки', 'заявок')}`, `${n} ${n === 1 ? 'request' : 'requests'}`);
