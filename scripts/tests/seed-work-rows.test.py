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
        self.assertEqual(len(work.PROJECTS), 14)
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
        self.assertEqual(len(set(p["key"] for p in work.PROJECTS)), 14)

    def test_titles_unique_and_end_in_seed(self):
        titles = [p["title"] for p in work.PROJECTS]
        self.assertEqual(len(set(titles)), 14)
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
        self.assertEqual(work.TOTAL_TASKS, 319)
        self.assertEqual(annotations, work.TOTAL_ANNOTATIONS)
        self.assertEqual(work.TOTAL_ANNOTATIONS, 333)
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
            for i in range(0, len(work.PROJECTS)):
                for kind in (1, 2, 3):
                    when = work.annotation_date(j, i, kind)
                    self.assertLessEqual(when, ANCHOR)
                    self.assertEqual(when, work.annotation_date(j, i, kind), "deterministic")
                    self.assertGreaterEqual(when, work.project_dates(i)[1], "annotated after the project was published")
                    dates.append(when)
        self.assertGreaterEqual((max(dates) - min(dates)).days, 90)
        for i in range(len(work.PROJECTS)):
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
        self.assertEqual(expected["total"], 33)
        # one publish notification per published project, one add-member per member call (annotators of 12 projects, the
        # reviewers of 2, the super-checker of 1) and the photo added after publishing
        published = [p for p in work.PROJECTS if p["publish"]]
        self.assertEqual(expected["types"]["publish_project"], len(published))
        calls = sum(1 for p in work.PROJECTS if p["annotators"]) + sum(1 for p in work.PROJECTS if p["reviewers"]) + sum(1 for p in work.PROJECTS if p["supercheckers"])
        later = sum(1 for s in work.SCRIPT if s["do"] == "add_annotators")
        self.assertEqual(expected["types"]["add_member"], calls + later)
        for person in expected["receivers"]:
            self.assertIn(person, ACCOUNTS)
        self.assertNotIn("owner", expected["receivers"], "the owner is a member of no project: its own are OWNER_NOTIFICATIONS")

    def test_edge_audit_project(self):
        project = BY_KEY["edge-audit"]
        self.assertEqual(work.PROJECTS[-1]["key"], "edge-audit", "the 14th project: the ids of the 13 before it stay")
        self.assertEqual(
            (project["title"], project["project_type"], project["workspace"], project["dataset"], project["sampling"], project["tasks"]),
            ("Edge-case text audit (seed)", "TextAuditing", "kok-text", "edge-cases", "f", 8),
        )
        self.assertEqual((project["annotators"], project["reviewers"], project["publish"], project["stage"]), (["annotator"], [], True, 1))
        self.assertEqual(DATASETS["edge-cases"]["rows"], 8)
        self.assertEqual(DATASETS["edge-cases"]["dataset_type"], "TextAudit")
        steps = [s for s in work.SCRIPT if s["project"] == "edge-audit"]
        self.assertEqual([(s["do"], s["actor"], s.get("n"), s.get("ordinals"), s.get("status")) for s in steps], [
            ("pull", "annotator", 8, None, None),
            ("annotate", "annotator", None, (1, 1), "labeled"),
            ("annotate", "annotator", None, (4, 4), "labeled"),
        ])
        self.assertEqual(work.EXPECTED["edge-audit"], {
            "tasks": 8, "task_status": {"annotated": 2, "incomplete": 6}, "annotator": {"labeled": 2, "unlabeled": 6}})
        self.assertIn("Urdu", seed_rows.PLATFORM_LANGUAGES_USED)

    def test_owner_notifications_cover_every_type(self):
        rows = work.OWNER_NOTIFICATIONS
        self.assertEqual(len(rows), 50)
        self.assertEqual(work.NOTIF_TYPES, ("publish_project", "add_member", "remove_member", "project_update", "task_update", "task_reject"))
        counts = {}
        for row in rows:
            counts[row["type"]] = counts.get(row["type"], 0) + 1
            project = BY_KEY[row["project"]]
            self.assertEqual(project["org"], "main", row)
            self.assertTrue(project["publish"], "a draft project has no notification: %s" % row["project"])
        self.assertEqual(sorted(counts), sorted(work.NOTIF_TYPES))
        self.assertTrue(all(8 <= n <= 9 for n in counts.values()), counts)
        self.assertEqual(len(set((r["type"], r["project"]) for r in rows)), 50, "no row twice")
        titles = [work.notification_title(r["type"], BY_KEY[r["project"]]["title"], 100 + i) for i, r in enumerate(rows)]
        self.assertEqual(len(set(titles)), 50)
        for title in titles:
            self.assertLessEqual(len(title), 200, "the model's limit")
            self.assertEqual(seed_rows.foreign_reference(title), [], title)
        # every project of the first eight rounds has all six; the last two rows are the start of a ninth round
        self.assertEqual(rows[0], {"type": "publish_project", "project": "qa-published"})
        self.assertEqual(rows[6]["project"], "translation-review")

    def test_notification_titles_are_the_views_own(self):
        title, pid = "Kokborok QA review (seed)", 7
        self.assertEqual(work.notification_title("publish_project", title, pid), "7:Kokborok QA review (seed) Project has been published")
        self.assertEqual(work.notification_title("add_member", title, pid), "Kokborok QA review (seed):7 New annotators have been added to the project")
        self.assertEqual(work.notification_title("remove_member", title, pid), "Kokborok QA review (seed):7 Some annotators have been removed from this project")
        self.assertEqual(work.notification_title("project_update", title, pid), "Kokborok QA review (seed):7 Project has been updated")
        self.assertEqual(work.notification_title("task_update", title, pid), "Kokborok QA review (seed) : 7 Some tasks annotated by you in this project have been sent back for revision")
        self.assertEqual(work.notification_title("task_reject", title, pid), "Kokborok QA review (seed) : 7 Some tasks reviewed by you in this project have been rejected by superchecker")
        with self.assertRaises(KeyError):
            work.notification_title("rejected task", title, pid)
        self.assertEqual(work.TASK_LINK_TYPES, ("task_update", "task_reject"))

    def test_unread_plan(self):
        self.assertEqual(work.UNREAD, {"owner": 10, "annotator": 3, "reviewer": 2, "manager": 1, "superchecker": 0, "photo": 1})
        for person in work.UNREAD:
            self.assertIn(person, ACCOUNTS)
        # the lists of 0, 1 and 50: admin and nolang receive nothing, photo one, owner fifty
        self.assertNotIn("admin", work.UNREAD)
        self.assertNotIn("nolang", work.UNREAD)
        self.assertLessEqual(work.UNREAD["owner"], len(work.OWNER_NOTIFICATIONS))
        # people the plan leaves alone keep every notification unread
        for person in ("frozen", "neighbour_owner"):
            self.assertNotIn(person, work.UNREAD)
            self.assertIn(person, work.EXPECTED_NOTIFICATIONS["receivers"])
        # a person with fewer notifications than unread would make the count meaningless
        for person, unread in work.UNREAD.items():
            if person != "owner":
                self.assertLessEqual(unread, work.EXPECTED_NOTIFICATIONS["receivers"][person], person)

    def test_scheduled_mails(self):
        schedules = work.SCHEDULES
        self.assertEqual(len(schedules), 3)
        self.assertEqual(sum(1 for s in schedules if not s["enabled"]), 1)
        self.assertEqual([(s["user"], s["level"], s["scope"], s["project_type"], s["schedule"], s["day"], s["enabled"]) for s in schedules], [
            ("owner", 1, "main", "TranslationEditing", "Weekly", "1", True),
            ("owner", 1, "main", "QuestionAnswerEditing", "Monthly", "1", False),
            ("manager", 2, "kok-text", "TextAuditing", "Daily", None, True),
        ])
        seen = set()
        for s in schedules:
            self.assertIn(s["project_type"], work.TYPE_INPUT)
            self.assertNotIn(s["project_type"], work.PREDICTION_TYPES)
            self.assertIn(s["schedule"], ("Daily", "Weekly", "Monthly"))
            self.assertEqual(s["day"] is None, s["schedule"] == "Daily")
            self.assertIn(ACCOUNTS[s["user"]]["role"], (4, 5), "the view admits owners and managers")
            if s["level"] == 1:
                self.assertEqual(s["scope"], ACCOUNTS[s["user"]]["org"])
            else:
                self.assertIn(s["user"], WORKSPACES[s["scope"]]["managers"], "level 2: a manager of that workspace")
            self.assertNotIn((s["user"], s["schedule"]), seen, "the names must differ")
            seen.add((s["user"], s["schedule"]))
            self.assertEqual(work.schedule_name(s["user"], s["schedule"]), "Payment Report %s %s (seed)" % (s["user"], s["schedule"]))
            self.assertEqual(seed_rows.foreign_reference(work.schedule_name(s["user"], s["schedule"])), [])
        self.assertEqual(work.ENABLE_MAIL, ["owner", "manager"])
        self.assertEqual(work.schedule_date(0), seed_rows.dated(0))
        self.assertEqual(work.SCHEDULE_CHANGED, ANCHOR)
        for k in range(3):
            self.assertLessEqual(work.schedule_date(k), ANCHOR)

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
