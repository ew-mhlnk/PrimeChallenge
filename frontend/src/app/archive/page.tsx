'use client';

import { useState, useEffect, useMemo, useRef, Suspense } from 'react';
import { useRouter, useSearchParams, usePathname } from 'next/navigation';
import { MotionConfig, motion } from 'framer-motion';
import useTournaments from '../../hooks/useTournaments';
import { Tournament } from '@/types';
import { useHapticFeedback } from '@/hooks/useHapticFeedback';
import { CalendarCard } from '@/components/tournament/CalendarCard';
import { BTN_CHIP, BTN_LIME, SPRING, SURFACE } from '@/components/home/shared';
import { tr } from '@/lib/lang';
import { monthName, monthShort } from '@/lib/dates';
import { plural } from '@/lib/plural';
import { useT } from '@/hooks/useT';

// Календарь турниров в новом стиле (токены pc.*, карточка из Figma «Календарь — анонс»).
// Телефон: липкая шапка с годом, лентой месяцев и фильтром туров; ниже список карточек.
// Компьютер (от 1024px): слева липкая колонка с годом, всеми месяцами и фильтром, справа сетка карточек в 2 колонки.

// --- ХЕЛПЕРЫ ---
const IN_MONTH = ['январе', 'феврале', 'марте', 'апреле', 'мае', 'июне', 'июле', 'августе', 'сентябре', 'октябре', 'ноябре', 'декабре'];
const MONTHS = Array.from({ length: 12 }, (_, i) => i);

type YM = { y: number; m: number }; // m: 1..12
const key = ({ y, m }: YM) => `${String(m).padStart(2, '0')}.${y}`;
const val = ({ y, m }: YM) => y * 100 + m;

/** "03.2026" или "3.2026" → { y: 2026, m: 3 } */
function parseYM(s?: string | null): YM | null {
  if (!s || !s.includes('.')) return null;
  const [m, y] = s.split('.').map(Number);
  return m >= 1 && m <= 12 && y > 2000 ? { y, m } : null;
}

/** Дата старта "13.01.2025 10:00" → число для сортировки */
function startVal(t: Tournament): number {
  const mt = (t.start || '').match(/(\d{1,2})\.(\d{1,2})\.(\d{4})/);
  return mt ? Number(mt[3]) * 10000 + Number(mt[2]) * 100 + Number(mt[1]) : 99999999;
}

function today(): YM {
  const d = new Date();
  return { y: d.getFullYear(), m: d.getMonth() + 1 };
}

const RING = 'outline-none focus-visible:ring-2 focus-visible:ring-pc-text focus-visible:ring-offset-2 focus-visible:ring-offset-pc-base';

// --- ФИЛЬТР ТУРОВ ---
// Ключ фильтра стоит в адресе и совпадает с tag турнира, поэтому от языка не зависит
const ALL = 'ВСЕ';
const SLAM = 'ТБШ';
const labelOf = (tag: string) => (tag === ALL ? tr('ВСЕ', 'ALL') : tag === SLAM ? tr('ТБШ', 'SLAM') : tag);
const FILTERS = [
  { label: ALL, active: 'bg-pc-text', text: 'text-pc-base' },
  { label: 'ATP', active: 'bg-pc-atp', text: 'text-pc-text' },
  { label: 'WTA', active: 'bg-pc-wta', text: 'text-pc-text' },
  { label: SLAM, active: 'bg-gradient-to-r from-[#FDF765] to-[#DAB07F]', text: 'text-pc-on-accent' },
];

const TagFilter = ({ selected, counts, onChange, id }: {
  selected: string; counts: Record<string, number>; onChange: (t: string) => void; id: string;
}) => {
  const t = useT();
  return <div role="radiogroup" aria-label={t('Тур', 'Tour')} className="flex gap-2">
    {FILTERS.map((f) => {
      const on = selected === f.label;
      return (
        <button key={f.label} type="button" role="radio" aria-checked={on} onClick={() => onChange(f.label)}
          className={`relative flex h-10 shrink-0 items-center gap-1.5 rounded-full px-4 text-[13px] font-semibold leading-[18px] transition-colors duration-150 lg:flex-1 lg:justify-center lg:px-0 ${RING}
            ${on ? f.text : 'bg-pc-surface text-pc-muted [@media(hover:hover)]:hover:bg-pc-surface-hover [@media(hover:hover)]:hover:text-pc-text active:bg-pc-surface-press'}`}>
          {/* Подложка выбранного тура переезжает между кнопками */}
          {on && <motion.span layoutId={`tag-pill-${id}`} transition={SPRING} className={`absolute inset-0 rounded-full ${f.active}`} />}
          <span className="relative">{labelOf(f.label)}</span>
          {counts[f.label] > 0 && <span className="relative tabular-nums opacity-60">{counts[f.label]}</span>}
        </button>
      );
    })}
  </div>;
};

