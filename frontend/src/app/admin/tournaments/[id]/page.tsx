'use client';

import Link from 'next/link';
import { useParams, useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertTriangle, ArrowLeft, Filter } from 'lucide-react';
import toast from 'react-hot-toast';
import { api, ApiError, Draw, DrawMatch, ISSUE_LABELS, LegacyDraw, STATUS_LABELS, Tournament } from '@/components/admin/api';
import BracketView, { legacyToDraw } from '@/components/admin/BracketView';
import FinalsView from '@/components/admin/FinalsView';
import DateRangeFields from '@/components/admin/DateRangeFields';
import DeleteTournament from '@/components/admin/DeleteTournament';
import DrawDifferences from '@/components/admin/DrawDifferences';
import DrawFeedCard from '@/components/admin/DrawFeedCard';
import DrawSizeCard from '@/components/admin/DrawSizeCard';
import ImageField from '@/components/admin/ImageField';
import TagBadge, { TagPicker } from '@/components/admin/TagBadge';
import { Field, fromLocalInput, toLocalInput } from '@/components/admin/Field';
import { readCache, writeCache } from '@/components/admin/useCached';
import MatchSheet from '@/components/admin/MatchSheet';
import LegacyMatchSheet, { LegacySel } from '@/components/admin/LegacyMatchSheet';
import PicksTab from '@/components/admin/PicksTab';
import PageHeader from '@/components/admin/PageHeader';
import SiteCheck from '@/components/admin/SiteCheck';
import StatusBadge from '@/components/admin/StatusBadge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { isTeamEvent } from '@/lib/teamEvent';
import { Textarea } from '@/components/ui/textarea';

const TEXT_FIELDS = ['name', 'name_en', 'description_en', 'type', 'tag', 'surface', 'image_url', 'description', 'defending_champion', 'start_date', 'end_date', 'draw_url', 'schedule_url'] as const;

