'use client';

import { use, useCallback, useEffect, useMemo, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import toast from 'react-hot-toast';
import { useHapticFeedback } from '@/hooks/useHapticFeedback';
import useTournaments from '@/hooks/useTournaments';
import { useApi } from '@/hooks/useApi';
import { useRefreshRooms } from '@/hooks/useRefreshRooms';
import { isGuest, requireLogin } from '@/lib/loginPrompt';
import { Room, RoomRow, roomsApi, shareInvite, telegramRoomUrl } from '@/lib/rooms';
import Sheet, { LockIcon, PrivacyPicker, ghostBtn, inputCls, primaryBtn } from '@/components/rooms/Sheet';

const BackIcon = () => (
  <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M15 19L8 12L15 5"/></svg>
);
const ShareIcon = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8" /><path d="M16 6l-4-4-4 4" /><path d="M12 2v13" />
  </svg>
);

type Board = { room: Room; season: number | null; tournament_id: number | null; rows: RoomRow[]; hidden?: boolean };
const MEDAL = ['#FFD60A', '#C7C7CC', '#D08C4A'];

export default function RoomPage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = use(params);
  const router = useRouter();
  const search = useSearchParams();
  const { impact, notification } = useHapticFeedback();
  const { tournaments } = useTournaments();

  const [scope, setScope] = useState<number | 'season'>('season');
  const [sheet, setSheet] = useState<'manage' | 'rename' | 'transfer' | 'report' | null>(null);
  const [reason, setReason] = useState('');
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const closeSheet = useCallback(() => setSheet(null), []);

  const { refreshAll: load, refreshLists } = useRefreshRooms();
  const { data, error } = useApi<Board>(`/api/rooms/${code}/leaderboard${scope === 'season' ? '' : `?tournament_id=${scope}`}`, {
    keepPreviousData: true,
    onError: (e) => { if (e.status !== 404) toast.error(e.message, { id: 'room' }); },
  });
  const board = data ?? null;
  const missing = error?.status === 404;

  // Только что создали — сразу предлагаем позвать друзей
  useEffect(() => {
    if (search.get('new') && board?.room) {
      toast.success('Комната готова. Позови друзей по ссылке!');
      router.replace(`/rooms/${code}`);
    }
  }, [search, board?.room, code, router]);

  // Турниры для переключателя: идущие и прошедшие, свежие первыми
  const tabs = useMemo(() => (tournaments || [])
    .filter((t) => ['ACTIVE', 'CLOSED', 'COMPLETED'].includes(String(t.status).toUpperCase()))
    .sort((a, b) => Number(b.id) - Number(a.id))
    .slice(0, 12), [tournaments]);

  const room = board?.room;

  // Гость на сайте (часто это встроенный браузер Telegram, где окно входа не открывается):
  // предлагаем открыть комнату прямо в мини-аппе, там вход не нужен
  const [tgUrl, setTgUrl] = useState<string | null>(null);
  useEffect(() => {
    if (isGuest()) telegramRoomUrl(code).then(setTgUrl);
  }, [code]);

  const join = async () => {
    if (!requireLogin('Чтобы вступить в комнату и попасть в её таблицу, нужен аккаунт.')) return;
    setBusy(true);
    try {
      const r = await roomsApi<Room>(`/${code}/join`, { method: 'POST' });
      notification('success');
      toast.success(r.is_pending ? 'Заявка отправлена создателю' : 'Ты в комнате!');
      await load();
    } catch (e) { toast.error((e as Error).message); }
    setBusy(false);
  };

  const share = async () => {
    if (!room) return;
    impact('light');
    try {
      const how = await shareInvite(room);
      if (how === 'copied') toast.success('Ссылка скопирована');
    } catch { toast.error('Не получилось поделиться'); }
  };

  const act = async (fn: () => Promise<unknown>, ok?: string) => {
    setBusy(true);
    try { await fn(); if (ok) toast.success(ok); } catch (e) { toast.error((e as Error).message); }
    setBusy(false);
  };

  const leave = () => act(async () => { await roomsApi(`/${code}/leave`, { method: 'POST' }); router.replace('/rooms'); refreshLists(); }, 'Ты вышел из комнаты');
  const cancelRequest = () => act(async () => { await roomsApi(`/${code}/leave`, { method: 'POST' }); await load(); }, 'Заявка отменена');
  const approve = (uid: number) => act(async () => { await roomsApi(`/${code}/requests/${uid}/approve`, { method: 'POST' }); notification('success'); await load(); });
  const decline = (uid: number) => act(async () => { await roomsApi(`/${code}/requests/${uid}`, { method: 'DELETE' }); await load(); });
  const setPrivacy = (v: boolean) => act(async () => {
    await roomsApi(`/${code}`, { method: 'PATCH', body: JSON.stringify({ is_private: v }) });
    await load();
  }, v ? 'Комната закрыта: новые участники только по заявке' : 'Комната открыта');
  const transfer = (uid: number, who: string) => {
    if (!window.confirm(`Передать комнату игроку ${who}? Управлять ей будет он, а ты останешься участником.`)) return;
    act(async () => { await roomsApi(`/${code}/transfer`, { method: 'POST', body: JSON.stringify({ user_id: uid }) }); setSheet(null); await load(); },
      'Комната передана');
  };
  const newLink = () => {
    if (!window.confirm('Сделать новую ссылку? Старая перестанет работать, а все, кто уже в комнате, останутся.')) return;
    act(async () => {
      const r = await roomsApi<Room>(`/${code}/new-link`, { method: 'POST' });
      setSheet(null);
      router.replace(`/rooms/${r.code}`);
      refreshLists();
    }, 'Новая ссылка готова, старая больше не работает');
  };
  const report = () => act(async () => {
    await roomsApi(`/${code}/report`, { method: 'POST', body: JSON.stringify({ reason }) });
    setSheet(null); setReason('');
  }, 'Спасибо, жалоба отправлена');
  const remove = (uid: number) => act(async () => { await roomsApi(`/${code}/members/${uid}`, { method: 'DELETE' }); await load(); });
  const del = () => {
    if (!window.confirm('Удалить комнату для всех участников?')) return;
    act(async () => { await roomsApi(`/${code}`, { method: 'DELETE' }); router.replace('/rooms'); refreshLists(); }, 'Комната удалена');
  };
  const rename = () => act(async () => {
    await roomsApi(`/${code}`, { method: 'PATCH', body: JSON.stringify({ name }) });
    setSheet(null); await load();
  });

  if (missing) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-[#141414] px-8 text-center text-white">
        <p className="text-[18px] font-semibold">Комната не найдена</p>
        <p className="text-[14px] text-[#8E8E93]">Возможно, её удалили или в ссылке опечатка.</p>
        <button onClick={() => router.replace('/rooms')} className={`${primaryBtn} max-w-[240px]`}>К комнатам</button>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen flex-col bg-[#141414] pb-32 text-white lg:pb-16">
      <header className="sticky top-0 z-30 border-b border-white/5 bg-[#141414]/95 px-6 pb-4 pt-6 backdrop-blur-md lg:top-16">
        <div className="relative flex min-h-[40px] items-center justify-center">
          <button onClick={() => { impact('light'); router.push('/rooms'); }} aria-label="Назад"
            className="absolute left-0 flex h-10 w-10 items-center justify-center rounded-full border border-white/5 bg-[#1C1C1E] transition-transform active:scale-90">
            <BackIcon />
          </button>
          <div className="max-w-[60%] text-center">
            <h1 className="truncate text-[20px] font-bold leading-none tracking-tight">{room?.name || ' '}</h1>
            {room && (
              <p className="mt-1.5 flex items-center justify-center gap-1 text-[12px] text-[#8E8E93]">
                {room.is_private && <LockIcon size={11} />}{room.members_count} в комнате · создал {room.owner_name}
              </p>
            )}
          </div>
          {room?.is_member && (
            <button onClick={share} aria-label="Позвать друзей"
              className="absolute right-0 flex h-10 w-10 items-center justify-center rounded-full border border-white/5 bg-[#1C1C1E] text-[#00B2FF] transition-transform active:scale-90">
              <ShareIcon />
            </button>
          )}
        </div>
      </header>

      <main className="mt-5 flex flex-col gap-4 px-4">
        {/* Приглашение: ещё не в комнате */}
        {room && !room.is_member && !room.is_pending && (
          <div className="rounded-[24px] border border-[#00B2FF]/20 bg-gradient-to-br from-[#00B2FF]/[0.12] to-transparent p-5">
            <p className="text-[17px] font-semibold">{room.is_private ? `Закрытая комната «${room.name}»` : `Тебя позвали в «${room.name}»`}</p>
            <p className="mt-1.5 text-[14px] leading-snug text-[#A1A1A6]">
              {room.is_private
                ? 'Отправь заявку: как только создатель её примет, твои очки появятся в таблице.'
                : 'Вступай, и твои очки за турниры появятся в таблице комнаты.'}
            </p>
            {tgUrl ? (
              <>
                <a href={tgUrl} className={`${primaryBtn} mt-4`}>Открыть в Telegram</a>
                <button onClick={join} disabled={busy} className={`${ghostBtn} mt-2`}>Войти на сайте</button>
              </>
            ) : (
              <button onClick={join} disabled={busy} className={`${primaryBtn} mt-4`}>{room.is_private ? 'Отправить заявку' : 'Вступить в комнату'}</button>
            )}
          </div>
        )}

        {/* Заявка ждёт создателя */}
        {room?.is_pending && (
          <div className="rounded-[24px] border border-white/5 bg-[#1C1C1E] p-5">
            <p className="text-[17px] font-semibold">Заявка отправлена</p>
            <p className="mt-1.5 text-[14px] leading-snug text-[#8E8E93]">Как только {room.owner_name} её примет, ты попадёшь в таблицу комнаты.</p>
            <button onClick={cancelRequest} disabled={busy} className={`${ghostBtn} mt-2`}>Отменить заявку</button>
          </div>
        )}

        {/* Заявки на вступление: видит создатель */}
        {room?.is_owner && !!room.requests?.length && (
          <section className="rounded-[24px] border border-[#FF9F0A]/25 bg-[#FF9F0A]/[0.06] p-4">
            <p className="px-1 text-[13px] font-semibold uppercase tracking-[0.08em] text-[#FF9F0A]">Хотят в комнату · {room.requests.length}</p>
            <div className="mt-2 grid gap-1.5">
              {room.requests.map((r) => (
                <div key={r.user_id} className="flex items-center justify-between gap-3 rounded-[14px] bg-[#1C1C1E] px-4 py-2.5">
                  <span className="truncate text-[15px] font-medium">{r.username}</span>
                  <span className="flex shrink-0 gap-1.5">
                    <button onClick={() => decline(r.user_id)} disabled={busy} className="rounded-full px-3 py-1.5 text-[13px] font-semibold text-[#8E8E93] transition-transform duration-150 active:scale-[0.97]">Нет</button>
                    <button onClick={() => approve(r.user_id)} disabled={busy} className="rounded-full bg-[#00B2FF] px-3.5 py-1.5 text-[13px] font-semibold text-white transition-transform duration-150 active:scale-[0.97]">Принять</button>
                  </span>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* Позвать друзей: в комнате только создатель */}
        {room?.is_member && room.members_count === 1 && (
          <button onClick={share} className="login-press flex items-center justify-between gap-4 rounded-[24px] border border-white/5 bg-[#1C1C1E] p-5 text-left">
            <span>
              <span className="block text-[16px] font-semibold">Позови друзей</span>
              <span className="mt-1 block text-[13px] text-[#8E8E93]">Отправь ссылку: кто откроет и вступит, попадёт в таблицу</span>
            </span>
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#00B2FF] text-white"><ShareIcon /></span>
          </button>
        )}

        {board?.hidden ? (
          <div className="flex flex-col items-center gap-3 rounded-[24px] border border-white/5 bg-[#1C1C1E]/60 px-6 py-12 text-center">
            <span className="flex h-12 w-12 items-center justify-center rounded-full bg-white/[0.06] text-[#8E8E93]"><LockIcon size={20} /></span>
            <p className="text-[15px] font-semibold">Таблица видна только участникам</p>
            <p className="max-w-[280px] text-[13px] leading-snug text-[#8E8E93]">В комнате {room?.members_count} чел. Вступи, чтобы видеть, кто впереди.</p>
          </div>
        ) : (<>
        {/* Сезон или турнир */}
        <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 scrollbar-hide">
          {[{ id: 'season' as const, label: `Сезон ${new Date().getFullYear()}` }, ...tabs.map((t) => ({ id: Number(t.id), label: t.name }))].map((t) => (
            <button key={String(t.id)} onClick={() => { impact('light'); setScope(t.id); }}
              className={`flex-shrink-0 rounded-full px-4 py-2 text-[12px] font-bold transition-[transform,background-color,color] duration-150 active:scale-[0.97]
                ${scope === t.id ? 'bg-white text-black' : 'border border-white/5 bg-[#1C1C1E] text-[#8E8E93]'}`}>
              {t.label}
            </button>
          ))}
        </div>

        {/* Таблица */}
        <section className="overflow-hidden rounded-[24px] border border-white/5 bg-[#1C1C1E]">
          <div className="grid grid-cols-[40px_1fr_auto_auto] gap-3 border-b border-white/5 px-4 py-3 text-[11px] font-semibold uppercase tracking-[0.08em] text-[#5F6067]">
            <span>#</span><span>Игрок</span><span className="w-14 text-right">Угадал</span><span className="w-12 text-right">Очки</span>
          </div>
          {!board ? (
            [0, 1, 2].map((i) => <div key={i} className="mx-4 my-3 h-8 animate-pulse rounded-[10px] bg-white/[0.04]" />)
          ) : (
            board.rows.map((r) => (
              <div key={r.user_id}
                className={`grid grid-cols-[40px_1fr_auto_auto] items-center gap-3 px-4 py-3 text-[14px] ${r.is_me ? 'bg-[#00B2FF]/[0.08]' : ''} border-b border-white/[0.04] last:border-b-0`}>
                <span className="font-bold tabular-nums" style={{ color: MEDAL[r.rank - 1] || '#8E8E93' }}>{r.rank}</span>
                <span className="flex min-w-0 items-center gap-2">
                  <span className={`truncate ${r.is_me ? 'font-semibold text-white' : 'text-white'}`}>{r.username}</span>
                  {r.is_me && <span className="shrink-0 text-[11px] text-[#00B2FF]">ты</span>}
                  {r.is_owner && <span aria-label="создатель" title="создатель" className="shrink-0 text-[12px]">👑</span>}
                </span>
                <span className="w-14 text-right tabular-nums text-[#8E8E93]">{r.correct_picks}</span>
                <span className="w-12 text-right font-bold tabular-nums">{r.score}</span>
              </div>
            ))
          )}
        </section>
        </>)}

        {room?.is_member && (
          <div className="flex justify-center gap-2 pt-2">
            {room.is_owner ? (
              <button onClick={() => { impact('light'); setSheet('manage'); }} className="rounded-full px-4 py-2 text-[13px] font-semibold text-[#8E8E93] transition-transform active:scale-[0.97]">
                Управление комнатой
              </button>
            ) : (
              <button onClick={leave} disabled={busy} className="rounded-full px-4 py-2 text-[13px] font-semibold text-[#8E8E93] transition-transform active:scale-[0.97]">
                Выйти из комнаты
              </button>
            )}
          </div>
        )}
        {room && !room.is_owner && (
          <div className="flex justify-center">
            <button onClick={() => { if (requireLogin('Чтобы пожаловаться на комнату, нужен аккаунт.')) setSheet('report'); }}
              className="rounded-full px-4 py-1 text-[12px] font-medium text-[#5F6067] transition-transform active:scale-[0.97]">
              Пожаловаться
            </button>
          </div>
        )}
      </main>

      {/* Управление для создателя */}
      <Sheet open={sheet === 'manage'} onClose={closeSheet} title="Управление комнатой">
        <div className="grid gap-2.5">
          <button onClick={() => { setName(room?.name || ''); setSheet('rename'); }} className="login-press flex h-12 items-center justify-between rounded-[14px] bg-[#2C2C2E] px-4 text-[15px] font-semibold">
            Переименовать <span className="max-w-[55%] truncate text-[#8E8E93]">{room?.name}</span>
          </button>
          <button onClick={newLink} disabled={busy} className="login-press flex h-12 items-center justify-between rounded-[14px] bg-[#2C2C2E] px-4 text-left text-[15px] font-semibold">
            Новая ссылка <span className="text-[12px] font-medium text-[#8E8E93]">старая отключится</span>
          </button>
          {(board?.rows.length || 0) > 1 && (
            <button onClick={() => setSheet('transfer')} className="login-press flex h-12 items-center justify-between rounded-[14px] bg-[#2C2C2E] px-4 text-[15px] font-semibold">
              Передать комнату <span className="text-[12px] font-medium text-[#8E8E93]">другому участнику</span>
            </button>
          )}
          <p className="mt-2 text-[12px] font-semibold uppercase tracking-[0.08em] text-[#5F6067]">Кто может вступить</p>
          {room && <PrivacyPicker value={room.is_private} onChange={(v) => v !== room.is_private && setPrivacy(v)} />}
          <p className="mt-2 text-[12px] font-semibold uppercase tracking-[0.08em] text-[#5F6067]">Участники</p>
          <div className="max-h-[40vh] overflow-y-auto rounded-[14px] bg-[#141414]">
            {board?.rows.map((r) => (
              <div key={r.user_id} className="flex items-center justify-between border-b border-white/[0.04] px-4 py-2.5 text-[14px] last:border-b-0">
                <span className="truncate">{r.username}{r.is_owner ? ' 👑' : ''}</span>
                {!r.is_owner && (
                  <button onClick={() => remove(r.user_id)} disabled={busy} className="text-[13px] font-semibold text-[#FF453A] transition-transform active:scale-[0.97]">Убрать</button>
                )}
              </div>
            ))}
          </div>
          <button onClick={del} disabled={busy} className="login-press mt-2 flex h-12 items-center justify-center rounded-[14px] text-[15px] font-semibold text-[#FF453A]">
            Удалить комнату
          </button>
          <button onClick={closeSheet} className={ghostBtn}>Закрыть</button>
        </div>
      </Sheet>

      <Sheet open={sheet === 'transfer'} onClose={closeSheet} title="Кому передать комнату">
        <div className="grid gap-2.5">
          <p className="text-[13px] leading-snug text-[#8E8E93]">Новый создатель сможет управлять комнатой, а ты останешься обычным участником и сможешь выйти.</p>
          <div className="max-h-[45vh] overflow-y-auto rounded-[14px] bg-[#141414]">
            {board?.rows.filter((r) => !r.is_owner).map((r) => (
              <button key={r.user_id} onClick={() => transfer(r.user_id, r.username)} disabled={busy}
                className="flex w-full items-center justify-between border-b border-white/[0.04] px-4 py-3 text-left text-[15px] last:border-b-0 active:bg-white/[0.04]">
                <span className="truncate">{r.username}</span>
                <span className="text-[13px] font-semibold text-[#00B2FF]">Передать</span>
              </button>
            ))}
          </div>
          <button onClick={() => setSheet('manage')} className={ghostBtn}>Назад</button>
        </div>
      </Sheet>

      <Sheet open={sheet === 'report'} onClose={closeSheet} title="Пожаловаться на комнату">
        <form onSubmit={(e) => { e.preventDefault(); report(); }} className="grid gap-2">
          {['Оскорбительное название', 'Спам или реклама', 'Другое'].map((r) => (
            <button key={r} type="button" onClick={() => setReason(r)}
              className={`flex h-12 items-center rounded-[14px] border px-4 text-left text-[15px] transition-[border-color,background-color] duration-150
                ${reason === r ? 'border-[#00B2FF]/60 bg-[#00B2FF]/[0.08]' : 'border-white/10 bg-[#141414]'}`}>{r}</button>
          ))}
          <button type="submit" disabled={busy || !reason} className={`${primaryBtn} mt-2`}>Отправить</button>
          <button type="button" onClick={closeSheet} className={ghostBtn}>Отмена</button>
        </form>
      </Sheet>

      <Sheet open={sheet === 'rename'} onClose={closeSheet} title="Новое название">
        <form onSubmit={(e) => { e.preventDefault(); rename(); }} className="grid gap-2.5">
          <input autoFocus value={name} onChange={(e) => setName(e.target.value)} maxLength={60} className={inputCls} />
          <button type="submit" disabled={busy || !name.trim()} className={`${primaryBtn} mt-2`}>Сохранить</button>
          <button type="button" onClick={closeSheet} className={ghostBtn}>Отмена</button>
        </form>
      </Sheet>
    </div>
  );
}
