-- Nudges also appear in the chat feed as their own kind of entry.
ALTER TABLE chat_messages ADD COLUMN kind TEXT NOT NULL DEFAULT 'msg';
