-- The notes, newest first. The author's name is kept as text, so a note keeps it when its author is deleted.
CREATE TABLE notes (
  id TEXT PRIMARY KEY NOT NULL,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  author_id TEXT REFERENCES members (id) ON DELETE SET NULL,
  author_name TEXT NOT NULL,
  version INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
) STRICT;
CREATE INDEX notes_newest ON notes (created_at DESC, id DESC);
CREATE INDEX notes_author ON notes (author_id);
