CREATE TABLE smtp_response_daily (
  response_day date NOT NULL,
  reply_code smallint NOT NULL CHECK (reply_code BETWEEN 400 AND 599),
  result_class text NOT NULL CHECK (result_class IN ('temporary_failure', 'permanent_failure')),
  response_count bigint NOT NULL DEFAULT 1 CHECK (response_count > 0),
  PRIMARY KEY (response_day, reply_code, result_class),
  CHECK (
    (reply_code BETWEEN 400 AND 499 AND result_class = 'temporary_failure') OR
    (reply_code BETWEEN 500 AND 599 AND result_class = 'permanent_failure')
  )
);
