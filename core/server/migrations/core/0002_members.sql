-- Member accounts (MEM-1). Every app has the tables; an app without members leaves them empty. The roles are the app's
-- own and are checked in code, so a new role needs no migration. Only local members have a username (lowercase, MEM-3)
-- and a password. What another way to sign in knows about a member is in its own table (MIG-2). name_key is the
-- display name's NFC lowercase form, in which names are compared. The Admin is never a member (AUTH-1).
CREATE TABLE members (
  id TEXT PRIMARY KEY NOT NULL,
  auth_source TEXT NOT NULL CHECK (auth_source <> ''),
  username TEXT CHECK (username IS NULL OR (
    length(username) BETWEEN 3 AND 64 AND username = lower(username) AND username NOT GLOB '*[^a-z0-9_.-]*'
  )),
  display_name TEXT NOT NULL CHECK (display_name <> ''),
  name_key TEXT NOT NULL,
  password_hash TEXT,
  role TEXT NOT NULL CHECK (role <> ''),
  security_level INTEGER NOT NULL DEFAULT 0 CHECK (security_level BETWEEN 0 AND 5),
  is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  CHECK ((auth_source = 'local') = (username IS NOT NULL)),
  CHECK ((auth_source = 'local') = (password_hash IS NOT NULL))
) STRICT;
CREATE UNIQUE INDEX members_username ON members (username);
CREATE INDEX members_name_key ON members (name_key);
-- The Members tab: newest first, the ID breaking ties (API-8).
CREATE INDEX members_created ON members (created_at, id);

-- Member sessions (MEM-4, AUTH-8): only the SHA-256 of each token. remembered marks a Remember me session (MEM-11).
-- Never in a backup, emptied by every restore (MEM-9).
CREATE TABLE member_sessions (
  token_hash TEXT PRIMARY KEY NOT NULL,
  member_id TEXT NOT NULL REFERENCES members (id) ON DELETE CASCADE,
  remembered INTEGER NOT NULL DEFAULT 0 CHECK (remembered IN (0, 1)),
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL
) STRICT;
CREATE INDEX member_sessions_member ON member_sessions (member_id);
CREATE INDEX member_sessions_expires_at ON member_sessions (expires_at);
