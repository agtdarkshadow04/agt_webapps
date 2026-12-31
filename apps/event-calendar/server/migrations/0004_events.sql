-- The app's own tables since 4.0.0. What 3.x had in them, and in its other tables, comes in with `moveToCore()`.

-- An event. legacy_id is what the calendar before 1.0 called it, still in old links. Its description and its links (a
-- JSON list of addresses) are what its host wrote; its cover is one of the uploads. Submitted by a member, or without an account
-- by whoever gave an AGT username, or created by the Admin.
CREATE TABLE events (
  id TEXT PRIMARY KEY NOT NULL,
  legacy_id TEXT UNIQUE CHECK (legacy_id IS NULL OR (length(legacy_id) = 4 AND legacy_id NOT GLOB '*[^0-9A-F]*')),
  status TEXT NOT NULL CHECK (status IN ('published', 'unpublished', 'pending', 'rejected')),
  name TEXT NOT NULL,
  type TEXT NOT NULL,
  civilization TEXT,
  start_utc TEXT NOT NULL,
  end_utc TEXT,
  description TEXT NOT NULL DEFAULT '',
  links TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(links)),
  cover_image_id TEXT REFERENCES uploads (id) ON DELETE SET NULL,
  galaxy TEXT NOT NULL,
  region TEXT NOT NULL,
  system TEXT NOT NULL,
  planet TEXT,
  portal_code TEXT NOT NULL,
  submitted_by_member_id TEXT REFERENCES members (id) ON DELETE SET NULL,
  submitter_agt_username TEXT,
  version INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
) STRICT;
CREATE INDEX events_status_start ON events (status, start_utc);
CREATE INDEX events_submitted_by ON events (submitted_by_member_id);
CREATE INDEX events_cover ON events (cover_image_id);

-- The captchas that have been solved: each lets one event in. A row goes once its captcha has expired.
CREATE TABLE altcha_used (
  challenge_id TEXT PRIMARY KEY NOT NULL,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
) STRICT;

-- A civilization's holiday, every year on the day and month of `date` (YYYY-MM-DD, its first).
CREATE TABLE national_holidays (
  id TEXT PRIMARY KEY NOT NULL,
  name TEXT NOT NULL,
  civilization TEXT NOT NULL,
  date TEXT NOT NULL,
  type TEXT NOT NULL,
  published INTEGER NOT NULL DEFAULT 1 CHECK (published IN (0, 1)),
  version INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
) STRICT;

-- An entry of the calendar's change log, written by the Admin.
CREATE TABLE changelog (
  id TEXT PRIMARY KEY NOT NULL,
  date TEXT NOT NULL,
  changes TEXT NOT NULL,
  published INTEGER NOT NULL DEFAULT 1 CHECK (published IN (0, 1)),
  version INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
) STRICT;
