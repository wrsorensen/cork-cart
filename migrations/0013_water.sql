-- Water tracker: one row per drink (8 oz taps). day = the person's local date, period = morning/afternoon/evening.
-- Each person's daily goal lives in the settings table under key 'water_goal:<user id>' (default 96 oz).
CREATE TABLE water_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  oz INTEGER NOT NULL,
  day TEXT NOT NULL,
  period TEXT NOT NULL,
  logged_at INTEGER NOT NULL
);
CREATE INDEX idx_water_user_day ON water_log(user_id, day);
