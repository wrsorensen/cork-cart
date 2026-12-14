-- Web push: one row per phone/browser that turned notifications on, plus a record of reminders already sent.
CREATE TABLE push_subs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id),
  endpoint TEXT NOT NULL UNIQUE,
  p256dh TEXT NOT NULL,
  auth TEXT NOT NULL,
  tz TEXT NOT NULL,            -- IANA time zone of that phone, used for "8 AM" and quiet hours
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX idx_push_subs_user ON push_subs(user_id);
CREATE TABLE reminders_sent (
  user_id INTEGER NOT NULL,
  rkey TEXT NOT NULL,          -- event id + date + time + kind, so an edited event reminds again
  sent_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, rkey)
);
