'use client';

import { useState } from 'react';

export type Week = { week: string; active: number; new: number };

const BAR = '#338ced'; // синий из проверенной палитры для тёмного фона
const H = 160;

function label(iso: string) {
  const d = new Date(`${iso}T00:00:00`);
  return d.toLocaleDateString('ru-RU', { day: 'numeric', month: 'short' }).replace('.', '');
}

// Активные игроки по неделям: столбики, подсказка при наведении, таблица под спойлером.
export default function WeeklyChart({ weeks }: { weeks: Week[] }) {
  const [hover, setHover] = useState<number | null>(null);
  const max = Math.max(1, ...weeks.map((w) => w.active));
  const ticks = [0, Math.round(max / 2), max];
  const h = hover !== null ? weeks[hover] : null;

  return (
    <div className="grid gap-3">
      <div className="relative flex gap-2">
        <div className="relative w-8 shrink-0 text-right text-[11px] text-muted-foreground" style={{ height: H }}>
          {ticks.map((t) => (
            <span key={t} className="absolute right-0 -translate-y-1/2" style={{ top: H - (t / max) * H }}>{t}</span>
          ))}
        </div>
        <div className="relative flex-1" style={{ height: H }} onMouseLeave={() => setHover(null)}>
          {ticks.map((t) => (
            <div key={t} className="absolute inset-x-0 border-t border-border/60" style={{ top: H - (t / max) * H }} />
          ))}
          <div className="absolute inset-0 flex items-end gap-[2px]">
            {weeks.map((w, i) => (
              <div key={w.week} className="flex h-full flex-1 items-end" onMouseEnter={() => setHover(i)}>
                <div
                  className="w-full rounded-t-[4px] transition-opacity"
                  style={{ height: `${(w.active / max) * 100}%`, minHeight: w.active ? 2 : 0, background: BAR,
                           opacity: hover === null || hover === i ? 1 : 0.45 }}
                />
              </div>
            ))}
          </div>
          {h && hover !== null && (
            <div
              className={`pointer-events-none absolute top-0 z-10 whitespace-nowrap rounded-md border bg-popover px-2.5 py-1.5 text-xs shadow-md ${hover > weeks.length * 0.7 ? '-translate-x-full -ml-2' : 'ml-2'}`}
              style={{ left: `${((hover + 0.5) / weeks.length) * 100}%` }}
            >
              <div className="text-muted-foreground">неделя с {label(h.week)}</div>
              <div><b>{h.active}</b> играли</div>
              <div><b>{h.new}</b> впервые</div>
            </div>
          )}
        </div>
      </div>
      <div className="ml-10 flex justify-between text-[11px] text-muted-foreground">
        {weeks.map((w, i) => i % 4 === 0 && (
          <span key={w.week} className={i % 8 === 0 ? '' : 'hidden sm:inline'}>{label(w.week)}</span>
        ))}
      </div>
      <details className="text-sm">
        <summary className="cursor-pointer text-muted-foreground">Таблицей</summary>
        <table className="mt-2 w-full text-xs">
          <thead><tr className="text-muted-foreground"><th className="text-left font-normal">Неделя с</th><th className="text-right font-normal">Играли</th><th className="text-right font-normal">Впервые</th></tr></thead>
          <tbody>
            {[...weeks].reverse().map((w) => (
              <tr key={w.week} className="border-t border-border/50"><td className="py-1">{label(w.week)}</td><td className="text-right">{w.active}</td><td className="text-right">{w.new}</td></tr>
            ))}
          </tbody>
        </table>
      </details>
    </div>
  );
}
