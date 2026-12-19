"""Tests of the seed's work tables (scripts/seed/work_rows.py: projects, the script of who does what, the expected states
and the fixed dates) before any container runs.

    python3 -I scripts/tests/seed-work-rows.test.py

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
sys.path.insert(0, SEED_DIR)  # work_rows imports seed_rows by name


def load(name):
    spec = importlib.util.spec_from_file_location(name, os.path.join(SEED_DIR, name + ".py"))
    module = importlib.util.module_from_spec(spec)
    sys.modules[name] = module
    spec.loader.exec_module(module)
    return module


seed_rows = load("seed_rows")
work = load("work_rows")
with open(os.path.join(SEED_DIR, "accounts.json"), encoding="utf-8") as handle:
    CATALOGUE = json.load(handle)
ACCOUNTS = CATALOGUE["accounts"]
UTC = datetime.timezone.utc
ANCHOR = datetime.datetime(2026, 12, 12, 9, 0, tzinfo=UTC)
DATASETS = dict((d["key"], d) for d in seed_rows.DATASETS)
WORKSPACES = dict((w["key"], w) for w in seed_rows.WORKSPACES)
BY_KEY = dict((p["key"], p) for p in work.PROJECTS)

TASK_STATUSES = ("incomplete", "annotated", "reviewed", "super_checked", "exported")
ANNOTATION_STATUSES = (
    "unlabeled labeled skipped draft to_be_revised unreviewed accepted accepted_with_minor_changes "
    "accepted_with_major_changes unvalidated validated validated_with_changes rejected"
).split()

QA_CONFIG = (
    '<View><Text name="question" value="$question"/><TextArea name="corrected_question" toName="question"/>'
    '<TextArea name="corrected_answer" toName="question"/><Choices name="quality_status" toName="question">'
    '<Choice value="Correct" selected="true"/><Choice value="Corrected"/></Choices></View>'
)
RATING_CONFIG = (
    '<Choices name="rating" toName="output_text" choice="single-radio">'
    '<Choice alias="1" value="1, Two sentences are not equivalent."/></Choices>'
)


class WorkRows(unittest.TestCase):
    def test_projects_reference_known_entities(self):
        seeded = {k for k, a in ACCOUNTS.items() if a["source"] == "seed"}
        self.assertEqual(len(work.PROJECTS), 13)
        for project in work.PROJECTS:
            key = project["key"]
            self.assertIn(project["org"], ("main", "neighbour"), key)
            self.assertIn(project["workspace"], WORKSPACES, key)
            workspace = WORKSPACES[project["workspace"]]
            self.assertEqual(workspace["org"], project["org"], key)
            if project["dataset"] is not None:
                self.assertIn(project["dataset"], DATASETS, key)
                self.assertEqual(DATASETS[project["dataset"]]["org"], project["org"], key)
            people = [project["created_by"]] + list(project["annotators"]) + list(project["reviewers"]) + list(project["supercheckers"])
            for person in people:
                self.assertIn(person, seeded, key)
                self.assertEqual(ACCOUNTS[person]["org"], project["org"], "%s: %s" % (key, person))
            # the create view admits the superuser, an organisation owner or the workspace's manager
            creator = ACCOUNTS[project["created_by"]]
            if creator["role"] == 4:
                self.assertIn(project["created_by"], workspace["managers"], key)
            else:
                self.assertEqual(creator["role"], 5, key)
            self.assertIn(project["stage"], (1, 2, 3), key)
            self.assertIn(project["project_mode"], ("Annotation", "Collection"), key)
            self.assertIsInstance(project["publish"], bool, key)
        self.assertEqual(len(set(p["key"] for p in work.PROJECTS)), 13)

    def test_titles_unique_and_end_in_seed(self):
        titles = [p["title"] for p in work.PROJECTS]
        self.assertEqual(len(set(titles)), 13)
        for title in titles:
            self.assertTrue(title.endswith(" (seed)"), title)
            self.assertLessEqual(len(title), 100, title)
        self.assertEqual(work.description("A (seed)"), "[seed] A (seed) for the preview. Placeholder text, not real data.")
        for project in work.PROJECTS:
            self.assertLessEqual(len(work.description(project["title"])), 1000)

    def test_types_match_dataset_types(self):
        for project in work.PROJECTS:
            wanted = work.TYPE_INPUT[project["project_type"]]
            if project["project_mode"] == "Collection":
                self.assertIsNone(wanted, project["key"])
                self.assertIsNone(project["dataset"], project["key"])
            else:
                self.assertIsNotNone(wanted, project["key"])
                self.assertEqual(DATASETS[project["dataset"]]["dataset_type"], wanted, project["key"])
        self.assertEqual(work.TYPE_INPUT["MonolingualCollection"], None)
        self.assertEqual(work.TYPE_INPUT["OCRSegmentCategorization"], "OCRDocument")

    def test_no_prediction_types(self):
        # K-64: a registry type with a "prediction" field needs the backend's hard-coded prediction user
        self.assertEqual(len(work.PREDICTION_TYPES), 11)
        for project in work.PROJECTS:
            self.assertNotIn(project["project_type"], work.PREDICTION_TYPES, project["key"])
        self.assertNotIn("OCRSegmentCategorization", work.PREDICTION_TYPES)
        self.assertIn("SentenceSplitting", work.PREDICTION_TYPES)
        self.assertIn("OCRTranscriptionEditing", work.PREDICTION_TYPES)

    def test_batches_disjoint_and_in_range(self):
        # K-66: batch sampling skips an item that already has a task in another batch project of the same type
        taken = {}
        batches = 0
        for project in work.PROJECTS:
            sampling = project["sampling"]
            if sampling == "f":
                continue
            mode, size, number = sampling
            self.assertEqual(mode, "b", project["key"])
            batches += 1
            first, last = size * (number - 1) + 1, size * number  # 1-based rows of the dataset, in id order
            self.assertGreaterEqual(first, 1)
            self.assertLessEqual(last, DATASETS[project["dataset"]]["rows"], project["key"])
            self.assertEqual(last - first + 1, work.EXPECTED[project["key"]]["tasks"], project["key"])
            for other_range in taken.get((project["project_type"], project["dataset"]), []):
                self.assertTrue(last < other_range[0] or first > other_range[1], "%s overlaps %s" % (project["key"], other_range))
            taken.setdefault((project["project_type"], project["dataset"]), []).append((first, last, project["key"]))
        self.assertEqual(batches, 4)
        self.assertEqual(BY_KEY["translation-review"]["sampling"], ("b", 101, 1))
        self.assertEqual(BY_KEY["contextual"]["sampling"], ("b", 11, 11))
        self.assertEqual(BY_KEY["no-unassigned"]["sampling"], ("b", 10, 21))
        self.assertEqual(BY_KEY["similarity"]["sampling"], ("b", 1, 301))

    def test_paging_edges_present(self):
        counts = set(e["tasks"] for e in work.EXPECTED.values())
        for edge in (0, 1, 10, 11, 101):
            self.assertIn(edge, counts)
        self.assertEqual(work.EXPECTED["collection"]["tasks"], 0)

    def test_expected_totals(self):
        tasks = annotations = 0
        for key, expected in work.EXPECTED.items():
            self.assertIn(key, BY_KEY)
            self.assertEqual(sum(expected.get("task_status", {}).values()), expected["tasks"], key)
            if expected["tasks"]:
                self.assertTrue(expected.get("annotator") or key == "summaries-draft", key)
            tasks += expected["tasks"]
            for kind in ("annotator", "reviewer", "superchecker"):
                annotations += sum(expected.get(kind, {}).values())
        self.assertEqual(sorted(work.EXPECTED), sorted(BY_KEY))
        self.assertEqual(tasks, work.TOTAL_TASKS)
        self.assertEqual(work.TOTAL_TASKS, 311)
        self.assertEqual(annotations, work.TOTAL_ANNOTATIONS)
        self.assertEqual(work.TOTAL_ANNOTATIONS, 325)
        # one annotator annotation per pulled task
        for key, expected in work.EXPECTED.items():
            pulled = sum(expected.get("annotator", {}).values())
            self.assertLessEqual(pulled, expected["tasks"], key)

    def test_every_state_planned(self):
        task_statuses, annotation_statuses = set(), set()
        for expected in work.EXPECTED.values():
            task_statuses |= set(expected.get("task_status", {}))
            for kind in ("annotator", "reviewer", "superchecker"):
                annotation_statuses |= set(expected.get(kind, {}))
        # "freezed" is in the backend's list but no code path sets it
        self.assertEqual(sorted(task_statuses), sorted(TASK_STATUSES))
        self.assertEqual(sorted(annotation_statuses), sorted(ANNOTATION_STATUSES))
        for expected in work.EXPECTED.values():
            for counts in expected.values():
                if isinstance(counts, dict):
                    self.assertTrue(all(isinstance(n, int) and n > 0 for n in counts.values()))

    def test_member_roles_allowed(self):
        for project in work.PROJECTS:
            for person in project["reviewers"]:
                self.assertGreaterEqual(ACCOUNTS[person]["role"], 2, "%s reviewer %s" % (project["key"], person))
            for person in project["supercheckers"]:
                self.assertGreaterEqual(ACCOUNTS[person]["role"], 3, "%s super-checker %s" % (project["key"], person))
            self.assertEqual(len(project["annotators"]) >= 1 or project["key"] == "summaries-draft", True, project["key"])
            if project["publish"]:
                self.assertGreaterEqual(len(project["annotators"]), 1, project["key"])
            # stage 2 and 3 need someone to review; stage 3 someone to super-check
            if project["stage"] >= 2:
                self.assertTrue(project["reviewers"], project["key"])
            if project["stage"] == 3:
                self.assertTrue(project["supercheckers"], project["key"])
        self.assertEqual(BY_KEY["qa-published"]["annotators"], ["annotator", "reviewer", "frozen"])
        self.assertEqual(BY_KEY["collection"]["created_by"], "manager")
        self.assertFalse(BY_KEY["summaries-draft"]["publish"])
        self.assertTrue(BY_KEY["neighbour"]["org"] == "neighbour")

    def test_script_ordinals_in_range(self):
        roles = {"pull": "annotators", "annotate": "annotators", "pull_review": "reviewers", "review": "reviewers",
                 "pull_supercheck": "supercheckers", "supercheck": "supercheckers"}
        seen = set()
        for number, step in enumerate(work.SCRIPT, 1):
            project = BY_KEY[step["project"]]
            seen.add(step["do"])
            actor = step["actor"]
            if step["do"] in roles:
                self.assertIn(actor, project[roles[step["do"]]], "step %d" % number)
            else:
                self.assertEqual(ACCOUNTS[actor]["role"], 5, "step %d: %s" % (number, step["do"]))
            tasks = work.EXPECTED[step["project"]]["tasks"]
            if "ordinals" in step:
                first, last = step["ordinals"]
                self.assertLessEqual(1, first, "step %d" % number)
                self.assertLessEqual(first, last, "step %d" % number)
                self.assertLessEqual(last, tasks, "step %d" % number)
                self.assertEqual(work.ordinals(step["ordinals"]), list(range(first, last + 1)))
                self.assertIn(step["status"], ANNOTATION_STATUSES)
            if step["do"] in ("pull", "pull_review", "pull_supercheck"):
                self.assertGreaterEqual(step["n"], 1)
                self.assertLessEqual(step["n"], 10000)
                self.assertLessEqual(step["n"], max(tasks, 1))
            if step["do"] == "remove_annotator":
                self.assertIn(step["user"], project["annotators"])
            if step["do"] == "add_annotators":
                self.assertTrue(set(step["users"]).isdisjoint(project["annotators"]))
        self.assertEqual(seen, {"pull", "pull_review", "pull_supercheck", "annotate", "review", "supercheck",
                                "remove_annotator", "add_annotators", "export", "archive", "update"})
        # the steps the plan names stay where they are: 27 steps, the frozen member first
        self.assertEqual(len(work.SCRIPT) >= 27, True)
        self.assertEqual(work.SCRIPT[0]["actor"], "frozen")
        self.assertEqual(work.SCRIPT[1]["do"], "remove_annotator")
        for step in work.SCRIPT:
            if "notes" in step:
                self.assertTrue(step["notes"].startswith("[seed]"), step)

    def test_dates_fixed_and_not_after_anchor(self):
        self.assertEqual(work.project_dates(0)[0], datetime.datetime(2026, 8, 4, 9, 0, tzinfo=UTC))
        created, published = work.project_dates(5)
        self.assertEqual(created, ANCHOR - datetime.timedelta(days=130) + datetime.timedelta(hours=5))
        self.assertEqual(published - created, datetime.timedelta(days=1))
        self.assertEqual(work.annotation_date(1, 0, 3), seed_rows.dated(1))
        self.assertEqual(work.annotation_date(1, 0, 3), datetime.datetime(2026, 12, 5, 9, 0, tzinfo=UTC))
        self.assertEqual(work.annotation_date(1, 2, 1), seed_rows.dated(1) - datetime.timedelta(days=2, hours=2))
        self.assertEqual(work.annotation_date(1, 2, 2), seed_rows.dated(1) - datetime.timedelta(days=1, hours=2))
        dates = []
        for j in range(1, 102):
            for i in range(0, 13):
                for kind in (1, 2, 3):
                    when = work.annotation_date(j, i, kind)
                    self.assertLessEqual(when, ANCHOR)
                    self.assertEqual(when, work.annotation_date(j, i, kind), "deterministic")
                    self.assertGreaterEqual(when, work.project_dates(i)[1], "annotated after the project was published")
                    dates.append(when)
        self.assertGreaterEqual((max(dates) - min(dates)).days, 90)
        for i in range(13):
            created, published = work.project_dates(i)
            self.assertLessEqual(published, ANCHOR)
        self.assertEqual(work.notification_date(0), ANCHOR)
        self.assertEqual(work.notification_date(3), ANCHOR - datetime.timedelta(hours=18))
        self.assertEqual(work.bookmark_date(0), ANCHOR)
        self.assertEqual(work.bookmark_date(2), ANCHOR - datetime.timedelta(days=2))
        self.assertEqual(work.lead_time(0), 30.0)
        self.assertEqual(work.lead_time(1), 67.0)
        self.assertTrue(30.0 <= work.lead_time(999) < 630.0)

    def test_result_builder(self):
        result = work.result_from_label_config(QA_CONFIG, 3)
        self.assertEqual(result, [
            {"id": "seed-0", "type": "textarea", "from_name": "corrected_question", "to_name": "question",
             "value": {"text": ["[seed] answer 3"]}},
            {"id": "seed-1", "type": "textarea", "from_name": "corrected_answer", "to_name": "question",
             "value": {"text": ["[seed] answer 3"]}},
            {"id": "seed-2", "type": "choices", "from_name": "quality_status", "to_name": "question",
             "value": {"choices": ["Correct"]}},
        ])
        self.assertEqual(work.result_from_label_config(RATING_CONFIG, 1), [
            {"id": "seed-0", "type": "choices", "from_name": "rating", "to_name": "output_text",
             "value": {"choices": ["1, Two sentences are not equivalent."]}},
        ])
        self.assertEqual(work.result_from_label_config("<View><Text name='a' value='$a'/></View>", 1), [])

    def test_languages_platform(self):
        used = set(seed_rows.PLATFORM_LANGUAGES_USED)
        seen = set()
        for project in work.PROJECTS:
            for field in ("src_language", "tgt_language"):
                if project[field] is not None:
                    self.assertIn(project[field], used, project["key"])
                    seen.add(project[field])
            for value in project["variable_parameters"].values():
                self.assertIn(value, used, project["key"])
                seen.add(value)
        self.assertIn("Kokborok", seen)
        self.assertIn("Khas Bangla", seen)
        self.assertEqual(BY_KEY["bn-mono-translation"]["tgt_language"], "Khas Bangla")
        self.assertEqual(BY_KEY["bn-mono-translation"]["variable_parameters"], {"output_language": "Khas Bangla"})
        self.assertEqual(BY_KEY["collection"]["variable_parameters"], {"language": "Kokborok"})

    def test_bookmarks_and_text_pass_the_tripwire(self):
        self.assertEqual(work.BOOKMARKS, [("annotator", "qa-published"), ("owner", "qa-published"),
                                          ("owner", "translation-review"), ("reviewer", "audit-supercheck")])
        for user, project in work.BOOKMARKS:
            self.assertIn(user, ACCOUNTS)
            self.assertIn(project, BY_KEY)
        texts = [p["title"] for p in work.PROJECTS] + [work.description(p["title"]) for p in work.PROJECTS]
        texts += [s["notes"] for s in work.SCRIPT if "notes" in s] + [work.UPDATE_DESCRIPTION]
        for text in texts:
            self.assertEqual(seed_rows.foreign_reference(text), [], text)
            self.assertNotRegex(text, r"[<>]")
        self.assertTrue(work.UPDATE_DESCRIPTION.startswith("[seed]"))

    def test_expected_notifications(self):
        expected = work.EXPECTED_NOTIFICATIONS
        self.assertEqual(sum(expected["types"].values()), expected["total"])
        self.assertEqual(expected["total"], 31)
        # one publish notification per published project, one add-member per member call (annotators of 12 projects, the
        # reviewers of 2, the super-checker of 1) and the photo added after publishing
        published = [p for p in work.PROJECTS if p["publish"]]
        self.assertEqual(expected["types"]["publish_project"], len(published))
        calls = sum(1 for p in work.PROJECTS if p["annotators"]) + sum(1 for p in work.PROJECTS if p["reviewers"]) + sum(1 for p in work.PROJECTS if p["supercheckers"])
        later = sum(1 for s in work.SCRIPT if s["do"] == "add_annotators")
        self.assertEqual(expected["types"]["add_member"], calls + later)
        for person in expected["receivers"]:
            self.assertIn(person, ACCOUNTS)
        self.assertNotIn("owner", expected["receivers"], "the owner is a member of no project")

    def test_expected_matches_the_plan(self):
        # spot checks of the numbers the walk in docs/handoff/PREVIEW.md quotes
        e = work.EXPECTED
        self.assertEqual(e["qa-published"]["task_status"], {"exported": 5, "annotated": 18, "incomplete": 37})
        self.assertEqual(e["translation-review"]["task_status"], {"reviewed": 29, "annotated": 19, "incomplete": 53})
        self.assertEqual(e["audit-supercheck"]["task_status"], {"super_checked": 17, "reviewed": 9, "annotated": 4})
        self.assertEqual(e["audit-supercheck"]["superchecker"]["validated"], 12)
        self.assertEqual(e["no-unassigned"]["annotator"], {"unlabeled": 10})


if __name__ == "__main__":
    unittest.main(verbosity=1)
