export interface User {
  id: number;
  firstName: string;
  username?: string;
  photoUrl?: string;
}

export interface Player {
  name: string;
  seed?: number;
}

export interface BracketMatch {
  id: string;
  match_number: number;
  round: string;
  player1: Player;
  player2: Player;
  predicted_winner?: string | null;
  actual_winner?: string | null;
  closes_at?: string | null;  // United Cup: когда закрывается прогноз на этот матч
  scores?: string[];

  // Поля статусов
  status?: string;                                   
  player1_status?: string;                           
  player2_status?: string;                           
  real_player1?: string;                             
  real_player2?: string;                             
  is_eliminated?: boolean;

  source_matches: Array<{ round: string; match_number: number }>;
}

export interface Match {
  id: number;
  tournament_id: number;
  round: string;
  match_number: number;
  player1: string | null;
  player2: string | null;
  set1: string | null;
  set2: string | null;
  set3: string | null;
  set4: string | null;
  set5: string | null;
  winner: string | null;
}

export interface UserPick {
  id: number;
  user_id: number;
  tournament_id: number;
  round: string;
  match_number: number;
  player1: string | null;
  player2: string | null;
  predicted_winner: string | null;
  created_at?: string;
  updated_at?: string;
  user?: User;
  tournament?: Tournament;
}

export interface UserScore {
  id: number;
  user_id: number;
  tournament_id: number;
  score: number;
  correct_picks: number;
  updated_at?: string;
  user?: User;
  tournament?: Tournament;
}

export interface ComparisonResult {
  round: string;
  match_number: number;
  player1: string;
  player2: string;
  predicted_winner: string;
  actual_winner: string;
  correct: boolean;
}

export interface Tournament {
  id: number;
  name: string;
  dates?: string;
  status: 'PLANNED' | 'ACTIVE' | 'CLOSED' | 'COMPLETED' | string;
  sheet_name?: string;
  starting_round?: string;
  type?: string;
  start?: string;
  close?: string;
  tag?: string;

  // Дополнительные информационные поля
  surface?: string;
  defending_champion?: string;
  description?: string;
  description_en?: string | null;
  matches_count?: string;
  month?: string;
  image_url?: string; // <--- ВАЖНО: Добавлено для отображения изображения турнира

  // Данные по сетке и прогнозам
  true_draws?: Match[];
  user_picks?: UserPick[];
  scores?: UserScore[];
  rounds?: string[];
  bracket?: { [round: string]: BracketMatch[] };
  has_picks?: boolean;
  comparison?: ComparisonResult[];
  score?: number;
  correct_picks?: number;
}

export interface LeaderboardEntry {
  rank: number;
  user_id: number;
  username: string;
  score: number;
  correct_picks: number;
}

export interface StatRow {
  category: string;
  rank: number;
  total_participants: number;
  points: number;
  correct_picks: number;
  incorrect_picks: number;
  percent_correct: string;
  total_brackets: number;
}

export interface TournamentHistoryRow {
  tournament_id: number;
  name: string;
  rank: number;
  total_participants: number;
  points: number;
  correct_picks: number;
  incorrect_picks: number;
  percent_correct: string;
  tag: string;
}

export interface ProfileStats {
  user_id: number;
  name: string;
  cumulative: StatRow[];
  history: TournamentHistoryRow[];
}

export interface DailyMatch {
  id: string;
  tournament: string;     // Название турнира
  start_time: string;     // "14:00" или дата
  status: 'PLANNED' | 'LIVE' | 'COMPLETED';
  player1: string;
  player2: string;
  score?: string;         // "6-4, 2-1"
  winner?: 1 | 2;         // 1 или 2
  my_pick?: 1 | 2;        // Выбор юзера (если есть)
  h2h?: { p1: number; p2: number; wins: [number, number] } | null; // Личные встречи, если они были
  // Из расписания с сайта тура: time по Москве, not_before — «не ранее» этого времени
  place?: { court: string; stage: string | null; group: string | null; time: string | null; not_before: boolean } | null;
}