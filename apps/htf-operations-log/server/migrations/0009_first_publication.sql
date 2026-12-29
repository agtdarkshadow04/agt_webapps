-- For a new installation, in place of 0009_discord_announcements.sql: the Discord library has the messages themselves.
-- Only a log's first publication is announced.
ALTER TABLE logs ADD COLUMN first_published_at TEXT;
