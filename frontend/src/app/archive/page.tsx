'use client';

import { useState, useEffect, useMemo, useRef, useCallback, Suspense } from 'react';
import { useRouter, useSearchParams, usePathname } from 'next/navigation';
import { motion } from 'framer-motion';
import { MonthCalendar, Popover } from '@/components/ui/Calendar';
import useTournaments from '../../hooks/useTournaments';
// ИМПОРТ НОВОЙ КАРТОЧКИ
import { TournamentCard } from '@/components/tournament/TournamentCard';
import { Tournament } from '@/types';
import { useHapticFeedback } from '@/hooks/useHapticFeedback';

// --- ИКОНКИ ---
const BackIcon = () => (
  <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M15 19L8 12L15 5"/></svg>
);

const CalendarIcon = () => (
  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <rect x="3" y="4" width="18" height="18" rx="2" ry="2"></rect>
    <line x1="16" y1="2" x2="16" y2="6"></line>
    <line x1="8" y1="2" x2="8" y2="6"></line>
    <line x1="3" y1="10" x2="21" y2="10"></line>
  </svg>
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
        relative flex flex-shrink-0 items-center gap-1.5 rounded-full px-4 py-1.5 text-[11px] font-bold tracking-wide transition-all duration-300 active:scale-[0.97]
        ${isActive ? 'text-white shadow-lg scale-105' : 'text-[#8E8E93] bg-[#1C1C1E] border border-white/5'}
      `}
    >
      {isActive && (
        <motion.div
          layoutId="archiveTagBg"
          className={`absolute inset-0 rounded-full -z-10 ${colorClass}`}
          initial={false}
          transition={{ type: 'spring', stiffness: 500, damping: 30 }}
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
  const { impact } = useHapticFeedback();

  // Открываемся на месяце из адреса, иначе на сегодняшнем месяце
  const [now] = useState<YM>(today);
  const [isDatePickerOpen, setIsDatePickerOpen] = useState(false);
  const closePicker = useCallback(() => setIsDatePickerOpen(false), []);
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
      {/* --- HEADER (прежний вид: назад, заголовок, кнопка календаря) --- */}
      <header className="sticky top-0 z-30 border-b border-white/5 bg-[#141414] pb-2 pt-8 lg:top-16">
        <div className="mb-4 flex items-center justify-between px-6">
          <div className="flex items-center gap-4">
            <button
              onClick={() => { impact('light'); router.back(); }}
              aria-label="Назад"
              className="flex h-8 w-8 items-center justify-center rounded-full border border-white/10 bg-[#1C1C1E] transition-transform duration-150 active:scale-90 lg:hidden"
            >
              <BackIcon />
            </button>
            <div className="flex flex-col">
              <h1 className="text-[20px] font-bold leading-none text-white">Календарь</h1>
              <span className="mt-1 text-[12px] font-medium text-[#8E8E93] tabular-nums">{selected.y}</span>
            </div>
          </div>

          <div className="relative">
            <button
              onClick={() => { impact('light'); setIsDatePickerOpen((v) => !v); }}
              aria-label="Выбрать месяц и год" aria-expanded={isDatePickerOpen}
              className={`flex h-9 w-9 items-center justify-center rounded-full border text-[#00B2FF] transition-[transform,background-color] duration-150 active:scale-90 ${isDatePickerOpen ? 'border-[#00B2FF]/40 bg-[#00B2FF]/10' : 'border-white/10 bg-[#1C1C1E]'}`}
            >
              <CalendarIcon />
            </button>
            <Popover open={isDatePickerOpen} onClose={closePicker}>
              <MonthCalendar
                selected={selected}
                count={(ym) => byMonth.get(key(ym))?.length || 0}
                onSelect={(ym) => { pick(ym); setIsDatePickerOpen(false); }}
              />
              {!isCurrent(selected) && (
                <div className="border-t border-white/5 p-2">
                  <button onClick={() => { pick(now); setIsDatePickerOpen(false); }}
                    className="w-full rounded-[10px] py-2 text-[13px] font-semibold text-[#00B2FF] transition-colors duration-150 hover:bg-[#2C2C2E]">
                    К текущему месяцу
                  </button>
                </div>
              )}
            </Popover>
          </div>
        </div>

        {/* --- ГОРИЗОНТАЛЬНЫЙ СКРОЛЛ МЕСЯЦЕВ: все 12, сегодняшний с точкой, пустые приглушены --- */}
        <div ref={stripRef} className="w-full overflow-x-auto scrollbar-hide px-6 pb-3 pt-1">
          <div className="flex min-w-min gap-2">
            {SHORT.map((label, i) => {
              const ym = { y: selected.y, m: i + 1 };
              const isActive = val(ym) === val(selected);
              const count = byMonth.get(key(ym))?.length || 0;
              return (
                <button
                  key={label}
                  data-active={isActive}
                  onClick={() => pick(ym)}
                  aria-current={isCurrent(ym) ? 'date' : undefined}
                  className={`
                    relative flex-shrink-0 rounded-[12px] px-3 py-1.5 text-[12px] lg:px-2.5 font-bold uppercase transition-all duration-300
                    ${isActive
                      ? 'scale-105 bg-white text-black shadow-[0_0_20px_rgba(255,255,255,0.15)]'
                      : count
                        ? 'border border-white/5 bg-[#1C1C1E] text-[#8E8E93] hover:bg-[#2C2C2E]'
                        : 'border border-white/5 bg-[#1C1C1E]/40 text-[#48484A] hover:bg-[#1C1C1E]'}
                  `}
                >
                  {label}
                  {isCurrent(ym) && (
                    <span className="absolute -bottom-[5px] left-1/2 h-1 w-1 -translate-x-1/2 rounded-full bg-[#00B2FF]" />
                  )}
                </button>
              );
            })}
          </div>
        </div>
      </header>

      {/* --- ФИЛЬТРЫ ТЕГОВ --- */}
      <div className="border-b border-white/5 bg-[#141414]/95 pb-4 pt-4 backdrop-blur-md">
        <div className="flex gap-2 overflow-x-auto px-6 scrollbar-hide">
          {FILTERS.map((f) => (
            <FilterPill key={f.label} label={f.label} count={tagCounts[f.label] || 0}
              isActive={selectedTag === f.label} colorClass={f.color} onClick={() => handleTagChange(f.label)} />
          ))}
        </div>
      </div>

      {/* --- СПИСОК ТУРНИРОВ --- */}
      <main className="mt-4 flex min-h-[300px] flex-col gap-3 px-4 lg:px-6">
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
