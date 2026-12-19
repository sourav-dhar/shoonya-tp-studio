"""No-Docker mutation proof for the seed (3.0-3b2): each mutant is a textual change of one seed file in a scratch copy of
scripts/seed and scripts/tests; the four no-Docker python test files must fail (kill it). Run it by hand:

    python3 -I scripts/tests/seed-mutants.py [repository root]

It prints one line per mutant and "survivors: <n> of <m>"; exit 1 when a mutant survived that is not named as equivalent.
Not part of `npm run test:preview` (it runs the four test files once per mutant: about 2 minutes). The Docker mutants of the
same session are in scripts/tests/seed-docker-mutants.py."""
import os
import shutil
import subprocess
import sys
import tempfile

ROOT = sys.argv[1] if len(sys.argv) > 1 else os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..")
TESTS = ["seed-rows", "seed-work-rows", "seed-calls", "seed-guards"]

MUTANTS = [
    ("work_rows.py", "OWNER_NOTIFICATIONS without task_reject", 'return [{"type": kind, "project": key} for key in keys for kind in NOTIF_TYPES][:50]',
     'return [{"type": kind, "project": key} for key in keys for kind in NOTIF_TYPES if kind != "task_reject"][:50]'),
    ("work_rows.py", "owner rows over projects of the neighbour", 'p["org"] == "main" and p["publish"]', 'p["publish"]'),
    ("work_rows.py", "owner list of 49", "[:50]", "[:49]"),
    ("work_rows.py", "UNREAD owner 11", '"owner": 10,', '"owner": 11,'),
    ("work_rows.py", "UNREAD superchecker 1", '"superchecker": 0,', '"superchecker": 1,'),
    ("work_rows.py", "schedule name with the time", '"Payment Report %s %s (seed)" % (user, schedule)', '"Payment Report %s %s %s" % (user, schedule, "now")'),
    ("work_rows.py", "disabled schedule enabled", '"schedule": "Monthly", "day": "1", "enabled": False', '"schedule": "Monthly", "day": "1", "enabled": True'),
    ("work_rows.py", "enable_mail for the annotator", 'ENABLE_MAIL = ["owner", "manager"]', 'ENABLE_MAIL = ["owner", "manager", "annotator"]'),
    ("work_rows.py", "edge-audit total", '"tasks": 8,\n        "task_status": {"annotated": 2', '"tasks": 9,\n        "task_status": {"annotated": 2'),
    ("work_rows.py", "title template of task_reject", "have been rejected by superchecker", "have been rejected"),
    ("work_rows.py", "task link types without task_reject", 'TASK_LINK_TYPES = ("task_update", "task_reject")', 'TASK_LINK_TYPES = ("task_update",)'),
    ("seed_rows.py", "5,000-character row of 4,999", "base + \"a\" * (5000 - len(tagged(4, base)))", "base + \"a\" * (4999 - len(tagged(4, base)))"),
    ("seed_rows.py", "literal U+202E in the source", 'ZWJ, ZWNJ, RLM, RLO = "\\u200d", "\\u200c", "\\u200f", "\\u202e"', 'ZWJ, ZWNJ, RLM, RLO = "\\u200d", "\\u200c", "\\u200f", "\u202e"'),
    ("seed_rows.py", "edge row naming a host", '"<b>not bold</b> <script>not run</script>"', '"<b>not bold</b> <script>not run</script> https://example.invalid/x"'),
    ("seed_rows.py", "an event handler in the markup row", '"<b>not bold</b> <script>not run</script>"', '"<b onerror=x>not bold</b> <script>not run</script>"'),
    ("seed_rows.py", "Urdu row in Latin letters", "phrase(URDU_SYLLABLES, 1, 6)", "phrase(LATIN_SYLLABLES, 1, 6)"),
    ("seed_rows.py", "Urdu not a platform language", '    "Dhakaiya",\n    "Urdu",\n)', '    "Dhakaiya",\n)'),
    ("seed_rows.py", "edge dataset owned by manager", '"users": ["owner"], "public_to_managers": False, "parent": None, "rows": 8}', '"users": ["manager"], "public_to_managers": False, "parent": None, "rows": 8}'),
    ("seed_preview.py", "validate_inbox not called", "    validate_inbox(catalogue)\n", ""),
    ("seed_preview.py", "owner count check removed", "if len(rows) != 50:", "if False:"),
    ("seed_preview.py", "draft project allowed for the owner", 'or not project["publish"]:\n            refuse(7, "owner notification', 'or False:\n            refuse(7, "owner notification'),
    ("seed_preview.py", "title tripwire removed", 'for problem in seed_rows.foreign_reference(title):', 'for problem in []:'),
    ("seed_preview.py", "schedule role check removed", 'if account["role"] not in (4, 5):', 'if False:'),
    ("seed_preview.py", "schedule type check removed", 'if schedule["project_type"] not in work_rows.TYPE_INPUT or schedule["project_type"] in work_rows.PREDICTION_TYPES:', 'if False:'),
    ("seed_preview.py", "unread plan accounts unchecked", 'if account is None or account.get("source") != "seed":\n            refuse(7, "the unread plan', 'if False:\n            refuse(7, "the unread plan'),
    ("seed_preview.py", "duplicate owner row allowed", 'if (row["type"], row["project"]) in taken:', 'if False:'),
    ("seed_preview.py", "title length check removed", 'if len(title) > 200:', 'if False:'),
    ("seed_preview.py", "schedule scope not the person's organisation allowed", 'if schedule["scope"] != account["org"]:', 'if False:'),
    ("seed_preview.py", "report level not 1 or 2 allowed", '        else:\n            refuse(7, "schedule %d: the report level', '        elif False:\n            refuse(7, "schedule %d: the report level'),
    ("seed_preview.py", "day rule removed", 'if (schedule["day"] is None) != (schedule["schedule"] == "Daily") or', 'if False and'),
    ("seed_preview.py", "enabled type check removed", 'if not isinstance(schedule["enabled"], bool):', 'if False:'),
    ("seed_preview.py", "two schedules of one person and kind allowed", 'if (person, schedule["schedule"]) in keys:', 'if False:'),
    ("seed_preview.py", "tripwire on the schedule name removed", 'for problem in seed_rows.foreign_reference(work_rows.schedule_name(person, schedule["schedule"])):', 'for problem in []:'),
    ("work_rows.py", "a literal zero-width joiner in work_rows.py", 'ENABLE_MAIL = ["owner", "manager"]', 'ENABLE_MAIL = ["owner", "manager"]  # a\u200db'),
    ("seed_work.py", "a literal right-to-left override in seed_work.py", 'ALLOWED_TASKS = {', 'X = "\u202e"\nALLOWED_TASKS = {'),
    ("backend_calls.py", "a literal byte-order mark in backend_calls.py", 'LOCMEM = ', 'X = "\ufeff"\nLOCMEM = '),
    ("seed_work.py", "inbox outside the guards (seed_work called without guard check)", 'if not isinstance(guard, backend_calls.Guard) or not guard.active:', 'if False:'),
]