function SettingsForm({ t, onSaved }: { t: Tournament; onSaved: (t: Tournament) => void }) {
  const [form, setForm] = useState<Record<string, string>>({});
  useEffect(() => {
    const f: Record<string, string> = {};
    TEXT_FIELDS.forEach((k) => (f[k] = (t[k] as string) || ''));
    f.status = t.status || 'PLANNED';
    f.picks_close_at = toLocalInput(t.picks_close_at);
    setForm(f);
  }, [t]);
  const set = (k: string) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setForm({ ...form, [k]: e.target.value });

  const legacy = t.bracket_mode === 'legacy';
  const closeHint = !form.picks_close_at
    ? 'Сервер сам поставит время первого матча основной сетки, когда выйдет расписание.'
    : t.picks_close_auto && form.picks_close_at === toLocalInput(t.picks_close_at)
      ? 'Поставлено автоматически по первому матчу. Если расписание сдвинется до закрытия, время сдвинется тоже.'
      : 'Поставлено вручную, сервер его не меняет. Очисти поле, чтобы время ставилось само.';
  const save = async () => {
    try {
      const body: Record<string, unknown> = legacy ? { status: form.status } : { status: form.status };
      // Время шлём, только если его меняли: пока форма открыта, сервер мог сдвинуть его за расписанием
      if (!legacy && form.picks_close_at !== toLocalInput(t.picks_close_at)) body.picks_close_at = fromLocalInput(form.picks_close_at);
      TEXT_FIELDS.forEach((k) => (body[k] = form[k]?.trim() || null));
      onSaved(await api<Tournament>(`/tournaments/${t.id}`, { method: 'PATCH', body }));
      toast.success('Сохранено');
    } catch (e) {
      toast.error((e as Error).message);
    }
  };

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      {legacy ? (
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Архивный турнир</CardTitle>
          <CardDescription>
            Здесь правится только карточка: название, даты, картинка, описание. Сетка, прогнозы и очки участников остаются как были.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-2 text-sm text-muted-foreground">
          <Field label="Статус" hint="«Открыт» и «Закрыт» показываются на главной приложения, «Завершён» — только в календаре и архиве.">
            <Select value={form.status} onValueChange={(v) => setForm({ ...form, status: v })}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                {Object.entries(STATUS_LABELS).map(([v, l]) => <SelectItem key={v} value={v}>{l}</SelectItem>)}
              </SelectContent>
            </Select>
          </Field>
          <p>Категорию и тег можно поправить, только если очки за круг не меняются (например, ATP → WTA можно, ATP 250 → ТБШ нельзя).</p>
          <p>После сохранения таблица больше не перезаписывает карточку этого турнира.</p>
        </CardContent>
      </Card>
      ) : (
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Статус и прогнозы</CardTitle>
          <CardDescription>Когда прогнозы закрываются, участники больше не могут менять сетку.</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2">
          <Field label="Статус">
            <Select value={form.status} onValueChange={(v) => setForm({ ...form, status: v })}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                {Object.entries(STATUS_LABELS).map(([v, l]) => <SelectItem key={v} value={v}>{l}</SelectItem>)}
              </SelectContent>
            </Select>
          </Field>
          <Field label="Прогнозы закрываются" hint={isTeamEvent(form) ? 'Закроет всё, что ещё открыто: полуфиналы, финал и оставшиеся четвертьфиналы. Более ранние матчи закрываются сами, их время ставится в матче.' : closeHint}><Input type="datetime-local" value={form.picks_close_at || ''} onChange={set('picks_close_at')} /></Field>
        </CardContent>
      </Card>
      )}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Карточка турнира</CardTitle>
          <CardDescription>То, что видят игроки в списке турниров.</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2"><Field label="Название"><Input value={form.name || ''} onChange={set('name')} /></Field></div>
          <div className="sm:col-span-2"><Field label="Название на английском" hint="Можно не заполнять: тогда название переведётся само"><Input value={form.name_en || ''} onChange={set('name_en')} placeholder="Australian Open Men" /></Field></div>
          <DateRangeFields
            start={form.start_date || ''}
            end={form.end_date || ''}
            onChange={(a, b) => setForm({ ...form, start_date: a, end_date: b })}
            fallback={{ dates: t.dates, month: t.month }}
          />
          <div className="sm:col-span-2"><Field label="Тег"><TagPicker value={form.tag || ''} onChange={(v) => setForm({ ...form, tag: v })} /></Field></div>
          <Field label="Категория" hint="United Cup: в сетке будут страны, а не игроки"><Input value={form.type || ''} onChange={set('type')} placeholder="Grand Slam / ATP 1000" /></Field>
          <Field label="Покрытие"><Input value={form.surface || ''} onChange={set('surface')} placeholder="Хард" /></Field>
          <div className="sm:col-span-2"><Field label="Действующий чемпион"><Input value={form.defending_champion || ''} onChange={set('defending_champion')} /></Field></div>
          <div className="sm:col-span-2"><Field label="Картинка"><ImageField value={form.image_url || ''} onChange={(v) => setForm({ ...form, image_url: v })} /></Field></div>
          <div className="sm:col-span-2"><Field label="Описание" hint="Показывается игрокам на странице турнира"><Textarea rows={4} value={form.description || ''} onChange={set('description')} /></Field></div>
          <div className="sm:col-span-2"><Field label="Описание на английском" hint="Для тех, кто выбрал английский. Пока пусто, они видят русское"><Textarea rows={4} value={form.description_en || ''} onChange={set('description_en')} /></Field></div>
        </CardContent>
      </Card>
      <Card className="lg:col-span-2">
        <CardHeader>
          <CardTitle className="text-base">Сетка и расписание на сайте тура</CardTitle>
          <CardDescription>
            Расписание сервер проверяет каждые 2 минуты и кладёт во вкладку «Расписание». Ссылку на официальный PDF ATP или WTA он подставит сам за 4 дня до старта, если поле пустое. Сетка с wtatennis.com раз в 10 минут сверяется с нашей. Остальные ссылки просто открываются отсюда.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2">
          <Field label="Ссылка на расписание"><Input type="url" value={form.schedule_url || ''} onChange={set('schedule_url')} placeholder="https://www.protennislive.com/posting/2027/339/op.pdf" /></Field>
          <Field label="Ссылка на сетку"><Input type="url" value={form.draw_url || ''} onChange={set('draw_url')} placeholder="https://www.wtatennis.com/tournaments/800/brisbane/2027/draws" /></Field>
          <div className="sm:col-span-2"><SiteCheck t={t} /></div>
        </CardContent>
      </Card>
      <div className="lg:col-span-2 flex justify-end">
        <Button onClick={save}>Сохранить изменения</Button>
      </div>
    </div>
  );
}


