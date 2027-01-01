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
import { DrawPostRow } from './DrawPosts';
import { Field, formatDateTime } from './Field';
import { SiteLink } from './SiteCheck';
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

/** Откуда берётся сетка, когда её читали, что не сошлось. PDF тура находится сам, API-Tennis запасной. */
export default function DrawFeedCard({ t, onLoaded }: { t: Tournament; onLoaded: () => void }) {
  const { data, setData, reload } = useCached<DrawFeedState>(`/tournaments/${t.id}/draw-feed`);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    reload();
  }, [t.start_date, t.end_date, t.draw_url, t.schedule_url, t.name, t.tag, reload]);
  if (!data) return null;

  const run = async (method: 'PUT' | 'POST', body?: Record<string, unknown>, path = '') => {
    setBusy(true);
    try {
      const s = await api<DrawFeedState>(`/tournaments/${t.id}/draw-feed${path}`, { method, body });
      setData(s);
      const error = s.source === 'pdf' ? s.file?.error : s.error || s.file?.error;
      if (path) toast.success(s.off ? 'Автообновление выключено, сетка осталась как есть' : 'Автообновление включено');
      else if (body && !s.tournament_key) toast.success('Турнир API-Tennis убран, сетка осталась как есть');
      else if (error) toast.error(error);
      else if (!s.source) toast('Сетка ещё не вышла');
      else toast.success('Сетка загружена');
      if (!path) onLoaded();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const { file } = data;
  const linked = !!data.tournament_key;
  const fallback = linked && data.source !== 'pdf';
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Загрузка сетки</CardTitle>
        <CardDescription>
          Сервер сам берёт сетку из официального PDF тура: игроки, посев, bye, счёт. Проверяет файл раз в 5 минут с 4 дней до старта и до конца турнира, скачивает только новую версию. Матчи с ручной правкой и прогнозы не меняет.
        </CardDescription>
      </CardHeader>
      <CardContent className="grid gap-4 text-sm">
        <div className="grid gap-1">
          {file ? (
            <p className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <span>{data.loaded_at ? `Сетка загружена ${formatDateTime(data.loaded_at)} из ${data.source === 'pdf' ? 'PDF' : 'API-Tennis'}`
                : file.waiting ? 'PDF с сеткой ещё не вышел' : 'Сетка ещё не загружалась'}</span>
              <SiteLink href={file.url}>Открыть PDF</SiteLink>
            </p>
          ) : (
            <p>
              {data.loaded_at ? `Сетка загружена ${formatDateTime(data.loaded_at)} из API-Tennis. ` : ''}
              {t.start_date ? 'PDF этого турнира не нашёлся: вставь ссылку на сетку выше или выбери турнир из API-Tennis.' : 'Сначала укажи и сохрани даты турнира.'}
            </p>
          )}
          <p className="text-muted-foreground">
            {data.off ? 'Автообновление выключено' : file?.checked_at ? `Проверено ${formatDateTime(file.checked_at)}` : 'Автообновление включено'}
            {data.locked > 0 && ` · матчей с ручной правкой: ${data.locked}`}
          </p>
          {file?.error && <p className="text-warning">{file.error}</p>}
          {fallback && data.error && <p className="text-warning">API-Tennis: {data.error}</p>}
        </div>
        <div className="flex flex-wrap gap-3">
          <Button variant="outline" onClick={() => run('POST')} disabled={busy || (!file && !linked)}>
            <RefreshCw className={busy ? 'animate-spin' : ''} /> Обновить сейчас
          </Button>
          <Button variant="ghost" onClick={() => run('PUT', { on: data.off }, '/auto')} disabled={busy}>
            {data.off ? 'Включить автообновление' : 'Выключить автообновление'}
          </Button>
        </div>
        <DrawPostRow tid={t.id} />
        {data.issues.length > 0 && (
          <div className="rounded-lg border border-warning/40 bg-warning/10 p-3">
            <p className="mb-2 text-warning">Не сошлось с {data.source === 'pdf' ? 'PDF' : 'API'}, проверь на вкладке «Сетка»:</p>
            <ul className="grid max-h-72 gap-1 overflow-y-auto">
              {data.issues.map((x) => <li key={x} className="break-words">{x}</li>)}
            </ul>
          </div>
        )}
        {data.source !== 'pdf' && (
          <div className="flex flex-wrap items-end gap-3">
            <div className="w-full sm:w-80">
              <Field label="Запасной источник: API-Tennis" hint={t.start_date ? 'Работает, пока нет сетки из PDF. Нужен для Шлемов' : 'Сначала укажи и сохрани даты турнира'}>
                <TournamentPicker value={data.tournament_key} label={data.label} disabled={busy || !t.start_date}
                  onPick={(x) => run('PUT', { tournament_key: x.key, label: x.label })} />
              </Field>
            </div>
            {linked && <Button variant="ghost" onClick={() => run('PUT', { tournament_key: null })} disabled={busy}>Убрать</Button>}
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
