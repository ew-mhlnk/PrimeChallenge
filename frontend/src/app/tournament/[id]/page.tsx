'use client';

import { use } from 'react';
import ActiveBracket from '@/components/bracket/ActiveBracket';
import ClosedBracket from '@/components/bracket/ClosedBracket';
import PlannedTournamentView from '@/components/tournament/PlannedTournamentView';
import FinalsTournament from '@/components/finals/FinalsTournament';
import { isFinalsTournament } from '@/components/finals/shared/helpers';
import { EmptyState } from '@/components/home/shared';
import { useTournament } from '@/hooks/useTournament';
import { useT } from '@/hooks/useT';

export default function TournamentPage({ params }: { params: Promise<{ id: string }> }) {
  const t = useT();
  const { id } = use(params);
  const { tournament, failed, retry } = useTournament(id);

  if (!tournament) {
      return (
        <div className="flex min-h-dvh items-center justify-center bg-pc-base px-4 font-onest text-pc-text">
          {failed
            ? <EmptyState bare text={t('Не удалось загрузить турнир', 'Couldn’t load the tournament')} action={{ label: t('Повторить', 'Try again'), onClick: retry }} />
            : <span className="size-8 animate-spin rounded-full border-2 border-pc-chip border-t-pc-text" aria-label={t('Загрузка турнира', 'Loading tournament')} />}
        </div>
      );
  }

  // Итоговые турниры живут на своем экране, этапы открываются по датам из листа
  if (isFinalsTournament(tournament)) {
      return <div className="bg-pc-base"><FinalsTournament tournamentId={id} tag={tournament.tag} /></div>;
  }

  if (tournament.status === 'PLANNED') return <PlannedTournamentView tournament={tournament} />;
  if (tournament.status === 'ACTIVE') return <ActiveBracket tournament={tournament} />;
  return <ClosedBracket tournament={tournament} />;  // CLOSED / COMPLETED
}
