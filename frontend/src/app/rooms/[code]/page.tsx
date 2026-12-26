'use client';

import { use, useCallback, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import toast from 'react-hot-toast';
import { useHapticFeedback } from '@/hooks/useHapticFeedback';
import { useApi } from '@/hooks/useApi';
import { useRefreshRooms } from '@/hooks/useRefreshRooms';
import { isGuest, requireLogin } from '@/lib/loginPrompt';
import { Room, RoomRow, roomDescription, roomsApi, shareInvite, telegramRoomUrl } from '@/lib/rooms';
import Sheet, { LockIcon, OPTION, OPTION_OFF, OPTION_ON, PrivacyPicker, ghostBtn, inputCls, primaryBtn } from '@/components/rooms/Sheet';
import { Scope, ScopePills } from '@/components/rooms/ScopePills';
import Screen from '@/components/Screen';
import { Avatar } from '@/components/leaderboard/Avatar';
import { BTN_CHIP, BTN_LIME, CARD_LINK, EmptyState, SURFACE, TEXT_LINK } from '@/components/home/shared';
import { useT } from '@/hooks/useT';
import { Pair, tr } from '@/lib/lang';

const ShareIcon = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8" /><path d="M16 6l-4-4-4 4" /><path d="M12 2v13" />
  </svg>
);

// Причину жалобы читает админ, поэтому на сервер она уходит по-русски
const REASONS: Pair[] = [['Оскорбительное название', 'Offensive name'], ['Спам или реклама', 'Spam or ads'], ['Другое', 'Something else']];

type Board = { room: Room; season: number | null; tournament_id: number | null; rows: RoomRow[]; hidden?: boolean };

const CARD = `${SURFACE} rounded-[24px] p-5`;
const CARD_TITLE = 'text-[20px] font-bold leading-[26px] tracking-[-0.01em]';
const CARD_TEXT = 'mt-1 text-pretty text-[15px] leading-[20px] text-pc-muted';
const SHEET_ROW = `login-press flex h-12 w-full items-center justify-between gap-3 rounded-[14px] px-4 text-left text-[16px] font-semibold leading-[22px] ${BTN_CHIP}`;
const SHEET_NOTE = 'min-w-0 truncate text-[13px] font-medium leading-[18px] text-pc-muted';
const SHEET_LABEL = 'mt-2 text-[15px] font-semibold leading-[20px] text-pc-muted';
const LINK_BTN = `flex h-11 items-center rounded-full px-4 text-[15px] font-semibold leading-[20px] ${TEXT_LINK}`;

