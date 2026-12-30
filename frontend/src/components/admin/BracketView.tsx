'use client';

import { cn } from '@/lib/utils';
import { Draw, DrawMatch, LegacyDraw, Player, Tournament } from './api';

const SLOT = 76; // высота слота первого показанного круга, px

function shortName(p: Player | null): string {
  if (!p) return '';
  return p.name_ru || p.name_en;
}

/** "6-4 3-6 7-6(5)" -> [[6,4],[3,6],[7,6]]; если не разобрали — null */
function parseScore(score: string | null): [string, string][] | null {
  if (!score) return null;
  const sets = score.trim().split(/[\s,]+/).filter(Boolean);
  const out: [string, string][] = [];
  for (const s of sets) {
    const m = s.match(/^(\d+)[-:](\d+)(\(\d+\))?$/);
    if (!m) return null;
    out.push([m[1], m[2]]);
  }
  return out;
}

/** Архивная сетка (имена строками) в формате обычной сетки, чтобы показать её тем же видом. */
export function legacyToDraw(ld: LegacyDraw, t: Tournament): Draw {
  const ids = new Map<string, number>();
  const player = (name: string | null): Player | null => {
    const n = (name || '').trim();
    if (!n || n.toLowerCase() === 'bye') return null;
    if (!ids.has(n)) ids.set(n, ids.size + 1);
    return { id: ids.get(n)!, external_key: null, name_en: n, name_ru: null, country: null, photo_url: null };
  };
  let mid = 0;
  const rounds = ld.rounds.map((r, ri) => ({
    round_no: ri + 1,
    label: r.label,
    matches: r.matches.map((m) => {
      const p1 = player(m.player1);
      const p2 = player(m.player2);
      const w = player(m.winner);
      return {
        id: ++mid, position: m.position, player1: p1, seed1: null, player2: p2, seed2: null,
        winner_id: w ? w.id : null, score: m.score || null,
        status: (w ? 'finished' : 'scheduled') as DrawMatch['status'],
        scheduled_at: null, locked: false, source: 'sheet',
      };
    }),
  }));
  return { tournament: t, rounds, champion: player(ld.champion), issues: [] };
}

function MatchBox({ m, warn, onClick }: { m: DrawMatch; warn: boolean; onClick?: () => void }) {
  const sets = parseScore(m.score);
  const row = (side: 0 | 1) => {
    const p = side === 0 ? m.player1 : m.player2;
    const seed = side === 0 ? m.seed1 : m.seed2;
    const won = !!p && m.winner_id === p.id;
    const lost = !!p && !!m.winner_id && m.winner_id !== p.id;
    return (
      <div className={cn('flex h-7 items-center gap-1.5 px-2 text-[13px]', won && 'font-semibold', lost && 'text-muted-foreground')}>
        <span className="w-6 shrink-0 text-[11px] text-muted-foreground">{seed}</span>
        <span className={cn('flex-1 truncate', !p && 'italic text-muted-foreground/60')}>{p ? shortName(p) : m.status === 'bye' && (side === 1 || m.player2) ? 'bye' : '—'}</span>
        {sets && (
          <span className="flex gap-1.5 tabular-nums">
            {sets.map((s, i) => (
              <span key={i} className={cn('w-3 text-center text-xs', Number(s[side]) > Number(s[1 - side]) ? 'text-foreground' : 'text-muted-foreground')}>
                {s[side]}
              </span>
            ))}
          </span>
        )}
        {won && (m.status === 'retired' || m.status === 'walkover') ? (
          <span className="shrink-0 text-[10px] uppercase text-warning">{m.status === 'retired' ? 'ret' : 'w/o'}</span>
        ) : (
          won && <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-success" />
        )}
      </div>
    );
  };
  return (
    <button
      onClick={onClick}
      disabled={!onClick}
      className={cn(
        'relative w-full overflow-hidden rounded-md border bg-card text-left shadow-sm transition-colors',
        onClick ? 'hover:border-foreground/40' : 'cursor-default',
        warn && 'border-warning/70',
      )}
    >
      {row(0)}
      <div className="h-px bg-border" />
      {row(1)}
    </button>
  );
}

export default function BracketView({
  draw,
  fromRound,
  warnIds,
  onSelect,
}: {
  draw: Draw;
  fromRound: number;
  warnIds: Set<number>;
  onSelect?: (m: DrawMatch) => void;
}) {
  const rounds = draw.rounds.filter((r) => r.round_no >= fromRound);
  return (
    <div className="overflow-x-auto pb-4">
      <div className="flex min-w-max">
        {rounds.map((r, ci) => {
          const slot = SLOT * 2 ** ci;
          const isFirst = ci === 0;
          const isLast = ci === rounds.length - 1;
          return (
            <div key={r.round_no} className="w-64 shrink-0">
              <div className="sticky top-0 mb-2 px-3 text-xs font-medium uppercase tracking-wide text-muted-foreground">{r.label}</div>
              {r.matches.map((m, i) => (
                <div key={m.id} className="relative flex items-center px-3" style={{ height: slot }}>
                  {!isFirst && <span className="absolute left-0 top-1/2 w-3 border-t" />}
                  {!isLast && (
                    <>
                      <span className="absolute right-0 top-1/2 w-3 border-t" />
                      <span className={cn('absolute right-0 border-r', i % 2 === 0 ? 'top-1/2 bottom-0' : 'top-0 bottom-1/2')} />
                    </>
                  )}
                  <MatchBox m={m} warn={warnIds.has(m.id)} onClick={onSelect ? () => onSelect(m) : undefined} />
                </div>
              ))}
            </div>
          );
        })}
        {draw.champion && rounds.length > 0 && (
          <div className="flex w-48 shrink-0 flex-col">
            <div className="mb-2 px-3 text-xs font-medium uppercase tracking-wide text-muted-foreground">Чемпион</div>
            <div className="relative flex items-center px-3" style={{ height: SLOT * 2 ** (rounds.length - 1) }}>
              <span className="absolute left-0 top-1/2 w-3 border-t" />
              <div className="w-full rounded-md border border-success/50 bg-success/10 px-3 py-2 text-sm font-semibold">🏆 {shortName(draw.champion)}</div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
