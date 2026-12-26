import { getLang } from '@/lib/lang';

// Сервер объясняет ошибки по-русски (backend/routers). На английском показываем перевод из этого списка,
// а незнакомый русский текст заменяем общим.
const EN: Record<string, string> = {
  'Турнир не найден': 'Tournament not found',
  'Выберите победителя в каждом полуфинале': 'Pick a winner in each semifinal',
  'Выберите чемпиона из своих финалистов': 'Pick the champion from your finalists',
  'Неизвестный этап': 'Unknown stage',
  'Прием прогнозов на этот этап закрыт': 'Picks for this stage are closed',
  'Не удалось сохранить': 'Couldn’t save',
  'Telegram не подтвердил вход, попробуй ещё раз': 'Telegram didn’t confirm the sign-in, please try again',
  'Вход через Яндекс ещё не настроен': 'Yandex sign-in isn’t set up yet',
  'Яндекс не подтвердил вход, попробуй ещё раз': 'Yandex didn’t confirm the sign-in, please try again',
  'Не удалось получить профиль Яндекса': 'Couldn’t get your Yandex profile',
  'Ответь на все основные вопросы': 'Answer all the main questions',
  'Сезон начался, предсказания уже закрыты': 'The season has started, predictions are closed',
  'Не получилось сохранить, попробуй ещё раз': 'Couldn’t save, please try again',
  'Карточка не найдена': 'Card not found',
  'Не получилось придумать код, попробуй ещё раз': 'Couldn’t create a room code, please try again',
  'Название не может быть пустым': 'The name can’t be empty',
  'В названии есть недопустимые слова, придумай другое': 'That name contains words we don’t allow, please choose another',
  'Комната не найдена': 'Room not found',
  'Слишком много новых комнат подряд, попробуй через час': 'Too many new rooms in a row, try again in an hour',
  'Не получилось создать комнату, попробуй ещё раз': 'Couldn’t create the room, please try again',
  'В комнате уже максимум участников': 'This room is already full',
  'Вход за задания ещё не открыт': 'Entry by tasks isn’t open yet',
  'Слишком часто, подожди минуту': 'Too many tries, wait a minute',
  'У тебя уже много заявок без ответа, дождись решения по ним': 'You already have many pending requests, wait for a reply first',
  'Создатель не может выйти: сначала передай комнату другому участнику или удали её':
    'The owner can’t leave: hand the room over to another member or delete it first',
  'Передать можно только другому участнику комнаты': 'You can only hand the room over to another member',
  'На свою комнату жаловаться нельзя': 'You can’t report your own room',
  'Заявка не найдена': 'Request not found',
  'Удалить комнату может только создатель': 'Only the owner can delete the room',
  'Убирать участников может только создатель': 'Only the owner can remove members',
  'Создателя убрать нельзя': 'The owner can’t be removed',
};

const PATTERNS: [RegExp, (...m: string[]) => string][] = [
  [/^Можно создать не больше (\d+) комнат/, (_, n) => `You can create up to ${n} rooms`],
  [/может только создатель$/, () => 'Only the owner can do this'],
  [/: выберите двух разных игроков$/, () => 'Pick two different players in each group'],
  [/^Этот ответ не подходит/, () => 'One of your answers doesn’t fit the question, please choose again'],
];

export function serverText(text: string): string {
  if (getLang() !== 'en' || !/[а-яё]/i.test(text)) return text;
  if (EN[text]) return EN[text];
  for (const [re, en] of PATTERNS) {
    const m = text.match(re);
    if (m) return en(...m);
  }
  return 'Something went wrong, please try again';
}
