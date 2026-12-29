'use client';

import { useEffect, useState } from 'react';
import { Check, ChevronsUpDown, Plus, X } from 'lucide-react';
import toast from 'react-hot-toast';
import { Button } from '@/components/ui/button';
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from '@/components/ui/command';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { cn } from '@/lib/utils';
import { api, Player, playerName } from './api';

/** Выбор игрока: поиск по EN/RU на сервере, можно сразу создать нового. */
export default function PlayerCombobox({
  value,
  onChange,
  placeholder = 'Выбрать игрока',
  excludeId,
  teams = false,
}: {
  value: Player | null;
  onChange: (p: Player | null) => void;
  placeholder?: string;
  excludeId?: number;
  teams?: boolean; // United Cup: вместо игроков страны
}) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const [items, setItems] = useState<Player[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!open) return;
    setLoading(true);
    const t = setTimeout(() => {
      api<{ items: Player[] }>(`/players?limit=${teams ? '50&tour=TEAM' : 20}&q=${encodeURIComponent(q)}`)
        .then((r) => setItems(r.items.filter((p) => p.id !== excludeId)))
        .catch(() => setItems([]))
        .finally(() => setLoading(false));
    }, 200);
    return () => clearTimeout(t);
  }, [q, open, excludeId, teams]);

  const create = async () => {
    try {
      const p = await api<Player>('/players', { method: 'POST', body: { name_en: q.trim() } });
      toast.success(`Игрок «${p.name_en}» добавлен`);
      onChange(p);
      setOpen(false);
      setQ('');
    } catch (e) {
      toast.error((e as Error).message);
    }
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button variant="outline" role="combobox" className="w-full justify-between font-normal">
          <span className={cn('truncate', !value && 'text-muted-foreground')}>{value ? playerName(value) : placeholder}</span>
          <ChevronsUpDown className="opacity-50" />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-[--radix-popover-trigger-width] min-w-72">
        <Command shouldFilter={false}>
          <CommandInput placeholder={teams ? 'Страна…' : 'Имя на английском или русском…'} value={q} onValueChange={setQ} />
          <CommandList>
            {!loading && <CommandEmpty>Никого не нашлось</CommandEmpty>}
            <CommandGroup>
              {value && (
                <CommandItem value="__clear" onSelect={() => { onChange(null); setOpen(false); }} className="text-red-400">
                  <X /> Очистить слот
                </CommandItem>
              )}
              {items.map((p) => (
                <CommandItem key={p.id} value={String(p.id)} onSelect={() => { onChange(p); setOpen(false); }}>
                  <Check className={cn(value?.id === p.id ? 'opacity-100' : 'opacity-0')} />
                  <span className="truncate">{p.name_ru || p.name_en}</span>
                  {p.name_ru && <span className="text-muted-foreground truncate">{p.name_en}</span>}
                  {p.country && <span className="ml-auto text-xs text-muted-foreground">{p.country}</span>}
                </CommandItem>
              ))}
              {q.trim() && !teams && (
                <CommandItem value="__create" onSelect={create} className="text-success">
                  <Plus /> Добавить «{q.trim()}»
                </CommandItem>
              )}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
