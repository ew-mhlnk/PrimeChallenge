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

/** Поделиться приглашением: в Telegram — окно выбора чата, на телефоне — системное меню, иначе копируем ссылку. */
export async function shareInvite(room: Room): Promise<'shared' | 'copied'> {
  const url = inviteUrl(room.code);
  const text = `Залетай в мою комнату «${room.name}» в Теннисном челлендже: угадываем сетки турниров и смотрим, кто лучше`;
  const tg = window.Telegram?.WebApp;
  if (tg?.initData && tg.openTelegramLink) {
    tg.openTelegramLink(`https://t.me/share/url?url=${encodeURIComponent(url)}&text=${encodeURIComponent(text)}`);
    return 'shared';
  }
  if (navigator.share) {
    try { await navigator.share({ title: room.name, text, url }); return 'shared'; } catch { /* закрыли меню — копируем */ }
  }
  await navigator.clipboard.writeText(url);
  return 'copied';
}
