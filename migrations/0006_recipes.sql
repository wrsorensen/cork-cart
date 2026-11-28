-- Recipes saved from screenshots and/or links. Lists are stored as JSON text.
CREATE TABLE recipes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL,
  source_url TEXT,
  source_name TEXT,
  description TEXT,
  ingredients TEXT NOT NULL DEFAULT '[]',
  steps TEXT NOT NULL DEFAULT '[]',
  notes TEXT,
  photos TEXT NOT NULL DEFAULT '[]',
  added_by INTEGER,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
