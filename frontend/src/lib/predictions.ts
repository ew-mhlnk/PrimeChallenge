// Предикты на сезон: типы ответов /api/predictions и цвета вопросов.

export const SEASON = 2027;
/** До первого матча сезона опрос стоит на главной вместо «Матчей дня». Та же дата: CLOSES_AT в backend/routers/predictions.py */
export const POLL_CLOSES_AT = Date.parse('2027-01-01T02:00:00Z');

/** Для первого показа; окончательно решает сервер (is_open) */
export const pollIsOpen = () => Date.now() < POLL_CLOSES_AT;

export type Side = 'm' | 'w';
export const SIDES: { key: Side; label: string; tour: 'ATP' | 'WTA' }[] = [
  { key: 'm', label: 'М', tour: 'ATP' },
  { key: 'w', label: 'Ж', tour: 'WTA' },
];

export type Player = {
  key: string; en: string; name: string; short: string; country: string;
  order: number; slam: boolean; top10: boolean;
};
export type Question = { key: string; title: string; short: string; exclude: 'slam' | 'top10' | null; nobody: boolean };
export type Answers = Record<string, Partial<Record<Side, string>>>;
export type Mine = { code: string; answers: Answers; updated_at: string };
export type Poll = {
  season: number; closes_at: string; is_open: boolean;
  questions: Question[]; players: Record<Side, Player[]>; mine: Mine | null;
};
export type PollStatus = { is_open: boolean; done: boolean };

export type CardAnswer = { name: string; country: string | null };
export type Card = {
  season: number; name: string; version: number;
  rows: { key: string; title: string; m: CardAnswer; w: CardAnswer }[];
};

export const NOBODY = 'nobody';

// У каждого вопроса своя плашка: одинаковая в опросе и на баннере. Цвета из токенов pc.*,
// onFg — текст на выбранном ответе, где фоном становится fg
export const PLATES = [
  { bg: '#B8F227', fg: '#0B0E14', onFg: '#F2F5FA' },
  { bg: '#1677FF', fg: '#F2F5FA', onFg: '#0B0E14' },
  { bg: '#F2F5FA', fg: '#0B0E14', onFg: '#F2F5FA' },
  { bg: '#7C3AED', fg: '#F2F5FA', onFg: '#0B0E14' },
];
export const plateOf = (i: number) => PLATES[i % PLATES.length];

/** Версия в адресе меняется вместе с ответами, поэтому мессенджер не покажет старую картинку */
export const cardPath = (code: string, version: number) => `/predictions/${code}?v=${version}`;
export const imagePath = (code: string, format: 'story' | 'link', version: number) =>
  `/predictions/${code}/image?format=${format}&v=${version}`;
export const versionOf = (mine: Mine) => Math.floor(Date.parse(mine.updated_at) / 1000);
