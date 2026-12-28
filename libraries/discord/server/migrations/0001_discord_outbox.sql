-- The outbox of messages to the app's Discord webhooks (spec §10.9 DSC-4). A row is written in the transaction of the
-- event that causes it and sent later by the sender job, outside any data write.
--   webhook:    the name of one of the app's webhooks.
--   event:      what happened, in the app's words.
--   subject_id: the content the message is about. The app deletes its messages with it.
--   once:       1 for a message that is sent at most once for its webhook, event and subject.
-- The message itself is built when it is sent, from the content as it is then, so no text members typed is stored
-- twice. attempts counts every send; last_error is a reason code (DSC-2), 'restored' or 'unavailable'.
CREATE TABLE discord_outbox (
  id TEXT PRIMARY KEY NOT NULL,
  webhook TEXT NOT NULL CHECK (webhook <> ''),
  event TEXT NOT NULL CHECK (event <> ''),
  subject_id TEXT NOT NULL,
  once INTEGER NOT NULL DEFAULT 0 CHECK (once IN (0, 1)),
  status TEXT NOT NULL CHECK (status IN ('pending', 'sent', 'failed')),
  attempts INTEGER NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  next_attempt_at TEXT NOT NULL,
  last_error TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
) STRICT;
CREATE UNIQUE INDEX discord_outbox_once ON discord_outbox (webhook, event, subject_id) WHERE once = 1;
CREATE INDEX discord_outbox_due ON discord_outbox (status, next_attempt_at);
CREATE INDEX discord_outbox_subject ON discord_outbox (subject_id);
