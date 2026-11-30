-- Shared calendar events + a small key/value settings table (holds the private calendar-feed token).
CREATE TABLE events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL,
  date TEXT NOT NULL,          -- YYYY-MM-DD (first day)
  end_date TEXT,               -- YYYY-MM-DD, optional (multi-day)
  start_time TEXT,             -- HH:MM, null = all day
  end_time TEXT,               -- HH:MM, optional
  notes TEXT,
  added_by INTEGER,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX idx_events_date ON events(date);
CREATE TABLE settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
