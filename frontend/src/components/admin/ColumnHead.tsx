'use client';

import { ArrowDown, ArrowUp, ArrowUpDown, Filter } from 'lucide-react';
import { Checkbox } from '@/components/ui/checkbox';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { cn } from '@/lib/utils';

export type Sort = { key: string; dir: 'asc' | 'desc' };

/** Заголовок колонки как в таблицах: клик сортирует (повторный клик — в обратную сторону),
 *  у колонок с фильтром справа воронка с галочками значений. */
export default function ColumnHead({
  label, sortKey, sort, onSort, filter,
}: {
  label: string;
  sortKey?: string;
  sort?: Sort;
  onSort?: (s: Sort) => void;
  filter?: { options: { value: string; label: string; count: number }[]; selected: string[]; onChange: (v: string[]) => void };
}) {
  const active = sortKey && sort?.key === sortKey;
  const Icon = !active ? ArrowUpDown : sort!.dir === 'asc' ? ArrowUp : ArrowDown;
  const filtered = !!filter && filter.selected.length > 0;
  return (
    <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
      {sortKey && onSort ? (
        <button
          className={cn('inline-flex items-center gap-1 hover:text-foreground', active && 'text-foreground')}
          onClick={() => onSort({ key: sortKey, dir: active && sort!.dir === 'asc' ? 'desc' : 'asc' })}
        >
          {label}
          <Icon className={cn('h-3.5 w-3.5', !active && 'opacity-40')} />
        </button>
      ) : (
        <span>{label}</span>
      )}
      {filter && (
        <Popover>
          <PopoverTrigger asChild>
            <button
              aria-label={`Фильтр: ${label}`}
              className={cn('rounded p-0.5 hover:bg-accent hover:text-foreground', filtered ? 'text-foreground' : 'opacity-40')}
            >
              <Filter className={cn('h-3.5 w-3.5', filtered && 'fill-current')} />
            </button>
          </PopoverTrigger>
          <PopoverContent align="start" className="w-56 p-2">
            <div className="grid gap-1">
              {filter.options.map((o) => {
                const on = filter.selected.includes(o.value);
                return (
                  <label key={o.value} className="flex cursor-pointer items-center gap-2 rounded px-2 py-1.5 text-sm hover:bg-accent">
                    <Checkbox
                      checked={on}
                      onCheckedChange={() => filter.onChange(on ? filter.selected.filter((x) => x !== o.value) : [...filter.selected, o.value])}
                    />
                    <span className="flex-1">{o.label}</span>
                    <span className="text-xs text-muted-foreground">{o.count}</span>
                  </label>
                );
              })}
              {filtered && (
                <button className="mt-1 rounded px-2 py-1 text-left text-xs text-muted-foreground hover:bg-accent" onClick={() => filter.onChange([])}>
                  Сбросить
                </button>
              )}
            </div>
          </PopoverContent>
        </Popover>
      )}
    </div>
  );
}
