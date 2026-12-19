"""Tests of the seed's data tables (scripts/seed/seed_rows.py and accounts.json) before any container runs.

    python3 -I scripts/tests/seed-rows.test.py

Pure Python, no Django. Run by `npm run test:preview`.
"""
import datetime
import importlib.util
import json
import os
import re
import sys
import unittest

sys.dont_write_bytecode = True  # the seed directory stays clean

HERE = os.path.dirname(os.path.abspath(__file__))
SEED_DIR = os.path.join(HERE, "..", "seed")


def load(name):
    spec = importlib.util.spec_from_file_location(name, os.path.join(SEED_DIR, name + ".py"))
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


rows = load("seed_rows")
with open(os.path.join(SEED_DIR, "accounts.json"), encoding="utf-8") as handle:
    CATALOGUE = json.load(handle)
UTC = datetime.timezone.utc
ANCHOR = datetime.datetime(2026, 12, 12, 9, 0, tzinfo=UTC)


class SeedRows(unittest.TestCase):
    def test_workspaces_reference_known_accounts(self):
        seeded = {k for k, a in CATALOGUE["accounts"].items() if a["source"] == "seed"}
        self.assertEqual([w["key"] for w in rows.WORKSPACES], ["kok-text", "bengali-text", "archived", "empty", "neighbour"])
        for workspace in rows.WORKSPACES:
            self.assertIn(workspace["org"], ("main", "neighbour"))
            people = list(workspace["members"]) + list(workspace["managers"]) + list(workspace["frozen"])
            people.append(workspace["created_by"])
            for key in people:
                self.assertIn(key, seeded, workspace["key"])
                self.assertEqual(CATALOGUE["accounts"][key]["org"], workspace["org"], "%s in %s" % (key, workspace["key"]))
            self.assertTrue(set(workspace["managers"]) <= set(workspace["members"]), workspace["key"])
            self.assertTrue(set(workspace["frozen"]) <= set(workspace["members"]), workspace["key"])
            self.assertIn(workspace["created_by"], workspace["members"])
            self.assertIsInstance(workspace["is_archived"], bool)
            self.assertIsInstance(workspace["public_analytics"], bool)
        main = [w for w in rows.WORKSPACES if w["org"] == "main"]
        for workspace in main:
            self.assertIn("owner", workspace["members"], "owner is a member of every main workspace")
        by_key = {w["key"]: w for w in rows.WORKSPACES}
        self.assertEqual(by_key["kok-text"]["managers"], ["manager"])
        self.assertEqual(by_key["kok-text"]["frozen"], ["frozen"])
        self.assertEqual(by_key["neighbour"]["members"], ["neighbour_owner"])
        self.assertTrue(by_key["archived"]["is_archived"])

    def test_dates_never_after_the_anchor(self):
        for i in range(2001):
            self.assertLessEqual(rows.dated(i), ANCHOR, i)
        self.assertEqual(rows.ANCHOR, "2026-12-12T09:00:00Z")

    def test_dates_are_fixed(self):
        self.assertEqual(rows.dated(0), ANCHOR)
        self.assertEqual(rows.dated(1), ANCHOR - datetime.timedelta(days=7))
        self.assertEqual(rows.dated(18), ANCHOR - datetime.timedelta(days=6))
        self.assertEqual(rows.day_offset(18), 6)
        self.assertEqual(rows.dated(0).tzinfo, UTC)
        self.assertEqual(rows.dated(5), rows.dated(5))

    def test_names_end_in_seed(self):
        self.assertTrue(rows.MAIN_ORG.endswith("(seed)"))
        self.assertTrue(rows.NEIGHBOUR_ORG.endswith("(seed)"))
        self.assertNotEqual(rows.MAIN_ORG, rows.NEIGHBOUR_ORG)
        for workspace in rows.WORKSPACES:
            self.assertTrue(workspace["workspace_name"].endswith("(seed)"), workspace["workspace_name"])
        names = [w["workspace_name"] for w in rows.WORKSPACES]
        self.assertEqual(len(set(names)), len(names))
        for account in CATALOGUE["accounts"].values():
            if account["source"] == "seed":
                self.assertEqual(account["last_name"], "(seed)")

    def test_every_address_and_url_is_invalid(self):
        paths = [os.path.join(SEED_DIR, name) for name in sorted(os.listdir(SEED_DIR)) if name.endswith((".py", ".json"))]
        self.assertGreaterEqual(len(paths), 3)
        ok_host = re.compile(r"^([a-z0-9-]+\.)*preview\.shoonya\.invalid$")
        for path in paths:
            with open(path, encoding="utf-8") as handle:
                text = handle.read()
            for host in re.findall(r"[A-Za-z0-9._%+-]+@([A-Za-z0-9.-]+\.[A-Za-z]{2,})", text):
                self.assertRegex(host, ok_host, "%s names an address on %s" % (os.path.basename(path), host))
            for host in re.findall(r"https?://([A-Za-z0-9.-]+)", text):
                self.assertTrue(ok_host.match(host) or host in ("localhost", "127.0.0.1"), "%s names %s" % (os.path.basename(path), host))

    def test_unverified_has_the_codes_the_verify_flow_needs(self):
        # the real flow always sets both codes next to unverified_email, and verify_email_updation needs both non-empty
        for key, account in CATALOGUE["accounts"].items():
            old, new = account.get("old_email_update_code"), account.get("new_email_verification_code")
            if key == "unverified":
                self.assertEqual((old, new), ("seedoldcode01", "seednewcode01"))
                self.assertTrue(account["unverified_email"])
            else:
                self.assertIsNone(old, key)
                self.assertIsNone(new, key)

    def test_languages_are_platform_languages(self):
        used = set(rows.PLATFORM_LANGUAGES_USED)
        self.assertEqual(
            used,
            {"English", "Bengali", "Kokborok", "Chakma", "Khas Bangla", "Sylheti", "Noakhali", "Chittagonian", "Cumilla", "Mymensingh", "Dhakaiya"},
        )
        for key, account in CATALOGUE["accounts"].items():
            for language in account["languages"]:
                self.assertIn(language, used, key)


if __name__ == "__main__":
    unittest.main(verbosity=1)
