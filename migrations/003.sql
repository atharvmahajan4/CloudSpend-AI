ALTER TABLE members ADD COLUMN IF NOT EXISTS google_sub text UNIQUE;
ALTER TABLE sessions ADD COLUMN IF NOT EXISTS google_login boolean NOT NULL DEFAULT false;
