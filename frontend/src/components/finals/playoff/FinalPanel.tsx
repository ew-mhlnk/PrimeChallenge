import styles from '../Finals.module.css';
import { Legend } from '../shared/Legend';
import { StageHint } from '../shared/StageHint';
import { championWord, pointsWord, samePlayer, stageLabel } from '../shared/helpers';
import { finalsToast } from '../shared/toast';
import { FinalsData } from '../shared/types';
import { BracketBoard, BracketLine, BracketSlot } from './BracketBoard';
import { slotState } from './slotState';
import { playerName } from '@/lib/names';
import { useT } from '@/hooks/useT';

interface FinalPanelProps {
  data: FinalsData;
  finalists: (string | null)[];
  champion: string | null;
  onSelect: (player: string) => void;
}

const TOPS = [90, 182];

const buildLines = (active: boolean): BracketLine[] => [
  { right: 75, top: 117, width: 19, height: 1, active },
  { right: 75, top: 209, width: 19, height: 1, active },
  { right: 75, top: 117, width: 1, height: 93, active },
  { right: 25, top: 163, width: 50, height: 1, active },
];

export const FinalPanel = ({ data, finalists, champion, onSelect }: FinalPanelProps) => {
  const t = useT();
  const { playoff, playoff_stage: stage, scoring, tag } = data;
  const editable = stage.state === 'open';
  const word = championWord(tag);
  const title = t(word === 'чемпиона' ? 'Чемпион' : 'Чемпионка', 'Champion');
  const results = Boolean(playoff.champion);
  const shown = playoff.finalists.length === 2 ? playoff.finalists : finalists;
  const guessed = results && samePlayer(playoff.champion, playoff.picked_champion);
  const displayedChampion = playoff.champion || champion;

  const slots: BracketSlot[] = [0, 1].map((index) => {
    const player = shown[index] || null;
    return {
      key: `final-${index}`,
      top: TOPS[index],
      tag: `${t('Ф', 'F')}${index + 1}`,
      label: player && playerName(player),
      placeholder: t(`Победитель полуфинала ${index + 1}`, `Winner of semifinal ${index + 1}`),
      state: slotState(player, champion, playoff.champion),
      onClick: () => {
        if (player) onSelect(player);
        else finalsToast(t('Сначала выберите победителей полуфиналов', 'Pick the semifinal winners first'));
      },
    };
  });

  let hint = '';
  if (results) hint = `${title}: ${guessed ? t('угадано', 'correct') : t('не угадано', 'missed')} · ${scoring.F} ${pointsWord(scoring.F)}`;
  else if (editable) hint = t(`Выберите ${word} турнира`, 'Pick the champion');
  else if (stage.state === 'closed') hint = t('Прогноз принят. Результаты появятся после матчей', 'Your picks are in. Results appear after the matches');

  return (
    <section className={styles.panel}>
      <StageHint stage={stage} hint={hint} points={results ? playoff.champion_points : null} />
      <BracketBoard
        slots={slots}
        lines={buildLines(Boolean(displayedChampion))}
        editable={editable}
        hasChampion={Boolean(displayedChampion)}
        onLocked={() => finalsToast(stageLabel(stage))}
      />
      {displayedChampion && (
        <div className={`${styles.championCard} ${results ? '' : styles.championCardPicked} ${guessed ? styles.championCardCorrect : ''}`}>
          <i>★</i>
          <div>
            <span>{results ? t(`${title} турнира`, 'Tournament champion') : t(`Ваш выбор: ${word}`, 'Your champion')}</span>
            <strong>{playerName(displayedChampion)}</strong>
          </div>
        </div>
      )}
      {results && (
        <p className={styles.summary}>
          {guessed
            ? t(`Вы угадали — +${playoff.champion_points} ${pointsWord(playoff.champion_points)}.`, `You got it right: +${playoff.champion_points} ${pointsWord(playoff.champion_points)}.`)
            : t(`Ваш выбор: ${playoff.picked_champion || '—'} — не угадано.`, `Your pick: ${playerName(playoff.picked_champion || '—')}. Missed.`)}
        </p>
      )}
      {shown.every(Boolean) && <Legend results={results} />}
    </section>
  );
};
