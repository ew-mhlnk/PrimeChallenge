import styles from '../Finals.module.css';
import type { Pair } from '@/lib/lang';
import { tr } from '@/lib/lang';

const PREDICT: { label: Pair; className: string }[] = [
  { label: ['Ваш выбор', 'Your pick'], className: styles.legendPicked },
  { label: ['Не выбрано', 'Not picked'], className: styles.legendEmpty },
];

const RESULTS: { label: Pair; className: string }[] = [
  { label: ['Угадано', 'Correct'], className: styles.legendCorrect },
  { label: ['Не угадано', 'Missed'], className: styles.legendWrong },
  { label: ['Прошел дальше', 'Advanced'], className: styles.legendAdvanced },
];

export const Legend = ({ results }: { results: boolean }) => (
  <div className={styles.legend}>
    {(results ? RESULTS : PREDICT).map((item) => (
      <span key={item.label[0]} className={styles.legendItem}>
        <i className={item.className} />
        {tr(...item.label)}
      </span>
    ))}
  </div>
);
