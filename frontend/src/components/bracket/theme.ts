import { Tournament } from '@/types';
import { tourOf } from '../home/shared';
import { tr } from '@/lib/lang';
import { isTeamEvent } from '@/lib/teamEvent';

// Цвет тура ведёт весь экран сетки (макеты 03a фиолетовый WTA и 03b синий ATP)
export type Accent = {
  tour: 'ATP' | 'WTA';
  // Подпись тега тура: ATP, WTA, ТБШ (золотой, как в календаре) или «Сборные» у United Cup
  label: string;
  labelCls: string;
  fill: string;
  text: string;
  grad: string;
  team?: boolean; // United Cup: играют страны
};

export function accentOf(t: Pick<Tournament, 'type' | 'tag' | 'name'>): Accent {
  if (isTeamEvent(t)) return { ...ATP, label: tr('Сборные', 'Teams'), team: true };
  const slam = /ТБШ|SLAM|GRAND/i.test(`${t.tag || ''} ${t.type || ''}`);
  // У турниров Большого шлема тур в названии: «Australian Open Ж» / «… М»
  const wta = slam ? /\sЖ$|WTA|женск/i.test(`${t.name || ''} ${t.type || ''}`) : tourOf(t) === 'WTA';
  const base = wta ? WTA : ATP;
  return slam
    ? { ...base, label: tr('ТБШ', 'SLAM'), labelCls: 'bg-gradient-to-r from-[#FDF765] to-[#DAB07F] text-pc-on-accent' }
    : base;
}

const WTA: Accent = { tour: 'WTA', label: 'WTA', labelCls: 'bg-pc-wta text-pc-text', fill: 'bg-pc-wta', text: 'text-pc-wta', grad: 'bg-gradient-to-r from-[#7C3AED] to-[#9963F5]' };
const ATP: Accent = { tour: 'ATP', label: 'ATP', labelCls: 'bg-pc-atp text-pc-text', fill: 'bg-pc-atp', text: 'text-pc-atp', grad: 'bg-gradient-to-r from-[#1677FF] to-[#50A6F6]' };

// «R128» → «R-128», как в макете
export function roundLabel(r: string): string {
  if (r === 'Champion') return tr('Чемпион', 'Champion');
  const m = r.match(/^R-?(\d+)$/i);
  return m ? `R-${m[1]}` : r;
}

// «До закрытия: 1 д. 2 ч.»
export function closeText(ms: number): string {
  const min = Math.max(0, Math.floor(ms / 60000));
  const d = Math.floor(min / 1440);
  const h = Math.floor((min % 1440) / 60);
  const m = min % 60;
  if (d > 0) return tr(`${d} д. ${h} ч.`, `${d}d ${h}h`);
  if (h > 0) return tr(`${h} ч. ${m} мин.`, `${h}h ${m}min`);
  return tr(`${Math.max(m, 1)} мин.`, `${Math.max(m, 1)} min`);
}

// Флаг страны лежит в начале имени игрока эмодзи («🇷🇺 Д. Медведев (1)»).
// Достаём код страны для картинки /flags/XX.svg и имя без флага.
const SUBDIVISIONS: Record<string, string> = { gbeng: 'GB-ENG', gbsct: 'GB-SCT', gbwls: 'GB-WLS', gbnir: 'GB-NIR' };

export function splitFlag(raw?: string | null): { code: string | null; name: string } {
  const s = (raw || '').trimStart();
  const cps = Array.from(s);
  const ri = (c?: string) => { const p = c?.codePointAt(0) ?? 0; return p >= 0x1f1e6 && p <= 0x1f1ff ? String.fromCharCode(p - 0x1f1e6 + 65) : null; };
  const a = ri(cps[0]);
  const b = ri(cps[1]);
  if (a && b) return { code: a + b, name: cps.slice(2).join('').trim() };
  // Англия, Шотландия, Уэльс: 🏴 и теговые символы
  if (cps[0] === '\u{1F3F4}') {
    let tag = '';
    let i = 1;
    for (; i < cps.length; i++) {
      const p = cps[i].codePointAt(0) ?? 0;
      if (p === 0xe007f) { i++; break; }
      if (p >= 0xe0061 && p <= 0xe007a) tag += String.fromCharCode(p - 0xe0000);
      else break;
    }
    return { code: SUBDIVISIONS[tag] || null, name: cps.slice(i).join('').trim() };
  }
  return { code: null, name: s.trim() };
}
