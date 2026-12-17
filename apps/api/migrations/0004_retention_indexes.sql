CREATE INDEX messages_deleted_idx ON messages (deleted_at, id) WHERE deleted_at IS NOT NULL;
CREATE INDEX inboxes_revoked_idx ON inboxes (revoked_at, id) WHERE revoked_at IS NOT NULL;
