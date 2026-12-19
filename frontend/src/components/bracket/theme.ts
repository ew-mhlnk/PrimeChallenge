import { Tournament } from '@/types';
import { tourOf } from '../home/shared';

// Цвет тура ведёт весь экран сетки (макеты 03a фиолетовый WTA и 03b синий ATP)
export type Accent = {
  tour: 'ATP' | 'WTA';
  fill: string;
  text: string;
  grad: string;
};

export function accentOf(t: Pick<Tournament, 'type' | 'tag' | 'name'>): Accent {
  return tourOf(t) === 'WTA'
    ? { tour: 'WTA', fill: 'bg-pc-wta', text: 'text-pc-wta', grad: 'bg-gradient-to-r from-[#7C3AED] to-[#9963F5]' }
    : { tour: 'ATP', fill: 'bg-pc-atp', text: 'text-pc-atp', grad: 'bg-gradient-to-r from-[#1677FF] to-[#50A6F6]' };
}

// «R128» → «R-128», как в макете
export function roundLabel(r: string): string {
  if (r === 'Champion') return 'Чемпион';
  const m = r.match(/^R-?(\d+)$/i);
  return m ? `R-${m[1]}` : r;
}

// «До закрытия: 1 д. 2 ч.»
export function closeText(ms: number): string {
  const min = Math.max(0, Math.floor(ms / 60000));
  const d = Math.floor(min / 1440);
  const h = Math.floor((min % 1440) / 60);
  const m = min % 60;
  if (d > 0) return `${d} д. ${h} ч.`;
  if (h > 0) return `${h} ч. ${m} мин.`;
  return `${Math.max(m, 1)} мин.`;
}
