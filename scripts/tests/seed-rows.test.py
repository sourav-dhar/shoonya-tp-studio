"""Tests of the seed's data tables (scripts/seed/seed_rows.py and accounts.json) before any container runs.

    python3 -I scripts/tests/seed-rows.test.py

Pure Python, no Django. Run by `npm run test:preview`.
"""
import csv
import datetime
import hashlib
import importlib.util
import io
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
            {"English", "Bengali", "Kokborok", "Chakma", "Hindi", "Khas Bangla", "Sylheti", "Noakhali", "Chittagonian", "Cumilla", "Mymensingh", "Dhakaiya"},
        )
        for key, account in CATALOGUE["accounts"].items():
            for language in account["languages"]:
                self.assertIn(language, used, key)
        for dataset in rows.DATASETS:
            for row in rows.rows_for(dataset["key"]):
                for column in ("language", "input_language", "output_language"):
                    if column in row:
                        self.assertIn(row[column], used, "%s %s" % (dataset["key"], column))


DATASET_KEYS = [
    "kok-sentences",
    "bn-sentences",
    "en-kok-pairs",
    "bn-dialect-pairs",
    "kok-qa",
    "kok-qa-derived",
    "kok-summaries",
    "mixed-audit",
    "empty-sentences",
    "speech",
    "ocr-docs",
    "neighbour-sentences",
]
DIALECTS = ["Khas Bangla", "Sylheti", "Noakhali", "Chittagonian", "Cumilla", "Mymensingh", "Dhakaiya"]
BENGALI = re.compile("[ঀ-৿]")
DEVANAGARI = re.compile("[ऀ-ॿ]")
CHAKMA = re.compile("[\U00011100-\U0001114f]")
MARKER = re.compile(r"^\[seed (\d{4})\]")
# the text-like columns of each dataset type (every one starts with the seed marker)
TEXT_COLUMNS = {
    "SentenceText": ("text",),
    "TranslationPair": ("input_text", "output_text"),
    "QuestionAnswer": ("question",),
    "Summarization": ("text",),
    "TextAudit": ("text",),
    "SpeechConversation": ("scenario",),
    "OCRDocument": (),
}


def by_key():
    return dict((d["key"], d) for d in rows.DATASETS)


