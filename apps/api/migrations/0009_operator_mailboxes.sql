CREATE TABLE operator_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  mailbox text NOT NULL CHECK (mailbox IN ('abuse', 'postmaster')),
  delivery_key bytea NOT NULL CHECK (octet_length(delivery_key) = 32),
  envelope_from text CHECK (length(envelope_from) <= 320),
  raw_mime bytea NOT NULL CHECK (octet_length(raw_mime) BETWEEN 1 AND 1048576),
  received_at timestamptz NOT NULL DEFAULT statement_timestamp(),
  UNIQUE (mailbox, delivery_key)
);

CREATE INDEX operator_messages_retention_idx ON operator_messages (received_at, id);

CREATE TABLE operator_alerts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  operator_message_id uuid NOT NULL UNIQUE REFERENCES operator_messages (id) ON DELETE CASCADE,
  emitted_at timestamptz NOT NULL DEFAULT statement_timestamp(),
  acknowledged_at timestamptz CHECK (acknowledged_at >= emitted_at)
);

CREATE INDEX operator_alerts_pending_idx ON operator_alerts (emitted_at, id)
  WHERE acknowledged_at IS NULL;
