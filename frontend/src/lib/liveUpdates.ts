// Живое обновление: пока экран открыт, раз в 30 секунд спрашиваем у сервера версии данных этого экрана
// (backend/routers/updates.py). Ответ крошечный; сами данные перезапрашиваются, только когда версия изменилась.

const CHECK_MS = 30_000;

/** От каких тем зависит запрос. Пустой список — экран обновляется только при открытии и возврате в приложение. */
export function topicsOf(url: string): string[] {
  const [path, query] = url.split('?');
  if (path === '/api/tournaments' || path === '/api/tournaments/progress') return ['tournaments'];
  if (path === '/api/leaderboard/list') return ['tournaments', 'scores'];
  if (path === '/api/daily/matches') {
    const day = new URLSearchParams(query).get('target_date');
    return day ? [`d${day}`] : [];
  }
  const tournament = path.match(/^\/api\/tournament\/(\d+)(\/|$)/);
  if (tournament) return [`t${tournament[1]}`];
  if (/^\/api\/(leaderboard|daily\/leaderboard|users\/profile)(\/|$)/.test(path)) return ['scores'];
  if (/^\/api\/rooms\/(rating|[^/]+\/leaderboard)$/.test(path)) return ['scores'];
  return [];
}

// Эти ответы сервер берёт из своего кэша, и первый запрос может застать ещё старый: повторяем при следующей проверке
const CACHED_ON_SERVER = ['tournaments', 'scores'];

const open = new Map<string, number>();  // тема -> сколько запросов на экране от неё зависят
const versions = new Map<string, string>();
let onOpen: (() => void) | null = null;

/** Запрос появился на экране. Возвращает функцию, которую надо вызвать, когда он с экрана ушёл. */
export function watchUrl(url: string): () => void {
  const topics = topicsOf(url);
  topics.forEach((t) => open.set(t, (open.get(t) ?? 0) + 1));
  if (topics.some((t) => !versions.has(t))) onOpen?.();
  return () => topics.forEach((t) => {
    const left = (open.get(t) ?? 1) - 1;
    if (left > 0) open.set(t, left);
    else open.delete(t);
  });
}

/** Запустить проверку. onChange получает темы, которые изменились. */
export function startLiveUpdates(onChange: (changed: Set<string>) => void): () => void {
  let again = new Set<string>();
  let first: ReturnType<typeof setTimeout> | undefined;
  let stopped = false;

  const check = async () => {
    const topics = [...open.keys()];
    if (!topics.length || document.visibilityState !== 'visible') return;
    let fresh: Record<string, string>;
    try {
      const r = await fetch(`/api/updates?topics=${topics.join(',')}`, { cache: 'no-store' });
      if (!r.ok) return;
      fresh = await r.json();
    } catch {
      return;  // нет сети: спросим в следующий раз
    }
    if (stopped) return;
    const changed = new Set(Object.keys(fresh).filter((t) => versions.has(t) && versions.get(t) !== fresh[t]));
    Object.entries(fresh).forEach(([t, v]) => versions.set(t, v));
    const refresh = new Set([...changed, ...again]);
    again = new Set(CACHED_ON_SERVER.filter((t) => changed.has(t)));
    if (refresh.size) onChange(refresh);
  };

  // Первая версия нужна сразу, чтобы было с чем сравнивать. Запросы одного экрана собираем в одну проверку
  onOpen = () => { clearTimeout(first); first = setTimeout(check, 0); };
  if (open.size) onOpen();
  const timer = setInterval(check, CHECK_MS);
  return () => { stopped = true; onOpen = null; clearTimeout(first); clearInterval(timer); };
}
