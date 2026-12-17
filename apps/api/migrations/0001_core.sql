CREATE TABLE guest_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  credential_hash bytea NOT NULL UNIQUE CHECK (octet_length(credential_hash) = 32),
  created_at timestamptz NOT NULL DEFAULT statement_timestamp(),
  expires_at timestamptz NOT NULL CHECK (expires_at > created_at),
  revoked_at timestamptz CHECK (revoked_at >= created_at)
);

CREATE INDEX guest_sessions_expiry_idx ON guest_sessions (expires_at, id);

CREATE TABLE domains (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  hostname text COLLATE "C" NOT NULL UNIQUE CHECK (
    length(hostname) <= 253
    AND hostname ~ '^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?(\.[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?)+$'
  ),
  is_active boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT statement_timestamp()
);

CREATE TABLE inboxes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id uuid NOT NULL REFERENCES guest_sessions (id),
  domain_id uuid NOT NULL REFERENCES domains (id),
  local_part text COLLATE "C" NOT NULL CHECK (
    local_part ~ '^[a-z0-9]([a-z0-9_-]{0,62}[a-z0-9])?$'
  ),
  created_at timestamptz NOT NULL DEFAULT statement_timestamp(),
  expires_at timestamptz NOT NULL CHECK (expires_at > created_at),
  revoked_at timestamptz CHECK (revoked_at >= created_at),
  UNIQUE (domain_id, local_part)
);

CREATE INDEX inboxes_session_idx ON inboxes (session_id, created_at DESC, id DESC);
CREATE INDEX inboxes_expiry_idx ON inboxes (expires_at, id) WHERE revoked_at IS NULL;

CREATE TABLE messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  inbox_id uuid NOT NULL REFERENCES inboxes (id),
  delivery_key bytea NOT NULL CHECK (octet_length(delivery_key) = 32),
  envelope_from text CHECK (length(envelope_from) <= 320),
  sender_address text CHECK (length(sender_address) <= 320),
  sender_name text CHECK (length(sender_name) <= 500),
  subject text NOT NULL DEFAULT '' CHECK (length(subject) <= 998),
  body_text text NOT NULL DEFAULT '' CHECK (octet_length(body_text) <= 1048576),
  sanitized_html text CHECK (octet_length(sanitized_html) <= 1048576),
  received_at timestamptz NOT NULL DEFAULT statement_timestamp(),
  read_at timestamptz CHECK (read_at >= received_at),
  deleted_at timestamptz CHECK (deleted_at >= received_at),
  UNIQUE (inbox_id, delivery_key)
);

CREATE INDEX messages_inbox_page_idx ON messages (inbox_id, received_at DESC, id DESC)
  WHERE deleted_at IS NULL;

CREATE TABLE attachments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  message_id uuid NOT NULL REFERENCES messages (id),
  storage_key text COLLATE "C" NOT NULL UNIQUE CHECK (storage_key ~ '^[a-f0-9]{64}$'),
  filename text NOT NULL CHECK (length(filename) BETWEEN 1 AND 255),
  media_type text NOT NULL CHECK (length(media_type) BETWEEN 3 AND 127),
  byte_length integer NOT NULL CHECK (byte_length BETWEEN 1 AND 26214400),
  sha256 bytea NOT NULL CHECK (octet_length(sha256) = 32),
  created_at timestamptz NOT NULL DEFAULT statement_timestamp()
);

CREATE INDEX attachments_message_idx ON attachments (message_id, id);

CREATE TABLE ingress_jobs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  inbox_id uuid NOT NULL REFERENCES inboxes (id),
  delivery_key bytea NOT NULL CHECK (octet_length(delivery_key) = 32),
  envelope_from text CHECK (length(envelope_from) <= 320),
  raw_mime bytea CHECK (octet_length(raw_mime) BETWEEN 1 AND 26214400),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'processed', 'discarded', 'dead')),
  attempt_count integer NOT NULL DEFAULT 0 CHECK (attempt_count >= 0),
  received_at timestamptz NOT NULL DEFAULT statement_timestamp(),
  available_at timestamptz NOT NULL DEFAULT statement_timestamp(),
  finished_at timestamptz CHECK (finished_at >= received_at),
  CHECK (
    (status = 'pending' AND raw_mime IS NOT NULL AND finished_at IS NULL)
    OR (status <> 'pending' AND raw_mime IS NULL AND finished_at IS NOT NULL)
  ),
  UNIQUE (inbox_id, delivery_key)
);

CREATE INDEX ingress_jobs_pending_idx ON ingress_jobs (available_at, id) WHERE status = 'pending';
CREATE INDEX ingress_jobs_finished_idx ON ingress_jobs (finished_at, id) WHERE finished_at IS NOT NULL;
