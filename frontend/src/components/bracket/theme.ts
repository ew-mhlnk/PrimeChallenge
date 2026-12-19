import { Tournament } from '@/types';
import { tourOf } from '../home/shared';

// Цвет тура ведёт весь экран сетки (макеты 03a фиолетовый WTA и 03b синий ATP)
export type Accent = {
  tour: 'ATP' | 'WTA';
  // Подпись тега тура: ATP, WTA или ТБШ (золотой, как в календаре)
  label: string;
  labelCls: string;
  fill: string;
  text: string;
  grad: string;
};

export function accentOf(t: Pick<Tournament, 'type' | 'tag' | 'name'>): Accent {
  const slam = /ТБШ|SLAM|GRAND/i.test(`${t.tag || ''} ${t.type || ''}`);
  // У турниров Большого шлема тур в названии: «Australian Open Ж» / «… М»
  const wta = slam ? /\sЖ$|WTA|женск/i.test(`${t.name || ''} ${t.type || ''}`) : tourOf(t) === 'WTA';
  const base = wta ? WTA : ATP;
  return slam
    ? { ...base, label: 'ТБШ', labelCls: 'bg-gradient-to-r from-[#FDF765] to-[#DAB07F] text-pc-on-accent' }
    : base;
}

const WTA: Accent = { tour: 'WTA', label: 'WTA', labelCls: 'bg-pc-wta text-pc-text', fill: 'bg-pc-wta', text: 'text-pc-wta', grad: 'bg-gradient-to-r from-[#7C3AED] to-[#9963F5]' };
const ATP: Accent = { tour: 'ATP', label: 'ATP', labelCls: 'bg-pc-atp text-pc-text', fill: 'bg-pc-atp', text: 'text-pc-atp', grad: 'bg-gradient-to-r from-[#1677FF] to-[#50A6F6]' };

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
