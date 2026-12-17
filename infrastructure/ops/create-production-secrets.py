#!/usr/bin/env python3
"""Create first-run Temply production env and role SQL without echoing secrets."""

from __future__ import annotations

import os
import secrets
import sys
from pathlib import Path


def private_write(path: Path, content: str) -> None:
    fd = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as stream:
            stream.write(content)
    except BaseException:
        path.unlink(missing_ok=True)
        raise
    os.chmod(path, 0o600)


def main() -> int:
    if len(sys.argv) != 2:
        print("usage: create-production-secrets.py /path/to/shared", file=sys.stderr)
        return 2
    directory = Path(sys.argv[1])
    if not directory.is_dir() or directory.is_symlink():
        print("shared directory must already exist and must not be a symlink", file=sys.stderr)
        return 2
    if os.stat(directory).st_mode & 0o077:
        print("shared directory must have mode 0700 or stricter", file=sys.stderr)
        return 2

    bootstrap = secrets.token_hex(32)
    migrator = secrets.token_hex(32)
    runtime = secrets.token_hex(32)
    env = "\n".join([
        "POSTGRES_DB=temply_prod",
        "POSTGRES_USER=temply_prod_bootstrap",
        f"POSTGRES_PASSWORD={bootstrap}",
        "TEMPLY_RELEASE_TAG=temply-prod-2026-12-15-r3",
        f"DATABASE_URL=postgres://temply_prod_runtime:{runtime}@db:5432/temply_prod",
        f"MIGRATION_DATABASE_URL=postgres://temply_prod_migrator:{migrator}@db:5432/temply_prod",
        "TEMPLY_WEB_ORIGIN=https://temply.top",
        "TEMPLY_WEB_HOST=temply.top",
        "TEMPLY_PROXY_IP=172.23.0.10",
        "TEMPLY_GATEWAY_SUBNET=172.23.0.0/24",
        "TEMPLY_DATABASE_SUBNET=172.24.0.0/24",
        "TEMPLY_SESSION_TTL_SECONDS=86400",
        "TEMPLY_INBOX_TTL_SECONDS=3600",
        "TEMPLY_INBOX_MAX_TTL_SECONDS=86400",
        "TEMPLY_INBOX_EXTEND_SECONDS=600",
        "TEMPLY_ADDRESS_HOLD_SECONDS=3600",
        "TEMPLY_ORPHAN_GRACE_SECONDS=3600",
        "TEMPLY_SMTP_HOST=mail.temply.top",
        "TEMPLY_SMTP_TLS_DIRECTORY=/home/ubuntu/temply-prod/shared/smtp-tls",
        "TEMPLY_ADMIN_ORIGIN=",
        "TEMPLY_ADMIN_ISSUER=",
        "TEMPLY_ADMIN_AUDIENCE=",
        "TEMPLY_ADMIN_JWKS_URL=",
        "TEMPLY_PUSH_ENABLED=false",
        "TEMPLY_EXPO_PUSH_ACCESS_TOKEN=",
        "",
    ])
    roles = f"""\\set ON_ERROR_STOP on
CREATE ROLE temply_prod_migrator LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE PASSWORD '{migrator}';
CREATE ROLE temply_prod_runtime LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE PASSWORD '{runtime}';
REVOKE ALL ON DATABASE temply_prod FROM PUBLIC;
GRANT CONNECT ON DATABASE temply_prod TO temply_prod_migrator, temply_prod_runtime;
ALTER DATABASE temply_prod OWNER TO temply_prod_migrator;
\\connect temply_prod
REVOKE ALL ON SCHEMA public FROM PUBLIC;
ALTER SCHEMA public OWNER TO temply_prod_migrator;
GRANT USAGE, CREATE ON SCHEMA public TO temply_prod_migrator;
"""
    env_path = directory / ".env.production"
    role_path = directory / "production-roles.sql"
    private_write(env_path, env)
    try:
        private_write(role_path, roles)
    except BaseException:
        env_path.unlink(missing_ok=True)
        raise
    print("production env and first-run role SQL created with mode 0600; secret values were not displayed")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
