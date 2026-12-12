'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { waitAuth } from '@/lib/auth';
import { useHapticFeedback } from '@/hooks/useHapticFeedback';

// Личный кабинет: где игрок сильнее (покрытие × категория), трофеи и достижения.

type Bucket = { tournaments: number; points: number; correct: number; decided: number; accuracy: number | null };
type SurfaceRow = Bucket & { surface: string; avg_points: number | null };
type Cell = Bucket & { surface: string; category: string };
type Trophy = { kind: 'tournament' | 'season' | 'room' | 'daily'; place: number; title: string; subtitle: string; year: number | null; href: string; count?: number };
type Achievement = { key: string; title: string; text: string; value: number; goal: number; earned: boolean; unit: string };
export type Cabinet = {
  user: { id: number; name: string; since: string | null };
  summary: {
    tournaments: number; points: number; correct: number; decided: number; accuracy: number | null;
    best_rank: { rank: number; participants: number; name: string; tournament_id: number } | null;
    podiums: number; daily_points: number; daily_accuracy: number | null; rooms: number;
  };
  matrix: { surfaces: string[]; categories: string[]; cells: Cell[]; by_surface: SurfaceRow[]; best_surface: string | null; unknown: number };
  trophies: Trophy[];
  achievements: Achievement[];
  history: { tournament_id: number; name: string; tag: string | null; rank: number | null; participants: number;
             points: number; accuracy: number | null }[];
};

export function useCabinet() {
  const [data, setData] = useState<Cabinet | null>(null);
  useEffect(() => {
    (async () => {
      const auth = await waitAuth();
      if (!auth) return;
      const r = await fetch('/api/users/profile/cabinet', { headers: { Authorization: auth }, cache: 'no-store' });
      if (r.ok) setData(await r.json());
    })().catch(() => {});
  }, []);
  return data;
}

const SURFACE_STYLE: Record<string, { color: string; bg: string; label: string }> = {
  'Хард': { color: '#00B2FF', bg: 'linear-gradient(135deg, #003355 0%, #0b1a26 100%)', label: 'на харде' },
  'Грунт': { color: '#FF8A4C', bg: 'linear-gradient(135deg, #5a2410 0%, #1f0f08 100%)', label: 'на грунте' },
  'Трава': { color: '#30D158', bg: 'linear-gradient(135deg, #0f4020 0%, #0a1a10 100%)', label: 'на траве' },
};
const CAT_LABEL: Record<string, string> = { 'ТБШ': 'ТБШ', '1000': '1000', '500': '500', '250': '250', 'Итоговые': 'Итог.' };
const PLACE = ['', '#FFD60A', '#C7C7CC', '#D08C4A'];

const pct = (v: number | null) => (v === null ? '—' : `${Math.round(v)}%`);

