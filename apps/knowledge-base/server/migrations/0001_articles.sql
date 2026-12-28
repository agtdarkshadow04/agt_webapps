-- The articles as they are now. Names are kept as text, so an article keeps them when a member is deleted.
CREATE TABLE articles (
  id TEXT PRIMARY KEY NOT NULL,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  -- The start of the text without its Markdown, for the list.
  excerpt TEXT NOT NULL,
  security_level INTEGER NOT NULL CHECK (security_level BETWEEN 0 AND 5),
  pinned INTEGER NOT NULL DEFAULT 0 CHECK (pinned IN (0, 1)),
  protected INTEGER NOT NULL DEFAULT 0 CHECK (protected IN (0, 1)),
  verified INTEGER NOT NULL DEFAULT 0 CHECK (verified IN (0, 1)),
  version INTEGER NOT NULL DEFAULT 1,
  created_by TEXT REFERENCES members (id) ON DELETE SET NULL,
  created_by_name TEXT NOT NULL,
  updated_by TEXT REFERENCES members (id) ON DELETE SET NULL,
  updated_by_name TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
) STRICT;
CREATE INDEX articles_created_by ON articles (created_by);
CREATE INDEX articles_updated_by ON articles (updated_by);

-- Every version of every article, the current one included.
CREATE TABLE article_revisions (
  article_id TEXT NOT NULL REFERENCES articles (id) ON DELETE CASCADE,
  version INTEGER NOT NULL,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  -- The IDs of the uploads the text shows, as a JSON array.
  images TEXT NOT NULL,
  security_level INTEGER NOT NULL CHECK (security_level BETWEEN 0 AND 5),
  pinned INTEGER NOT NULL,
  protected INTEGER NOT NULL,
  verified INTEGER NOT NULL,
  revised_by TEXT REFERENCES members (id) ON DELETE SET NULL,
  revised_by_name TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (article_id, version)
) STRICT;
CREATE INDEX article_revisions_revised_by ON article_revisions (revised_by);

-- The words of the current versions. The repository keeps it in step.
CREATE VIRTUAL TABLE articles_fts USING fts5 (article_id UNINDEXED, title, body);
