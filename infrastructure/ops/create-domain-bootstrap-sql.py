#!/usr/bin/env python3
"""Write guarded, sequential one-time domain activation SQL with an actor hash."""

from __future__ import annotations

import hashlib
import os
import re
import sys
from pathlib import Path


def main() -> int:
    if len(sys.argv) != 3:
        print("usage: create-domain-bootstrap-sql.py RELEASE_ID OUTPUT_FILE", file=sys.stderr)
        return 2
    release, output = sys.argv[1], Path(sys.argv[2])
    if not re.fullmatch(r"temply-prod-[a-zA-Z0-9._-]{1,80}", release):
        print("invalid release identifier", file=sys.stderr)
        return 2
    actor_hash = hashlib.sha256(f"temply-bootstrap:{release}:domain-enable".encode()).hexdigest()
    sql = f"""\\set ON_ERROR_STOP on
BEGIN;
DO $bootstrap$
DECLARE
  domain_uuid uuid;
  affected integer;
BEGIN
  SELECT d.id INTO domain_uuid
    FROM domains AS d
   WHERE d.hostname = 'temply.top' AND d.is_active = false
   FOR UPDATE;

  IF domain_uuid IS NULL THEN
    RAISE EXCEPTION 'Expected exactly one inactive temply.top domain';
  END IF;

  IF EXISTS (
    SELECT 1 FROM admin_audit AS a
     WHERE a.action = 'domain.status_changed' AND a.target_id = domain_uuid
  ) THEN
    RAISE EXCEPTION 'temply.top already has a domain status audit row';
  END IF;

  UPDATE domains AS d SET is_active = true
   WHERE d.id = domain_uuid AND d.is_active = false;
  GET DIAGNOSTICS affected = ROW_COUNT;
  IF affected <> 1 THEN
    RAISE EXCEPTION 'Expected to activate exactly one temply.top domain';
  END IF;

  INSERT INTO admin_audit (actor_hash, action, target_id, old_enabled, new_enabled)
  VALUES ('{actor_hash}', 'domain.status_changed', domain_uuid, false, true);
END
$bootstrap$;
COMMIT;
"""
    fd = os.open(output, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as stream:
            stream.write(sql)
    except BaseException:
        output.unlink(missing_ok=True)
        raise
    print("one-time domain bootstrap SQL created with mode 0600")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
