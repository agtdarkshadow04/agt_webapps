-- The trivia game's own tables. Accounts, images, settings and secrets are the core's.

CREATE TABLE categories (
  id TEXT PRIMARY KEY NOT NULL,
  -- In the address of the category: `?category=<short_name>`.
  short_name TEXT NOT NULL CHECK (length(short_name) BETWEEN 1 AND 16 AND short_name NOT GLOB '*[^A-Za-z0-9-]*'),
  name TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 100),
  description TEXT NOT NULL CHECK (length(description) BETWEEN 1 AND 300),
  -- Lower comes first.
  priority INTEGER NOT NULL CHECK (priority BETWEEN 0 AND 100),
  cover_image_id TEXT REFERENCES uploads (id) ON DELETE SET NULL,
  cover_alt TEXT NOT NULL DEFAULT '' CHECK (length(cover_alt) <= 300),
  -- On the home page. At most one.
  featured INTEGER NOT NULL DEFAULT 0 CHECK (featured IN (0, 1)),
  -- Whether the Daily Challenge and ranked runs draw from it.
  daily INTEGER NOT NULL DEFAULT 1 CHECK (daily IN (0, 1)),
  ranked INTEGER NOT NULL DEFAULT 1 CHECK (ranked IN (0, 1)),
  version INTEGER NOT NULL DEFAULT 1 CHECK (version >= 1),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
) STRICT;
CREATE UNIQUE INDEX categories_short_name ON categories (short_name COLLATE NOCASE);
CREATE UNIQUE INDEX categories_name ON categories (name COLLATE NOCASE);
CREATE UNIQUE INDEX categories_featured ON categories (featured) WHERE featured = 1;

CREATE TABLE questions (
  id TEXT PRIMARY KEY NOT NULL,
  category_id TEXT NOT NULL REFERENCES categories (id) ON DELETE RESTRICT,
  type TEXT NOT NULL CHECK (type IN ('choice', 'true_false', 'numeric', 'short_answer', 'fill_blank', 'ordering', 'matching')),
  status TEXT NOT NULL CHECK (status IN ('draft', 'pending', 'approved', 'rejected')),
  prompt TEXT NOT NULL CHECK (length(prompt) BETWEEN 1 AND 300),
  numeric_answer REAL,
  numeric_tolerance REAL CHECK (numeric_tolerance IS NULL OR numeric_tolerance >= 0),
  numeric_unit TEXT CHECK (numeric_unit IS NULL OR length(numeric_unit) <= 20),
  -- Shown once the question is answered.
  explanation TEXT NOT NULL DEFAULT '' CHECK (length(explanation) <= 1000),
  source_url TEXT NOT NULL DEFAULT '' CHECK (length(source_url) <= 500),
  image_id TEXT REFERENCES uploads (id) ON DELETE SET NULL,
  image_alt TEXT NOT NULL DEFAULT '' CHECK (length(image_alt) <= 300),
  -- "Submitted by": who it thanks, which need not be the member who wrote it.
  author_credit TEXT CHECK (author_credit IS NULL OR length(author_credit) BETWEEN 1 AND 64),
  review_note TEXT NOT NULL DEFAULT '' CHECK (length(review_note) <= 1000),
  created_by TEXT REFERENCES members (id) ON DELETE SET NULL,
  modified_by TEXT REFERENCES members (id) ON DELETE SET NULL,
  approved_by TEXT REFERENCES members (id) ON DELETE SET NULL,
  approved_at TEXT,
  version INTEGER NOT NULL DEFAULT 1 CHECK (version >= 1),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
) STRICT;
CREATE INDEX questions_category_status ON questions (category_id, status);
CREATE INDEX questions_category_prompt ON questions (category_id, prompt COLLATE NOCASE);
CREATE INDEX questions_created ON questions (created_at, id);
CREATE INDEX questions_created_by ON questions (created_by, created_at, id);

-- What belongs to a question's type: its choices, the answers that count, the items in their right order, or the two sides of
-- its pairs, which share a `pair_key`.
CREATE TABLE question_choices (
  id TEXT PRIMARY KEY NOT NULL,
  question_id TEXT NOT NULL REFERENCES questions (id) ON DELETE CASCADE,
  side TEXT NOT NULL DEFAULT 'main' CHECK (side IN ('main', 'match')),
  position INTEGER NOT NULL CHECK (position BETWEEN 0 AND 9),
  text TEXT NOT NULL CHECK (length(text) BETWEEN 1 AND 200),
  is_correct INTEGER NOT NULL CHECK (is_correct IN (0, 1)),
  pair_key INTEGER CHECK (pair_key IS NULL OR pair_key BETWEEN 0 AND 9),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
) STRICT;
CREATE UNIQUE INDEX question_choices_position ON question_choices (question_id, side, position);
CREATE UNIQUE INDEX question_choices_text ON question_choices (question_id, side, text COLLATE NOCASE);

