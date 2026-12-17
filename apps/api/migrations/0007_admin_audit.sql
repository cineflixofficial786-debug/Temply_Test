CREATE TABLE admin_audit (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  actor_hash text NOT NULL CHECK (actor_hash ~ '^[a-f0-9]{64}$'),
  action text NOT NULL CHECK (action IN ('domain.status_changed')),
  target_id uuid NOT NULL,
  old_enabled boolean NOT NULL,
  new_enabled boolean NOT NULL,
  created_at timestamptz NOT NULL DEFAULT statement_timestamp()
);
