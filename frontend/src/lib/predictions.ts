import type { Lang } from '@/lib/predictionsText';

// Предсказания на сезон: типы ответов /api/predictions и цвета вопросов.

export const SEASON = 2027;
/** До первого матча сезона опрос стоит на главной вместо «Матчей дня». Та же дата: CLOSES_AT в backend/routers/predictions.py */
export const POLL_CLOSES_AT = Date.parse('2027-01-01T02:00:00Z');

/** Для первого показа; окончательно решает сервер (is_open) */
export const pollIsOpen = () => Date.now() < POLL_CLOSES_AT;

export type Side = 'm' | 'w';
export const SIDES: Side[] = ['m', 'w'];

export type Player = {
  key: string; en: string; name: string; short: string; short_en: string; country: string;
  order: number; slam: boolean; top10: boolean;
};
export type Question = {
  key: string; title: string; title_en: string; short: string; short_en: string; exclude: 'slam' | 'top10' | null; nobody: boolean;
  /** Только игроки этой страны */
  country?: string | null;
  /** Только первые N рейтинга */
  top?: number | null;
  /** Только те, кто ниже этого места */
  below?: number | null;
  /** Готовые варианты вместо выбора игроков: ответ один, лежит под ключом one */
  options?: { key: string; name: string; name_en?: string }[] | null;
  /** Ответ видит только сам игрок, на карточку он не попадает */
  private?: boolean;
};
export type Slot = Side | 'one';
export type Answers = Record<string, Partial<Record<Slot, string>>>;
export type Mine = { code: string; answers: Answers; updated_at: string };
export type Poll = {
  season: number; closes_at: string; is_open: boolean;
  /** questions обязательны, extra можно пропустить */
  questions: Question[]; extra: Question[]; players: Record<Side, Player[]>; mine: Mine | null;
};
export type PollStatus = { is_open: boolean; done: boolean; left: number };

export type CardAnswer = { name: string; country: string | null };
export type Card = {
  season: number; name: string; version: number;
  rows: { key: string; title: string; m: CardAnswer; w: CardAnswer }[];
  extras: { key: string; title: string; values: string[] }[];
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
/** Плашка дополнительных ответов на баннере */
export const EXTRA_PLATE = { bg: '#FD2652', fg: '#0B0E14' };
export const plateOf = (i: number) => PLATES[i % PLATES.length];

/** Язык карточки — язык того, кто ей делится. Без пометки русская, как в первых ссылках */
const langQuery = (lang: Lang) => (lang === 'en' ? '&lang=en' : '');

/** Версия в адресе меняется вместе с ответами, поэтому мессенджер не покажет старую картинку */
export const cardPath = (code: string, version: number, lang: Lang) => `/predictions/${code}?v=${version}${langQuery(lang)}`;
export const imagePath = (code: string, format: 'story' | 'link', version: number, lang: Lang) =>
  `/predictions/${code}/image?format=${format}&v=${version}${langQuery(lang)}`;
export const versionOf = (mine: Mine) => Math.floor(Date.parse(mine.updated_at) / 1000);