const Chevron = ({ dir }: { dir: 'l' | 'r' }) => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d={dir === 'l' ? 'M15 6l-6 6 6 6' : 'M9 6l6 6-6 6'} />
  </svg>
);

const YearSwitch = ({ year, onChange }: { year: number; onChange: (y: number) => void }) => {
  const t = useT();
  return <div className="flex items-center gap-1">
    <button type="button" aria-label={t('Предыдущий год', 'Previous year')} onClick={() => onChange(year - 1)}
      className={`flex h-10 w-10 items-center justify-center rounded-full ${BTN_CHIP}`}><Chevron dir="l" /></button>
    <span className="w-14 text-center text-[17px] font-semibold leading-[22px] tabular-nums text-pc-text">{year}</span>
    <button type="button" aria-label={t('Следующий год', 'Next year')} onClick={() => onChange(year + 1)}
      className={`flex h-10 w-10 items-center justify-center rounded-full ${BTN_CHIP}`}><Chevron dir="r" /></button>
  </div>;
};

function TournamentsContent() {
  const t = useT();
  const router = useRouter();
  const searchParams = useSearchParams();
  const pathname = usePathname();

  const { tournaments, error, isLoading } = useTournaments();
  const { impact } = useHapticFeedback();

  // Открываемся на месяце из адреса, иначе на сегодняшнем месяце
  const [now] = useState<YM>(today);
  const [selected, setSelected] = useState<YM>(() => parseYM(searchParams.get('month')) || today());
  const [selectedTag, setSelectedTag] = useState<string>(searchParams.get('tag') || ALL);

  const updateUrl = (tag: string, ym: YM) => {
    const params = new URLSearchParams(searchParams.toString());
    if (tag && tag !== ALL) params.set('tag', tag); else params.delete('tag');
    params.set('month', key(ym));
    router.replace(`${pathname}?${params.toString()}`, { scroll: false });
  };

  const pick = (ym: YM) => {
    if (val(ym) !== val(selected)) impact('light');
    setSelected(ym);
    updateUrl(selectedTag, ym);
  };

  const handleTagChange = (tag: string) => {
    if (selectedTag !== tag) impact('light');
    setSelectedTag(tag);
    updateUrl(tag, selected);
  };

  // Турниры по месяцам (с учётом фильтра ATP/WTA/ТБШ)
  const byMonth = useMemo(() => {
    const map = new Map<string, Tournament[]>();
    for (const t of tournaments || []) {
      if (selectedTag !== ALL && t.tag !== selectedTag) continue;
      const ym = parseYM(t.month);
      if (!ym) continue;
      const k = key(ym);
      map.set(k, [...(map.get(k) || []), t]);
    }
    return map;
  }, [tournaments, selectedTag]);

  const tagCounts = useMemo(() => {
    const ofMonth = (tournaments || []).filter((t) => { const ym = parseYM(t.month); return ym && val(ym) === val(selected); });
    return Object.fromEntries(FILTERS.map((f) => [f.label, f.label === ALL ? ofMonth.length : ofMonth.filter((t) => t.tag === f.label).length]));
  }, [tournaments, selected]);

  const list = useMemo(
    () => [...(byMonth.get(key(selected)) || [])].sort((a, b) => startVal(a) - startVal(b)),
    [byMonth, selected],
  );

  // Ближайший месяц с турнирами до и после выбранного — для пустого состояния
  const { nextYM, prevYM } = useMemo(() => {
    const all = Array.from(byMonth.keys()).map(parseYM).filter(Boolean) as YM[];
    all.sort((a, b) => val(a) - val(b));
    return {
      nextYM: all.find((x) => val(x) > val(selected)) || null,
      prevYM: [...all].reverse().find((x) => val(x) < val(selected)) || null,
    };
  }, [byMonth, selected]);

  // Выбранный месяц всегда виден в ленте (на телефоне лента прокручивается)
  const stripRef = useRef<HTMLDivElement>(null);
  const firstScroll = useRef(true);
  useEffect(() => {
    const el = stripRef.current?.querySelector<HTMLElement>('[data-active="true"]');
    if (!el) return;
    el.scrollIntoView({ inline: 'center', block: 'nearest', behavior: firstScroll.current ? 'auto' : 'smooth' });
    firstScroll.current = false;
  }, [selected]);

  const isCurrent = (ym: YM) => val(ym) === val(now);
  const title = `${monthName(selected.m - 1)} ${selected.y}`;
  const otherYear = selected.y !== now.y ? `${selected.y} ` : '';
  const tagText = selectedTag !== ALL ? ` ${labelOf(selectedTag)}` : '';
  const setYear = (y: number) => pick({ y, m: selected.m });

  // Месяц: выбранный лаймовый, с турнирами — на поверхности, пустой — приглушён. Сегодняшний с точкой.
  const monthCls = (ym: YM, count: number) => {
    const on = val(ym) === val(selected);
    return on
      ? BTN_LIME
      : count
        ? `bg-pc-surface text-pc-text transition-colors duration-150 [@media(hover:hover)]:hover:bg-pc-surface-hover active:bg-pc-surface-press ${RING}`
        : `text-pc-muted/50 transition-colors duration-150 [@media(hover:hover)]:hover:bg-pc-surface [@media(hover:hover)]:hover:text-pc-muted active:bg-pc-surface-press ${RING}`;
  };

  return (
    <MotionConfig reducedMotion="user">
      <div className="min-h-screen overflow-x-clip bg-pc-base pb-32 font-onest text-pc-text lg:pb-16">
        {/* Сетка компьютера: контейнер 1280, 12 колонок с промежутком 24 (как на главной и в шапке).
            Слева 4 колонки, справа 8; на широком экране карточки по 4 колонки, то есть панель и обе карточки одной ширины
            и стоят ровно по линиям сетки. Вертикаль на шаге 8: строка заголовка 34, под ней 16, между карточками 24. */}
        <div className="mx-auto w-full max-w-[1280px] lg:grid lg:grid-cols-12 lg:gap-x-6 lg:px-8 lg:pt-10">

          {/* ===== ТЕЛЕФОН И ПЛАНШЕТ: липкая шапка ===== */}
          <header className="sticky top-0 z-30 border-b border-white/[0.06] bg-pc-base/90 pb-3 pt-[calc(16px+env(safe-area-inset-top))] backdrop-blur-xl lg:hidden">
            <div className="mx-auto max-w-[720px]">
              <div className="mb-3 mt-8 flex items-center justify-between px-4 md:px-6">
                <h1 className="text-[28px] font-bold leading-[34px] tracking-[-0.02em]">{t('Календарь', 'Calendar')}</h1>
                <YearSwitch year={selected.y} onChange={setYear} />
              </div>
              <div ref={stripRef} className="scrollbar-hide mb-3 overflow-x-auto px-4 md:px-6">
                <div className="flex min-w-min gap-2">
                  {MONTHS.map((i) => {
                    const ym = { y: selected.y, m: i + 1 };
                    const count = byMonth.get(key(ym))?.length || 0;
                    return (
                      <button key={i} type="button" data-active={val(ym) === val(selected)} onClick={() => pick(ym)}
                        aria-current={isCurrent(ym) ? 'date' : undefined}
                        aria-label={`${monthName(i)}: ${count} ${t(plural(count, 'турнир', 'турнира', 'турниров'), count === 1 ? 'tournament' : 'tournaments')}`}
                        className={`relative flex h-10 shrink-0 items-center rounded-full px-4 text-[15px] font-semibold leading-[20px] ${monthCls(ym, count)}`}>
                        {monthShort(i)}
                        {isCurrent(ym) && <span aria-hidden className="absolute bottom-1 left-1/2 h-1 w-1 -translate-x-1/2 rounded-full bg-current opacity-70" />}
                      </button>
                    );
                  })}
                </div>
              </div>
              <div className="scrollbar-hide overflow-x-auto px-4 md:px-6">
                <TagFilter id="m" selected={selectedTag} counts={tagCounts} onChange={handleTagChange} />
              </div>
            </div>
          </header>

          {/* ===== КОМПЬЮТЕР: левая колонка ===== */}
          <aside className="hidden lg:col-span-4 lg:block">
            <div className="sticky top-[104px] flex flex-col gap-4">
              {/* Та же строка 34px, что у заголовка месяца справа: верх панели и верх первой карточки на одной линии */}
              <div className="flex h-[34px] items-center">
                <h1 className="text-[28px] font-bold leading-[34px] tracking-[-0.02em]">{t('Календарь', 'Calendar')}</h1>
              </div>
              <div className={`${SURFACE} rounded-[24px] p-3`}>
                <div className="mb-2 flex items-center justify-between pl-3">
                  <span className="text-[15px] font-semibold leading-[20px] text-pc-muted">{t('Год', 'Year')}</span>
                  <YearSwitch year={selected.y} onChange={setYear} />
                </div>
                <div className="grid grid-cols-2 gap-1">
                  {MONTHS.map((i) => {
                    const ym = { y: selected.y, m: i + 1 };
                    const count = byMonth.get(key(ym))?.length || 0;
                    return (
                      <button key={i} type="button" onClick={() => pick(ym)} aria-current={isCurrent(ym) ? 'date' : undefined}
                        className={`flex h-10 items-center justify-between rounded-[12px] px-3 text-[15px] font-semibold leading-[20px] ${monthCls(ym, count).replace('bg-pc-surface ', 'bg-transparent ')}`}>
                        <span className="flex items-center gap-1.5">
                          {monthName(i)}
                          {isCurrent(ym) && <span aria-label={t('сейчас', 'current')} className="h-1 w-1 rounded-full bg-current opacity-70" />}
                        </span>
                        {count > 0 && <span className="tabular-nums opacity-60">{count}</span>}
                      </button>
                    );
                  })}
                </div>
              </div>
              <TagFilter id="d" selected={selectedTag} counts={tagCounts} onChange={handleTagChange} />
            </div>
          </aside>

          {/* ===== СПИСОК ===== */}
          <main className="mx-auto mt-6 w-full max-w-[720px] px-4 md:px-6 lg:col-span-8 lg:mx-0 lg:mt-0 lg:max-w-none lg:px-0">
            <div className="mb-3 flex h-[26px] items-center justify-between lg:mb-4 lg:h-[34px]">
              <h2 className="flex items-baseline gap-2 text-[20px] font-bold leading-[26px] tracking-[-0.01em] text-pc-muted lg:text-[28px] lg:leading-[34px] lg:tracking-[-0.02em] lg:text-pc-text">
                {title}
                {list.length > 0 && <span className="tabular-nums opacity-60">{list.length}</span>}
              </h2>
              {!isCurrent(selected) && (
                <button type="button" onClick={() => pick(now)}
                  className={`-my-[7px] -mr-2 flex h-10 items-center rounded-full px-2 text-[15px] font-medium leading-[20px] text-pc-muted transition-colors duration-150 [@media(hover:hover)]:hover:text-pc-text active:text-pc-muted/70 lg:-my-[3px] ${RING}`}>
                  {t('К текущему месяцу', 'Current month')}
                </button>
              )}
            </div>

            {isLoading ? (
              <div className="grid grid-cols-[minmax(0,1fr)] gap-3 md:grid-cols-2 lg:grid-cols-1 lg:gap-6 xl:grid-cols-2">
                {[0, 1, 2, 3].map((i) => <div key={i} className="h-[140px] animate-pulse rounded-[24px] bg-pc-surface" />)}
              </div>
            ) : error ? (
              <p className="mt-10 text-center text-[15px] text-pc-live">{t('Не получилось загрузить турниры', 'Couldn’t load the tournaments')}: {error}</p>
            ) : list.length === 0 ? (
              <div className={`${SURFACE} flex flex-col items-center justify-center gap-4 rounded-[24px] px-6 py-14 text-center`}>
                <p className="text-[17px] font-semibold leading-[22px] text-pc-text">
                  {t(`В ${IN_MONTH[selected.m - 1]} ${otherYear}турниров${tagText} нет`, `No${tagText} tournaments in ${monthName(selected.m - 1)} ${otherYear}`)}
                </p>
                <div className="flex flex-wrap justify-center gap-2">
                  {prevYM && (
                    <button type="button" onClick={() => pick(prevYM)}
                      className={`flex h-12 items-center rounded-full px-6 text-[15px] font-semibold ${BTN_CHIP}`}>
                      ← {monthName(prevYM.m - 1)}{prevYM.y !== selected.y ? ` ${prevYM.y}` : ''}
                    </button>
                  )}
                  {nextYM && (
                    <button type="button" onClick={() => pick(nextYM)}
                      className={`flex h-12 items-center rounded-full px-6 text-[15px] font-bold ${BTN_LIME}`}>
                      {t('Ближайшие', 'Next')}: {t(monthName(nextYM.m - 1).toLowerCase(), monthName(nextYM.m - 1))}{nextYM.y !== selected.y ? ` ${nextYM.y}` : ''} →
                    </button>
                  )}
                </div>
              </div>
            ) : (
              // Смена месяца или тура: список целиком мягко проявляется (CSS, 220мс, без каскада — экран частый)
              <div key={key(selected) + selectedTag} className="cal-list grid grid-cols-[minmax(0,1fr)] gap-3 md:grid-cols-2 lg:grid-cols-1 lg:gap-6 xl:grid-cols-2">
                {list.map((t) => <CalendarCard key={t.id} t={t} />)}
              </div>
            )}
          </main>
        </div>
      </div>
    </MotionConfig>
  );
}

// Оборачиваем в Suspense для безопасности useSearchParams
export default function TournamentsPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-pc-base" />}>
      <TournamentsContent />
    </Suspense>
  );
}
