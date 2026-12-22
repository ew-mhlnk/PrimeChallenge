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
import Sheet, { GlobeIcon, LockIcon, PrivacyPicker, ghostBtn, inputCls, primaryBtn } from '@/components/rooms/Sheet';

const BackIcon = () => (
  <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M15 19L8 12L15 5"/></svg>
);
const PeopleIcon = () => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" /><circle cx="9" cy="7" r="4" /><path d="M23 21v-2a4 4 0 0 0-3-3.87" /><path d="M16 3.13a4 4 0 0 1 0 7.75" />
  </svg>
);

/** Код из ссылки или сам код */
function codeFrom(input: string) {
  const m = input.trim().match(/rooms\/([a-z0-9]+)/i) || input.trim().match(/room_([a-z0-9]+)/i);
  return (m ? m[1] : input.trim()).toLowerCase();
}

function RoomCard({ r, onClick }: { r: Room; onClick: () => void }) {
  return (
    <Link href={`/rooms/${r.code}`} onClick={onClick}
      className="login-press flex items-center justify-between gap-4 rounded-[24px] border border-white/5 bg-[#1C1C1E] px-5 py-4">
      <div className="min-w-0">
        <p className="flex items-center gap-1.5 truncate text-[16px] font-semibold">
          {r.is_private && <span className="shrink-0 text-[#8E8E93]"><LockIcon /></span>}
          <span className="truncate">{r.name}</span>
        </p>
        <p className="mt-1 flex flex-wrap items-center gap-1.5 text-[13px] text-[#8E8E93]">
          <PeopleIcon /> {r.members_count}
          {r.is_owner && <span className="ml-2 rounded-full bg-[#00B2FF]/10 px-2 py-0.5 text-[11px] font-semibold text-[#00B2FF]">ты создатель</span>}
          {r.is_owner && !!r.requests?.length && <span className="rounded-full bg-[#FF9F0A]/15 px-2 py-0.5 text-[11px] font-semibold text-[#FF9F0A]">заявки: {r.requests.length}</span>}
          {r.is_pending && <span className="ml-2 rounded-full bg-white/[0.06] px-2 py-0.5 text-[11px] font-semibold text-[#A1A1A6]">заявка отправлена</span>}
          {!r.is_member && !r.is_pending && <span className="ml-1">· {r.owner_name}</span>}
        </p>
      </div>
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#5F6067" strokeWidth="2" strokeLinecap="round" aria-hidden><path d="M9 18l6-6-6-6" /></svg>
    </Link>
  );
}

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

  return (
    <div className="flex min-h-screen flex-col bg-[#141414] pb-32 text-white lg:pb-16">
      <header className="sticky top-0 z-30 border-b border-white/5 bg-[#141414]/95 px-6 pb-4 pt-6 backdrop-blur-md lg:top-16">
        <div className="relative flex min-h-[40px] items-center justify-center">
          <button onClick={() => { impact('light'); router.back(); }} aria-label="Назад"
            className="absolute left-0 flex h-10 w-10 items-center justify-center rounded-full border border-white/5 bg-[#1C1C1E] transition-transform active:scale-90">
            <BackIcon />
          </button>
          <h1 className="text-[20px] font-bold leading-none tracking-tight">Комнаты</h1>
        </div>
      </header>

      <main className="mt-6 flex flex-col gap-5 px-4">
        <p className="px-2 text-[14px] leading-snug text-[#8E8E93]">
          Своя таблица с друзьями: создай комнату, кинь ссылку, и все, кто вступил, соревнуются между собой по турнирам и за сезон.
        </p>

        <div className="grid grid-cols-2 gap-3">
          <button onClick={() => open('create')} className="login-press flex h-12 items-center justify-center rounded-[16px] bg-[#00B2FF] text-[15px] font-semibold">
            Создать комнату
          </button>
          <button onClick={() => open('join')} className="login-press flex h-12 items-center justify-center rounded-[16px] border border-white/10 bg-[#1C1C1E] text-[15px] font-semibold">
            У меня есть код
          </button>
        </div>

        <section className="flex flex-col gap-3">
          <h2 className="px-2 text-[13px] font-semibold uppercase tracking-[0.12em] text-[#8E8E93]">Мои комнаты</h2>
          {rooms === null ? (
            [0, 1].map((i) => <div key={i} className="h-[76px] animate-pulse rounded-[24px] border border-white/5 bg-[#1C1C1E]" />)
          ) : rooms.length === 0 ? (
            <div className="rounded-[24px] border border-white/5 bg-[#1C1C1E]/50 px-6 py-10 text-center text-[14px] text-[#8E8E93]">
              {guest ? 'Войди, чтобы создавать комнаты и вступать в них.' : 'Пока ни одной. Создай свою или вступи по ссылке друга.'}
            </div>
          ) : (
            <div className="grid gap-3 lg:grid-cols-2">
              {rooms.map((r) => <RoomCard key={r.code} r={r} onClick={() => impact('light')} />)}
            </div>
          )}
        </section>

        <section className="flex flex-col gap-3">
          <h2 className="flex items-center gap-1.5 px-2 text-[13px] font-semibold uppercase tracking-[0.12em] text-[#8E8E93]"><GlobeIcon /> Открытые комнаты</h2>
          <input value={q} onChange={(e) => setQ(e.target.value)} maxLength={60} placeholder="Найти по названию" className={inputCls} />
          {pub === null ? (
            <div className="h-[76px] animate-pulse rounded-[24px] border border-white/5 bg-[#1C1C1E]" />
          ) : pub.filter((r) => !r.is_member).length === 0 ? (
            <p className="px-2 py-4 text-center text-[13px] text-[#5F6067]">{q ? 'Ничего не нашлось' : 'Открытых комнат пока нет. Создай первую!'}</p>
          ) : (
            <div className="grid gap-3 lg:grid-cols-2">
              {pub.filter((r) => !r.is_member).map((r) => <RoomCard key={r.code} r={r} onClick={() => impact('light')} />)}
            </div>
          )}
        </section>
      </main>

      <Sheet open={sheet !== null} onClose={close} title={sheet === 'create' ? 'Новая комната' : 'Вступить по коду'}>
        <form onSubmit={(e) => { e.preventDefault(); submit(); }} className="grid gap-2.5">
          <input autoFocus value={value} onChange={(e) => { setValue(e.target.value); setErr(''); }} maxLength={sheet === 'create' ? 60 : 200}
            placeholder={sheet === 'create' ? 'Например, «Теннис по пятницам»' : 'Код или ссылка-приглашение'}
            className={`${inputCls} ${err ? 'border-[#FF453A]/70' : ''}`} aria-invalid={!!err} />
          {err && <p className="px-1 text-[13px] text-[#FF453A]">{err}</p>}
          {sheet === 'create' && <div className="mt-1"><PrivacyPicker value={priv} onChange={setPriv} /></div>}
          <button type="submit" disabled={busy || !value.trim()} className={`${primaryBtn} mt-2`}>
            {sheet === 'create' ? 'Создать' : 'Открыть комнату'}
          </button>
          <button type="button" onClick={close} className={ghostBtn}>Отмена</button>
        </form>
      </Sheet>
    </div>
  );
}
