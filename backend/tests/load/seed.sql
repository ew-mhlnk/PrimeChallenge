-- 6000 пользователей, турнир на 128 с прогнозами у 5000, первые 3 круга сыграны
INSERT INTO users (user_id, first_name, username)
SELECT 900000000 + g, 'User' || g, 'user' || g FROM generate_series(1, 6000) g ON CONFLICT DO NOTHING;
INSERT INTO players (id, name_en, tour) SELECT 50000 + g, 'Player ' || g, 'ATP' FROM generate_series(1, 128) g ON CONFLICT DO NOTHING;
INSERT INTO tournaments (id, name, dates, status, type, tag, bracket_mode, draw_size, picks_close_at, month, start_date, end_date)
VALUES (500, 'Load Slam', '01.01-15.01', 'ACTIVE', 'ATP', 'GS', 'v2', 128, now() - interval '3 days', '01.2027', '2027-01-01', '2027-01-15')
ON CONFLICT DO NOTHING;
-- матчи: круг r, позиция p; в первом круге игроки 2p-1 и 2p
INSERT INTO bracket_matches (tournament_id, round_no, position, player1_id, player2_id, winner_id, status)
SELECT 500, r, p,
  CASE WHEN r = 1 THEN 50000 + 2*p - 1 WHEN r <= 4 THEN 50000 + (2*p - 2) * (1 << (r-1)) + 1 END,
  CASE WHEN r = 1 THEN 50000 + 2*p WHEN r <= 4 THEN 50000 + (2*p - 1) * (1 << (r-1)) + 1 END,
  CASE WHEN r <= 3 THEN 50000 + (p - 1) * (1 << r) + 1 END,
  'scheduled'
FROM generate_series(1, 7) r, generate_series(1, 64) p WHERE p <= (128 >> r);
INSERT INTO bracket_picks (user_id, tournament_id, round_no, position, player_id)
SELECT 900000000 + u, 500, r, p, 50000 + (p - 1) * (1 << r) + 1 + ((u * 7 + p * 13 + r) % (1 << r))
FROM generate_series(1, 5000) u, generate_series(1, 7) r, generate_series(1, 64) p WHERE p <= (128 >> r);
