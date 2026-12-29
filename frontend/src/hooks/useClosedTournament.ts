'use client';

import { useMemo, useState } from 'react';
import { Tournament, BracketMatch } from '@/types';
import { pickRound } from '@/hooks/useTournament';

type BracketRoundMap = { [roundName: string]: BracketMatch[]; };

const NONE: BracketRoundMap = {};

// Строит полную структуру сетки для зрителей (скелет)
function buildTrueBracket(data: Tournament): BracketRoundMap {
  const tb: BracketRoundMap = {};
  const rList = data.rounds || [];
  const draws = data.true_draws || [];
  
  const matchCounts: Record<string, number> = {
      "R128": 64, "R64": 32, "R32": 16, "R16": 8, 
      "QF": 4, "SF": 2, "F": 1, "Champion": 1
  };

  rList.forEach(r => {
      tb[r] = [];
      const count = matchCounts[r] || 0;
      for (let i = 1; i <= count; i++) {
          tb[r].push({
             id: `placeholder_${r}_${i}`,
             match_number: i,
             round: r,
             player1: { name: 'TBD' },
             player2: { name: 'TBD' },
             actual_winner: null,
             predicted_winner: null,
             scores: [],
             source_matches: []
          });
      }
  });

  draws.forEach(d => {
      if (tb[d.round]) {
          const match = tb[d.round].find(m => m.match_number === d.match_number);
          if (match) {
              match.id = `${data.id}_${d.round}_${d.match_number}`;
              match.player1 = { name: d.player1 || 'TBD' };
              match.player2 = { name: d.player2 || 'TBD' };
              match.actual_winner = d.winner;
              match.scores = [d.set1, d.set2, d.set3, d.set4, d.set5].filter(s => s) as string[];
          }
      }
  });
  
  return tb;
}

/** Закрытая сетка (своя или другого игрока): прогноз приходит с сервера уже раскрашенным, реальную собираем здесь. */
export function useClosedTournament(tournament: Tournament) {
  const rounds = tournament.rounds || [];
  const hasPicks = !!tournament.has_picks;
  const trueBracket = useMemo(() => buildTrueBracket(tournament), [tournament]);

  // Со своим прогнозом начинаем со второго раунда, а если всего 8 участников, то с первого
  const [initialRound] = useState(hasPicks && rounds.length > 1 && rounds[0] !== 'QF' ? rounds[1] : null);
  const [chosenRound, setSelectedRound] = useState<string | null>(null);
  const selectedRound = pickRound(rounds, chosenRound ?? initialRound, tournament.starting_round);

  return { userBracket: tournament.bracket || NONE, trueBracket, hasPicks, selectedRound, setSelectedRound, rounds };
}
