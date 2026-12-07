'use client';

// Запросы к /api/admin/* (middleware проксирует их на бэкенд).
// Авторизация: токен после входа через Telegram Login Widget,
// либо initData, если админка открыта внутри Telegram.

const TOKEN_KEY = 'pc_admin_token';

export type Player = {
  id: number;
  external_key: string | null;
  name_en: string;
  name_ru: string | null;
  country: string | null;
  photo_url: string | null;
};

export type Tournament = {
  id: number;
  name: string;
  dates: string | null;
  status: 'PLANNED' | 'ACTIVE' | 'CLOSED' | 'COMPLETED' | null;
  type: string | null;
  tag: string | null;
  surface: string | null;
  description: string | null;
  month: string | null;
  image_url: string | null;
  start: string | null;
  close: string | null;
  picks_close_at: string | null;
  external_key: string | null;
  defending_champion: string | null;
  bracket_mode: 'legacy' | 'v2';
  draw_size: number | null;
};

export type DrawMatch = {
  id: number;
  position: number;
  player1: Player | null;
  seed1: string | null;
  player2: Player | null;
  seed2: string | null;
  winner_id: number | null;
  score: string | null;
  status: 'scheduled' | 'finished' | 'bye' | 'walkover' | 'retired';
  scheduled_at: string | null;
  locked: boolean;
  source: string;
};

export type DrawIssue = {
  match_id: number;
  round_no: number;
  position: number;
  code: 'empty_slot' | 'finished_without_winner' | 'player_without_ru_name';
  side?: string;
  player_id?: number;
};

export type Draw = {
  tournament: Tournament;
  rounds: { round_no: number; label: string; matches: DrawMatch[] }[];
  champion: Player | null;
  issues: DrawIssue[];
};

export type AuditEntry = {
  id: number;
  admin_user_id: number;
  action: string;
  entity: string;
  entity_id: string | null;
  before: Record<string, unknown> | null;
  after: Record<string, unknown> | null;
  created_at: string;
};

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export function getToken(): string | null {
  if (typeof window === 'undefined') return null;
  return localStorage.getItem(TOKEN_KEY);
}

export function setToken(token: string | null) {
  if (token) localStorage.setItem(TOKEN_KEY, token);
  else localStorage.removeItem(TOKEN_KEY);
}

function telegramInitData(): string | null {
  if (typeof window === 'undefined') return null;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const tg = (window as any).Telegram?.WebApp;
  return tg?.initData || null;
}

function authHeader(): Record<string, string> {
  const token = getToken();
  if (token) return { Authorization: `Bearer ${token}` };
  const initData = telegramInitData();
  if (initData) return { Authorization: initData };
  return {};
}

export async function api<T>(path: string, options: { method?: string; body?: unknown } = {}): Promise<T> {
  const res = await fetch(`/api/admin${path}`, {
    method: options.method || 'GET',
    headers: { 'Content-Type': 'application/json', ...authHeader() },
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });
  if (!res.ok) {
    let message = `${res.status}`;
    try {
      const data = await res.json();
      message = typeof data.detail === 'string' ? data.detail : JSON.stringify(data.detail);
    } catch {
      /* пусто */
    }
    if (res.status === 401) setToken(null);
    throw new ApiError(res.status, message);
  }
  return res.json();
}

export function playerName(p: Player | null | undefined): string {
  if (!p) return '—';
  return p.name_ru ? `${p.name_ru} (${p.name_en})` : p.name_en;
}

export const STATUS_LABELS: Record<string, string> = {
  PLANNED: 'Запланирован',
  ACTIVE: 'Сетка открыта',
  CLOSED: 'Идёт (прогнозы закрыты)',
  COMPLETED: 'Завершён',
};

export const ISSUE_LABELS: Record<string, string> = {
  empty_slot: 'Пустой слот',
  finished_without_winner: 'Матч завершён без победителя',
  player_without_ru_name: 'Игрок без русского имени',
};
