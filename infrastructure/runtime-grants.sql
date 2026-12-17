\set ON_ERROR_STOP on
GRANT USAGE ON SCHEMA public TO :"runtime_role";
GRANT SELECT ON temply_migrations TO :"runtime_role";
GRANT SELECT, INSERT, UPDATE, DELETE ON guest_sessions, domains, inboxes, messages,
  attachments, ingress_jobs, inbox_events, devices, push_jobs TO :"runtime_role";
GRANT SELECT, INSERT ON admin_audit TO :"runtime_role";
GRANT SELECT, INSERT, UPDATE ON smtp_response_daily TO :"runtime_role";
GRANT SELECT, INSERT, DELETE ON operator_messages TO :"runtime_role";
GRANT SELECT, INSERT, UPDATE, DELETE ON operator_alerts TO :"runtime_role";
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO :"runtime_role";
