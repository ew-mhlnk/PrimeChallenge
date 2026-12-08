'use client';

import { CalendarDays } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { Field } from './Field';
import { previewDates } from './api';

/** Даты начала и конца. Строка "12–26 января" и месяц считаются сами. */
export default function DateRangeFields({
  start,
  end,
  onChange,
  fallback,
}: {
  start: string;
  end: string;
  onChange: (start: string, end: string) => void;
  fallback?: { dates: string | null; month: string | null };
}) {
  const p = previewDates(start, end);
  const shown = p || (fallback?.dates ? { dates: fallback.dates, month: fallback.month || '' } : null);
  return (
    <>
      <Field label="Начало">
        <Input type="date" value={start} onChange={(e) => onChange(e.target.value, end && end < e.target.value ? '' : end)} />
      </Field>
      <Field label="Конец">
        <Input type="date" value={end} min={start || undefined} onChange={(e) => onChange(start, e.target.value)} />
      </Field>
      <div className="flex items-center gap-2 rounded-md bg-muted/50 px-3 py-2 text-sm sm:col-span-2">
        <CalendarDays className="h-4 w-4 text-muted-foreground" />
        {shown ? (
          <span>
            Игроки увидят: <b>{shown.dates}</b>
            {shown.month && <span className="text-muted-foreground"> · месяц {shown.month}</span>}
          </span>
        ) : (
          <span className="text-muted-foreground">Выбери даты, строка «12–26 января» и месяц посчитаются сами</span>
        )}
      </div>
    </>
  );
}
