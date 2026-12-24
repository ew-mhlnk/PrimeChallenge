import { Tournament } from '@/types';
import { FinalsGroup, FinalsStage } from './types';
import { tr } from '@/lib/lang';
import { locale } from '@/lib/dates';
import { plural } from '@/lib/plural';

export const isFinalsTournament = (tournament?: Pick<Tournament, 'type'> | null) =>
  (tournament?.type || '').trim().toUpperCase() === 'FINALS';

// Та же логика, что normalize_name на бэкенде: посев и флаг не влияют на сравнение
export const normalizeName = (name?: string | null) =>
  (name || '')
    .replace(/\s*\(.*?\)/g, '')
    .replace(/[^\p{L}\p{N}_]/gu, '')
    .toLowerCase();

export const samePlayer = (a?: string | null, b?: string | null) => {
  const left = normalizeName(a);
  return Boolean(left) && left === normalizeName(b);
};

export const includesPlayer = (list: string[], name?: string | null) =>
  list.some((item) => samePlayer(item, name));

const formatDate = (value: string) =>
  new Intl.DateTimeFormat(locale(), {
    day: 'numeric',
    month: 'long',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Europe/Moscow',
  }).format(new Date(value)).replace(/ (в|at) /, ', ');

export const stageLabel = (stage: FinalsStage) => {
  if (stage.state === 'open' && stage.closes_at) {
    return tr(`Выбор открыт до ${formatDate(stage.closes_at)} МСК`, `Picks open until ${formatDate(stage.closes_at)} Moscow time`);
  }
  if (stage.state === 'waiting') {
    return stage.opens_at
      ? tr(`Откроется ${formatDate(stage.opens_at)} МСК`, `Opens ${formatDate(stage.opens_at)} Moscow time`)
      : tr('Этап пока не открыт', 'This stage isn’t open yet');
  }
  if (stage.state === 'closed') return tr('Прием прогнозов закрыт, ждем результаты', 'Picks are closed, waiting for results');
  return tr('Этап завершен', 'Stage finished');
};

export const pointsWord = (value: number) => tr(plural(value, 'очко', 'очка', 'очков'), value === 1 ? 'point' : 'points');

/** Названия групп пишутся в таблице по-русски, на английском группы просто A и B */
export const groupTitle = (group: Pick<FinalsGroup, 'title' | 'stage'>) =>
  tr(group.title, /[а-яё]/i.test(group.title) ? `Group ${group.stage.slice(-1)}` : group.title);

// Тег сравниваем без учета регистра и пробелов: 'wta ' тоже считается WTA
export const finalsTag = (tag?: string) => (tag || '').trim().toUpperCase();

const LOGOS: Record<string, string> = {
  WTA: '/images/finals/wta-finals-logo.png',
  ATP: '/images/finals/atp-finals-logo.png',
};

export const finalsLogo = (tag?: string, imageUrl?: string) =>
  LOGOS[finalsTag(tag)] || imageUrl || null;

// Картинка справа на карточке главной: у WTA кубок, у ATP логотип турнира
export const finalsTrophy = (tag?: string, imageUrl?: string) =>
  (finalsTag(tag) === 'WTA' ? '/images/finals/wta-trophie.png' : finalsLogo(tag, imageUrl));

export const championWord = (tag?: string) => (finalsTag(tag) === 'ATP' ? 'чемпиона' : 'чемпионку');
