-- Mavie Learning Maps auth schema. Created automatically at startup (CREATE ... IF NOT EXISTS),
-- or run it yourself:  psql "$DATABASE_URL" -f db/schema.sql
CREATE TABLE IF NOT EXISTS app_users (
  id                   uuid PRIMARY KEY,
  username             text NOT NULL UNIQUE CHECK (username = lower(username)),
  role                 text NOT NULL,
  password_hash        text NOT NULL,
  must_change_password boolean NOT NULL DEFAULT true,
  disabled             boolean NOT NULL DEFAULT false,
  -- {enabled, secret (AES-GCM sealed), pendingSecret (sealed), lastStep, recovery: [sha256 hex, ...]}
  mfa                  jsonb NOT NULL DEFAULT '{"enabled":false,"secret":null,"pendingSecret":null,"lastStep":-1,"recovery":[]}',
  created_at           timestamptz NOT NULL DEFAULT now(),
  created_by           text,
  last_login_at        timestamptz
);
CREATE TABLE IF NOT EXISTS app_audit_log (
  id     bigserial PRIMARY KEY,
  at     timestamptz NOT NULL DEFAULT now(),
  ip     text,
  event  text NOT NULL,
  detail jsonb NOT NULL DEFAULT '{}'
);
CREATE INDEX IF NOT EXISTS app_audit_log_at_idx ON app_audit_log (at DESC);

-- Reset requests. Only alters the table when the columns are missing.
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = current_schema() AND table_name = 'app_users' AND column_name = 'reset_mfa_verified') THEN
    ALTER TABLE app_users
      ADD COLUMN IF NOT EXISTS reset_password_at timestamptz,
      ADD COLUMN IF NOT EXISTS reset_mfa_at timestamptz,
      ADD COLUMN IF NOT EXISTS reset_mfa_verified boolean NOT NULL DEFAULT false;
  END IF;
END $$;

-- Temporary passwords expire. Existing unused ones get 72 hours from when this first runs.
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = current_schema() AND table_name = 'app_users' AND column_name = 'temp_password_expires_at') THEN
    ALTER TABLE app_users ADD COLUMN temp_password_expires_at timestamptz;
    UPDATE app_users SET temp_password_expires_at = now() + interval '72 hours' WHERE must_change_password;
  END IF;
END $$;
