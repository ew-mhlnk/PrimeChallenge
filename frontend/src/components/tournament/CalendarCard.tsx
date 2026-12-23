'use client';

import Link from 'next/link';
import { motion } from 'framer-motion';
import { Tournament } from '@/types';
import { useHapticFeedback } from '@/hooks/useHapticFeedback';
import { CARD_LINK, PRESS, SURFACE, SlamTag, TourTag, tourOf } from '@/components/home/shared';

// Карточка турнира для календаря (Figma: «Карточка турнира / Календарь — анонс», 408×140).
// Отступы 12, скругления 24 снаружи и 12 у обложки (24 − 12), обложка 132×116, текст с x=156.

const SURFACES: { test: RegExp; label: string; color: string }[] = [
  { test: /clay|грунт/i, label: 'Грунт', color: '#E06528' },
  { test: /grass|трав/i, label: 'Трава', color: '#3E8E41' },
  { test: /hard|хард/i, label: 'Хард', color: '#2B8AFF' },
  { test: /indoor|зал/i, label: 'Хард (зал)', color: '#2B8AFF' },
];

export function surfaceOf(s?: string) {
  if (!s) return null;
  return SURFACES.find((x) => x.test.test(s)) || { label: s, color: '#8B93A3' };
}

const isSlam = (t: Tournament) =>
  /ТБШ|SLAM|GRAND/i.test(`${t.tag || ''} ${t.type || ''}`);

// «ATP 1000» → «1000», «Masters 1000» → «1000»
function categoryOf(t: Tournament): string | null {
  const m = (t.type || '').match(/\b(1000|500|250|125)\b/);
  return m ? m[1] : null;
}

const STATUS: Record<string, { label: string; cls: string }> = {
  ACTIVE: { label: 'Сетка открыта', cls: 'text-pc-lime' },
  CLOSED: { label: 'Идёт', cls: 'text-pc-text' },
  COMPLETED: { label: 'Завершён', cls: 'text-pc-muted/70' },
};

// Australian Open: свой фон (Figma 73:229). Градиент слева направо и узор 218×184,
// прижатый к правому краю с выходом на 11px; лишнее обрезает скругление карточки.
const isAustralianOpen = (t: Tournament) => /australian\s+open|чемпионат австралии/i.test(t.name || '');

const AO_BG = {
  backgroundImage: "url('/images/slams/australian-open.webp'), linear-gradient(to right, #038ACC 0%, #1542A9 51.056%, #1C2F8D 70.67%)",
  backgroundPosition: 'right -11px top -17px, 0 0',
  backgroundSize: '218px 184px, 100% 100%',
  backgroundRepeat: 'no-repeat',
};

export function CalendarCard({ t }: { t: Tournament }) {
  const { impact } = useHapticFeedback();
  const surface = surfaceOf(t.surface);
  const cat = categoryOf(t);
  const st = STATUS[t.status];
  const ao = isAustralianOpen(t);
  const tags = (
    <>
      {isSlam(t) ? <SlamTag size="sm" /> : <TourTag tour={tourOf(t)} />}
      {cat && <span className="inline-flex h-4 items-center rounded-[4px] bg-[#222B59]/60 px-1 text-[10px] font-semibold leading-[12px] tabular-nums text-pc-text">{cat}</span>}
    </>
  );

  return (
    <motion.div whileTap={PRESS} className="min-w-0">
      <Link href={`/tournament/${t.id}`} onClick={() => impact('light')}
        style={ao ? AO_BG : undefined}
        className={`${SURFACE} ${CARD_LINK} group relative flex h-[140px] gap-3 rounded-[24px] p-3`}>
        {/* Градиент перекрывает смену фона из CARD_LINK, поэтому наведение и нажатие показывает слой поверх */}
        {ao && <span aria-hidden className="pointer-events-none absolute inset-0 rounded-[24px] bg-pc-text opacity-0 transition-opacity duration-150 [@media(hover:hover)]:group-hover:opacity-[0.06] group-active:opacity-[0.1]" />}
        {/* Обложка */}
        <div className="relative h-[116px] w-[132px] shrink-0 overflow-hidden rounded-[12px] bg-pc-chip">
          {t.image_url ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={t.image_url} alt="" loading="lazy"
              className="h-full w-full object-cover transition-transform duration-300 ease-out [@media(hover:hover)]:group-hover:scale-[1.04]" />
          ) : (
            <span aria-hidden className="flex h-full w-full items-center justify-center text-[28px] font-bold text-pc-muted/40">
              {t.name.slice(0, 1)}
            </span>
          )}
        </div>

        {/* Текст */}
        <div className="flex min-w-0 flex-1 flex-col">
          <div className="flex items-start gap-2">
            {/* 18px там, где карточка уже 330px: иначе «Australian Open Ж» не помещается целиком */}
            <h3 className={`min-w-0 flex-1 truncate text-[20px] font-bold leading-[26px] tracking-[-0.01em] text-pc-text ${ao ? 'max-[374px]:text-[18px] md:max-lg:text-[18px]' : ''}`}>{t.name}</h3>
            {!ao && <div className="mt-[5px] flex shrink-0 items-center gap-[5px]">{tags}</div>}
          </div>
          <div className="mt-0.5 flex items-center gap-2">
            <p className="min-w-0 truncate text-[14px] font-medium leading-[20px] text-pc-muted">
              {t.dates || 'Даты уточняются'}
            </p>
            {/* У Australian Open метка рядом с датами: иначе на телефоне в названии обрезается «М» или «Ж» */}
            {ao && <div className="flex shrink-0 items-center gap-[5px]">{tags}</div>}
          </div>
          {/* Статус своей строкой: в строке с датами на узком экране он обрезался */}
          {st && <p className={`mt-1 truncate text-[13px] font-semibold leading-[18px] ${st.cls}`}>{st.label}</p>}

          <div className="mt-auto flex min-w-0 items-center gap-6 text-[14px] font-medium leading-[20px] text-pc-muted">
            {t.defending_champion && (
              <span className="flex min-w-0 items-center gap-1.5" title="Действующий чемпион">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src="/icons/champion-star.svg" alt="" width={16} height={16} className="shrink-0" />
                <span className="truncate"><span className="sr-only">Действующий чемпион: </span>{t.defending_champion}</span>
              </span>
            )}
            {surface && (
              <span className="flex shrink-0 items-center gap-1.5">
                <span aria-hidden className="h-2 w-2 rounded-full opacity-70" style={{ background: surface.color }} />
                {surface.label}
              </span>
            )}
          </div>
        </div>
      </Link>
    </motion.div>
  );
}
