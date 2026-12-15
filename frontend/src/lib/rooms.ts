import { getAuthSync, waitAuth } from '@/lib/auth';

// Комнаты друзей: запросы к /api/rooms и ссылка-приглашение.

export type Room = {
  code: string; name: string; owner_id: number; owner_name: string;
  members_count: number; is_member: boolean; is_owner: boolean;
  is_private: boolean; is_pending: boolean;
  requests?: { user_id: number; username: string }[];  // заявки — видит только создатель
};
export type RoomRow = {
  user_id: number; username: string; score: number; correct_picks: number;
  rank: number; is_owner: boolean; is_me: boolean;
};

export async function roomsApi<T>(path: string, init: RequestInit = {}): Promise<T> {
  const auth = (await waitAuth()) || getAuthSync();
  const r = await fetch(`/api/rooms${path}`, {
    ...init,
    cache: 'no-store',
    headers: { 'Content-Type': 'application/json', ...(auth ? { Authorization: auth } : {}), ...(init.headers || {}) },
  });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error((data as { detail?: string }).detail || 'Что-то пошло не так');
  return data as T;
}

export function inviteUrl(code: string) {
  return `${window.location.origin}/rooms/${code}`;
}

// Имя бота для ссылок t.me: берём из /api/auth/config (бэкенд знает его по токену), один раз за сессию
let botName: Promise<string> | null = null;
export function getBotUsername(): Promise<string> {
  if (!botName) {
    botName = fetch('/api/auth/config').then((r) => r.json())
      .then((c: { telegram_bot?: string }) => c.telegram_bot || 'prime_challenge_bot')
      .catch(() => 'prime_challenge_bot');
  }
  return botName;
}

/** Ссылка, которая открывает мини-апп сразу в комнате: в Telegram человек уже вошёл, логин не нужен. */
export async function telegramRoomUrl(code: string) {
  return `https://t.me/${await getBotUsername()}?startapp=room_${code}`;
}

/** Поделиться приглашением: в Telegram — окно выбора чата, на телефоне — системное меню, иначе копируем ссылку. */
export async function shareInvite(room: Room): Promise<'shared' | 'copied'> {
  const tg = window.Telegram?.WebApp;
  const fromTelegram = !!(tg?.initData && tg.openTelegramLink);
  // Из Telegram зовём сразу в мини-апп: друг откроет комнату без входа. С сайта — обычная ссылка на сайт.
  const url = fromTelegram ? await telegramRoomUrl(room.code) : inviteUrl(room.code);
  const text = `Залетай в мою комнату «${room.name}» в Теннисном челлендже: угадываем сетки турниров и смотрим, кто лучше`;
  if (fromTelegram) {
    tg!.openTelegramLink!(`https://t.me/share/url?url=${encodeURIComponent(url)}&text=${encodeURIComponent(text)}`);
    return 'shared';
  }
  if (navigator.share) {
    try { await navigator.share({ title: room.name, text, url }); return 'shared'; } catch { /* закрыли меню — копируем */ }
  }
  await navigator.clipboard.writeText(url);
  return 'copied';
}
