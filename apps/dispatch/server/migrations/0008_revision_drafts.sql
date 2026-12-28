-- A Reporter keeps working on a proposed edit before they submit it: article_revisions also has the status 'draft',
-- which only its author sees. SQLite cannot change a CHECK, so the table is made anew; nothing refers to it.
CREATE TABLE article_revisions_new (
  id TEXT PRIMARY KEY NOT NULL,
  article_id TEXT NOT NULL REFERENCES articles (id) ON DELETE CASCADE,
  author_id TEXT REFERENCES members (id) ON DELETE SET NULL,
  author_name TEXT NOT NULL CHECK (length(author_name) BETWEEN 1 AND 42),
  content TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('draft', 'submitted', 'changes_requested', 'accepted', 'rejected', 'withdrawn')),
  base_version INTEGER NOT NULL,
  version INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
) STRICT;
INSERT INTO article_revisions_new (id, article_id, author_id, author_name, content, status, base_version, version, created_at, updated_at)
  SELECT id, article_id, author_id, author_name, content, status, base_version, version, created_at, updated_at FROM article_revisions ORDER BY rowid;
DROP TABLE article_revisions;
ALTER TABLE article_revisions_new RENAME TO article_revisions;
CREATE UNIQUE INDEX article_revisions_open ON article_revisions (article_id) WHERE status IN ('draft', 'submitted', 'changes_requested');
