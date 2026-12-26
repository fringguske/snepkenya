BEGIN;
CREATE TABLE IF NOT EXISTS snep_assets (
 public_id text PRIMARY KEY,
 fingerprint text NOT NULL,
 secure_url text,
 width integer,
 height integer,
 bytes integer,
 format text,
 state text NOT NULL DEFAULT 'pending' CHECK(state IN ('pending','ready','deleting')),
 expires_at timestamptz NOT NULL DEFAULT now() + interval '70 minutes',
 retry_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS snep_active_image ON snep_assets(fingerprint) WHERE state <> 'deleting';
CREATE TABLE IF NOT EXISTS snep_media (
 id uuid PRIMARY KEY,
 kind text NOT NULL CHECK(kind IN ('gallery','news','events','staff','banner','video')),
 title text NOT NULL,
 description text NOT NULL,
 category text NOT NULL,
 video_id text,
 publish_date date NOT NULL,
 published boolean NOT NULL DEFAULT false,
 public_id text NOT NULL REFERENCES snep_assets(public_id),
 updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS snep_references ON snep_media(public_id);
CREATE INDEX IF NOT EXISTS snep_publication ON snep_media(published,publish_date DESC);
CREATE TABLE IF NOT EXISTS snep_limits (
 bucket text PRIMARY KEY,
 hits integer NOT NULL,
 expires_at timestamptz NOT NULL
);
COMMIT;
