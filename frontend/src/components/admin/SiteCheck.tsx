'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { ExternalLink, RefreshCw } from 'lucide-react';
import toast from 'react-hot-toast';
import { api, SiteCheckState, Tournament } from '@/components/admin/api';
import { formatDateTime } from '@/components/admin/Field';
import { useCached } from '@/components/admin/useCached';
import { Button } from '@/components/ui/button';

export function SiteLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Button asChild variant="outline" size="sm">
      <a href={href} target="_blank" rel="noreferrer"><ExternalLink /> {children}</a>
    </Button>
  );
}

/** Состояние сохранённых ссылок турнира: когда проверяли, что не так, чем сетка отличается от сайта. */
export default function SiteCheck({ t }: { t: Tournament }) {
  const { data, setData, reload } = useCached<SiteCheckState>(`/tournaments/${t.id}/site-check`);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    reload();
  }, [t.schedule_url, t.draw_url, reload]);

  if (!data || (!data.schedule_url && !data.draw_url)) return null;

  const check = async () => {
    setBusy(true);
    try {
      setData(await api<SiteCheckState>(`/tournaments/${t.id}/site-check`, { method: 'POST' }));
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const state = (auto: boolean, at: string | null, error: string | null) =>
    !auto ? 'только ссылка, сервер её не читает' : error || (at ? `проверено ${formatDateTime(at)}` : 'ещё не проверялось');

  return (
    <div className="grid gap-3 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        {data.schedule_url && <SiteLink href={data.schedule_url}>Открыть расписание</SiteLink>}
        {data.draw_url && <SiteLink href={data.draw_url}>Открыть сетку</SiteLink>}
        {(data.schedule_auto || data.draw_auto) && (
          <Button variant="outline" size="sm" onClick={check} disabled={busy}>
            <RefreshCw className={busy ? 'animate-spin' : ''} /> Проверить сейчас
          </Button>
        )}
      </div>
      {data.schedule_url && (
        <p className="text-muted-foreground">
          Расписание: {state(data.schedule_auto, data.schedule_checked_at, data.schedule_error)}
          {data.schedule_auto && <> · <Link href="/admin/schedule" className="underline underline-offset-2 hover:text-foreground">открыть вкладку</Link></>}
        </p>
      )}
      {data.draw_url && (
        <p className="text-muted-foreground">
          Сетка: {state(data.draw_auto, data.draw_checked_at, data.draw_error)}
          {data.draw_auto && !data.draw_error && data.draw_diff?.length === 0 && ' · совпадает с сайтом'}
        </p>
      )}
      {!!data.draw_diff?.length && (
        <div className="rounded-lg border border-warning/40 bg-warning/10 p-3">
          <p className="mb-2 text-warning">Отличается от сайта: {data.draw_diff.length}. Сама сетка не меняется, поправить можно на вкладке «Сетка».</p>
          <ul className="grid max-h-72 gap-1 overflow-y-auto">
            {data.draw_diff.map((d) => (
              <li key={`${d.round}-${d.position}-${d.side}`} className="flex flex-wrap gap-x-3">
                <span className="w-24 shrink-0 tabular-nums text-muted-foreground">{d.round}, матч {d.position}</span>
                <span>на сайте {d.site}, у нас {d.ours || 'пусто'}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
