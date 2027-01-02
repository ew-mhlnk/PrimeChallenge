import { tr } from './lang';

// Корт и стадия из расписания с сайта тура. Переводим только номерные корты, Show Court 1 и арены остаются как есть.

export function courtName(raw: string): string {
  const n = raw.match(/^court (\d+)$/i);
  return n ? tr(`Корт ${n[1]}`, `Court ${n[1]}`) : raw;
}

export function stageName({ stage, group }: { stage: string | null; group: string | null }): string {
  if (group) return tr(`Группа ${group}`, `Group ${group}`);
  switch (stage) {
    case 'F': return tr('Финал', 'Final');
    case 'SF': return tr('Полуфинал', 'Semifinal');
    case 'QF': return tr('Четвертьфинал', 'Quarterfinal');
    case 'RR': return tr('Групповой этап', 'Round robin');
    case 'Q': return tr('Квалификация', 'Qualifying');
    default: {
      const n = stage?.match(/^R(\d+)$/)?.[1];
      return n ? tr(`1/${Number(n) / 2} финала`, `Round of ${n}`) : '';
    }
  }
}