export default function RoomPage({ params }: { params: Promise<{ code: string }> }) {
  const t = useT();
  const { code } = use(params);
  const router = useRouter();
  const search = useSearchParams();
  const { impact, notification } = useHapticFeedback();

  const [scope, setScope] = useState<Scope>('season');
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
      toast.success(tr('Комната готова. Позови друзей по ссылке!', 'Your room is ready. Send the link to your friends!'));
      router.replace(`/rooms/${code}`);
    }
  }, [search, board?.room, code, router]);

  const room = board?.room;

  // Гость на сайте (часто это встроенный браузер Telegram, где окно входа не открывается):
  // предлагаем открыть комнату прямо в мини-аппе, там вход не нужен
  const [tgUrl, setTgUrl] = useState<string | null>(null);
  useEffect(() => {
    if (isGuest()) telegramRoomUrl(code).then(setTgUrl);
  }, [code]);

  const join = async () => {
    if (!requireLogin(t('Чтобы вступить в комнату и попасть в её таблицу, нужен аккаунт.', 'You need an account to join the room and appear in its table.'))) return;
    setBusy(true);
    try {
      const r = await roomsApi<Room>(`/${code}/join`, { method: 'POST' });
      notification('success');
      toast.success(r.is_pending ? t('Заявка отправлена создателю', 'Request sent to the owner') : t('Ты в комнате!', 'You’re in!'));
      await load();
    } catch (e) { toast.error((e as Error).message); }
    setBusy(false);
  };

  const share = async () => {
    if (!room) return;
    impact('light');
    try {
      const how = await shareInvite(room);
      if (how === 'copied') toast.success(t('Ссылка скопирована', 'Link copied'));
    } catch { toast.error(t('Не получилось поделиться', 'Couldn’t share')); }
  };

  const act = async (fn: () => Promise<unknown>, ok?: string) => {
    setBusy(true);
    try { await fn(); if (ok) toast.success(ok); } catch (e) { toast.error((e as Error).message); }
    setBusy(false);
  };

  const leave = () => act(async () => { await roomsApi(`/${code}/leave`, { method: 'POST' }); router.replace('/rooms'); refreshLists(); }, t('Ты вышел из комнаты', 'You left the room'));
  const cancelRequest = () => act(async () => { await roomsApi(`/${code}/leave`, { method: 'POST' }); await load(); }, t('Заявка отменена', 'Request cancelled'));
  const approve = (uid: number) => act(async () => { await roomsApi(`/${code}/requests/${uid}/approve`, { method: 'POST' }); notification('success'); await load(); });
  const decline = (uid: number) => act(async () => { await roomsApi(`/${code}/requests/${uid}`, { method: 'DELETE' }); await load(); });
  const setPrivacy = (v: boolean) => act(async () => {
    await roomsApi(`/${code}`, { method: 'PATCH', body: JSON.stringify({ is_private: v }) });
    await load();
  }, v ? t('Комната закрыта: новые участники только по заявке', 'The room is private: new members need your approval') : t('Комната открыта', 'The room is open'));
  const transfer = (uid: number, who: string) => {
    if (!window.confirm(t(`Передать комнату игроку ${who}? Управлять ей будет он, а ты останешься участником.`, `Hand the room over to ${who}? They will manage it and you’ll stay as a member.`))) return;
    act(async () => { await roomsApi(`/${code}/transfer`, { method: 'POST', body: JSON.stringify({ user_id: uid }) }); setSheet(null); await load(); },
      t('Комната передана', 'Room handed over'));
  };
  const newLink = () => {
    if (!window.confirm(t('Сделать новую ссылку? Старая перестанет работать, а все, кто уже в комнате, останутся.', 'Create a new link? The old one will stop working. Everyone already in the room stays.'))) return;
    act(async () => {
      const r = await roomsApi<Room>(`/${code}/new-link`, { method: 'POST' });
      setSheet(null);
      router.replace(`/rooms/${r.code}`);
      refreshLists();
    }, t('Новая ссылка готова, старая больше не работает', 'The new link is ready, the old one no longer works'));
  };
  const report = () => act(async () => {
    await roomsApi(`/${code}/report`, { method: 'POST', body: JSON.stringify({ reason }) });
    setSheet(null); setReason('');
  }, t('Спасибо, жалоба отправлена', 'Thank you, your report was sent'));
  const remove = (uid: number) => act(async () => { await roomsApi(`/${code}/members/${uid}`, { method: 'DELETE' }); await load(); });
  const del = () => {
    if (!window.confirm(t('Удалить комнату для всех участников?', 'Delete the room for everyone?'))) return;
    act(async () => { await roomsApi(`/${code}`, { method: 'DELETE' }); router.replace('/rooms'); refreshLists(); }, t('Комната удалена', 'Room deleted'));
  };
  const rename = () => act(async () => {
    await roomsApi(`/${code}`, { method: 'PATCH', body: JSON.stringify({ name }) });
    setSheet(null); await load();
  });

  if (missing) {
    return (
      <Screen back="/rooms" narrow title={t('Комната', 'Room')}>
        <EmptyState className="min-h-[220px]" text={t('Комната не найдена. Возможно, её удалили или в ссылке опечатка', 'Room not found. It may have been deleted, or there’s a typo in the link')}
          action={{ label: t('К комнатам', 'All rooms'), href: '/rooms' }} />
      </Screen>
    );
  }

  return (
    <Screen back="/rooms" narrow title={room?.name || t('Комната', 'Room')}
      subtitle={room && (
        <>
          {room.is_private && <span className="mr-1 inline-block align-[-1px]"><LockIcon size={12} /></span>}
          {room.by_tasks && t('Вход за задания', 'Entry by tasks')}{room.by_tasks && room.members_count > 0 && ' · '}
          {(!room.by_tasks || room.members_count > 0) && t(`${room.members_count} в комнате`, `${room.members_count} ${room.members_count === 1 ? 'member' : 'members'}`)}{!room.by_tasks && t(` · создал ${room.owner_name}`, ` · by ${room.owner_name}`)}
        </>
      )}
      right={room?.is_member && (
        <button type="button" onClick={share} aria-label={t('Позвать друзей', 'Invite friends')}
          className={`relative flex size-10 shrink-0 items-center justify-center rounded-full before:absolute before:-inset-0.5 ${BTN_CHIP}`}>
          <ShareIcon />
        </button>
      )}>
      <div className="flex flex-col gap-4">
        {/* Комната за задания: видна всем, но войти пока нельзя. Сюда встанут список заданий и кнопка входа */}
        {room?.by_tasks && !room.is_member && (
          <div className={CARD}>
            <span className="flex size-12 items-center justify-center rounded-full bg-pc-chip text-pc-muted"><LockIcon size={20} /></span>
            <p className={`mt-4 ${CARD_TITLE}`}>{t('Комната пока закрыта', 'This room is locked for now')}</p>
            <p className={CARD_TEXT}>{t('Чтобы войти, нужно будет выполнить задания. Они скоро появятся здесь.', 'You’ll need to complete tasks to get in. They’ll appear here soon.')}</p>
          </div>
        )}

        {/* О чём комната: пишет админ */}
        {room?.by_tasks && roomDescription(room) && (
          <section className={CARD}>
            <h2 className={CARD_TITLE}>{t('О комнате', 'About the room')}</h2>
            <p className="mt-2 whitespace-pre-line text-pretty text-[16px] leading-[24px] text-pc-muted [overflow-wrap:anywhere]">{roomDescription(room)}</p>
          </section>
        )}

        {/* Приглашение: ещё не в комнате */}
        {room && !room.by_tasks && !room.is_member && !room.is_pending && (
          <div className={CARD}>
            <p className={CARD_TITLE}>{room.is_private ? t(`Закрытая комната «${room.name}»`, `Private room “${room.name}”`) : t(`Тебя позвали в «${room.name}»`, `You’re invited to “${room.name}”`)}</p>
            <p className={CARD_TEXT}>
              {room.is_private
                ? t('Отправь заявку: как только создатель её примет, твои очки появятся в таблице.', 'Send a request: once the owner accepts it, your points will show up in the table.')
                : t('Вступай, и твои очки за турниры появятся в таблице комнаты.', 'Join, and your tournament points will show up in the room’s table.')}
            </p>
            {tgUrl ? (
              <>
                <a href={tgUrl} className={`${primaryBtn} mt-5`}>{t('Открыть в Telegram', 'Open in Telegram')}</a>
                <button type="button" onClick={join} disabled={busy} className={`${ghostBtn} mt-1`}>{t('Войти на сайте', 'Sign in on the website')}</button>
              </>
            ) : (
              <button type="button" onClick={join} disabled={busy} className={`${primaryBtn} mt-5`}>{room.is_private ? t('Отправить заявку', 'Send a request') : t('Вступить в комнату', 'Join the room')}</button>
            )}
          </div>
        )}

        {/* Заявка ждёт создателя */}
        {room?.is_pending && (
          <div className={CARD}>
            <p className={CARD_TITLE}>{t('Заявка отправлена', 'Request sent')}</p>
            <p className={CARD_TEXT}>{t(`Как только ${room.owner_name} её примет, ты попадёшь в таблицу комнаты.`, `Once ${room.owner_name} accepts it, you’ll appear in the room’s table.`)}</p>
            <button type="button" onClick={cancelRequest} disabled={busy}
              className={`login-press mt-5 h-12 w-full rounded-full text-[17px] font-semibold leading-[22px] ${BTN_CHIP}`}>{t('Отменить заявку', 'Cancel request')}</button>
          </div>
        )}

        {/* Заявки на вступление: видит создатель */}
        {room?.is_owner && !!room.requests?.length && (
          <section className={`${SURFACE} rounded-[24px] px-5 pb-2 pt-5`}>
            <h2 className={CARD_TITLE}>{t('Хотят в комнату', 'Requests to join')} <span className="tabular-nums text-pc-muted/70">{room.requests.length}</span></h2>
            <ul className="mt-2 divide-y divide-pc-stroke">
              {room.requests.map((r) => (
                <li key={r.user_id} className="flex min-h-[64px] items-center gap-3">
                  <Avatar name={r.username} />
                  <span className="min-w-0 flex-1 truncate text-[16px] font-semibold leading-[22px]">{r.username}</span>
                  <button type="button" onClick={() => decline(r.user_id)} disabled={busy} aria-label={t(`Отклонить: ${r.username}`, `Decline: ${r.username}`)} className={`${LINK_BTN} !px-2`}>{t('Нет', 'Decline')}</button>
                  <button type="button" onClick={() => approve(r.user_id)} disabled={busy} aria-label={t(`Принять: ${r.username}`, `Accept: ${r.username}`)}
                    className={`login-press flex h-11 shrink-0 items-center rounded-full px-4 text-[15px] font-bold leading-[20px] ${BTN_LIME}`}>{t('Принять', 'Accept')}</button>
                </li>
              ))}
            </ul>
          </section>
        )}

        {/* Позвать друзей: в комнате только создатель */}
        {room?.is_member && !room.by_tasks && room.members_count === 1 && (
          <button type="button" onClick={share} className={`${CARD} ${CARD_LINK} flex w-full items-center justify-between gap-4 text-left`}>
            <span className="min-w-0">
              <span className={`block ${CARD_TITLE}`}>{t('Позови друзей', 'Invite friends')}</span>
              <span className={`block ${CARD_TEXT}`}>{t('Отправь ссылку: кто откроет и вступит, попадёт в таблицу', 'Send the link: whoever opens it and joins gets into the table')}</span>
            </span>
            <span className="flex size-12 shrink-0 items-center justify-center rounded-full bg-pc-lime text-pc-on-accent"><ShareIcon /></span>
          </button>
        )}

        {board?.hidden && room?.by_tasks ? null : board?.hidden ? (
          <div className={`${SURFACE} flex flex-col items-center rounded-[24px] px-6 py-10 text-center`}>
            <span className="flex size-12 items-center justify-center rounded-full bg-pc-chip text-pc-muted"><LockIcon size={20} /></span>
            <p className="mt-4 text-[17px] font-semibold leading-[22px]">{t('Таблица видна только участникам', 'Only members can see the table')}</p>
            <p className={CARD_TEXT}>{t(`В комнате ${room?.members_count} чел. Вступи, чтобы видеть, кто впереди.`, `Members: ${room?.members_count}. Join to see who’s ahead.`)}</p>
          </div>
        ) : error && !board ? (
          <EmptyState className="min-h-[220px]" text={t('Не удалось загрузить комнату', 'Couldn’t load the room')} action={{ label: t('Повторить', 'Try again'), onClick: () => { load(); } }} />
        ) : (<>
          <ScopePills value={scope} onChange={setScope} />

          <section aria-label={t('Таблица комнаты', 'Room table')} className={`${SURFACE} overflow-hidden rounded-[24px]`}>
            <table className="w-full table-fixed">
              <thead>
                <tr className="text-[13px] leading-[18px] text-pc-muted">
                  <th scope="col" className="w-12 py-3 pl-2 font-medium"><span className="sr-only">{t('Место', 'Rank')}</span>#</th>
                  <th scope="col" className="py-3 pl-2 text-left font-medium">{t('Игрок', 'Player')}</th>
                  <th scope="col" className="w-[68px] py-3 text-right font-medium">{t('Угадал', 'Correct')}</th>
                  <th scope="col" className="w-[72px] py-3 pr-4 text-right font-medium">{t('Очки', 'Points')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-pc-stroke border-t border-pc-stroke">
                {!board ? [0, 1, 2].map((i) => (
                  <tr key={i}><td colSpan={4} className="h-16 px-4"><div className="h-8 animate-pulse rounded-[10px] bg-pc-chip" /></td></tr>
                )) : board.rows.map((r) => (
                  <tr key={r.user_id} className={r.is_me ? 'bg-pc-lime/[0.08]' : ''}>
                    <td className={`h-16 pl-2 text-center text-[15px] font-bold leading-[20px] tabular-nums ${r.rank <= 3 ? 'text-pc-text' : 'text-pc-muted/70'}`}>{r.rank}</td>
                    <td className="pl-2">
                      <span className="flex min-w-0 items-center gap-3">
                        <span className="hidden sm:block"><Avatar name={r.username} /></span>
                        <span className="min-w-0">
                          <span className="flex items-center gap-1.5">
                            <span className="truncate text-[16px] font-semibold leading-[22px]">{r.username}</span>
                            {r.is_me && <span className="shrink-0 text-[13px] font-semibold leading-[18px] text-pc-lime">{t('ты', 'you')}</span>}
                          </span>
                          {r.is_owner && <span className="block text-[13px] leading-[18px] text-pc-muted">{t('создатель', 'owner')}</span>}
                        </span>
                      </span>
                    </td>
                    <td className="text-right text-[15px] leading-[20px] tabular-nums text-pc-muted">{r.correct_picks}</td>
                    <td className="pr-4 text-right text-[17px] font-bold leading-[22px] tabular-nums">{r.score}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        </>)}

        {room && (
          <div className="flex flex-wrap justify-center gap-1">
            {room.is_owner ? (
              <button type="button" onClick={() => { impact('light'); setSheet('manage'); }}
                className={`login-press h-12 w-full rounded-full text-[17px] font-semibold leading-[22px] ${BTN_CHIP}`}>{t('Управление комнатой', 'Manage room')}</button>
            ) : (
              <>
                {room.is_member && <button type="button" onClick={leave} disabled={busy} className={LINK_BTN}>{t('Выйти из комнаты', 'Leave room')}</button>}
                <button type="button" onClick={() => { if (requireLogin(t('Чтобы пожаловаться на комнату, нужен аккаунт.', 'You need an account to report a room.'))) setSheet('report'); }} className={LINK_BTN}>{t('Пожаловаться', 'Report')}</button>
              </>
            )}
          </div>
        )}
      </div>

      {/* Управление для создателя */}
      <Sheet open={sheet === 'manage'} onClose={closeSheet} title={t('Управление комнатой', 'Manage room')}>
        <div className="grid gap-2.5">
          <button onClick={() => { setName(room?.name || ''); setSheet('rename'); }} className={SHEET_ROW}>
            {t('Переименовать', 'Rename')} <span className={SHEET_NOTE}>{room?.name}</span>
          </button>
          <button onClick={newLink} disabled={busy} className={SHEET_ROW}>
            {t('Новая ссылка', 'New link')} <span className={SHEET_NOTE}>{t('старая отключится', 'the old one stops working')}</span>
          </button>
          {(board?.rows.length || 0) > 1 && (
            <button onClick={() => setSheet('transfer')} className={SHEET_ROW}>
              {t('Передать комнату', 'Hand over')} <span className={SHEET_NOTE}>{t('другому участнику', 'to another member')}</span>
            </button>
          )}
          <p className={SHEET_LABEL}>{t('Кто может вступить', 'Who can join')}</p>
          {room && <PrivacyPicker value={room.is_private} onChange={(v) => v !== room.is_private && setPrivacy(v)} />}
          <p className={SHEET_LABEL}>{t('Участники', 'Members')}</p>
          <div className="max-h-[40vh] overflow-y-auto rounded-[14px] bg-pc-base">
            {board?.rows.map((r) => (
              <div key={r.user_id} className="flex items-center justify-between min-h-12 gap-3 border-b border-pc-stroke pl-4 pr-1 text-[16px] leading-[22px] last:border-b-0">
                <span className="truncate">{r.username}</span>
                {r.is_owner && <span className="shrink-0 pr-3 text-[13px] leading-[18px] text-pc-muted">{t('создатель', 'owner')}</span>}
                {!r.is_owner && (
                  <button onClick={() => remove(r.user_id)} disabled={busy} aria-label={t(`Убрать: ${r.username}`, `Remove: ${r.username}`)} className="h-11 shrink-0 rounded-[10px] px-3 text-[15px] font-semibold text-pc-live outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-pc-text">{t('Убрать', 'Remove')}</button>
                )}
              </div>
            ))}
          </div>
          <button onClick={del} disabled={busy} className={`${ghostBtn} mt-2 !text-pc-live`}>
            {t('Удалить комнату', 'Delete room')}
          </button>
          <button onClick={closeSheet} className={ghostBtn}>{t('Закрыть', 'Close')}</button>
        </div>
      </Sheet>

      <Sheet open={sheet === 'transfer'} onClose={closeSheet} title={t('Кому передать комнату', 'Who gets the room?')}>
        <div className="grid gap-2.5">
          <p className="text-pretty text-[15px] leading-[20px] text-pc-muted">{t('Новый создатель сможет управлять комнатой, а ты останешься обычным участником и сможешь выйти.', 'The new owner will manage the room. You’ll stay as a regular member and can leave.')}</p>
          <div className="max-h-[45vh] overflow-y-auto rounded-[14px] bg-pc-base">
            {board?.rows.filter((r) => !r.is_owner).map((r) => (
              <button key={r.user_id} onClick={() => transfer(r.user_id, r.username)} disabled={busy}
                className="flex w-full items-center justify-between min-h-12 gap-3 border-b border-pc-stroke px-4 text-left text-[16px] leading-[22px] outline-none last:border-b-0 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-pc-text active:bg-pc-surface-press">
                <span className="truncate">{r.username}</span>
                <span className="shrink-0 text-[15px] font-semibold text-pc-lime">{t('Передать', 'Hand over')}</span>
              </button>
            ))}
          </div>
          <button onClick={() => setSheet('manage')} className={ghostBtn}>{t('Назад', 'Back')}</button>
        </div>
      </Sheet>

      <Sheet open={sheet === 'report'} onClose={closeSheet} title={t('Пожаловаться на комнату', 'Report this room')}>
        <form onSubmit={(e) => { e.preventDefault(); report(); }} className="grid gap-2">
          {REASONS.map(([r, en]) => (
            <button key={r} type="button" onClick={() => setReason(r)}
              className={`flex h-12 items-center rounded-[14px] px-4 text-left text-[16px] leading-[22px] ${OPTION} ${reason === r ? OPTION_ON : OPTION_OFF}`} aria-pressed={reason === r}>{t(r, en)}</button>
          ))}
          <button type="submit" disabled={busy || !reason} className={`${primaryBtn} mt-2`}>{t('Отправить', 'Send')}</button>
          <button type="button" onClick={closeSheet} className={ghostBtn}>{t('Отмена', 'Cancel')}</button>
        </form>
      </Sheet>

      <Sheet open={sheet === 'rename'} onClose={closeSheet} title={t('Новое название', 'New name')}>
        <form onSubmit={(e) => { e.preventDefault(); rename(); }} className="grid gap-2.5">
          <input autoFocus value={name} onChange={(e) => setName(e.target.value)} maxLength={60} className={inputCls} />
          <button type="submit" disabled={busy || !name.trim()} className={`${primaryBtn} mt-2`}>{t('Сохранить', 'Save')}</button>
          <button type="button" onClick={closeSheet} className={ghostBtn}>{t('Отмена', 'Cancel')}</button>
        </form>
      </Sheet>
    </Screen>
  );
}
