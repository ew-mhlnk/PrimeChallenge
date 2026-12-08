import { cn } from '@/lib/utils';

/** Цвета тегов как в мини-аппе: ATP синий, WTA фиолетовый, ТБШ золотой градиент. */
const STYLES: Record<string, string> = {
  ATP: 'bg-[#002BFF] text-white',
  WTA: 'bg-[#7B00FF] text-white',
  ТБШ: 'bg-gradient-to-r from-[#FDF765] to-[#DAB07F] text-black/80',
};

export function normalizeTag(tag: string | null | undefined): string | null {
  if (!tag) return null;
  const t = tag.trim().toUpperCase();
  if (t.includes('ТБШ') || t.includes('SLAM')) return 'ТБШ';
  if (t.includes('WTA')) return 'WTA';
  if (t.includes('ATP')) return 'ATP';
  return tag.trim();
}

export default function TagBadge({ tag, className }: { tag: string | null | undefined; className?: string }) {
  const t = normalizeTag(tag);
  if (!t) return <span className="text-muted-foreground">—</span>;
  return (
    <span
      className={cn(
        'inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold',
        STYLES[t] || 'bg-secondary text-secondary-foreground',
        className,
      )}
    >
      {t}
    </span>
  );
}

/** Выбор тега кнопками в цвет тега. */
export function TagPicker({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const current = normalizeTag(value);
  return (
    <div className="flex gap-2">
      {Object.keys(STYLES).map((t) => (
        <button
          key={t}
          type="button"
          onClick={() => onChange(current === t ? '' : t)}
          className={cn(
            'h-9 flex-1 rounded-md text-sm font-semibold transition-opacity',
            STYLES[t],
            current === t ? 'opacity-100 ring-2 ring-ring ring-offset-2 ring-offset-background' : 'opacity-35 hover:opacity-70',
          )}
        >
          {t}
        </button>
      ))}
    </div>
  );
}