-- The history of a question's review. The names stay when a member is deleted.
CREATE TABLE question_events (
  id TEXT PRIMARY KEY NOT NULL,
  question_id TEXT NOT NULL REFERENCES questions (id) ON DELETE CASCADE,
  actor_id TEXT REFERENCES members (id) ON DELETE SET NULL,
  actor_name TEXT NOT NULL,
  action TEXT NOT NULL CHECK (action IN ('created', 'submitted', 'approved', 'rejected', 'unpublished', 'edited')),
  note TEXT NOT NULL DEFAULT '' CHECK (length(note) <= 1000),
  created_at TEXT NOT NULL
) STRICT;
CREATE INDEX question_events_question ON question_events (question_id, created_at);
CREATE INDEX question_events_actor ON question_events (actor_id);

CREATE TABLE question_reports (
  id TEXT PRIMARY KEY NOT NULL,
  question_id TEXT NOT NULL REFERENCES questions (id) ON DELETE CASCADE,
  member_id TEXT REFERENCES members (id) ON DELETE SET NULL,
  reason TEXT NOT NULL CHECK (reason IN ('wrong_answer', 'unclear', 'typo', 'outdated', 'answer_should_count', 'other')),
  note TEXT NOT NULL CHECK (length(note) <= 500),
  -- The answer that should have counted.
  answer TEXT NOT NULL DEFAULT '' CHECK (length(answer) <= 200 AND (answer = '') = (reason <> 'answer_should_count')),
  status TEXT NOT NULL CHECK (status IN ('open', 'resolved', 'dismissed')),
  resolution_note TEXT NOT NULL DEFAULT '' CHECK (length(resolution_note) <= 500),
  resolved_by TEXT REFERENCES members (id) ON DELETE SET NULL,
  resolved_at TEXT,
  version INTEGER NOT NULL DEFAULT 1 CHECK (version >= 1),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
) STRICT;
CREATE UNIQUE INDEX question_reports_open ON question_reports (question_id, member_id) WHERE status = 'open';
CREATE INDEX question_reports_status_created ON question_reports (status, created_at, id);
CREATE INDEX question_reports_member ON question_reports (member_id);

-- What a member chose for this app. No row: nothing chosen yet.
CREATE TABLE member_preferences (
  member_id TEXT PRIMARY KEY NOT NULL REFERENCES members (id) ON DELETE CASCADE,
  -- Whether the public ranked board shows them.
  leaderboard_opt_in INTEGER NOT NULL DEFAULT 0 CHECK (leaderboard_opt_in IN (0, 1)),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
) STRICT;

CREATE TABLE quiz_results (
  id TEXT PRIMARY KEY NOT NULL,
  member_id TEXT NOT NULL REFERENCES members (id) ON DELETE CASCADE,
  category_id TEXT REFERENCES categories (id) ON DELETE SET NULL,
  category_name TEXT NOT NULL CHECK (length(category_name) BETWEEN 1 AND 100),
  length TEXT NOT NULL CHECK (length IN ('short', 'long', 'all')),
  score INTEGER NOT NULL CHECK (score >= 0),
  total INTEGER NOT NULL CHECK (total >= 1 AND score <= total),
  -- The quiz that was drawn: each is saved once.
  attempt_id TEXT CHECK (attempt_id IS NULL OR length(attempt_id) = 36),
  finished_at TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
) STRICT;
CREATE UNIQUE INDEX quiz_results_attempt ON quiz_results (attempt_id);
CREATE INDEX quiz_results_member_finished ON quiz_results (member_id, finished_at, id);
CREATE INDEX quiz_results_category_member ON quiz_results (category_id, member_id);

CREATE TABLE quiz_result_answers (
  result_id TEXT NOT NULL REFERENCES quiz_results (id) ON DELETE CASCADE,
  position INTEGER NOT NULL CHECK (position >= 0),
  question_id TEXT REFERENCES questions (id) ON DELETE SET NULL,
  correct INTEGER NOT NULL CHECK (correct IN (0, 1)),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (result_id, position)
) STRICT;
CREATE INDEX quiz_result_answers_question ON quiz_result_answers (question_id);

