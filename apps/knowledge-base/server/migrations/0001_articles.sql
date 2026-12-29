-- The articles as they are now. Names are kept as text, so an article keeps them when a member is deleted.
CREATE TABLE articles (
  id TEXT PRIMARY KEY NOT NULL,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  -- The start of the text without its Markdown, for the list.
  excerpt TEXT NOT NULL,
  -- The ID of an upload. Once that is deleted, the article has none.
  thumbnail TEXT,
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

CREATE TABLE tags (
  id TEXT PRIMARY KEY NOT NULL,
  name TEXT NOT NULL,
  -- The name without its capitals, which no other tag has.
  name_key TEXT NOT NULL UNIQUE,
  color TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
) STRICT;

-- The tags of the articles as they are now, in the order their writers chose.
CREATE TABLE article_tags (
  article_id TEXT NOT NULL REFERENCES articles (id) ON DELETE CASCADE,
  tag_id TEXT NOT NULL REFERENCES tags (id) ON DELETE CASCADE,
  position INTEGER NOT NULL,
  PRIMARY KEY (article_id, tag_id)
) STRICT;
CREATE INDEX article_tags_tag ON article_tags (tag_id);

-- Every version of every article, the current one included.
CREATE TABLE article_revisions (
  article_id TEXT NOT NULL REFERENCES articles (id) ON DELETE CASCADE,
  version INTEGER NOT NULL,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  thumbnail TEXT,
  -- The IDs of the uploads it shows, in its text and as its thumbnail, as a JSON array.
  images TEXT NOT NULL,
  -- The IDs of its tags, as a JSON array. A tag that has been deleted since is still in it.
  tags TEXT NOT NULL,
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

-- What members answered to "Was this helpful?", once for each article.
CREATE TABLE article_answers (
  article_id TEXT NOT NULL REFERENCES articles (id) ON DELETE CASCADE,
  member_id TEXT NOT NULL REFERENCES members (id) ON DELETE CASCADE,
  answer TEXT NOT NULL CHECK (answer IN ('yes', 'no')),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (article_id, member_id)
) STRICT;
CREATE INDEX article_answers_member ON article_answers (member_id);

-- The words of the current versions. The repository keeps it in step.
CREATE VIRTUAL TABLE articles_fts USING fts5 (article_id UNINDEXED, title, body);
