import { Lang } from '@/lib/lang';
import { plural } from '@/lib/plural';

// Тексты опроса, карточки и баннеров на двух языках. Вопросы и имена игроков приходят с сервера тоже на двух.


/** Сколько осталось до закрытия опроса: «8 дн 3 ч» */
function until(ms: number, [d, h, m]: [string, string, string]): string {
  const min = Math.max(1, Math.floor(ms / 60000));
  const days = Math.floor(min / 1440), hours = Math.floor(min / 60), rest = min % 60;
  if (days >= 2) return `${days}${d} ${hours % 24}${h}`;
  return hours > 0 ? `${hours}${h} ${rest}${m}` : `${rest}${m}`;
}

const ru = {
  // Блок на главной
  section: 'Предсказания на сезон', guess: 'Угадай, как пройдёт сезон', ready: 'Все ответы приняты',
  more: (n: number) => `Ещё ${n} ${plural(n, 'вопрос', 'вопроса', 'вопросов')} для тебя`,
  opened: 'Ответы принимаем', editable: 'Можно менять', left: (ms: number) => `ещё ${until(ms, [' дн', ' ч', ' мин'])}`,
  answer: 'Ответить', share: 'Поделиться',
  // Опрос
  short: 'Предсказания', title: (year: number) => `Предсказания на ${year}`,
  step: (n: number, all: number) => `Вопрос ${n} из ${all}`, sides: { m: 'М', w: 'Ж' }, sideNames: { m: 'Мужчины', w: 'Женщины' },
  choose: 'Выбрать', chooseLabel: 'выбрать игрока', nobody: 'Никто', private: 'Этот ответ видишь только ты: на карточку он не попадёт',
  back: 'Назад', next: 'Дальше', skip: 'Пропустить', finish: 'Получить карточку', saving: 'Сохраняем…', close: 'Закрыть',
  search: 'Найти игрока', rank: (n: number) => `№ ${n}`, notFound: 'Такого игрока в списке нет', moreBySearch: 'Остальных игроков найдёшь через поиск',
  hasSlam: 'У этого игрока уже есть титул Большого шлема', wasTop10: 'Этот игрок уже был в топ-10',
  login: 'Чтобы сохранить предсказания, нужен аккаунт. Ответы не потеряются.',
  closed: 'Сезон начался, предсказания уже закрыты', home: 'На главную', loadFail: 'Не получилось загрузить опрос', retry: 'Попробовать ещё раз',
  offline: 'Нет связи, попробуй ещё раз', saveFail: 'Не получилось сохранить, попробуй ещё раз',
  // Готовая карточка
  accepted: 'Предсказания приняты', acceptedText: 'Отправь друзьям и сравни, кто лучше чувствует сезон. В конце года сверим ответы.',
  cardAlt: 'Карточка с твоими предсказаниями', copied: 'Ссылка скопирована', shareFail: 'Не получилось поделиться', inBot: 'Бот прислал тебе картинку, перешли её друзьям',
  story: 'В сторис', download: 'Скачать', preparing: 'Готовим…', downloadFail: 'Не получилось скачать картинку',
  answerMore: (n: number) => `Ответить ещё на ${n} ${plural(n, 'вопрос', 'вопроса', 'вопросов')}`, edit: 'Изменить ответы',
  shareText: (year: number) => `Мои предсказания на ${year} год в Теннисном челлендже. Сделай свои, в конце года сверим`,
  // Страница по ссылке
  app: 'Теннисный челлендж', cardTitle: (name: string, year: number) => (name ? `${name}: предсказания на ${year} год` : `Предсказания на ${year} год`),
  cardText: 'Сделай свои предсказания в Теннисном челлендже, а в конце года сверим, кто угадал.',
  makeYours: 'Сделать свои предсказания', play: 'Играть в Теннисный челлендж',
  // Баннеры
  my: 'Мои предсказания на', yours: 'Сделай свои предсказания',
};

const en: typeof ru = {
  section: 'Season predictions', guess: 'Guess how the season will go', ready: 'All your answers are in',
  more: (n) => `${n} more ${n === 1 ? 'question' : 'questions'} for you`,
  opened: 'Answers close in', editable: 'You can edit for', left: (ms) => until(ms, ['d', 'h', 'min']),
  answer: 'Answer', share: 'Share',
  short: 'Predictions', title: (year) => `Predictions for ${year}`,
  step: (n, all) => `Question ${n} of ${all}`, sides: { m: 'M', w: 'W' }, sideNames: { m: 'Men', w: 'Women' },
  choose: 'Choose', chooseLabel: 'choose a player', nobody: 'No one', private: 'Only you can see this answer: it won’t appear on your card',
  back: 'Back', next: 'Next', skip: 'Skip', finish: 'Get my card', saving: 'Saving…', close: 'Close',
  search: 'Find a player', rank: (n) => `No. ${n}`, notFound: 'No such player on the list', moreBySearch: 'Use search to find everyone else',
  hasSlam: 'This player already has a Grand Slam title', wasTop10: 'This player has already been in the top 10',
  login: 'You need an account to save your predictions. Your answers will be kept.',
  closed: 'The season has started, predictions are closed', home: 'Go to home', loadFail: 'Couldn’t load the questions', retry: 'Try again',
  offline: 'No connection, please try again', saveFail: 'Couldn’t save, please try again',
  accepted: 'Your predictions are in', acceptedText: 'Send them to friends and see who reads the season best. We’ll check the answers at the end of the year.',
  cardAlt: 'Card with your predictions', copied: 'Link copied', shareFail: 'Couldn’t share', inBot: 'The bot sent you the picture, forward it to your friends',
  story: 'To Stories', download: 'Download', preparing: 'Preparing…', downloadFail: 'Couldn’t download the image',
  answerMore: (n) => `Answer ${n} more ${n === 1 ? 'question' : 'questions'}`, edit: 'Edit answers',
  shareText: (year) => `My tennis predictions for ${year} on Tennis Challenge. Make yours and we’ll check them at the end of the year`,
  app: 'Tennis Challenge', cardTitle: (name, year) => (name ? `${name}: tennis predictions for ${year}` : `Tennis predictions for ${year}`),
  cardText: 'Make your own predictions on Tennis Challenge, and at the end of the year we’ll see who got it right.',
  makeYours: 'Make your predictions', play: 'Play Tennis Challenge',
  my: 'My predictions for', yours: 'Make your predictions',
};

export const TEXTS: Record<Lang, typeof ru> = { ru, en };