class SeedDatasets(unittest.TestCase):
    def test_dataset_table(self):
        self.assertEqual([d["key"] for d in rows.DATASETS], DATASET_KEYS)
        seeded = {k: a for k, a in CATALOGUE["accounts"].items() if a["source"] == "seed"}
        names = [d["instance_name"] for d in rows.DATASETS]
        self.assertEqual(len(set(names)), len(names))
        for dataset in rows.DATASETS:
            self.assertEqual(
                sorted(dataset), ["dataset_type", "instance_name", "key", "org", "parent", "public_to_managers", "rows", "users"]
            )
            self.assertTrue(dataset["instance_name"].endswith("(seed)"), dataset["key"])
            self.assertIn(dataset["org"], ("main", "neighbour"))
            self.assertIsInstance(dataset["public_to_managers"], bool)
            self.assertGreaterEqual(len(dataset["users"]), 1, dataset["key"])
            for key in dataset["users"]:
                self.assertIn(key, seeded, dataset["key"])
                self.assertEqual(seeded[key]["org"], dataset["org"], "%s in %s" % (key, dataset["key"]))
        table = by_key()
        self.assertEqual([k for k, d in table.items() if d["public_to_managers"]], ["bn-sentences"])
        self.assertEqual([(k, d["parent"]) for k, d in table.items() if d["parent"]], [("kok-qa-derived", "kok-qa")])
        self.assertLess(DATASET_KEYS.index("kok-qa"), DATASET_KEYS.index("kok-qa-derived"), "a parent comes first")
        self.assertEqual(table["neighbour-sentences"]["org"], "neighbour")
        self.assertEqual(table["neighbour-sentences"]["users"], ["neighbour_owner"])
        self.assertEqual(table["kok-sentences"]["users"], ["owner", "manager"])
        self.assertEqual(table["kok-qa"]["users"], ["owner", "manager"])
        self.assertEqual(
            dict((k, d["dataset_type"]) for k, d in table.items()),
            {
                "kok-sentences": "SentenceText",
                "bn-sentences": "SentenceText",
                "en-kok-pairs": "TranslationPair",
                "bn-dialect-pairs": "TranslationPair",
                "kok-qa": "QuestionAnswer",
                "kok-qa-derived": "QuestionAnswer",
                "kok-summaries": "Summarization",
                "mixed-audit": "TextAudit",
                "empty-sentences": "SentenceText",
                "speech": "SpeechConversation",
                "ocr-docs": "OCRDocument",
                "neighbour-sentences": "SentenceText",
            },
        )
        # what each role will see (visible_datasets): the owner everything, owner_plain everything of its organisation,
        # a manager the datasets it was added to and the ones public to managers
        main = [d for d in rows.DATASETS if d["org"] == "main"]
        self.assertEqual(len(rows.DATASETS), 12)
        self.assertEqual(len(main), 11)
        self.assertEqual(sorted(d["key"] for d in main if "manager" in d["users"] or d["public_to_managers"]), ["bn-sentences", "kok-qa", "kok-sentences"])

    def test_dataset_row_counts(self):
        for dataset in rows.DATASETS:
            self.assertEqual(len(rows.rows_for(dataset["key"])), dataset["rows"], dataset["key"])
        self.assertEqual(sum(d["rows"] for d in rows.DATASETS), 1433)
        self.assertEqual(
            dict((d["key"], d["rows"]) for d in rows.DATASETS),
            {
                "kok-sentences": 40,
                "bn-sentences": 30,
                "en-kok-pairs": 1200,
                "bn-dialect-pairs": 28,
                "kok-qa": 60,
                "kok-qa-derived": 10,
                "kok-summaries": 20,
                "mixed-audit": 30,
                "empty-sentences": 0,
                "speech": 5,
                "ocr-docs": 5,
                "neighbour-sentences": 5,
            },
        )

    def test_rows_are_deterministic(self):
        for dataset in rows.DATASETS:
            self.assertEqual(rows.rows_for(dataset["key"]), rows.rows_for(dataset["key"]))
            self.assertEqual(rows.csv_text(dataset["key"]), rows.csv_text(dataset["key"]))
        self.assertEqual(rows.sha256_hex("a"), hashlib.sha256(b"a").hexdigest())
        with self.assertRaises(KeyError):
            rows.rows_for("no-such-dataset")

    def test_rows_have_one_shape_and_the_seed_mark(self):
        for dataset in rows.DATASETS:
            data = rows.rows_for(dataset["key"])
            if not data:
                continue
            shape = list(data[0])
            self.assertIn("metadata_json", shape)
            for number, row in enumerate(data, 1):
                self.assertEqual(list(row), shape, "%s row %d" % (dataset["key"], number))
                for value in row.values():
                    self.assertIsInstance(value, (str, int, float), "%s row %d" % (dataset["key"], number))
                metadata = json.loads(row["metadata_json"])
                self.assertIs(metadata["seed"], True)
                self.assertEqual(metadata["dataset"], dataset["key"])
                for column in TEXT_COLUMNS[dataset["dataset_type"]]:
                    found = MARKER.match(row[column])
                    self.assertIsNotNone(found, "%s row %d %s starts [seed NNNN]" % (dataset["key"], number, column))
                    if (dataset["key"], number) != ("mixed-audit", 30):  # the duplicate pair repeats row 29 on purpose
                        self.assertEqual(int(found.group(1)), number, "%s row %d" % (dataset["key"], number))
                    self.assertIn(" ", row[column], "the marker is followed by text")

    def test_csv_round_trips(self):
        self.assertEqual(rows.csv_text("empty-sentences"), "")
        for dataset in rows.DATASETS:
            data = rows.rows_for(dataset["key"])
            if not data:
                continue
            text = rows.csv_text(dataset["key"])
            self.assertNotIn("\r", text)
            self.assertTrue(text.startswith(",".join(data[0]) + "\n"), dataset["key"])
            back = list(csv.DictReader(io.StringIO(text, newline="")))
            self.assertEqual(len(back), len(data))
            self.assertEqual([dict((k, str(v)) for k, v in row.items()) for row in data], back, dataset["key"])

    def test_scripts_present(self):
        kok = rows.rows_for("kok-sentences")
        self.assertEqual(len(kok), 40)
        for row in kok:
            self.assertEqual(row["language"], "Kokborok")
        for row in kok[:20]:
            self.assertTrue(BENGALI.search(row["text"]), row["text"])
        for row in kok[20:]:
            self.assertFalse(BENGALI.search(row["text"]), row["text"])
            self.assertTrue(re.search("[A-Za-z]{2}", MARKER.sub("", row["text"])), row["text"])
        audit = rows.rows_for("mixed-audit")
        self.assertEqual(len(audit), 30)
        chakma = [r for r in audit if CHAKMA.search(r["text"])]
        self.assertEqual(len(chakma), 5)
        for row in chakma:
            self.assertEqual(row["language"], "Chakma")
        self.assertEqual(len([r for r in audit if "�" in r["text"]]), 1)
        self.assertEqual(len([r for r in audit if len(r["text"]) == 2000]), 1)
        self.assertEqual(len([r for r in audit if re.search("[0-9]", MARKER.sub("", r["text"]))]), 5)
        self.assertEqual(audit[28], audit[29], "rows 29 and 30 are the duplicate pair")
        self.assertNotEqual(audit[27], audit[28])
        hindi = [r for r in audit if r["language"] == "Hindi"]
        self.assertGreaterEqual(len(hindi), 3)
        for row in hindi:
            self.assertTrue(DEVANAGARI.search(row["text"]), row["text"])
        bengali = rows.rows_for("bn-sentences")
        self.assertEqual(len(bengali), 30)
        for row in bengali:
            self.assertEqual(row["language"], "Bengali")
            self.assertTrue(BENGALI.search(row["text"]))
        self.assertEqual(MARKER.sub("", bengali[0]["text"]).strip(), "আজ আকাশ পরিষ্কার।")
        self.assertEqual(MARKER.sub("", bengali[8]["text"]).strip(), "আজ আকাশ পরিষ্কার।", "the eight sentences are cycled")
        english = rows.rows_for("en-kok-pairs")
        self.assertEqual(MARKER.sub("", english[0]["input_text"]).strip(), "The sky is clear today.")
        self.assertEqual(MARKER.sub("", english[7]["input_text"]).strip(), "Children are playing in the field.")
        self.assertEqual(MARKER.sub("", english[8]["input_text"]).strip(), "The sky is clear today.")
        for row in english:
            self.assertEqual((row["input_language"], row["output_language"]), ("English", "Kokborok"))
            self.assertFalse(BENGALI.search(row["output_text"]))

    def test_dialects_covered(self):
        pairs = rows.rows_for("bn-dialect-pairs")
        self.assertEqual(len(pairs), 28)
        self.assertEqual([r["output_language"] for r in pairs], [d for d in DIALECTS for _ in range(4)], "dialect by dialect, 4 rows each")
        for row in pairs:
            self.assertEqual(row["input_language"], "Bengali")
            self.assertTrue(BENGALI.search(row["input_text"]))
            self.assertTrue(BENGALI.search(row["output_text"]))
        self.assertEqual(sorted(set(r["output_language"] for r in pairs)), sorted(DIALECTS))

    def test_media_urls_are_placeholders(self):
        urls = []
        for dataset in rows.DATASETS:
            for row in rows.rows_for(dataset["key"]):
                for value in row.values():
                    if isinstance(value, str):
                        urls += re.findall(r"https?://[^\s\"]+", value)
                        self.assertNotIn("@", value, "no address in any cell")
        self.assertEqual(len(urls), 10)
        for url in urls:
            self.assertRegex(url, r"^https://media\.preview\.shoonya\.invalid/(audio|ocr)/seed-0[1-5]\.(wav|png)$")
        speech = rows.rows_for("speech")
        self.assertEqual([r["audio_url"] for r in speech], ["https://media.preview.shoonya.invalid/audio/seed-0%d.wav" % n for n in range(1, 6)])
        for row in speech:
            self.assertEqual((row["audio_duration"], row["speaker_count"], row["language"]), (12.5, 1, "Kokborok"))
            self.assertEqual(len(json.loads(row["speakers_json"])), 1)
        ocr = rows.rows_for("ocr-docs")
        self.assertEqual([r["image_url"] for r in ocr], ["https://media.preview.shoonya.invalid/ocr/seed-0%d.png" % n for n in range(1, 6)])
        for row in ocr:
            self.assertEqual((row["file_type"], row["ocr_type"], row["ocr_domain"], row["language"]), ("PNG", "PR", "OT", "Bengali"))

    def test_edge_shapes_the_screens_need(self):
        everything = []
        for dataset in rows.DATASETS:
            for number, row in enumerate(rows.rows_for(dataset["key"]), 1):
                everything.append((dataset["key"], number, row))
        special = [(k, n) for k, n, row in everything if all(c in " ".join(str(v) for c, v in row.items() if c != "metadata_json") for c in '&<>"') and "<script" not in str(row).lower()]
        self.assertGreaterEqual(len(special), 2, "rows holding & < > and a double quote (the screens must escape them)")
        long_token = [(k, n) for k, n, row in everything for v in row.values() if isinstance(v, str) and len(v) >= 100 and not re.search(r"\s", MARKER.sub("", v).strip())]
        self.assertGreaterEqual(len(long_token), 2, "a single token of 100 characters or more")
        long_text = [(k, n) for k, n, row in everything for v in row.values() if isinstance(v, str) and len(v) >= 1000]
        self.assertGreaterEqual(len(long_text), 3, "texts of 1,000 characters or more")
        empty = {}
        for k, n, row in everything:
            for column in ("context", "summary", "answer", "machine_translation"):
                if column in row and row[column] == "":
                    empty.setdefault((k, column), 0)
                    empty[(k, column)] += 1
        self.assertIn(("kok-sentences", "context"), empty)
        self.assertIn(("kok-qa", "context"), empty)
        self.assertIn(("kok-summaries", "summary"), empty)
        self.assertIn(("en-kok-pairs", "machine_translation"), empty)
        for key, number, row in everything:
            for value in row.values():
                if isinstance(value, str):
                    self.assertNotRegex(value.lower(), r"<script|javascript:|onerror=", "%s %d: markup that would run is not seeded" % (key, number))

    def test_qa_and_summaries(self):
        qa = rows.rows_for("kok-qa")
        for number, row in enumerate(qa, 1):
            self.assertEqual(row["language"], "Kokborok")
            if number <= 20:
                self.assertTrue(row["context"].startswith("[seed %04d]" % number), number)
            else:
                self.assertEqual(row["context"], "", number)
        derived = rows.rows_for("kok-qa-derived")
        self.assertEqual(len(derived), 10)
        summaries = rows.rows_for("kok-summaries")
        for row in summaries[:19]:
            self.assertTrue(row["summary"])
            self.assertLess(len(row["summary"]), len(row["text"]))

    def test_csv_text_is_what_the_task_gets(self):
        # the CSV the seed uploads: header = the row keys, "\n" line ends, UTF-8, no BOM, sha256 of those bytes
        text = rows.csv_text("kok-sentences")
        self.assertFalse(text.startswith("﻿"))
        self.assertEqual(rows.sha256_hex(text), hashlib.sha256(text.encode("utf-8")).hexdigest())
        digests = [rows.sha256_hex(rows.csv_text(d["key"])) for d in rows.DATASETS if d["rows"]]
        self.assertEqual(len(set(digests)), len(digests), "no two datasets share a file")


if __name__ == "__main__":
    unittest.main(verbosity=1)
