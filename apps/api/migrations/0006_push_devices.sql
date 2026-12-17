CREATE TABLE devices (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id uuid NOT NULL REFERENCES guest_sessions (id) ON DELETE CASCADE,
  token_hash bytea NOT NULL UNIQUE CHECK (octet_length(token_hash) = 32),
  token text CHECK (length(token) BETWEEN 20 AND 220),
  platform text NOT NULL CHECK (platform IN ('android', 'ios')),
  enabled boolean NOT NULL DEFAULT true,
  updated_at timestamptz NOT NULL DEFAULT statement_timestamp(),
  CHECK (NOT enabled OR token IS NOT NULL)
);

CREATE INDEX devices_session_idx ON devices (session_id, id);

CREATE TABLE push_jobs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id bigint NOT NULL REFERENCES inbox_events (id) ON DELETE CASCADE,
  device_id uuid NOT NULL REFERENCES devices (id) ON DELETE CASCADE,
  state text NOT NULL DEFAULT 'pending' CHECK (state IN ('pending', 'receipt', 'sent', 'failed', 'discarded')),
  ticket_id text CHECK (length(ticket_id) BETWEEN 1 AND 120),
  attempts integer NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  available_at timestamptz NOT NULL DEFAULT statement_timestamp(),
  finished_at timestamptz,
  UNIQUE (event_id, device_id),
  CHECK ((state = 'receipt') = (ticket_id IS NOT NULL)),
  CHECK ((state IN ('sent', 'failed', 'discarded')) = (finished_at IS NOT NULL))
);
CREATE INDEX push_jobs_ready_idx ON push_jobs (available_at, id) WHERE state IN ('pending', 'receipt');

CREATE FUNCTION temply_queue_push_jobs() RETURNS trigger
LANGUAGE plpgsql SET search_path = public, pg_catalog
AS $$
BEGIN
  INSERT INTO push_jobs (event_id, device_id)
  SELECT NEW.id, d.id FROM devices d JOIN inboxes i ON i.session_id = d.session_id
  WHERE i.id = NEW.inbox_id AND d.enabled AND d.token IS NOT NULL;
  RETURN NEW;
END $$;

CREATE TRIGGER temply_message_push
AFTER INSERT ON inbox_events
FOR EACH ROW WHEN (NEW.kind = 'message.received') EXECUTE FUNCTION temply_queue_push_jobs();
