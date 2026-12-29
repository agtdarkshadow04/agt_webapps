-- For a new installation, in place of 0007_uploads.sql: the core has the uploads themselves.
-- An uploaded image of a log also has the ID of its upload, so an upload in use can never be deleted.
ALTER TABLE log_images ADD COLUMN upload_id TEXT REFERENCES uploads (id);
CREATE INDEX log_images_upload ON log_images (upload_id) WHERE upload_id IS NOT NULL;
