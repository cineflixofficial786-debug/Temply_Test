ALTER TABLE guest_sessions
  ADD COLUMN channel text NOT NULL DEFAULT 'web' CHECK (channel IN ('web', 'native'));
ALTER TABLE guest_sessions ALTER COLUMN channel DROP DEFAULT;
