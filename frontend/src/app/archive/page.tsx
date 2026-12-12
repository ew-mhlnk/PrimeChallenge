'use client';

import { useState, useEffect, useMemo, useRef, Suspense } from 'react';
import { useRouter, useSearchParams, usePathname } from 'next/navigation';
import { motion } from 'framer-motion';
import useTournaments from '../../hooks/useTournaments';
// ИМПОРТ НОВОЙ КАРТОЧКИ
import { TournamentCard } from '@/components/tournament/TournamentCard';
import { Tournament } from '@/types';
import { useHapticFeedback } from '@/hooks/useHapticFeedback';

// --- ИКОНКИ ---
const BackIcon = () => (
  <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M15 19L8 12L15 5"/></svg>
);

const ChevronLeft = () => (
  <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M15 18L9 12L15 6"/></svg>
);

const ChevronRight = () => (
  <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M9 18L15 12L9 6"/></svg>
);

// --- ХЕЛПЕРЫ ---
const SHORT = ['Янв', 'Фев', 'Мар', 'Апр', 'Май', 'Июн', 'Июл', 'Авг', 'Сен', 'Окт', 'Ноя', 'Дек'];
// «в январе», «в марте» — для пустого состояния
const IN_MONTH = ['январе', 'феврале', 'марте', 'апреле', 'мае', 'июне', 'июле', 'августе', 'сентябре', 'октябре', 'ноябре', 'декабре'];
const NOMINATIVE = ['январь', 'февраль', 'март', 'апрель', 'май', 'июнь', 'июль', 'август', 'сентябрь', 'октябрь', 'ноябрь', 'декабрь'];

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
  const s = (t as Tournament & { start?: string }).start || '';
  const mt = s.match(/(\d{1,2})\.(\d{1,2})\.(\d{4})/);
  return mt ? Number(mt[3]) * 10000 + Number(mt[2]) * 100 + Number(mt[1]) : 99999999;
}

function today(): YM {
  const d = new Date();
  return { y: d.getFullYear(), m: d.getMonth() + 1 };
}

// --- КОМПОНЕНТ ФИЛЬТРА ---
const FilterPill = ({ label, isActive, onClick, colorClass, count }: { label: string, isActive: boolean, onClick: () => void, colorClass: string, count: number }) => (
    <button
      onClick={onClick}
      className={`
        relative flex flex-shrink-0 items-center gap-1.5 rounded-full px-4 py-1.5 text-[11px] font-bold tracking-wide transition-[transform,color] duration-150 active:scale-[0.97]
        ${isActive ? 'text-white' : 'text-[#8E8E93] bg-[#1C1C1E] border border-white/5'}
      `}
    >
      {isActive && (
        <motion.div
          layoutId="archiveTagBg"
          className={`absolute inset-0 rounded-full -z-10 ${colorClass}`}
          initial={false}
          transition={{ type: 'spring', duration: 0.3, bounce: 0 }}
        />
      )}
      <span className={`relative z-10 ${isActive && label === 'ТБШ' ? 'text-black/80' : ''}`}>{label}</span>
      {count > 0 && (
        <span className={`relative z-10 tabular-nums ${isActive ? (label === 'ТБШ' ? 'text-black/50' : 'text-white/60') : 'text-[#5F6067]'}`}>{count}</span>
      )}
    </button>
);

const FILTERS = [
  { label: 'ВСЕ', color: 'bg-[#007AFF]' },
  { label: 'ATP', color: 'bg-[#002BFF]' },
  { label: 'WTA', color: 'bg-[#7B00FF]' },
  { label: 'ТБШ', color: 'bg-gradient-to-r from-[#FDF765] to-[#DAB07F]' },
];

function TournamentsContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const pathname = usePathname();

  const { tournaments, error, isLoading } = useTournaments();
  const { impact, selection } = useHapticFeedback();

  // Открываемся на месяце из адреса, иначе на сегодняшнем месяце
  const [now] = useState<YM>(today);
  const [selected, setSelected] = useState<YM>(() => parseYM(searchParams.get('month')) || today());
  const [selectedTag, setSelectedTag] = useState<string>(searchParams.get('tag') || 'ВСЕ');

  const updateUrl = (tag: string, ym: YM) => {
    const params = new URLSearchParams(searchParams.toString());
    if (tag && tag !== 'ВСЕ') params.set('tag', tag); else params.delete('tag');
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

  const changeYear = (d: number) => {
    selection();
    const y = selected.y + d;
    // В текущем году — сегодняшний месяц, в другом — тот же номер месяца
    pick(y === now.y ? now : { y, m: selected.m });
  };

  // Сколько турниров в каждом месяце (с учётом фильтра ATP/WTA/ТБШ)
  const byMonth = useMemo(() => {
    const map = new Map<string, Tournament[]>();
    for (const t of tournaments || []) {
      if (selectedTag !== 'ВСЕ' && t.tag !== selectedTag) continue;
      const ym = parseYM(t.month);
      if (!ym) continue;
      const k = key(ym);
      map.set(k, [...(map.get(k) || []), t]);
    }
    return map;
  }, [tournaments, selectedTag]);

  const tagCounts = useMemo(() => {
    const ofMonth = (tournaments || []).filter((t) => { const ym = parseYM(t.month); return ym && val(ym) === val(selected); });
    return Object.fromEntries(FILTERS.map((f) => [f.label, f.label === 'ВСЕ' ? ofMonth.length : ofMonth.filter((t) => t.tag === f.label).length]));
  }, [tournaments, selected]);

  const list = useMemo(
    () => [...(byMonth.get(key(selected)) || [])].sort((a, b) => startVal(a) - startVal(b)),
    [byMonth, selected],
  );

  // Ближайший месяц с турнирами после выбранного (и до него) — для пустого состояния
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
  const title = `${NOMINATIVE[selected.m - 1][0].toUpperCase()}${NOMINATIVE[selected.m - 1].slice(1)} ${selected.y}`;

  return (
    <div className="min-h-screen bg-[#141414] text-white flex flex-col pb-32 relative lg:pb-16">

      {/* --- ШАПКА: заголовок, год, месяцы, фильтры (одним липким блоком) --- */}
      <header className="sticky top-0 z-30 border-b border-white/5 bg-[#141414]/95 pt-8 backdrop-blur-md lg:top-16 lg:pt-8">
        <div className="mb-4 flex items-center justify-between gap-3 px-6">
          <div className="flex items-center gap-4">
            <button
              onClick={() => { impact('light'); router.back(); }}
              aria-label="Назад"
              className="flex h-8 w-8 items-center justify-center rounded-full border border-white/10 bg-[#1C1C1E] transition-transform duration-150 active:scale-[0.94] lg:hidden"
            >
              <BackIcon />
            </button>
            <h1 className="text-[20px] font-bold leading-none text-white lg:text-[28px]">Календарь</h1>
          </div>

          {/* Год */}
          <div className="flex items-center rounded-full border border-white/5 bg-[#1C1C1E] p-1">
            <button onClick={() => changeYear(-1)} aria-label="Предыдущий год"
              className="flex h-7 w-7 items-center justify-center rounded-full text-[#8E8E93] transition-[transform,color] duration-150 hover:text-white active:scale-[0.94] [&>svg]:h-[18px] [&>svg]:w-[18px]">
              <ChevronLeft />
            </button>
            <span className="min-w-[48px] text-center text-[15px] font-bold tabular-nums">{selected.y}</span>
            <button onClick={() => changeYear(1)} aria-label="Следующий год"
              className="flex h-7 w-7 items-center justify-center rounded-full text-[#8E8E93] transition-[transform,color] duration-150 hover:text-white active:scale-[0.94] [&>svg]:h-[18px] [&>svg]:w-[18px]">
              <ChevronRight />
            </button>
          </div>
        </div>

        {/* Месяцы: все 12, сегодняшний отмечен точкой, пустые приглушены */}
        <div ref={stripRef} className="scrollbar-hide w-full overflow-x-auto px-6 pb-3">
          <div className="grid min-w-[620px] grid-cols-12 gap-1.5 lg:min-w-0">
            {SHORT.map((label, i) => {
              const ym = { y: selected.y, m: i + 1 };
              const active = val(ym) === val(selected);
              const count = byMonth.get(key(ym))?.length || 0;
              return (
                <button
                  key={label}
                  data-active={active}
                  onClick={() => pick(ym)}
                  aria-current={isCurrent(ym) ? 'date' : undefined}
                  className={`relative flex h-[52px] flex-col items-center justify-center gap-0.5 rounded-[14px] border text-[12px] font-bold transition-[transform,background-color,color] duration-150 active:scale-[0.96]
                    ${active
                      ? 'border-white bg-white text-black'
                      : count
                        ? 'border-white/5 bg-[#1C1C1E] text-white hover:bg-[#2C2C2E]'
                        : 'border-transparent bg-transparent text-[#5F6067] hover:bg-white/[0.03]'}`}
                >
                  <span>{label}</span>
                  <span className={`h-[10px] text-[10px] font-semibold tabular-nums leading-none ${active ? 'text-black/50' : 'text-[#8E8E93]'}`}>
                    {count || ''}
                  </span>
                  {isCurrent(ym) && (
                    <span className={`absolute -bottom-[3px] left-1/2 h-1 w-1 -translate-x-1/2 rounded-full ${active ? 'bg-[#00B2FF]' : 'bg-[#00B2FF]'}`} />
                  )}
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex gap-2 overflow-x-auto px-6 pb-4 pt-1 scrollbar-hide">
          {FILTERS.map((f) => (
            <FilterPill key={f.label} label={f.label} count={tagCounts[f.label] || 0}
              isActive={selectedTag === f.label} colorClass={f.color} onClick={() => handleTagChange(f.label)} />
          ))}
        </div>
      </header>

      {/* --- СПИСОК ТУРНИРОВ --- */}
      <main className="mt-5 flex min-h-[300px] flex-col gap-3 px-4 lg:px-6">
        <div className="flex min-h-[28px] items-center justify-between px-2">
          <h2 className="text-[13px] font-semibold uppercase tracking-[0.12em] text-[#8E8E93]">
            {title}{list.length ? ` · ${list.length}` : ''}
          </h2>
          {!isCurrent(selected) && (
            <button onClick={() => pick(now)}
              className="rounded-full px-3 py-1 text-[13px] font-semibold text-[#00B2FF] transition-transform duration-150 active:scale-[0.97]">
              К текущему месяцу
            </button>
          )}
        </div>
        {isLoading ? (
          <div className="grid gap-3 lg:grid-cols-2">
            {[0, 1, 2, 3].map((i) => <div key={i} className="h-[84px] animate-pulse rounded-[24px] border border-white/5 bg-[#1C1C1E]" />)}
          </div>
        ) : error ? (
          <p className="mt-10 text-center text-sm text-red-500">{error}</p>
        ) : list.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-4 rounded-[24px] border border-white/5 bg-[#1C1C1E]/50 px-6 py-14 text-center">
            <p className="text-[15px] font-semibold text-white">
              В {IN_MONTH[selected.m - 1]} {selected.y !== now.y ? `${selected.y} ` : ''}турниров{selectedTag !== 'ВСЕ' ? ` ${selectedTag}` : ''} нет
            </p>
            <div className="flex flex-wrap justify-center gap-2">
              {prevYM && (
                <button onClick={() => pick(prevYM)}
                  className="rounded-full border border-white/10 px-4 py-2 text-[13px] font-semibold text-[#8E8E93] transition-transform duration-150 active:scale-[0.97]">
                  ← {NOMINATIVE[prevYM.m - 1]}{prevYM.y !== selected.y ? ` ${prevYM.y}` : ''}
                </button>
              )}
              {nextYM && (
                <button onClick={() => pick(nextYM)}
                  className="rounded-full bg-[#00B2FF] px-4 py-2 text-[13px] font-semibold text-white transition-transform duration-150 active:scale-[0.97]">
                  Ближайшие: {NOMINATIVE[nextYM.m - 1]}{nextYM.y !== selected.y ? ` ${nextYM.y}` : ''} →
                </button>
              )}
            </div>
          </div>
        ) : (
          <div key={key(selected) + selectedTag} className="cal-list grid gap-3 lg:grid-cols-2 [&>*]:mb-0">
            {list.map((t) => <TournamentCard key={t.id} tournament={t} />)}
          </div>
        )}
      </main>
    </div>
  );
}

// Оборачиваем в Suspense для безопасности useSearchParams
export default function TournamentsPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-[#141414] flex items-center justify-center text-[#5F6067]">Загрузка...</div>}>
      <TournamentsContent />
    </Suspense>
  );
}
