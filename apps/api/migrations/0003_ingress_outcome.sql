ALTER TABLE ingress_jobs
  ADD COLUMN failure_code text CHECK (
    failure_code IN ('RECIPIENT_UNAVAILABLE', 'INVALID_MIME', 'PROCESSING_ERROR')
  );
