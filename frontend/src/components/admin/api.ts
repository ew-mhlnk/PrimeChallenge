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
  tour?: 'ATP' | 'WTA' | 'TEAM' | null;
  aliases?: string[];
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
  name_en: string | null;
  description_en: string | null;
  month: string | null;
  image_url: string | null;
  start: string | null;
  close: string | null;
  picks_close_at: string | null;
  picks_close_auto: boolean; // время поставил сервер по первому матчу
  external_key: string | null;
  defending_champion: string | null;
  bracket_mode: 'legacy' | 'v2';
  draw_locked?: boolean;
  draw_size: number | null;
  start_date: string | null;
  pickers?: number; // сколько людей сделали прогноз (только в карточке одного турнира)
  end_date: string | null;
  year: number | null;
  draw_url: string | null;
  schedule_url: string | null;
};

export type LegacyDraw = {
  rounds: { label: string; matches: { position: number; player1: string | null; player2: string | null; winner: string | null; score: string }[] }[];
  champion: string | null;
  // итоговые турниры: группы, полуфиналы и финал (лист читает свой парсер)
  finals?: FinalsStage[];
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
  differences?: { key: string; match_id: number; label: string; ours: string; theirs: string }[]; // чем отличается от PDF или API
  compared_with?: string | null;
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

/** Загружает картинку на бэкенд и возвращает её постоянную ссылку. */
export async function uploadImage(file: File): Promise<string> {
  if (file.size > 5 * 1024 * 1024) throw new Error('Картинка больше 5 МБ');
  const data_base64 = await new Promise<string>((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).split(',')[1] || '');
    r.onerror = () => reject(new Error('Не удалось прочитать файл'));
    r.readAsDataURL(file);
  });
  const res = await api<{ id: number; path: string }>('/images', { method: 'POST', body: { content_type: file.type, data_base64 } });
  return `${window.location.origin}/api${res.path}`;
}

const MONTHS_NOM = ['Январь', 'Февраль', 'Март', 'Апрель', 'Май', 'Июнь', 'Июль', 'Август', 'Сентябрь', 'Октябрь', 'Ноябрь', 'Декабрь'];
const MONTHS_GEN = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'];

/** То же, что считает бэкенд: "12–26 января" и "Январь" из дат вида YYYY-MM-DD. */
export function previewDates(start: string, end: string): { dates: string; month: string } | null {
  if (!start) return null;
  const [, sm, sd] = start.split('-').map(Number);
  const month = MONTHS_NOM[sm - 1];
  if (!end || end === start) return { dates: `${sd} ${MONTHS_GEN[sm - 1]}`, month };
  const [, em, ed] = end.split('-').map(Number);
  const dates = sm === em ? `${sd}–${ed} ${MONTHS_GEN[sm - 1]}` : `${sd} ${MONTHS_GEN[sm - 1]} – ${ed} ${MONTHS_GEN[em - 1]}`;
  return { dates, month };
}

export const TAGS = ['ATP', 'WTA', 'ТБШ'] as const;

export type DailyMatch = {
  id: string;
  tournament: string | null;
  round: string | null;
  start_time: string | null; // "2027-01-20T12:30", время по Москве
  status: 'PLANNED' | 'LIVE' | 'COMPLETED' | 'CANCELLED' | string;
  player1: string | null;
  player2: string | null;
  player1_id: number | null;
  player2_id: number | null;
  score: string | null;
  winner: number | null;
  source: 'sheet' | 'api' | 'admin' | string;
  picks: number;
};

export type DailySummary = {
  tournaments: { name: string; year: number | null; count: number; first: string | null; last: string | null }[];
  years: number[];
  days: { day: string; count: number; open: number }[];
};

export const DAILY_STATUS: Record<string, string> = {
  PLANNED: 'Запланирован',
  LIVE: 'Идёт',
  COMPLETED: 'Завершён',
  CANCELLED: 'Отменён',
};

/** Этап итогового турнира (WTA/ATP Finals) из листа таблицы. */
export type FinalsStage = {
  stage: string; // GROUP_A | GROUP_B | SF | F
  title: string | null;
  players: string[];
  winners: string[];
  columns?: string[];
  table_rows?: { cells: string[]; wl: string }[];
};

type Picker = { user_id: number; username: string | null; name: string };
type PickResult = { rank: number | null; score: number | null; correct_picks: number | null };

/** Кто сделал прогноз на турнир. total — сколько матчей можно было заполнить. */
export type PicksList = {
  total: number;
  users: (Picker & PickResult & { picks: number; champion: string | null; updated_at: string | null })[];
};