export default function TournamentPage() {
  const { id } = useParams<{ id: string }>();
  // Вкладка и открытый участник живут в адресе, поэтому «назад» в браузере возвращает к списку участников
  const params = useSearchParams();
  const tab = params.get('tab') || 'draw';
  const go = (next: string, user?: number) => {
    const url = `/admin/tournaments/${id}${next === 'draw' ? '' : `?tab=${next}${user ? `&user=${user}` : ''}`}`;
    if (user) window.history.pushState(null, '', url);
    else window.history.replaceState(null, '', url);
  };
  const [t, setT] = useState<Tournament | null>(null);
  const [draw, setDraw] = useState<Draw | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [fromRound, setFromRound] = useState(1);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [newSize, setNewSize] = useState('64');
  const [onlyIssues, setOnlyIssues] = useState(false);
  const [legacyDraw, setLegacyDraw] = useState<Draw | null>(null);
  const [finals, setFinals] = useState<NonNullable<LegacyDraw['finals']>>([]);
  const [rawLegacy, setRawLegacy] = useState<LegacyDraw | null>(null);
  const [legacySel, setLegacySel] = useState<LegacySel | null>(null);

  const load = useCallback(async () => {
    // Сначала показываем то, что уже открывали (без крутилки), потом подтягиваем свежее.
    const cachedT = readCache<Tournament>(`/tournaments/${id}`);
    if (cachedT) {
      setT(cachedT);
      const cd = readCache<Draw>(`/tournaments/${id}/draw`);
      if (cd && cachedT.bracket_mode === 'v2') setDraw(cd);
      const cl = readCache<LegacyDraw>(`/tournaments/${id}/legacy-draw`);
      if (cl && cachedT.bracket_mode === 'legacy') {
        setLegacyDraw(legacyToDraw(cl, cachedT));
        setRawLegacy(cl);
        setFinals(cl.finals || []);
      }
      setLoaded(true);
    }
    const get = async <T,>(path: string) => {
      const v = await api<T>(path);
      writeCache(path, v);
      return v;
    };
    try {
      const found = await get<Tournament>(`/tournaments/${id}`).catch((e) => {
        if (e instanceof ApiError && e.status === 404) return null;
        throw e;
      });
      setT(found);
      if (found?.bracket_mode === 'legacy') {
        const ld = await get<LegacyDraw>(`/tournaments/${id}/legacy-draw`);
        setLegacyDraw(legacyToDraw(ld, found));
        setRawLegacy(ld);
        setFinals(ld.finals || []);
      } else if (found?.draw_size) setDraw(await get<Draw>(`/tournaments/${id}/draw`));
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setLoaded(true);
    }
  }, [id]);
  useEffect(() => {
    load();
  }, [load]);

  const issueIds = useMemo(() => new Set((draw?.issues || []).map((i) => i.match_id)), [draw]);
  const warnIds = useMemo(() => new Set([...(draw?.issues || []), ...(draw?.differences || [])].map((i) => i.match_id)), [draw]);

  const selected = useMemo(() => {
    if (!draw || selectedId === null) return null;
    for (const r of draw.rounds) {
      const m = r.matches.find((x) => x.id === selectedId);
      if (m) return { match: m, label: r.label };
    }
    return null;
  }, [draw, selectedId]);

  if (!loaded) return <p className="text-muted-foreground">Загрузка…</p>;
  if (!t) return <p className="text-muted-foreground">Турнир не найден</p>;

  const legacy = t.bracket_mode === 'legacy';

  const picksTrigger = (
    <TabsTrigger value="picks">Прогнозы{t.pickers ? <span className="ml-1 tabular-nums text-muted-foreground">· {t.pickers}</span> : null}</TabsTrigger>
  );
  const picksContent = (
    <TabsContent value="picks">
      <PicksTab tid={t.id} userId={params.get('user')} onOpen={(u) => go('picks', u)} onBack={() => go('picks')} />
    </TabsContent>
  );

  const createDraw = async () => {
    try {
      const d = await api<Draw>(`/tournaments/${id}/draw`, { method: 'POST', body: { draw_size: Number(newSize) } });
      setDraw(d);
      setT(d.tournament);
    } catch (e) {
      toast.error((e as Error).message);
    }
  };

  const issueSummary = draw
    ? Object.entries(draw.issues.reduce<Record<string, number>>((a, i) => ({ ...a, [i.code]: (a[i.code] || 0) + 1 }), {}))
    : [];

  const issueMatches: (DrawMatch & { label: string })[] = draw
    ? draw.rounds.flatMap((r) => r.matches.filter((m) => issueIds.has(m.id)).map((m) => ({ ...m, label: r.label })))
    : [];

  return (
    <>
      <Link href={legacy ? '/admin/tournaments?tab=archive' : '/admin/tournaments'} className="mb-3 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="h-4 w-4" /> Турниры
      </Link>
      <PageHeader
        title={<span className="flex flex-wrap items-center gap-3">{t.name} <StatusBadge t={t} /></span>}
        description={
          <span className="flex flex-wrap items-center gap-2">
            {t.tag && <TagBadge tag={t.tag} />}
            {[t.dates, t.year, t.draw_size && `сетка ${t.draw_size}`].filter(Boolean).join(' · ')}
          </span>
        }
      />

      {legacy ? (
        <Tabs value={tab} onValueChange={(v) => go(v)}>
          <TabsList>
            <TabsTrigger value="draw">Сетка</TabsTrigger>
            {picksTrigger}
            <TabsTrigger value="settings">Настройки</TabsTrigger>
          </TabsList>
          <TabsContent value="draw">
        <div className="grid min-w-0 gap-4 [&>*]:min-w-0">
          {(!legacyDraw || legacyDraw.rounds.length === 0) && finals.length > 0 ? (
            <FinalsView tid={t.id} stages={finals} onSaved={(d) => {
              writeCache(`/tournaments/${t.id}/legacy-draw`, d);
              setRawLegacy(d);
              setFinals(d.finals || []);
              setT({ ...t, draw_locked: true });
            }} />
          ) : !legacyDraw || legacyDraw.rounds.length === 0 ? (
            <Card><CardContent className="p-6 text-sm text-muted-foreground">
              У этого архивного турнира нет сохранённой сетки. Нажми «Подтянуть недостающие сетки из таблицы» на вкладке «Архив»: там будет видно, что не так с его листом.
            </CardContent></Card>
          ) : (
            <>
              <div className="flex flex-wrap items-center gap-3">
                <span className="text-sm text-muted-foreground">Показать с круга:</span>
                <Tabs value={String(fromRound)} onValueChange={(v) => setFromRound(Number(v))}>
                  <TabsList>
                    {legacyDraw.rounds.map((r) => (
                      <TabsTrigger key={r.round_no} value={String(r.round_no)}>{r.label}</TabsTrigger>
                    ))}
                  </TabsList>
                </Tabs>
                <span className="ml-auto text-xs text-muted-foreground">Нажми на матч, чтобы поправить игроков, победителя или счёт</span>
              </div>
              {t.draw_locked && (
                <div className="flex flex-wrap items-center gap-3 rounded-md border p-3 text-sm text-muted-foreground">
                  Сетка поправлена в админке, таблица её больше не перезаписывает.
                  <Button variant="ghost" size="sm" onClick={async () => {
                    try {
                      setT(await api<Tournament>(`/tournaments/${t.id}/legacy-draw/unlock`, { method: 'POST' }));
                      toast.success('Сетка снова берётся из таблицы');
                    } catch (e) { toast.error((e as Error).message); }
                  }}>Снова брать из таблицы</Button>
                </div>
              )}
              <Card className="p-4">
                <BracketView
                  draw={legacyDraw}
                  fromRound={fromRound}
                  warnIds={new Set(legacyDraw.rounds.flatMap((r) => r.matches.filter((m) => m.player1 && m.player2 && !m.winner_id).map((m) => m.id)))}
                  onSelect={(m) => {
                    const ri = legacyDraw.rounds.findIndex((r) => r.matches.some((x) => x.id === m.id));
                    const raw = rawLegacy?.rounds[ri]?.matches.find((x) => x.position === m.position);
                    if (!raw || ri < 0) return;
                    setLegacySel({
                      round: rawLegacy!.rounds[ri].label, position: raw.position, player1: raw.player1 || '',
                      player2: raw.player2 || '', winner: raw.winner || '', score: raw.score || '',
                    });
                  }}
                />
              </Card>
            </>
          )}
        </div>
          </TabsContent>
          {picksContent}
          <TabsContent value="settings">
            <div className="grid gap-6">
              <SettingsForm t={t} onSaved={setT} />
              <DeleteTournament t={t} />
            </div>
          </TabsContent>
        </Tabs>
      ) : (
        <Tabs value={tab} onValueChange={(v) => go(v)}>
          <TabsList>
            <TabsTrigger value="draw">Сетка {draw && warnIds.size > 0 && <span className="text-warning">· {draw.issues.length + (draw.differences?.length || 0)}</span>}</TabsTrigger>
            {picksTrigger}
            <TabsTrigger value="settings">Настройки</TabsTrigger>
          </TabsList>

          <TabsContent value="draw">
            {!draw ? (
              <Card>
                <CardContent className="flex flex-wrap items-end gap-3 p-6">
                  <Field label="Размер сетки">
                    <Select value={newSize} onValueChange={setNewSize}>
                      <SelectTrigger className="w-40"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        {['128', '64', '32', '16', '8'].map((s) => <SelectItem key={s} value={s}>{s} игроков</SelectItem>)}
                      </SelectContent>
                    </Select>
                  </Field>
                  <Button onClick={createDraw}>Создать пустую сетку</Button>
                  {!isTeamEvent(t) && <Button variant="outline" onClick={() => go('settings')}>Загрузить из PDF</Button>}
                </CardContent>
              </Card>
            ) : (
              <div className="grid min-w-0 gap-4 [&>*]:min-w-0">
                {!isTeamEvent(t) && <DrawDifferences tid={t.id} draw={draw} onOpen={setSelectedId} onDraw={(d) => { setDraw(d); setT({ ...d.tournament, pickers: t.pickers }); }} />}
                {draw.issues.length > 0 && (
                  <div className="flex flex-wrap items-center gap-3 rounded-lg border border-warning/40 bg-warning/10 px-4 py-3 text-sm">
                    <AlertTriangle className="h-4 w-4 text-warning" />
                    <span className="text-warning">Требует внимания:</span>
                    <span className="text-muted-foreground">{issueSummary.map(([c, n]) => `${ISSUE_LABELS[c] || c} — ${n}`).join(' · ')}</span>
                    <Button size="sm" variant="outline" className="ml-auto" onClick={() => setOnlyIssues(!onlyIssues)}>
                      <Filter /> {onlyIssues ? 'Показать сетку' : 'Показать списком'}
                    </Button>
                  </div>
                )}

                {onlyIssues ? (
                  <Card>
                    <CardContent className="grid gap-2 p-4">
                      {issueMatches.map((m) => (
                        <button key={m.id} onClick={() => setSelectedId(m.id)} className="flex items-center gap-3 rounded-md px-3 py-2 text-left text-sm hover:bg-accent">
                          <span className="w-12 text-muted-foreground">{m.label}</span>
                          <span className="w-16 text-muted-foreground">матч {m.position}</span>
                          <span className="text-warning">
                            {draw.issues.filter((i) => i.match_id === m.id).map((i) => ISSUE_LABELS[i.code]).join(', ')}
                          </span>
                        </button>
                      ))}
                    </CardContent>
                  </Card>
                ) : (
                  <>
                    <div className="flex flex-wrap items-center gap-3">
                      <span className="text-sm text-muted-foreground">Показать с круга:</span>
                      <Tabs value={String(fromRound)} onValueChange={(v) => setFromRound(Number(v))}>
                        <TabsList>
                          {draw.rounds.map((r) => (
                            <TabsTrigger key={r.round_no} value={String(r.round_no)}>{r.label}</TabsTrigger>
                          ))}
                        </TabsList>
                      </Tabs>
                      <span className="ml-auto text-xs text-muted-foreground">Нажми на матч, чтобы изменить игроков или результат</span>
                    </div>
                    <Card className="p-4">
                      <BracketView draw={draw} fromRound={fromRound} warnIds={warnIds} onSelect={(m) => setSelectedId(m.id)} />
                    </Card>
                  </>
                )}
              </div>
            )}
          </TabsContent>

          {picksContent}
          <TabsContent value="settings">
            <div className="grid gap-6">
              <SettingsForm t={t} onSaved={setT} />
              {!isTeamEvent(t) && <DrawFeedCard t={t} onLoaded={load} />}
              {t.draw_size && (
                <DrawSizeCard key={t.draw_size} t={t} onChanged={(d) => { setDraw(d); setT({ ...t, ...d.tournament, pickers: t.pickers }); }} />
              )}
              <DeleteTournament t={t} />
            </div>
          </TabsContent>
        </Tabs>
      )}

      <LegacyMatchSheet
        tid={t.id}
        sel={legacySel}
        onClose={() => setLegacySel(null)}
        onSaved={(d) => {
          writeCache(`/tournaments/${t.id}/legacy-draw`, d);
          setRawLegacy(d);
          setLegacyDraw(legacyToDraw(d, t));
          setT({ ...t, draw_locked: true });
        }}
      />
      <MatchSheet
        match={selected?.match || null}
        roundLabel={selected?.label || ''}
        team={isTeamEvent(t)}
        issues={(draw?.issues || []).filter((i) => i.match_id === selectedId)}
        onClose={() => setSelectedId(null)}
        onDraw={(d) => {
          setDraw(d);
          setT({ ...d.tournament, pickers: t.pickers });
        }}
      />
    </>
  );
}
