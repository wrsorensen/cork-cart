-- Per-person "no list": things a person does not want in meals. Both people's lists are visible and apply to recipes.
CREATE TABLE dislikes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id),
  item TEXT NOT NULL COLLATE NOCASE,
  created_at INTEGER NOT NULL,
  UNIQUE (user_id, item)
);
