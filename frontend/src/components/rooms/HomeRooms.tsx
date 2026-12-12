'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useHapticFeedback } from '@/hooks/useHapticFeedback';
import { Room, roomsApi } from '@/lib/rooms';
import { LockIcon } from '@/components/rooms/Sheet';

// Раздел «Комнаты» на главной: свои комнаты карточками, создать новую, для гостя — приглашение.
const DOTS = ['#00B2FF', '#FFD60A', '#30D158', '#FF9F0A', '#BF5AF2'];

const Glow = () => (
  <>
    <div className="pointer-events-none absolute -bottom-[60%] -right-[20%] h-[180%] w-[90%]"
      style={{ background: 'radial-gradient(50% 50% at 50% 50%, rgba(0,178,255,0.28) 0%, rgba(26,25,28,0) 100%)', filter: 'blur(30px)' }} />
    <div className="bg-noise pointer-events-none absolute inset-0 opacity-20" />
  </>
);

const Plus = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden><path d="M12 5v14M5 12h14" /></svg>
);

export function HomeRooms({ guest }: { guest: boolean }) {
  const { impact } = useHapticFeedback();
  const [rooms, setRooms] = useState<Room[] | null>(null);

  useEffect(() => {
    if (guest) { setRooms([]); return; }
    roomsApi<Room[]>('').then(setRooms).catch(() => setRooms([]));
  }, [guest]);

  const tap = () => impact('light');

  return (
    <section>
      <div className="mb-4 flex items-center justify-between">
        <h2 className="text-[20px] font-bold tracking-tight text-white lg:text-[24px]">Комнаты</h2>
        <Link href="/rooms" onClick={tap} className="text-[14px] font-medium text-[#00B2FF]">Все</Link>
      </div>

      {rooms === null ? (
        <div className="h-[132px] w-full animate-pulse rounded-[24px] border border-white/5 bg-[#1C1C1E]" />
      ) : rooms.length === 0 ? (
        // Пусто или гость: одна большая карточка, как на странице лидеров
        <Link href="/rooms?create=1" onClick={tap}
          className="login-press relative flex h-[132px] w-full items-center overflow-hidden rounded-[24px] border border-white/5 bg-[#161616] shadow-2xl">
          <Glow />
          <div className="relative z-10 flex w-[60%] flex-col pl-6">
            <span className="text-[18px] font-medium uppercase leading-tight tracking-wide text-white">Своя таблица</span>
            <span className="mt-1 text-[12px] font-medium leading-snug text-[#8E8E93]">Создай комнату и соревнуйся с друзьями по турнирам и за сезон</span>
          </div>
          <div className="absolute right-5 top-1/2 z-10 flex -translate-y-1/2 items-center">
            {DOTS.slice(0, 3).map((c, i) => (
              <span key={c} className="flex h-10 w-10 items-center justify-center rounded-full border-[3px] border-[#161616] text-[15px] font-bold text-black/70"
                style={{ background: c, marginLeft: i ? -12 : 0, zIndex: 3 - i }}>{['А', 'М', 'К'][i]}</span>
            ))}
          </div>
        </Link>
      ) : (
        // Свои комнаты лентой на телефоне, сеткой на компьютере; последняя карточка — создать
        <div className="-mx-6 flex snap-x gap-3 overflow-x-auto px-6 pb-2 scrollbar-hide lg:mx-0 lg:grid lg:grid-cols-3 lg:overflow-visible lg:px-0 xl:grid-cols-4">
          {rooms.slice(0, 7).map((r, i) => (
            <Link key={r.code} href={`/rooms/${r.code}`} onClick={tap}
              className="login-press relative flex h-[132px] w-[220px] shrink-0 snap-start flex-col justify-between overflow-hidden rounded-[24px] border border-white/5 bg-[#161616] p-5 lg:w-auto">
              <Glow />
              <div className="relative z-10 flex items-center justify-between">
                <span className="flex h-9 w-9 items-center justify-center rounded-full text-[15px] font-bold text-black/70" style={{ background: DOTS[i % DOTS.length] }}>
                  {r.name.trim().charAt(0).toUpperCase()}
                </span>
                {r.is_owner && !!r.requests?.length ? (
                  <span className="rounded-full bg-[#FF9F0A]/15 px-2 py-0.5 text-[11px] font-semibold text-[#FF9F0A]">заявки: {r.requests.length}</span>
                ) : r.is_pending ? (
                  <span className="rounded-full bg-white/[0.06] px-2 py-0.5 text-[11px] font-semibold text-[#A1A1A6]">ждёт одобрения</span>
                ) : r.is_private ? <span className="text-[#5F6067]"><LockIcon /></span> : null}
              </div>
              <div className="relative z-10 min-w-0">
                <p className="truncate text-[16px] font-semibold text-white">{r.name}</p>
                <p className="mt-0.5 text-[12px] text-[#8E8E93]">{r.members_count} в комнате{r.is_owner ? ' · твоя' : ''}</p>
              </div>
            </Link>
          ))}
          <Link href="/rooms?create=1" onClick={tap}
            className="login-press flex h-[132px] w-[132px] shrink-0 snap-start flex-col items-center justify-center gap-2 rounded-[24px] border border-dashed border-white/10 text-[#8E8E93] lg:w-auto">
            <span className="flex h-10 w-10 items-center justify-center rounded-full bg-[#00B2FF]/10 text-[#00B2FF]"><Plus /></span>
            <span className="text-[13px] font-semibold">Создать</span>
          </Link>
        </div>
      )}
    </section>
  );
}
