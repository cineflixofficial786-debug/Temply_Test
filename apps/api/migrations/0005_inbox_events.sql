CREATE TABLE inbox_events (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  inbox_id uuid NOT NULL REFERENCES inboxes (id) ON DELETE CASCADE,
  message_id uuid,
  kind text NOT NULL CHECK (kind IN ('message.received', 'message.updated', 'message.deleted', 'inbox.deleted')),
  created_at timestamptz NOT NULL DEFAULT statement_timestamp()
);
CREATE INDEX inbox_events_replay_idx ON inbox_events (inbox_id, id);
CREATE INDEX inbox_events_retention_idx ON inbox_events (created_at, id);

CREATE FUNCTION temply_record_message_event() RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_catalog
AS $$
DECLARE event_kind text;
BEGIN
  IF TG_OP = 'INSERT' THEN event_kind := 'message.received';
  ELSIF NEW.deleted_at IS NOT NULL AND OLD.deleted_at IS NULL THEN event_kind := 'message.deleted';
  ELSIF NEW.read_at IS DISTINCT FROM OLD.read_at AND NEW.deleted_at IS NULL THEN event_kind := 'message.updated';
  END IF;
  IF event_kind IS NOT NULL THEN
    PERFORM pg_advisory_xact_lock(hashtextextended(NEW.inbox_id::text, 671315));
    INSERT INTO inbox_events (inbox_id, message_id, kind) VALUES (NEW.inbox_id, NEW.id, event_kind);
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER temply_message_events
AFTER INSERT OR UPDATE OF deleted_at, read_at ON messages
FOR EACH ROW EXECUTE FUNCTION temply_record_message_event();

CREATE FUNCTION temply_record_inbox_revocation() RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_catalog
AS $$
BEGIN
  IF NEW.revoked_at IS NOT NULL AND OLD.revoked_at IS NULL THEN
    PERFORM pg_advisory_xact_lock(hashtextextended(NEW.id::text, 671315));
    INSERT INTO inbox_events (inbox_id, kind) VALUES (NEW.id, 'inbox.deleted');
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER temply_inbox_events
AFTER UPDATE OF revoked_at ON inboxes
FOR EACH ROW EXECUTE FUNCTION temply_record_inbox_revocation();
