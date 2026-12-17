#!/usr/bin/env python3
"""Build a production SMTP-only candidate by overlaying reviewed files on frozen r2."""
from copy import copy
from hashlib import sha256
from pathlib import Path, PurePosixPath
import tarfile

ROOT = Path(__file__).resolve().parents[1]
RELEASE = "temply-prod-2026-12-15-r3"
BASE_RELEASE = "temply-prod-2026-12-03-r2"
BASE_SHA256 = "6f5fa9cd016e480bc13482440785fbf092b968df5ae21c7c913476dbfb717d19"
BASE_ARCHIVE = ROOT / ".local" / "releases" / f"{BASE_RELEASE}.tar.gz"
BASE_SIDECAR = BASE_ARCHIVE.with_suffix(BASE_ARCHIVE.suffix + ".sha256")
OUTPUT_DIR = ROOT / ".local" / "releases"
OUTPUT = OUTPUT_DIR / f"{RELEASE}.tar.gz"

OVERLAYS = {
    "services/mail-ingress/src/start.ts": ROOT / "services/mail-ingress/src/start.ts",
    "services/mail-ingress/src/server.ts": ROOT / "services/mail-ingress/src/server.ts",
    "services/mail-ingress/src/smtp-errors.ts": ROOT / "services/mail-ingress/src/smtp-errors.ts",
    "services/mail-ingress/test/smtp-errors.unit.test.ts": ROOT / "services/mail-ingress/test/smtp-errors.unit.test.ts",
    "infrastructure/compose.production.yaml": ROOT / "infrastructure/compose.production.yaml",
    "infrastructure/ops/create-production-secrets.py": ROOT / "infrastructure/ops/create-production-secrets.py",
    "context/production-smtp-resilience-r3-runbook.md": ROOT / "context/production-smtp-resilience-r3-runbook.md",
}

FORBIDDEN_SUFFIXES = {
    ".pem", ".key", ".p12", ".pfx", ".jks", ".keystore", ".mobileprovision",
    ".apk", ".aab", ".ipa", ".xcarchive", ".p8", ".sqlite", ".db", ".bundle",
}
FORBIDDEN_NAMES = {
    "google-services.json", "googleservice-info.plist", "credentials.json", "service-account.json",
}
FORBIDDEN_PARTS = {
    ".git", ".local", "node_modules", "signing", "signing-materials", "credentials", "private-keys",
}


def normalized_parts(name: str) -> tuple[str, ...]:
    return tuple(part for part in PurePosixPath(name).parts if part not in ("", "."))


def is_forbidden(name: str) -> bool:
    parts = normalized_parts(name)
    base = parts[-1].lower() if parts else ""
    return (
        any(part.lower() in FORBIDDEN_PARTS for part in parts)
        or (base.startswith(".env") and base not in {".env.example"})
        or base in FORBIDDEN_NAMES
        or PurePosixPath(base).suffix.lower() in FORBIDDEN_SUFFIXES
        or ".." in parts
        or name.startswith("/")
    )


def main() -> None:
    if sha256(BASE_ARCHIVE.read_bytes()).hexdigest() != BASE_SHA256:
        raise SystemExit("Frozen r2 archive checksum mismatch")
    sidecar_digest = BASE_SIDECAR.read_text(encoding="ascii").split()[0]
    if sidecar_digest != BASE_SHA256:
        raise SystemExit("Frozen r2 sidecar does not match the approved digest")
    for relative, source in OVERLAYS.items():
        if not source.is_file() or source.is_symlink():
            raise SystemExit(f"Missing or unsafe release overlay: {relative}")

    OUTPUT_DIR.mkdir(parents=True, exist_ok=True)
    overlay_names = {f"./{relative}" for relative in OVERLAYS}
    seen: set[str] = set()
    with tarfile.open(BASE_ARCHIVE, mode="r:gz") as base, tarfile.open(
        OUTPUT, mode="w:gz", compresslevel=9
    ) as result:
        for member in base.getmembers():
            if is_forbidden(member.name):
                raise SystemExit(f"Forbidden path in frozen base archive: {member.name}")
            if member.issym() or member.islnk():
                raise SystemExit(f"Link member is not allowed in production archive: {member.name}")
            if not (member.isfile() or member.isdir()):
                raise SystemExit(f"Unsupported tar member: {member.name}")
            if member.name in overlay_names:
                seen.add(member.name)
                continue
            fileobj = base.extractfile(member) if member.isfile() else None
            result.addfile(copy(member), fileobj)

        for relative, source in OVERLAYS.items():
            arcname = f"./{relative}"
            if arcname in seen:
                pass
            elif any(m.name == arcname for m in base.getmembers()):
                # The member was replaced above and is tracked in seen.
                raise SystemExit(f"Overlay replacement bookkeeping failed: {relative}")
            info = result.gettarinfo(str(source), arcname=arcname)
            with source.open("rb") as content:
                result.addfile(info, content)

    with tarfile.open(OUTPUT, mode="r:gz") as result:
        names = result.getnames()
    for name in names:
        if is_forbidden(name):
            raise SystemExit(f"Forbidden path in candidate archive: {name}")
    if not overlay_names.issubset(set(names)):
        raise SystemExit("Candidate archive is missing a reviewed overlay")

    digest = sha256(OUTPUT.read_bytes()).hexdigest()
    size = OUTPUT.stat().st_size
    sidecar = OUTPUT.with_suffix(OUTPUT.suffix + ".sha256")
    sidecar.write_bytes(f"{digest}  {OUTPUT.name}\n".encode("ascii"))
    manifest = (
        f"release={RELEASE}\nbase_release={BASE_RELEASE}\nbase_sha256={BASE_SHA256}\n"
        f"sha256={digest}\nbytes={size}\nentries={len(names)}\n"
        f"overlays={','.join(OVERLAYS)}\nforbidden_path_scan=clean\n"
    )
    (OUTPUT_DIR / f"{RELEASE}.manifest.txt").write_bytes(manifest.encode("utf-8"))
    print(f"release={RELEASE}")
    print(f"archive={OUTPUT}")
    print(f"sha256={digest}")
    print(f"bytes={size}")
    print(f"entries={len(names)}")
    print("base_r2_checksum=verified")
    print(f"overlays={len(OVERLAYS)}")
    print("forbidden_path_scan=clean")


if __name__ == "__main__":
    main()
