-- What AGT sign-in (spec §9.5) keeps about its members, whose accounts are the core's: the AGT traveller ID, by which
-- they are found at the next sign-in, and their AGT IAM tier at the last one (IAM-7).
CREATE TABLE agt_accounts (
  member_id TEXT PRIMARY KEY NOT NULL REFERENCES members (id) ON DELETE CASCADE,
  traveller_id TEXT NOT NULL CHECK (length(traveller_id) BETWEEN 1 AND 200),
  permission TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
) STRICT;
CREATE UNIQUE INDEX agt_accounts_traveller_id ON agt_accounts (traveller_id);
