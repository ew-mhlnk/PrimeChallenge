'use client';

import Image from 'next/image';
import Link from 'next/link';
import { motion } from 'framer-motion';
import Screen from '@/components/Screen';
import { CARD_LINK, PRESS, SURFACE } from '@/components/home/shared';
import { useHapticFeedback } from '@/hooks/useHapticFeedback';

// Раздел «Лидеры»: три рейтинга. Телефон — карточки друг под другом, компьютер — три в ряд.

const Photo = ({ src, className }: { src: string; className: string }) => (
  <span className={`pointer-events-none absolute ${className}`}>
    <Image src={src} alt="" fill className="object-contain object-bottom" unoptimized priority />
  </span>
);

const Steps = () => (
  <span aria-hidden className="pointer-events-none absolute bottom-0 right-5 flex w-[124px] items-end gap-1.5 lg:right-6 lg:w-[180px] lg:gap-2">
    <span className="h-[64px] flex-1 rounded-t-[12px] bg-pc-text lg:h-[96px]" />
    <span className="h-[96px] flex-1 rounded-t-[12px] bg-pc-lime lg:h-[144px]" />
    <span className="h-[44px] flex-1 rounded-t-[12px] bg-pc-chip lg:h-[64px]" />
  </span>
);

const CARDS = [
  { href: '/leaderboard/tournaments', title: 'Турниры', text: 'Кто точнее заполнил сетку',
    art: <Photo src="/images/cup.webp" className="bottom-3 right-5 h-[128px] w-[100px] lg:bottom-5 lg:right-6 lg:h-[190px] lg:w-[130px]" /> },
  { href: '/leaderboard/daily', title: 'Дейли', text: 'Кто чаще угадывает матчи дня',
    art: <Photo src="/images/racket.webp" className="bottom-0 right-5 h-[140px] w-[100px] lg:right-6 lg:h-[216px] lg:w-[130px]" /> },
  { href: '/leaderboard/rooms', title: 'Комнаты', text: 'Чья компания сильнее по сумме очков', art: <Steps /> },
];

export default function LeaderboardHub() {
  const { impact } = useHapticFeedback();
  return (
    <Screen title="Лидеры">
      <div className="grid gap-3 lg:grid-cols-3 lg:gap-6">
        {CARDS.map((c) => (
          <motion.div key={c.href} whileTap={PRESS}>
            <Link href={c.href} onClick={() => impact('light')}
              className={`${SURFACE} ${CARD_LINK} relative flex h-[152px] flex-col overflow-hidden rounded-[24px] p-5 lg:h-[320px] lg:p-6`}>
              <h2 className="text-[20px] font-bold leading-[26px] tracking-[-0.01em] lg:text-[28px] lg:leading-[34px] lg:tracking-[-0.02em]">{c.title}</h2>
              <p className="mt-1 max-w-[170px] text-pretty text-[15px] leading-[20px] text-pc-muted lg:max-w-[260px] lg:text-[16px] lg:leading-[24px]">{c.text}</p>
              {c.art}
            </Link>
          </motion.div>
        ))}
      </div>
    </Screen>
  );
}
