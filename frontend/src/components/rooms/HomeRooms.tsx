'use client';

import Link from 'next/link';
import { useHapticFeedback } from '@/hooks/useHapticFeedback';
import { useApi } from '@/hooks/useApi';
import { Room } from '@/lib/rooms';
import { LockIcon } from '@/components/rooms/Sheet';
import { CARD_LINK, EmptyState, SURFACE, SectionHead } from '@/components/home/shared';
import { Avatar } from '@/components/leaderboard/Avatar';
import { RoomTag, requestsText } from '@/components/rooms/RoomTag';
import { useT } from '@/hooks/useT';

// Раздел «Комнаты» на главной: свои комнаты карточками и создать новую; гостю и новичку — приглашение.

export function HomeRooms({ guest }: { guest: boolean }) {
  const t = useT();
  const { impact } = useHapticFeedback();
  const { data, error } = useApi<Room[]>(guest ? null : '/api/rooms');
  const rooms = data ?? (guest || error ? [] : null);
  const tap = () => impact('light');

  return (
    <section>
      <SectionHead title={t('Комнаты', 'Rooms')} href="/rooms" link={t('Все', 'All')} onLink={tap} />

      {rooms === null ? (
        <div className="h-[132px] w-full animate-pulse rounded-[24px] bg-pc-surface" />
      ) : rooms.length === 0 ? (
        <EmptyState className="min-h-[148px] py-6" text={t('Создай комнату и соревнуйся с друзьями по турнирам и за сезон', 'Create a room and compete with friends in each tournament and over the season')}
          action={{ label: t('Создать комнату', 'Create a room'), href: '/rooms?create=1', onClick: tap }} />
      ) : (
        // Лентой на телефоне, сеткой на компьютере; последняя карточка — создать
        <div className="scrollbar-hide -mx-4 flex snap-x scroll-px-4 gap-3 overflow-x-auto px-4 py-px md:-mx-6 md:scroll-px-6 md:px-6 lg:mx-0 lg:grid lg:grid-cols-4 lg:gap-6 lg:overflow-visible lg:px-0">
          {rooms.slice(0, 7).map((r) => (
            <Link key={r.code} href={`/rooms/${r.code}`} onClick={tap}
              className={`${SURFACE} ${CARD_LINK} flex h-[132px] w-[220px] shrink-0 snap-start flex-col justify-between rounded-[24px] p-4 lg:w-auto`}>
              <span className="flex items-start justify-between gap-2">
                <Avatar name={r.name} square />
                {r.is_owner && !!r.requests?.length ? <RoomTag accent>{requestsText(r.requests.length)}</RoomTag>
                  : r.is_pending ? <RoomTag>{t('Ждёт одобрения', 'Pending')}</RoomTag>
                  : r.is_private ? <span className="p-1 text-pc-muted opacity-70"><LockIcon size={16} /></span> : null}
              </span>
              <span className="min-w-0">
                <span className="block truncate text-[17px] font-semibold leading-[22px]">{r.name}</span>
                <span className="block text-[13px] leading-[18px] text-pc-muted">{t(`${r.members_count} в комнате`, `${r.members_count} ${r.members_count === 1 ? 'member' : 'members'}`)}{r.is_owner ? t(' · твоя', ' · yours') : ''}</span>
              </span>
            </Link>
          ))}
          <Link href="/rooms?create=1" onClick={tap}
            className={`${CARD_LINK} flex h-[132px] w-[132px] shrink-0 snap-start flex-col items-center justify-center gap-2 rounded-[24px] text-pc-muted shadow-[inset_0_0_0_1px_rgba(190,215,255,0.12)] lg:w-auto`}>
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden><path d="M12 5v14M5 12h14" /></svg>
            <span className="text-[15px] font-semibold leading-[20px]">{t('Создать', 'Create')}</span>
          </Link>
        </div>
      )}
    </section>
  );
}