CREATE TABLE daily_attempts (
  id TEXT PRIMARY KEY NOT NULL,
  member_id TEXT NOT NULL REFERENCES members (id) ON DELETE CASCADE,
  -- In UTC.
  day TEXT NOT NULL CHECK (day GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
  question_count INTEGER NOT NULL CHECK (question_count >= 1),
  correct_count INTEGER NOT NULL DEFAULT 0 CHECK (correct_count >= 0),
  -- All questions but those withdrawn before the member answered them.
  counted_count INTEGER NOT NULL DEFAULT 0 CHECK (counted_count >= 0 AND correct_count <= counted_count),
  finished_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (member_id, day)
) STRICT;
CREATE INDEX daily_attempts_day ON daily_attempts (day);

CREATE TABLE daily_answers (
  attempt_id TEXT NOT NULL REFERENCES daily_attempts (id) ON DELETE CASCADE,
  position INTEGER NOT NULL CHECK (position >= 0),
  question_id TEXT REFERENCES questions (id) ON DELETE SET NULL,
  -- left_out: withdrawn before it was answered.
  status TEXT NOT NULL CHECK (status IN ('pending', 'answered', 'left_out')),
  correct INTEGER NOT NULL DEFAULT 0 CHECK (correct IN (0, 1)),
  answered_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (attempt_id, position)
) STRICT;
CREATE INDEX daily_answers_question ON daily_answers (question_id);

CREATE TABLE ranked_runs (
  id TEXT PRIMARY KEY NOT NULL,
  member_id TEXT NOT NULL REFERENCES members (id) ON DELETE CASCADE,
  status TEXT NOT NULL CHECK (status IN ('active', 'finished', 'forfeited')),
  question_count INTEGER NOT NULL CHECK (question_count >= 1),
  seconds_per_question INTEGER NOT NULL CHECK (seconds_per_question >= 1),
  score INTEGER NOT NULL DEFAULT 0 CHECK (score >= 0),
  correct_count INTEGER NOT NULL DEFAULT 0 CHECK (correct_count >= 0),
  -- All questions but those withdrawn during the run.
  counted_count INTEGER NOT NULL DEFAULT 0 CHECK (counted_count >= 0 AND correct_count <= counted_count),
  answer_ms_total INTEGER NOT NULL DEFAULT 0 CHECK (answer_ms_total >= 0),
  answered_count INTEGER NOT NULL DEFAULT 0 CHECK (answered_count >= 0),
  started_at TEXT NOT NULL,
  finished_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  CHECK ((status = 'active') = (finished_at IS NULL))
) STRICT;
CREATE INDEX ranked_runs_member ON ranked_runs (member_id, finished_at, id);
CREATE UNIQUE INDEX ranked_runs_one_active ON ranked_runs (member_id) WHERE status = 'active';

CREATE TABLE ranked_answers (
  run_id TEXT NOT NULL REFERENCES ranked_runs (id) ON DELETE CASCADE,
  position INTEGER NOT NULL CHECK (position >= 0),
  question_id TEXT REFERENCES questions (id) ON DELETE SET NULL,
  category_id TEXT REFERENCES categories (id) ON DELETE SET NULL,
  -- pending: not shown yet; served: shown, and waiting; expired: no answer in time; left_out: withdrawn during the run.
  status TEXT NOT NULL CHECK (status IN ('pending', 'served', 'answered', 'expired', 'left_out')),
  served_at TEXT,
  -- Null: the run's `seconds_per_question`.
  limit_ms INTEGER CHECK (limit_ms IS NULL OR limit_ms > 0),
  answered_at TEXT,
  correct INTEGER NOT NULL DEFAULT 0 CHECK (correct IN (0, 1)),
  points INTEGER NOT NULL DEFAULT 0 CHECK (points >= 0),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (run_id, position)
) STRICT;
CREATE INDEX ranked_answers_question ON ranked_answers (question_id);

CREATE TABLE ranked_seasons (
  id TEXT PRIMARY KEY NOT NULL,
  name TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 80),
  starts_at TEXT NOT NULL,
  -- The first moment that is no longer part of it.
  ends_at TEXT NOT NULL CHECK (ends_at > starts_at),
  -- When its Hall of Fame was kept.
  finalized_at TEXT,
  version INTEGER NOT NULL DEFAULT 1 CHECK (version >= 1),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
) STRICT;
CREATE INDEX ranked_seasons_starts ON ranked_seasons (starts_at);

CREATE TABLE ranked_hall_of_fame (
  season_id TEXT NOT NULL REFERENCES ranked_seasons (id) ON DELETE CASCADE,
  place INTEGER NOT NULL CHECK (place >= 1),
  member_id TEXT NOT NULL REFERENCES members (id) ON DELETE CASCADE,
  rating INTEGER NOT NULL,
  runs INTEGER NOT NULL CHECK (runs >= 1),
  accuracy INTEGER NOT NULL CHECK (accuracy BETWEEN 0 AND 100),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (season_id, place),
  UNIQUE (season_id, member_id)
) STRICT;
CREATE INDEX ranked_hall_of_fame_member ON ranked_hall_of_fame (member_id);
