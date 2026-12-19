'use client';

import Link from 'next/link';
import { motion } from 'framer-motion';
import { Tournament } from '@/types';
import { useHapticFeedback } from '@/hooks/useHapticFeedback';
import { PRESS, SURFACE, SectionHead, TourTag, tourOf } from './shared';

// «Турниры недели»: плашка ПраймСпорт выглядывает из-под первой карточки (макет: баннер 72, карточка 140).

const STATUS: Record<string, { label: string; cls: string }> = {
  ACTIVE: { label: 'Сетка открыта', cls: 'bg-pc-lime text-pc-on-accent' },
  CLOSED: { label: 'Идёт', cls: 'bg-pc-chip text-pc-text' },
};

const isSlam = (t: Tournament) => !!t.tag && (t.tag.includes('ТБШ') || t.tag.toUpperCase().includes('SLAM'));

const Card = ({ t }: { t: Tournament }) => {
  const { impact } = useHapticFeedback();
  const st = STATUS[t.status];
  return (
    <motion.div whileTap={PRESS}>
      <Link href={`/tournament/${t.id}`} onClick={() => impact('light')}
        className={`${SURFACE} group relative flex h-[140px] flex-col justify-between overflow-hidden rounded-[24px] p-4 outline-none transition-shadow duration-150 focus-visible:ring-2 focus-visible:ring-pc-text [@media(hover:hover)]:hover:shadow-[0_0_0_1px_rgba(190,215,255,0.18),inset_0_1px_0_0_rgba(255,255,255,0.08)]`}>
        {t.image_url && (
          <>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={t.image_url} alt="" loading="lazy" className={`pointer-events-none absolute inset-y-0 right-0 h-full w-2/3 object-cover opacity-60 transition-transform duration-300 ease-out [@media(hover:hover)]:group-hover:scale-[1.03]`} />
            <div className="pointer-events-none absolute inset-0 bg-gradient-to-r from-pc-surface from-35% to-pc-surface/10" />
          </>
        )}
        <div className="relative flex items-center gap-2">
          <TourTag tour={tourOf(t)} size="md" />
          {isSlam(t) && <span className="inline-flex h-6 items-center rounded-[6px] bg-gradient-to-r from-[#FDF765] to-[#DAB07F] px-2 text-[13px] font-semibold leading-[18px] text-pc-on-accent">ТБШ</span>}
        </div>
        <div className="relative">
          <h3 className="max-w-[70%] truncate text-[20px] font-bold leading-[26px] tracking-[-0.01em] text-pc-text">{t.name}</h3>
          <div className="mt-1 flex items-center gap-2">
            {st && <span className={`inline-flex h-6 items-center rounded-[6px] px-2 text-[13px] font-semibold leading-[18px] ${st.cls}`}>{st.label}</span>}
            {t.dates && <span className="truncate text-[14px] font-medium leading-[20px] text-pc-muted">{t.dates}</span>}
          </div>
        </div>
      </Link>
    </motion.div>
  );
};

export function WeekTournaments({ tournaments }: { tournaments: Tournament[] | null }) {
  const { impact } = useHapticFeedback();
  const list = (tournaments || [])
    .filter((t) => t.status === 'ACTIVE' || t.status === 'CLOSED')
    .sort((a, b) => Number(isSlam(b)) - Number(isSlam(a)));

  return (
    <section>
      <SectionHead title="Турниры недели" href="/archive" link="Календарь" onLink={() => impact('light')} />

      <a href="https://vk.com/tennisprimesport" target="_blank" rel="noopener noreferrer"
        className="relative block h-[72px] rounded-[16px] outline-none focus-visible:ring-2 focus-visible:ring-pc-text bg-gradient-to-r from-pc-base to-[#43557A] pt-2 text-center text-[13px] font-semibold leading-[18px] text-pc-muted">
        Смотрим турнир вместе на ПраймСпорт
      </a>

      <div className="relative -mt-[38px] grid gap-3 md:grid-cols-2">
        {!tournaments
          ? [0, 1].map((i) => <div key={i} className="h-[140px] animate-pulse rounded-[24px] bg-pc-surface" />)
          : list.length === 0
            ? (
              <div className={`${SURFACE} flex h-[140px] flex-col items-center justify-center gap-1 rounded-[24px] text-center md:col-span-2`}>
                <p className="text-[15px] font-medium leading-[20px] text-pc-muted">На этой неделе турниров нет</p>
                <Link href="/archive" className="text-[15px] font-semibold leading-[20px] text-pc-lime">Открыть календарь</Link>
              </div>
            )
            : list.map((t) => <Card key={t.id} t={t} />)}
      </div>
    </section>
  );
}
