-- Cork & Cart v0.1.0 initial schema
CREATE TABLE users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL UNIQUE,
  pin_salt TEXT NOT NULL,
  pin_hash TEXT NOT NULL,
  created_at INTEGER NOT NULL
);

CREATE TABLE sessions (
  token_hash TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id),
  created_at INTEGER NOT NULL
);

CREATE TABLE throttle (
  key TEXT PRIMARY KEY,
  fails INTEGER NOT NULL DEFAULT 0,
  locked_until INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE lists (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  kind TEXT NOT NULL CHECK (kind IN ('shop','todo')),
  name TEXT NOT NULL,
  created_at INTEGER NOT NULL
);

CREATE TABLE shop_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  list_id INTEGER NOT NULL REFERENCES lists(id),
  name TEXT NOT NULL,
  qty TEXT,
  staple INTEGER NOT NULL DEFAULT 0,
  checked INTEGER NOT NULL DEFAULT 0,
  checked_by INTEGER,
  added_by INTEGER,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX idx_shop_list ON shop_items(list_id);

CREATE TABLE todos (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  list_id INTEGER NOT NULL REFERENCES lists(id),
  title TEXT NOT NULL,
  notes TEXT,
  assigned_to INTEGER,
  due TEXT,
  repeat_days INTEGER,
  done INTEGER NOT NULL DEFAULT 0,
  done_by INTEGER,
  done_at INTEGER,
  added_by INTEGER,
  created_at INTEGER NOT NULL
);
CREATE INDEX idx_todos_list ON todos(list_id);

CREATE TABLE wines (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  category TEXT NOT NULL DEFAULT 'wine' CHECK (category IN ('wine','spirit','beer','other')),
  name TEXT NOT NULL,
  producer TEXT,
  varietal TEXT,
  vintage INTEGER,
  region TEXT,
  country TEXT,
  style TEXT,
  abv REAL,
  price REAL,
  store TEXT,
  notes TEXT,
  photo_key TEXT,
  status TEXT NOT NULL DEFAULT 'tried' CHECK (status IN ('wishlist','cellar','tried')),
  added_by INTEGER,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE ratings (
  wine_id INTEGER NOT NULL REFERENCES wines(id),
  user_id INTEGER NOT NULL REFERENCES users(id),
  rating TEXT NOT NULL CHECK (rating IN ('great','good','okay','no')),
  note TEXT,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (wine_id, user_id)
);
