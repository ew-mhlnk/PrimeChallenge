'use client';

import { useEffect, useState } from 'react';
import { Check, ChevronsUpDown, RefreshCw } from 'lucide-react';
import toast from 'react-hot-toast';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from '@/components/ui/command';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { cn } from '@/lib/utils';
import { api, DrawFeedState, Tournament } from './api';
import { Field, formatDateTime } from './Field';
import { useCached } from './useCached';

type ApiTournament = { key: string; label: string };

/** Выбор турнира API-Tennis. Список один на все турниры и грузится, только когда его открыли. */
function TournamentPicker({ value, label, disabled, onPick }: {
  value: string | null; label: string | null; disabled: boolean; onPick: (t: ApiTournament) => void;
}) {
  const [open, setOpen] = useState(false);
  const { data, refreshing } = useCached<ApiTournament[]>(open ? '/draw-feed/tournaments' : null);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button variant="outline" role="combobox" aria-expanded={open} aria-label="Турнир в API-Tennis" disabled={disabled} className="w-full justify-between font-normal">
          <span className={cn('truncate', !value && 'text-muted-foreground')}>{value ? label || value : 'Выбрать турнир'}</span>
          <ChevronsUpDown className="opacity-50" />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-[--radix-popover-trigger-width] min-w-72">
        <Command>
          <CommandInput placeholder="ATP Brisbane, WTA Australian Open…" />
          <CommandList>
            <CommandEmpty>{data ? 'Такого турнира нет' : refreshing ? 'Загружаю список…' : 'Список не загрузился'}</CommandEmpty>
            <CommandGroup>
              {(data || []).map((x) => (
                <CommandItem key={x.key} value={`${x.label} ${x.key}`} onSelect={() => { setOpen(false); onPick(x); }}>
                  <Check className={value === x.key ? 'opacity-100' : 'opacity-0'} />
                  <span className="truncate">{x.label}</span>
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}

/** Сетка из API-Tennis: какой турнир читать, когда загружали, что не сошлось. */
export default function DrawFeedCard({ t, onLoaded }: { t: Tournament; onLoaded: () => void }) {
  const { data, setData, reload } = useCached<DrawFeedState>(`/tournaments/${t.id}/draw-feed`);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    reload();
  }, [t.start_date, t.end_date, reload]);
  if (!data) return null;

  const run = async (method: 'PUT' | 'POST', body?: Record<string, unknown>) => {
    setBusy(true);
    try {
      const s = await api<DrawFeedState>(`/tournaments/${t.id}/draw-feed`, { method, body });
      setData(s);
      if (!s.tournament_key) toast.success('Загрузка отключена, сетка осталась как есть');
      else if (s.error) toast.error(s.error);
      else toast.success('Сетка загружена');
      onLoaded();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const linked = !!data.tournament_key;
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Сетка из API-Tennis</CardTitle>
        <CardDescription>
          Выбери турнир, и сетка заполнится сама: игроки, посев, bye. Потом сервер обновляет её с 4 дней до старта и до конца турнира: сетку раз в 30–60 минут, результаты каждую минуту из матчей Дейли.
        </CardDescription>
      </CardHeader>
      <CardContent className="grid gap-3 text-sm">
        <div className="flex flex-wrap items-end gap-3">
          <div className="w-full sm:w-80">
            <Field label="Турнир в API-Tennis" hint={t.start_date ? undefined : 'Сначала укажи и сохрани даты турнира'}>
              <TournamentPicker value={data.tournament_key} label={data.label} disabled={busy || !t.start_date}
                onPick={(x) => run('PUT', { tournament_key: x.key, label: x.label })} />
            </Field>
          </div>
          {linked && (
            <>
              <Button variant="outline" onClick={() => run('POST')} disabled={busy}>
                <RefreshCw className={busy ? 'animate-spin' : ''} /> Обновить сейчас
              </Button>
              <Button variant="ghost" onClick={() => run('PUT', { tournament_key: null })} disabled={busy}>Отключить</Button>
            </>
          )}
        </div>
        {linked && (
          <p className="text-muted-foreground">
            {data.loaded_at ? `Сетка прочитана ${formatDateTime(data.loaded_at)}` : 'Сетка ещё не загружалась'}
            {data.locked > 0 && ` · матчей с ручной правкой: ${data.locked}, загрузка их не меняет`}
          </p>
        )}
        {linked && data.error && (
          <p className="text-warning">{data.error}{data.checked_at && <span className="text-muted-foreground"> · проверено {formatDateTime(data.checked_at)}</span>}</p>
        )}
        {linked && data.issues.length > 0 && (
          <div className="rounded-lg border border-warning/40 bg-warning/10 p-3">
            <p className="mb-2 text-warning">Не сошлось с API, проверь на вкладке «Сетка»:</p>
            <ul className="grid max-h-72 gap-1 overflow-y-auto">
              {data.issues.map((x) => <li key={x} className="break-words">{x}</li>)}
            </ul>
          </div>
        )}
        {data.replaced.length > 0 && (
          <div>
            <p className="mb-1 text-muted-foreground">Автоматические замены</p>
            <ul className="grid gap-1">
              {data.replaced.map((r) => (
                <li key={`${r.at}-${r.old}`} className="break-words">
                  {r.old} → {r.new} <span className="tabular-nums text-muted-foreground">· {formatDateTime(r.at)} · прогнозов перенесено: {r.picks}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