export type PickState = 'hit' | 'miss' | 'out' | 'pending' | 'none' | 'bye';
export type PickMatch = {
  position: number; player1: string | null; player2: string | null;
  pick: string | null; winner: string | null; state: PickState; points: number;
};

/** Прогноз одного участника: rounds у обычной сетки, stages у итогового турнира. */
export type UserPicks = PickResult & {
  user: Picker;
  rounds: { label: string; matches: PickMatch[] }[];
  stages: {
    stage: string; title: string; winners: string[];
    picks: { name: string; state: 'hit' | 'miss' | 'pending'; points: number }[];
  }[];
};

/** Проверка ссылок турнира на сайте тура. *_auto: сервер умеет читать эту ссылку сам. */
export type SiteCheckState = {
  id: number;
  name: string;
  schedule_url: string | null;
  draw_url: string | null;
  schedule_auto: boolean;
  draw_auto: boolean;
  schedule_checked_at: string | null;
  schedule_error: string | null;
  draw_checked_at: string | null;
  draw_error: string | null;
  draw_diff: { round: string; position: number; side: number; site: string; ours: string | null }[] | null;
};

/** Загрузка сетки из PDF тура или API-Tennis (backend/services/draw_feed.py) */
export type DrawFeedState = {
  tournament_key: string | null;
  label: string | null;
  checked_at: string | null;
  loaded_at: string | null;
  error: string | null;
  issues: string[];
  differences: number;
  locked: number;
  source: 'pdf' | 'api' | null;
  off: boolean;
  file: { url: string; checked_at: string | null; waiting: boolean; error: string | null } | null; // null: у турнира нет известного PDF
};

export type ScheduleMatch = {
  id: number;
  tournament_id: number;
  day: string;
  court: string;
  position: number;
  round: string | null;
  player1: string;
  player2: string;
  kind: 'singles' | 'doubles';
  starts_at: string | null;
  expected_at: string | null; // starts_at, а у «следом» предыдущий матч на корте плюс 1,5 часа
  time_text: string | null;
  status: 'planned' | 'live' | 'finished' | 'cancelled';
  // что поменялось за последние двое суток: поле -> старое значение
  changes: Partial<Record<'day' | 'court' | 'starts_at' | 'time_text', string>> | null;
};

/** Готовый пост дня и то, чего не нашлось по-русски (ru: сокращённое имя, если есть только оно). */
export type SchedulePostData = { day: string; text: string; missing: { kind: 'player' | 'court'; en: string; ru: string }[] };

/** Google-таблица, куда сервер пишет расписание (backend/services/schedule_sheet.py). */
export type ScheduleSheetState = {
  url: string | null;
  tab: string;
  enabled: boolean;
  synced_at: string | null;
  error: string | null;
  missing: string[]; // игроки, которых нет на листе Players
  email: string | null; // почта сервера: ей нужен доступ редактора, если таблица закрыта
};

/** Посты с основными сетками для Telegram-канала (backend/services/draw_post.py). */
export type DrawPostsState = {
  on: boolean; // бот пишет этому админу
  channel: string | null;
  channel_title: string | null;
  template: string;
  default_template: string;
  fields: string[];
  bot: string;
};

export type DrawPostState = {
  state: 'new' | 'sent' | 'published' | 'skipped' | null;
  sent_at: string | null;
  published_at: string | null;
  error: string | null;
};

export type ScheduleData = { tournaments: SiteCheckState[]; matches: ScheduleMatch[] };

/** Сверка справочника с листом Players (backend/services/players_check.py). */
export type PlayerSheetOption = { en: string; full_ru: string; name_ru: string; country: string | null };
export type PlayerSheetItem = {
  id: number; name_en: string; name_ru: string | null; country: string | null; tour: string | null; options: PlayerSheetOption[];
};
export type PlayersSheetCheckData = {
  live: boolean; total: number; same: number; fix: PlayerSheetItem[]; doubt: PlayerSheetItem[]; absent: PlayerSheetItem[];
};

/** Игрок из расписания, которого нет в справочнике (backend/services/players_new.py). */
export type NewPlayerItem = {
  name: string;
  country: string | null;
  tour: 'ATP' | 'WTA' | null;
  ru: string; // пусто: русского имени не нашли
  source: 'sheet' | 'guess' | null;
  where: string;
  player: Player | null; // запись есть, но без русского имени
  similar: Player[];
};
