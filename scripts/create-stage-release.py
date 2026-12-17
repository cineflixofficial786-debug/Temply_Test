#!/usr/bin/env python3
"""Build and scan a source-only ARM64 staging release archive."""
from hashlib import sha256
from pathlib import Path
import os
import tarfile

ROOT = Path(__file__).resolve().parents[1]
RELEASE = 'temply-stage-2026-12-15-r8'
OUTPUT = ROOT / '.local' / 'stage-release' / f'{RELEASE}.tar.gz'
EXCLUDED_DIRS = {
    '.git', '.local', '.expo', '.turbo', '.next', '.gradle', 'node_modules',
    '__pycache__', '.pytest_cache', 'dist', 'build', 'coverage', 'Pods', 'target',
    'vendor', '.dart_tool',
}
FORBIDDEN_SUFFIXES = {
    '.pem', '.key', '.p12', '.pfx', '.jks', '.keystore', '.mobileprovision',
    '.apk', '.aab', '.ipa', '.xcarchive', '.p8', '.sqlite', '.db', '.bundle',
}
FORBIDDEN_NAMES = {
    'google-services.json', 'googleservice-info.plist', 'credentials.json', 'service-account.json',
}
FORBIDDEN_PATH_PARTS = {'signing', 'signing-materials', 'credentials', 'private-keys'}


def excluded(relative: Path) -> bool:
    if any(part in EXCLUDED_DIRS for part in relative.parts):
        return True
    name = relative.name.lower()
    if name.startswith('.env'):
        return True
    if name in FORBIDDEN_NAMES or Path(name).suffix in FORBIDDEN_SUFFIXES:
        return True
    if any(part.lower() in FORBIDDEN_PATH_PARTS for part in relative.parts):
        return True
    return False


files = []
for directory, names, filenames in os.walk(ROOT):
    base = Path(directory)
    relative_base = base.relative_to(ROOT)
    names[:] = [name for name in names
                if not (base / name).is_symlink() and not excluded(relative_base / name)]
    for filename in filenames:
        path = base / filename
        relative = path.relative_to(ROOT)
        if path.is_symlink() or excluded(relative):
            continue
        files.append((path, relative))

OUTPUT.parent.mkdir(parents=True, exist_ok=True)
with tarfile.open(OUTPUT, mode='w:gz', compresslevel=9) as archive:
    for source, relative in sorted(files, key=lambda pair: pair[1].as_posix()):
        info = archive.gettarinfo(str(source), arcname=relative.as_posix())
        with source.open('rb') as content:
            archive.addfile(info, content)

with tarfile.open(OUTPUT, mode='r:gz') as archive:
    names = archive.getnames()
for name in names:
    path = Path(name)
    if excluded(path):
        raise SystemExit('Forbidden archive path: ' + name)
    if name.startswith('/') or '..' in path.parts:
        raise SystemExit('Unsafe archive path: ' + name)

digest = sha256(OUTPUT.read_bytes()).hexdigest()
size = OUTPUT.stat().st_size
sidecar = OUTPUT.with_suffix(OUTPUT.suffix + '.sha256')
sidecar.write_bytes(f'{digest}  {OUTPUT.name}\n'.encode('ascii'))
print(f'release={RELEASE}')
print(f'archive={OUTPUT}')
print(f'sha256={digest}')
print(f'bytes={size}')
print(f'entries={len(names)}')
print('forbidden_path_scan=clean')