/** Где игрок сильнее: три покрытия и матрица «покрытие × категория» */
export function SurfaceMatrix({ m }: { m: Cabinet['matrix'] }) {
  const cell = (s: string, c: string) => m.cells.find((x) => x.surface === s && x.category === c);
  const best = m.by_surface.find((b) => b.surface === m.best_surface);
  return (
    <section className="col-span-2 rounded-[24px] border border-white/5 p-5 lg:col-span-4" style={{ background: 'linear-gradient(180deg, #1C1C1E 0%, #121212 100%)' }}>
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 className="text-[11px] font-bold uppercase tracking-widest text-[#8E8E93]">Где ты сильнее</h3>
          <p className="mt-1 text-[20px] font-black leading-tight">
            {best ? <>Лучше всего <span style={{ color: SURFACE_STYLE[best.surface].color }}>{SURFACE_STYLE[best.surface].label}</span></> : 'Сыграй пару турниров'}
          </p>
        </div>
      </div>

      <div className="mt-4 grid grid-cols-3 gap-2">
        {m.by_surface.map((b) => {
          const st = SURFACE_STYLE[b.surface];
          const isBest = b.surface === m.best_surface;
          return (
            <div key={b.surface} className={`relative overflow-hidden rounded-[18px] border p-3 ${isBest ? 'border-white/20' : 'border-white/5'}`} style={{ background: st.bg }}>
              <span className="block text-[11px] font-bold uppercase tracking-wide" style={{ color: st.color }}>{b.surface}</span>
              <span className="mt-2 block text-[24px] font-black leading-none tabular-nums">{b.tournaments ? pct(b.accuracy) : '—'}</span>
              <span className="mt-1 block text-[10px] leading-tight text-white/55">
                {b.tournaments ? `${b.tournaments} турн. · ${b.avg_points} очк. в ср.` : 'ещё не играл'}
              </span>
            </div>
          );
        })}
      </div>

      {/* Матрица: точность по покрытию и категории турнира */}
      <div className="mt-4 overflow-x-auto">
        <table className="w-full min-w-[300px] border-separate border-spacing-1 text-center text-[12px]">
          <thead>
            <tr>
              <th className="w-[64px]" />
              {m.categories.map((c) => <th key={c} className="pb-1 text-[10px] font-semibold uppercase tracking-wide text-[#5F6067]">{CAT_LABEL[c]}</th>)}
            </tr>
          </thead>
          <tbody>
            {m.surfaces.map((s) => (
              <tr key={s}>
                <th className="pr-1 text-left text-[11px] font-semibold" style={{ color: SURFACE_STYLE[s].color }}>{s}</th>
                {m.categories.map((c) => {
                  const x = cell(s, c);
                  const a = x?.accuracy;
                  const alpha = a === null || a === undefined ? 0 : 0.12 + (a / 100) * 0.6;
                  return (
                    <td key={c} title={x ? `${x.tournaments} турн., ${x.points} очков${a !== null ? `, угадано ${x.correct} из ${x.decided}` : ''}` : 'не играл'}
                      className="h-11 rounded-[10px] font-bold tabular-nums"
                      style={{ background: x ? `rgba(0,178,255,${alpha || 0.08})` : 'rgba(255,255,255,0.03)', color: x ? '#fff' : '#3A3A3C' }}>
                      {x ? (a !== null && a !== undefined ? pct(a) : x.points) : '—'}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-2 text-[10px] leading-snug text-[#5F6067]">
        В ячейке процент угаданных матчей, а где матчи ещё не сыграны — очки. Чем ярче, тем точнее.
        {m.unknown > 0 && ` Ещё ${m.unknown} турн. без покрытия в матрицу не попали.`}
      </p>
    </section>
  );
}

const TrophyIcon = ({ color }: { color: string }) => (
  <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0V4z" /><path d="M17 5h3v2a3 3 0 0 1-3 3M7 5H4v2a3 3 0 0 0 3 3" />
  </svg>
);
const KIND_LABEL: Record<Trophy['kind'], string> = { tournament: 'Турнир', season: 'Сезон', room: 'Комната', daily: 'Daily' };

/** Полка трофеев: лентой на телефоне, сеткой на компьютере */
export function TrophyShelf({ trophies }: { trophies: Trophy[] }) {
  const { impact } = useHapticFeedback();
  return (
    <section className="col-span-2 rounded-[24px] border border-white/5 p-5 lg:col-span-4" style={{ background: 'linear-gradient(135deg, #2a2108 0%, #141414 70%)' }}>
      <div className="flex items-end justify-between">
        <div>
          <h3 className="text-[11px] font-bold uppercase tracking-widest text-[#FFD60A]/80">Трофеи</h3>
          <p className="mt-1 text-[20px] font-black leading-tight">{trophies.length ? `${trophies.length} в коллекции` : 'Полка пока пустая'}</p>
        </div>
      </div>
      {trophies.length === 0 ? (
        <p className="mt-3 text-[13px] leading-snug text-[#8E8E93]">
          Займи место в тройке турнира, обыграй друзей в комнате или стань лучшим за день в Daily, и трофей появится здесь.
        </p>
      ) : (
        <div className="-mx-5 mt-4 flex snap-x gap-2.5 overflow-x-auto px-5 pb-1 scrollbar-hide lg:mx-0 lg:grid lg:grid-cols-4 lg:overflow-visible lg:px-0">
          {trophies.map((t, i) => (
            <Link key={i} href={t.href} onClick={() => impact('light')}
              className="login-press flex w-[150px] shrink-0 snap-start flex-col rounded-[18px] border border-white/[0.07] bg-black/30 p-3.5 lg:w-auto">
              <div className="flex items-start justify-between">
                <TrophyIcon color={PLACE[t.place] || PLACE[1]} />
                {t.count && t.count > 1 ? <span className="rounded-full bg-white/10 px-2 py-0.5 text-[11px] font-bold">×{t.count}</span>
                  : <span className="text-[10px] font-semibold uppercase tracking-wide text-[#8E8E93]">{KIND_LABEL[t.kind]}</span>}
              </div>
              <span className="mt-3 line-clamp-2 text-[14px] font-bold leading-tight">{t.title}</span>
              <span className="mt-1 text-[11px] leading-tight text-[#8E8E93]">{t.subtitle}{t.year && t.kind !== 'season' ? ` · ${t.year}` : ''}</span>
            </Link>
          ))}
        </div>
      )}
    </section>
  );
}

/** Достижения: то, что копится, с прогрессом */
export function Achievements({ items }: { items: Achievement[] }) {
  const earned = items.filter((a) => a.earned).length;
  return (
    <section className="col-span-2 rounded-[24px] border border-white/5 p-5 lg:col-span-4" style={{ background: 'linear-gradient(180deg, #1C1C1E 0%, #121212 100%)' }}>
      <h3 className="text-[11px] font-bold uppercase tracking-widest text-[#8E8E93]">Достижения</h3>
      <p className="mt-1 text-[20px] font-black leading-tight">{earned} из {items.length}</p>
      <div className="mt-4 grid grid-cols-2 gap-2 lg:grid-cols-4">
        {items.map((a) => (
          <div key={a.key} className={`rounded-[16px] border p-3 ${a.earned ? 'border-[#00B2FF]/30 bg-[#00B2FF]/[0.07]' : 'border-white/5 bg-white/[0.02]'}`}>
            <div className="flex items-center justify-between gap-2">
              <span className={`text-[13px] font-bold leading-tight ${a.earned ? 'text-white' : 'text-white/70'}`}>{a.title}</span>
              {a.earned && <span className="text-[13px] text-[#00B2FF]" aria-label="получено">✓</span>}
            </div>
            <p className="mt-1 text-[10px] leading-snug text-[#8E8E93]">{a.text}</p>
            {!a.earned && (
              <div className="mt-2">
                <div className="h-1 overflow-hidden rounded-full bg-white/[0.06]">
                  <div className="h-full rounded-full bg-[#00B2FF]" style={{ width: `${(a.value / a.goal) * 100}%` }} />
                </div>
                <span className="mt-1 block text-[10px] tabular-nums text-[#5F6067]">{a.value}{a.unit} из {a.goal}{a.unit}</span>
              </div>
            )}
          </div>
        ))}
      </div>
    </section>
  );
}

/** Сводка: главное в цифрах */
export function SummaryTiles({ s }: { s: Cabinet['summary'] }) {
  const tiles = [
    { label: 'Турниров', value: s.tournaments },
    { label: 'Лучшее место', value: s.best_rank ? `#${s.best_rank.rank}` : '—', hint: s.best_rank?.name },
    { label: 'Призовых мест', value: s.podiums, color: 'text-[#FFD60A]' },
    { label: 'Daily очков', value: s.daily_points, color: 'text-[#FF6B4A]', hint: s.daily_accuracy !== null ? `точность ${pct(s.daily_accuracy)}` : undefined },
  ];
  return (
    <>
      {tiles.map((t) => (
        <div key={t.label} className="rounded-[20px] border border-white/5 bg-[#1C1C1E] p-4">
          <span className="block text-[10px] font-semibold uppercase text-white/50">{t.label}</span>
          <span className={`mt-1 block text-[22px] font-black tabular-nums ${t.color || 'text-white'}`}>{t.value}</span>
          {t.hint && <span className="block truncate text-[10px] text-[#5F6067]">{t.hint}</span>}
        </div>
      ))}
    </>
  );
}
