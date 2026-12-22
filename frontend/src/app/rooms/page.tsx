'use client';

import { Suspense, useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import toast from 'react-hot-toast';
import { useHapticFeedback } from '@/hooks/useHapticFeedback';
import { isGuest, requireLogin } from '@/lib/loginPrompt';
import { useApi } from '@/hooks/useApi';
import { Room, roomsApi } from '@/lib/rooms';
import { useRefreshRooms } from '@/hooks/useRefreshRooms';
import Sheet, { LockIcon, PrivacyPicker, ghostBtn, inputCls, primaryBtn } from '@/components/rooms/Sheet';
import { RoomTag, requestsText } from '@/components/rooms/RoomTag';
import Screen, { SearchInput } from '@/components/Screen';
import { Avatar } from '@/components/leaderboard/Avatar';
import { BTN_CHIP, CARD_LINK, EmptyState, SURFACE, SectionHead } from '@/components/home/shared';

/** Код из ссылки или сам код */
function codeFrom(input: string) {
  const m = input.trim().match(/rooms\/([a-z0-9]+)/i) || input.trim().match(/room_([a-z0-9]+)/i);
  return (m ? m[1] : input.trim()).toLowerCase();
}

function RoomCard({ r, onClick }: { r: Room; onClick: () => void }) {
  const mine = r.is_member || r.is_pending;
  return (
    <Link href={`/rooms/${r.code}`} onClick={onClick}
      className={`${SURFACE} ${CARD_LINK} flex min-h-[72px] min-w-0 items-center gap-3 rounded-[20px] px-4 py-3`}>
      <Avatar name={r.name} square />
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-1.5 text-[16px] font-semibold leading-[22px]">
          {r.is_private && <span className="shrink-0 text-pc-muted opacity-70"><LockIcon /></span>}
          <span className="truncate">{r.name}</span>
        </span>
        <span className="block truncate text-[13px] leading-[18px] text-pc-muted">
          {r.members_count} в комнате{r.is_owner ? ' · твоя' : mine ? '' : ` · создал ${r.owner_name}`}
        </span>
      </span>
      {r.is_owner && !!r.requests?.length && <RoomTag accent>{requestsText(r.requests.length)}</RoomTag>}
      {r.is_pending && <RoomTag>Ждёт</RoomTag>}
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" className="shrink-0 text-pc-muted opacity-70" aria-hidden><path d="M9 6l6 6-6 6" /></svg>
    </Link>
  );
}

const GRID = 'grid grid-cols-[minmax(0,1fr)] gap-2 md:grid-cols-2 lg:grid-cols-3 lg:gap-3';
const Bones = ({ n }: { n: number }) => (
  <div className={GRID} role="status" aria-label="Загрузка комнат">
    {Array.from({ length: n }, (_, i) => <div key={i} className="h-[72px] animate-pulse rounded-[20px] bg-pc-surface" />)}
  </div>
);

export default function RoomsPage() {
  return <Suspense fallback={null}><RoomsInner /></Suspense>;
}

function RoomsInner() {
  const router = useRouter();
  const params = useSearchParams();
  const { impact } = useHapticFeedback();
  const { refreshLists } = useRefreshRooms();
  const [sheet, setSheet] = useState<'create' | 'join' | null>(null);
  const [value, setValue] = useState('');
  const [busy, setBusy] = useState(false);
  const [priv, setPriv] = useState(false);
  const [err, setErr] = useState('');
  const [q, setQ] = useState('');
  const [search, setSearch] = useState('');  // то же, что q, но с задержкой, чтобы не искать на каждую букву
  const close = useCallback(() => { setSheet(null); setValue(''); setErr(''); setPriv(false); }, []);

  useEffect(() => {
    const t = setTimeout(() => setSearch(q.trim()), 300);
    return () => clearTimeout(t);
  }, [q]);

  // Каталог открытых комнат виден и гостям
  const catalog = useApi<Room[]>(`/api/rooms/public${search ? `?q=${encodeURIComponent(search)}` : ''}`, { keepPreviousData: true });
  const pub = catalog.data ?? (catalog.error ? [] : null);

  // null — ещё не знаем, гость это или нет (на сервере входа не видно)
  const [guest, setGuest] = useState<boolean | null>(null);
  useEffect(() => { setGuest(isGuest()); }, []);
  const mine = useApi<Room[]>(guest === false ? '/api/rooms' : null, {
    onError: (e) => toast.error(e.message, { id: 'rooms' }),
  });
  const rooms = mine.data ?? (guest || mine.error ? [] : null);

  // С главной: /rooms?create=1 сразу открывает создание
  useEffect(() => {
    if (params.get('create')) {
      router.replace('/rooms');
      if (requireLogin('Чтобы создать комнату, нужен аккаунт.')) setSheet('create');
    }
  }, [params, router]);

  const open = (k: 'create' | 'join') => {
    if (!requireLogin(k === 'create' ? 'Чтобы создать комнату, нужен аккаунт.' : 'Чтобы вступить в комнату, нужен аккаунт.')) return;
    impact('light');
    setSheet(k);
  };

  const submit = async () => {
    if (!value.trim()) return;
    setBusy(true);
    setErr('');
    try {
      if (sheet === 'create') {
        const room = await roomsApi<Room>('', { method: 'POST', body: JSON.stringify({ name: value.trim(), is_private: priv }) });
        refreshLists();
        router.push(`/rooms/${room.code}?new=1`);
      } else {
        router.push(`/rooms/${codeFrom(value)}`);
      }
    } catch (e) {
      setErr((e as Error).message);
      setBusy(false);
    }
  };

  const others = pub?.filter((r) => !r.is_member);

  return (
    <Screen title="Комнаты">
      <div className="flex flex-col gap-8 lg:gap-12">
        <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between lg:gap-12">
          <p className="max-w-[560px] text-pretty text-[16px] leading-[24px] text-pc-muted">
            Своя таблица с друзьями: создай комнату, кинь ссылку, и все, кто вступил, соревнуются по турнирам и за сезон.
          </p>
          <div className="grid shrink-0 grid-cols-2 gap-2 lg:gap-3">
            <button type="button" onClick={() => open('create')} className={`${primaryBtn} !px-4`}>Создать</button>
            <button type="button" onClick={() => open('join')}
              className={`login-press h-12 rounded-full px-4 text-[17px] font-semibold leading-[22px] lg:px-6 ${BTN_CHIP}`}>Есть код</button>
          </div>
        </div>

        <section>
          <SectionHead title="Мои комнаты" />
          {rooms === null ? <Bones n={2} /> : rooms.length === 0 ? (
            <EmptyState className="min-h-[120px]" text={guest ? 'Войди, чтобы создавать комнаты и вступать в них' : 'Пока ни одной. Создай свою или вступи по ссылке друга'} />
          ) : (
            <div className={GRID}>{rooms.map((r) => <RoomCard key={r.code} r={r} onClick={() => impact('light')} />)}</div>
          )}
        </section>

        <section>
          <SectionHead title="Открытые комнаты" />
          <div className="mb-3 lg:max-w-[416px]"><SearchInput value={q} onChange={setQ} maxLength={60} placeholder="Найти по названию" /></div>
          {!others ? <Bones n={3} /> : others.length === 0 ? (
            <EmptyState className="min-h-[120px]" text={q ? 'Ничего не нашлось' : 'Открытых комнат пока нет. Создай первую!'} />
          ) : (
            <div className={GRID}>{others.map((r) => <RoomCard key={r.code} r={r} onClick={() => impact('light')} />)}</div>
          )}
        </section>
      </div>

      <Sheet open={sheet !== null} onClose={close} title={sheet === 'create' ? 'Новая комната' : 'Вступить по коду'}>
        <form onSubmit={(e) => { e.preventDefault(); submit(); }} className="grid gap-2.5">
          <input autoFocus value={value} onChange={(e) => { setValue(e.target.value); setErr(''); }} maxLength={sheet === 'create' ? 60 : 200}
            placeholder={sheet === 'create' ? 'Например, «Теннис по пятницам»' : 'Код или ссылка-приглашение'}
            className={`${inputCls} ${err ? '!shadow-[0_0_0_2px_#FD2652]' : ''}`} aria-invalid={!!err} />
          {err && <p className="px-1 text-[13px] leading-[18px] text-pc-live">{err}</p>}
          {sheet === 'create' && <div className="mt-1"><PrivacyPicker value={priv} onChange={setPriv} /></div>}
          <button type="submit" disabled={busy || !value.trim()} className={`${primaryBtn} mt-2`}>
            {sheet === 'create' ? 'Создать' : 'Открыть комнату'}
          </button>
          <button type="button" onClick={close} className={ghostBtn}>Отмена</button>
        </form>
      </Sheet>
    </Screen>
  );
}
