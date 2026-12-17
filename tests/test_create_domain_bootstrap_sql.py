import hashlib
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
GENERATOR = ROOT / "infrastructure" / "ops" / "create-domain-bootstrap-sql.py"


class DomainBootstrapSqlTest(unittest.TestCase):
    def test_activation_and_audit_are_sequential_and_guarded(self):
        release = "temply-prod-2026-12-04-r3"
        with tempfile.TemporaryDirectory() as directory:
            output = Path(directory) / "activate-domain.sql"
            result = subprocess.run(
                [sys.executable, str(GENERATOR), release, str(output)],
                check=False,
                capture_output=True,
                text=True,
            )
            self.assertEqual(result.returncode, 0, result.stderr)
            sql = output.read_text(encoding="utf-8")

        update_position = sql.index("UPDATE domains AS d SET is_active = true")
        audit_position = sql.index("INSERT INTO admin_audit")
        self.assertLess(update_position, audit_position)
        self.assertIn("SELECT d.id INTO domain_uuid", sql)
        self.assertIn("d.hostname = 'temply.top' AND d.is_active = false", sql)
        self.assertIn("FOR UPDATE", sql)
        self.assertIn("GET DIAGNOSTICS affected = ROW_COUNT", sql)
        self.assertIn("IF affected <> 1", sql)
        self.assertIn("a.action = 'domain.status_changed' AND a.target_id = domain_uuid", sql)
        self.assertIn("old_enabled, new_enabled", sql)
        self.assertIn("VALUES ('" + hashlib.sha256(
            f"temply-bootstrap:{release}:domain-enable".encode()
        ).hexdigest() + "', 'domain.status_changed', domain_uuid, false, true)", sql)
        self.assertNotIn("WITH new_domain", sql)
        self.assertNotIn("UPDATE domains AS d SET is_active = true\n  FROM", sql)

    def test_rejects_invalid_release_id_before_creating_output(self):
        with tempfile.TemporaryDirectory() as directory:
            output = Path(directory) / "activate-domain.sql"
            result = subprocess.run(
                [sys.executable, str(GENERATOR), "invalid-release", str(output)],
                check=False,
                capture_output=True,
                text=True,
            )
            self.assertEqual(result.returncode, 2)
            self.assertFalse(output.exists())


if __name__ == "__main__":
    unittest.main()
