-- Uploaded images (UPL-1, DATA-9, SEC-9). Every app has the tables; an app without images leaves them empty. A file is
-- stored as uploads/<id>.<extension> under the data directory, never in the database; the row keeps its detected type,
-- size, SHA-256 and dimensions.

-- uploader_type is 'member' for members' uploads (uploaded_by is their ID, NULL once they are deleted: that pair is a
-- deleted member) and 'admin' for the Admin's. unused_since is NULL while anything uses the upload (UPL-2), otherwise
-- when it last became unused; the hourly job deletes it 24 hours later (UPL-3).
CREATE TABLE uploads (
  id TEXT PRIMARY KEY NOT NULL,
  uploader_type TEXT NOT NULL CHECK (uploader_type IN ('admin', 'member', 'anonymous')),
  uploaded_by TEXT REFERENCES members (id) ON DELETE SET NULL,
  mime_type TEXT NOT NULL CHECK (mime_type IN ('image/png', 'image/jpeg', 'image/webp', 'image/gif')),
  extension TEXT NOT NULL CHECK (extension IN ('png', 'jpg', 'webp', 'gif')),
  size_bytes INTEGER NOT NULL CHECK (size_bytes > 0),
  sha256 TEXT NOT NULL CHECK (length(sha256) = 64),
  width INTEGER NOT NULL CHECK (width > 0),
  height INTEGER NOT NULL CHECK (height > 0),
  unused_since TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  CHECK (uploader_type = 'member' OR uploaded_by IS NULL)
) STRICT;
CREATE INDEX uploads_created ON uploads (created_at, id);
CREATE INDEX uploads_unused ON uploads (unused_since) WHERE unused_since IS NOT NULL;
CREATE INDEX uploads_uploader ON uploads (uploaded_by, created_at, id);

-- What uses an upload (UPL-2). target_type and target_id name content of the app, in any status. The app records the
-- uses in the transaction of every write of that content, its deletion included.
CREATE TABLE upload_uses (
  upload_id TEXT NOT NULL REFERENCES uploads (id) ON DELETE CASCADE,
  target_type TEXT NOT NULL CHECK (target_type <> ''),
  target_id TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (upload_id, target_type, target_id)
) STRICT;
CREATE INDEX upload_uses_target ON upload_uses (target_type, target_id);
