'use client';

import { getAuthSync } from '@/lib/auth';
import { use, useEffect, useState, useRef } from 'react';
import ActiveBracket from '@/components/bracket/ActiveBracket';
import ClosedBracket from '@/components/bracket/ClosedBracket';
import PlannedTournamentView from '@/components/tournament/PlannedTournamentView';
import FinalsTournament from '@/components/finals/FinalsTournament';
import { isFinalsTournament } from '@/components/finals/shared/helpers';
import { useTournamentContext } from '@/context/TournamentContext';
import { Tournament } from '@/types';

export default function TournamentPage({ params }: { params: Promise<{ id: string }> }) {
  const resolvedParams = use(params);
  const id = resolvedParams.id;
  const { getTournamentData, loadTournament } = useTournamentContext();
  
  const cachedData = getTournamentData(id);
  const [fullData, setFullData] = useState<Tournament | null>(cachedData);
  const hasFetched = useRef(false);

  useEffect(() => {
      const fetchFreshData = async () => {
          const initData = typeof window !== 'undefined' ? getAuthSync() : '';
          const freshData = await loadTournament(id, initData || '');
          if (freshData) {
              setFullData(freshData);
          }
      };

      if (!hasFetched.current) {
          hasFetched.current = true;
          fetchFreshData();
      }
  }, [id, loadTournament]);

  if (!fullData) {
      return (
        <div className="flex min-h-dvh items-center justify-center bg-pc-base font-onest">
            <span className="size-8 animate-spin rounded-full border-2 border-pc-chip border-t-pc-text" aria-label="Загрузка турнира" />
        </div>
      );
  }

  // Итоговые турниры живут на своем экране, этапы открываются по датам из листа
  if (isFinalsTournament(fullData)) {
      return <div className="bg-pc-base"><FinalsTournament tournamentId={id} tag={fullData.tag} /></div>;
  }

  const { status } = fullData;

  if (status === 'PLANNED') {
      return <PlannedTournamentView tournament={fullData} />;
  } 
  
  if (status === 'ACTIVE') {
      // ИСПРАВЛЕНО: Передаем только tournament
      return <ActiveBracket tournament={fullData} />;
  } 
  
  // CLOSED / COMPLETED
  // ИСПРАВЛЕНО: Передаем только tournament
  return <ClosedBracket tournament={fullData} />;
}