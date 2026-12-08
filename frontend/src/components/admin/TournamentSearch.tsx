'use client';

import { useState } from 'react';
import { Check, ChevronsUpDown } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from '@/components/ui/command';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { cn } from '@/lib/utils';

type T = { name: string; year: number | null; count: number };

/** Турнир Daily с поиском по названию: ищет по всем годам, сверху турниры выбранного года. */
export default function TournamentSearch({ items, value, year, onChange }: {
  items: T[];
  value: string;
  year: string;
  onChange: (name: string, year: number | null) => void;
}) {
  const [open, setOpen] = useState(false);
  const sorted = [...items].sort((a, b) => Number(String(b.year) === year) - Number(String(a.year) === year) || (b.year || 0) - (a.year || 0));
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button variant="outline" role="combobox" className="w-72 justify-between font-normal">
          <span className={cn('truncate', !value && 'text-muted-foreground')}>{value || 'Турнир'}</span>
          <ChevronsUpDown className="opacity-50" />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-80 p-0" align="start">
        <Command>
          <CommandInput placeholder="Найти турнир…" />
          <CommandList>
            <CommandEmpty>Не нашлось</CommandEmpty>
            <CommandGroup>
              {sorted.map((t) => (
                <CommandItem
                  key={`${t.name}-${t.year}`}
                  value={`${t.name} ${t.year ?? ''}`}
                  onSelect={() => { onChange(t.name, t.year); setOpen(false); }}
                >
                  <Check className={cn(value === t.name && String(t.year) === year ? 'opacity-100' : 'opacity-0')} />
                  <span className="truncate">{t.name || 'Без названия'}</span>
                  <span className="ml-auto shrink-0 text-xs text-muted-foreground">{t.year ?? ''} · {t.count}</span>
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
