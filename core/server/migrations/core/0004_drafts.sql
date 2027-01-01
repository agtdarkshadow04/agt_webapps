-- What a member is writing and has not saved yet: only they see it. Every app has the table; an app without `drafts` in its
-- definition leaves it empty.
CREATE TABLE drafts (
  id TEXT PRIMARY KEY NOT NULL,
  member_id TEXT NOT NULL REFERENCES members (id) ON DELETE CASCADE,
  -- The content of the app that it changes, and the version of it that the member began with. NULL for something new.
  target_id TEXT,
  target_version INTEGER,
  title TEXT NOT NULL,
  -- The form, as JSON. The app decides what is in it.
  content TEXT NOT NULL CHECK (json_valid(content)),
  -- Counts the saves, so that two windows never overwrite each other's work unseen.
  version INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  CHECK ((target_id IS NULL) = (target_version IS NULL)),
  -- One for each content; any number of new ones, since SQLite takes every NULL for a different one.
  UNIQUE (member_id, target_id)
) STRICT;
CREATE INDEX drafts_target ON drafts (target_id);
CREATE INDEX drafts_updated ON drafts (member_id, updated_at, id);
