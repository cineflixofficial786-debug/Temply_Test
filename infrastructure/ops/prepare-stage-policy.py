#!/usr/bin/env python3
"""Set only approved non-secret inbox/session policy values in .env.stage."""
from pathlib import Path
import os
import stat
import tempfile

env_path = Path('/home/ubuntu/temply-stage/.env.stage')
if not env_path.is_file():
    raise SystemExit('Missing protected .env.stage; no file was changed')

values = {
    'TEMPLY_SESSION_TTL_SECONDS': '86400',
    'TEMPLY_INBOX_TTL_SECONDS': '3600',
    'TEMPLY_INBOX_MAX_TTL_SECONDS': '86400',
    'TEMPLY_INBOX_EXTEND_SECONDS': '600',
}
lines = env_path.read_text(encoding='utf-8').splitlines()
for key, value in values.items():
    matches = [i for i, line in enumerate(lines) if line.partition('=')[0] == key]
    if len(matches) > 1:
        raise SystemExit(f'{key} occurs more than once; no file was changed')
    assignment = f'{key}={value}'
    if matches:
        lines[matches[0]] = assignment
    else:
        lines.append(assignment)

fd, temporary = tempfile.mkstemp(prefix='.env.stage.', dir=env_path.parent, text=True)
try:
    with os.fdopen(fd, 'w', encoding='utf-8', newline='\n') as output:
        output.write('\n'.join(lines) + '\n')
        output.flush()
        os.fsync(output.fileno())
    os.chmod(temporary, stat.S_IRUSR | stat.S_IWUSR)
    os.replace(temporary, env_path)
finally:
    if os.path.exists(temporary):
        os.unlink(temporary)

if stat.S_IMODE(env_path.stat().st_mode) != 0o600:
    raise SystemExit('.env.stage mode is not 600 after update')
print('env_mode=600')
for key, value in values.items():
    print(f'{key}={value}')