survivors = []
for filename, label, old, new in MUTANTS:
    tmp = tempfile.mkdtemp(prefix="mut-")
    try:
        shutil.copytree(os.path.join(ROOT, "scripts", "seed"), os.path.join(tmp, "scripts", "seed"))
        shutil.copytree(os.path.join(ROOT, "scripts", "tests"), os.path.join(tmp, "scripts", "tests"))
        path = os.path.join(tmp, "scripts", "seed", filename)
        text = open(path, encoding="utf-8").read()
        if old not in text:
            print("BAD MUTANT (pattern missing): %s" % label)
            survivors.append(label)
            continue
        open(path, "w", encoding="utf-8").write(text.replace(old, new, 1))
        killed_by = []
        for name in TESTS:
            result = subprocess.run([sys.executable, "-I", os.path.join(tmp, "scripts", "tests", name + ".test.py")], capture_output=True, text=True)
            if result.returncode != 0:
                killed_by.append(name)
        print("%-8s %-60s %s" % ("killed" if killed_by else "SURVIVED", label, ",".join(killed_by)))
        if not killed_by:
            survivors.append(label)
    finally:
        shutil.rmtree(tmp)
# equivalent mutants (no test can tell them from the original): the first 50 owner rows never reach the neighbour project, and the
# unread-plan account check is also covered by the count check behind it (an unknown account has no notifications)
EQUIVALENT = ("owner rows over projects of the neighbour", "unread plan accounts unchecked")
real = [s for s in survivors if s not in EQUIVALENT]
print("survivors: %d of %d (%d equivalent)" % (len(survivors), len(MUTANTS), len(survivors) - len(real)))
sys.exit(1 if real else 0)
