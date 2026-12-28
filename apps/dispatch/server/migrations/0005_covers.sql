-- An article's cover image (plan §5.1): an upload or an https: URL, never both, with its text alternative (A11Y-3).
-- Deleting the upload empties cover_upload_id in the same write (UPL-4).
ALTER TABLE articles ADD COLUMN cover_upload_id TEXT REFERENCES uploads (id);
ALTER TABLE articles ADD COLUMN cover_url TEXT NOT NULL DEFAULT '' CHECK (length(cover_url) <= 2000);
ALTER TABLE articles ADD COLUMN cover_alt TEXT NOT NULL DEFAULT '' CHECK (length(cover_alt) <= 300);
CREATE INDEX articles_cover ON articles (cover_upload_id) WHERE cover_upload_id IS NOT NULL;
