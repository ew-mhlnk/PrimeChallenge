'use client';

import { waitAuth } from '@/lib/auth';
import React, { createContext, useContext, useState, useEffect, useRef, ReactNode, useCallback } from 'react';
import { Tournament } from '@/types';

interface TournamentContextType {
  tournaments: Tournament[];
  isLoading: boolean;
  error: string | null;
  refreshTournaments: () => Promise<void>;
  getTournamentData: (id: string) => Tournament | null;
  loadTournament: (id: string, initData: string) => Promise<Tournament | null>;
  setSavedBracket: (id: string, bracket: Tournament['bracket']) => void;
}

// Интерфейс данных, приходящих с бэкенда
interface ApiTournament {
  id: number;
  name: string;
  dates?: string;
  status: string;
  type?: string;
  start?: string;
  close?: string;
  tag?: string;
  surface?: string;
  defending_champion?: string;
  description?: string;
  matches_count?: string;
  month?: string;
  image_url?: string; // <--- 1: Добавлено новое поле для изображения турнира
}

const TournamentContext = createContext<TournamentContextType | undefined>(undefined);

// Месяц турнира для календаря: 'MM.YYYY' (так же его собирает выбор месяца в календаре).
// В старой таблице встречаются '01.2026' и '1.2026', из админки приходит '01.2026'.
function normalizeMonth(m: string | null | undefined): string | null {
  if (!m) return null;
  const [mm, yy] = m.split('.').map(Number);
  return mm && yy ? `${String(mm).padStart(2, '0')}.${yy}` : m;
}

export const TournamentProvider = ({ children }: { children: ReactNode }) => {
  const [tournaments, setTournaments] = useState<Tournament[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [isLoaded, setIsLoaded] = useState(false);
  const [tournamentDetails, setTournamentDetails] = useState<Record<string, Tournament>>({});

  const fetchTournaments = useCallback(async () => {
    setIsLoading((prev) => !isLoaded ? true : prev);
    try {
      const initData = typeof window !== 'undefined' ? await waitAuth() : '';
      const headers: HeadersInit = {};
      if (initData) headers['Authorization'] = initData;

      const response = await fetch('/api/tournaments', { headers });
      if (!response.ok) throw new Error(`Ошибка: ${response.status}`);
      
      const data = await response.json();
      
      // Лог для отладки
      if (data.length > 0) {
        console.log("First tournament month:", data[0].month);
      }

      // Маппинг данных с бэкенда в локальный тип Tournament
      const mappedData: Tournament[] = data.map((item: ApiTournament) => ({
        id: item.id,
        name: item.name,
        dates: item.dates,
        status: item.status,
        type: item.type,
        start: item.start,
        close: item.close,
        tag: item.tag,
        surface: item.surface,
        defending_champion: item.defending_champion,
        description: item.description,
        matches_count: item.matches_count,
        month: normalizeMonth(item.month),
        image_url: item.image_url, // <--- 2: Переносим URL изображения турнира
        true_draws: [],
        user_picks: [],
        scores: [],
        rounds: [],
      })) as Tournament[];

      setTournaments(mappedData);
      setIsLoaded(true);
    } catch (err) {
      console.error(err);
      setError(err instanceof Error ? err.message : 'Ошибка');
    } finally {
      setIsLoading(false);
    }
  }, [isLoaded]);

  const getTournamentData = useCallback((id: string) => {
    return tournamentDetails[id] || null;
  }, [tournamentDetails]);

  // Сколько раз игрок сохранял сетку. Ответ, запрошенный до сохранения, уже устарел, и в кэш он не попадает.
  const savesRef = useRef<Record<string, number>>({});

  // Сетку сохранили: кладём её в кэш, чтобы при возврате на экран не показать (и не сохранить) старую
  const setSavedBracket = useCallback((id: string, bracket: Tournament['bracket']) => {
    savesRef.current[id] = (savesRef.current[id] || 0) + 1;
    setTournamentDetails((prev) => prev[id] ? { ...prev, [id]: { ...prev[id], bracket, has_picks: true } } : prev);
  }, []);

  const loadTournament = useCallback(async (id: string, initData: string) => {
    const saves = savesRef.current[id] || 0;
    try {
      const response = await fetch(`/api/tournament/${id}`, {
        headers: { Authorization: initData || '' },
        cache: 'no-store',
        next: { revalidate: 0 }
      });

      if (!response.ok) throw new Error(`Server error: ${response.status}`);
      const data = await response.json();
      if (data.status) data.status = data.status.toString().trim().toUpperCase();
      const tournamentData = data as Tournament;

      if ((savesRef.current[id] || 0) !== saves) return null;
      setTournamentDetails(prev => ({ ...prev, [id]: tournamentData }));
      return tournamentData;
    } catch (e) {
      console.error("Error loading tournament details:", e);
      return null;
    }
  }, []);

  useEffect(() => {
    fetchTournaments();
  }, [fetchTournaments]);

  return (
    <TournamentContext.Provider value={{ 
        tournaments, 
        isLoading, 
        error, 
        refreshTournaments: fetchTournaments,
        getTournamentData, 
        loadTournament,
        setSavedBracket
    }}>
      {children}
    </TournamentContext.Provider>
  );
};

export const useTournamentContext = () => {
  const context = useContext(TournamentContext);
  if (!context) throw new Error('useTournamentContext error');
  return context;
};