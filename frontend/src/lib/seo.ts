// Всё для поисковиков в одном месте: адрес сайта, ключевые слова, вопросы-ответы (RU и EN).
export const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL || 'https://tennischallenge.online').replace(/\/$/, '');
export const SITE_NAME = 'Теннисный челлендж · Prime Bracket';

export const KEYWORDS_RU = [
  'теннисный челлендж', 'прогнозы на теннис', 'прогнозы на теннис бесплатно', 'конкурс прогнозов теннис',
  'турнирная сетка теннис', 'угадай сетку турнира', 'фэнтези теннис', 'теннис онлайн игра',
  'прогнозы ATP', 'прогнозы WTA', 'теннис сегодня', 'матчи дня теннис', 'расписание теннис',
  'Большой шлем', 'Australian Open', 'Ролан Гаррос', 'Уимблдон', 'US Open', 'Мастерс 1000',
  'итоговый турнир ATP', 'итоговый турнир WTA', 'рейтинг прогнозистов', 'где смотреть теннис',
];

export const KEYWORDS_EN = [
  'tennis bracket challenge', 'tennis predictions', 'tennis bracket predictor', 'tennis pick em',
  'fantasy tennis', 'free tennis prediction game', 'ATP predictions', 'WTA predictions',
  'Grand Slam bracket', 'Australian Open bracket', 'Roland Garros bracket', 'Wimbledon bracket',
  'US Open bracket', 'Masters 1000', 'ATP Finals predictions', 'tennis leaderboard',
];

export const DESCRIPTION_RU =
  'Бесплатная игра-прогноз по теннису: заполняй сетки турниров ATP и WTA, угадывай победителей матчей дня, набирай очки и поднимайся в рейтинге. Большие шлемы, Мастерсы, итоговые турниры.';
export const DESCRIPTION_EN =
  'Free tennis prediction game: fill in ATP and WTA tournament brackets, pick winners of daily matches, earn points and climb the leaderboard. Grand Slams, Masters 1000 and the Finals.';

export type QA = { q: string; a: string };

export const FAQ_RU: QA[] = [
  { q: 'Что такое Теннисный челлендж?',
    a: 'Игра-прогноз по теннису. До старта турнира ты заполняешь сетку: кто пройдёт каждый раунд и кто станет чемпионом. За каждый угаданный матч начисляются очки, лучшие попадают в таблицу лидеров.' },
  { q: 'Это бесплатно? Нужно делать ставки?',
    a: 'Игра бесплатная, ставок и денег нет. Соревнуешься только за место в рейтинге.' },
  { q: 'Какие турниры есть в игре?',
    a: 'Турниры Большого шлема (Australian Open, Ролан Гаррос, Уимблдон, US Open), Мастерсы 1000, турниры 500 и 250, итоговые турниры ATP и WTA. Ещё есть «Матчи дня»: быстрые прогнозы на сегодняшние матчи.' },
  { q: 'Как начисляются очки?',
    a: 'Чем дальше раунд, тем дороже прогноз. На Большом шлеме угаданный финал стоит 20 очков, полуфинал 16, четвертьфинал 12. Полная таблица очков есть в правилах.' },
  { q: 'Как войти?',
    a: 'Через Telegram или Яндекс ID, регистрация не нужна. Через Telegram попадёшь в тот же аккаунт, что и в нашем Telegram-боте.' },
  { q: 'Где смотреть теннис в России?',
    a: 'С октября 2026 года турниры ATP в России эксклюзивно показывает онлайн-кинотеатр Okko. Смотри матчи там, а прогнозы на них делай здесь.' },
];

export const FAQ_EN: QA[] = [
  { q: 'What is Tennis Challenge?',
    a: 'A tennis prediction game. Before a tournament starts you fill in the bracket: who wins each round and who lifts the trophy. Every correct pick earns points, and the best players top the leaderboard.' },
  { q: 'Is it free? Do I have to bet?',
    a: 'It is completely free. No betting and no money, you only compete for a place on the leaderboard.' },
  { q: 'Which tournaments are included?',
    a: 'Grand Slams (Australian Open, Roland Garros, Wimbledon, US Open), Masters 1000, ATP/WTA 500 and 250 events, and the ATP and WTA Finals. There are also Daily Matches: quick picks on today\'s matches.' },
  { q: 'How are points scored?',
    a: 'Later rounds are worth more. At a Grand Slam a correct final pick is worth 20 points, a semifinal 16, a quarterfinal 12. The full table is in the rules.' },
  { q: 'How do I sign in?',
    a: 'With Telegram or Yandex ID, no registration form. Signing in with Telegram uses the same account as our Telegram bot.' },
];

export function faqJsonLd(items: QA[]) {
  return {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: items.map((x) => ({ '@type': 'Question', name: x.q, acceptedAnswer: { '@type': 'Answer', text: x.a } })),
  };
}

export function appJsonLd(lang: 'ru' | 'en') {
  return {
    '@context': 'https://schema.org',
    '@graph': [
      { '@type': 'WebSite', '@id': `${SITE_URL}/#site`, url: SITE_URL, name: SITE_NAME,
        alternateName: ['Tennis Challenge', 'Prime Bracket', 'Теннисный челлендж'], inLanguage: ['ru', 'en'] },
      { '@type': 'WebApplication', name: lang === 'ru' ? 'Теннисный челлендж' : 'Tennis Challenge',
        url: lang === 'ru' ? `${SITE_URL}/login` : `${SITE_URL}/en`,
        applicationCategory: 'GameApplication', genre: 'Sports prediction', operatingSystem: 'Web, Telegram',
        inLanguage: lang, description: lang === 'ru' ? DESCRIPTION_RU : DESCRIPTION_EN,
        offers: { '@type': 'Offer', price: '0', priceCurrency: 'RUB' }, isPartOf: { '@id': `${SITE_URL}/#site` } },
    ],
  };
}


// Список турниров для карты сайта и заголовков страниц (на сервере, с кэшем на час)
export type TournamentBrief = { id: number; name: string; dates?: string; type?: string; status?: string;
  surface?: string; description?: string; image_url?: string; tag?: string };

export async function fetchTournaments(): Promise<TournamentBrief[]> {
  const api = (process.env.API_URL || '').replace(/\/$/, '');
  if (!api) return [];
  try {
    const r = await fetch(`${api}/tournaments`, { next: { revalidate: 3600 } });
    if (!r.ok) { console.error("fetchTournaments status", r.status); return []; }
    return (await r.json()) as TournamentBrief[];
  } catch (e) { console.error("fetchTournaments", e); return []; }
}
