import { api } from '@/lib/api';
import { tr } from '@/lib/lang';

// Комнаты друзей: запросы к /api/rooms и ссылка-приглашение.

export type Room = {
  code: string; name: string; owner_id: number; owner_name: string;
  members_count: number; is_member: boolean; is_owner: boolean;
  is_private: boolean; is_pending: boolean;
  by_tasks: boolean;  // вход за задания: видна всем, но закрыта (is_private тоже true)
  description: string | null; description_en: string | null;
  requests?: { user_id: number; username: string }[];  // заявки — видит только создатель
};
export type RoomRow = {
  user_id: number; username: string; score: number; correct_picks: number;
  rank: number; is_owner: boolean; is_me: boolean;
};

export const roomDescription = (r: Pick<Room, 'description' | 'description_en'>) =>
  tr(r.description, r.description_en || r.description);

export const roomsApi = <T,>(path: string, init?: RequestInit) => api<T>(`/api/rooms${path}`, init);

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
  const text = tr(`Залетай в мою комнату «${room.name}» в Теннисном челлендже: угадываем сетки турниров и смотрим, кто лучше`,
    `Join my room “${room.name}” in Tennis Challenge: we predict tournament brackets and see who’s best`);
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
