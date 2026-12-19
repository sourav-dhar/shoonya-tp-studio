"""Tests of the guards and inputs of scripts/seed/seed_preview.py with fake django and users.models modules.

    python3 -I scripts/tests/seed-guards.test.py [path to a seed_preview.py copy]

Each case runs the script in-process with runpy and checks the exit code, the message and, for every refusal, that
nothing was written and that the database was touched at most to count users outside the preview domain. The seed's
own data step is not run here (it needs Django); tests/seed-real.test.sh runs it. Run by `npm run test:preview`.
"""
import ast
import contextlib
import copy
import io
import json
import os
import runpy
import shutil
import sys
import tempfile
import types
import unittest
from unittest import mock

sys.dont_write_bytecode = True  # the seed directory stays clean

HERE = os.path.dirname(os.path.abspath(__file__))
SEED_DIR = os.path.join(HERE, "..", "seed")
TARGET = sys.argv[1] if len(sys.argv) > 1 else os.path.join(SEED_DIR, "seed_preview.py")
del sys.argv[1:]

with open(os.path.join(SEED_DIR, "accounts.json"), encoding="utf-8") as handle:
    CATALOGUE = json.load(handle)
PASSWORD = "pv-0123456789abcdefghijklmn"


def state_file(drop=None):
    """A valid state file (the shape accounts-file.js writes) with a password for every seeded login account."""
    accounts = {}
    for key, account in CATALOGUE["accounts"].items():
        if account["source"] != "seed":
            continue
        entry = {"email": account["email"], "role": account["role"], "note": account["note"]}
        if account["login"]:
            entry["password"] = PASSWORD
        accounts[key] = entry
    if drop:
        accounts[drop].pop("password")
    return json.dumps({"_warning": "test", "accounts": accounts})


class FakeState:
    def __init__(self):
        self.writes = []
        self.touched = []
        self.outsiders = 0
        self.prod_security = False
        self.db = {"HOST": "db", "USER": "preview", "NAME": "main"}


STATE = FakeState()


class FakeQuerySet:
    def count(self):
        return STATE.outsiders


class FakeManager:
    def exclude(self, **kwargs):
        STATE.touched.append("exclude")
        assert list(kwargs) == ["email__iendswith"], kwargs
        assert kwargs["email__iendswith"] == "@preview.shoonya.invalid", kwargs
        return FakeQuerySet()

    def __getattr__(self, name):  # any other use of the user table is a read or a write the guards must not make
        raise AssertionError("the guards touched User.objects." + name)


class FakeUser:
    objects = FakeManager()


class FakeAtomic:
    def __enter__(self):
        STATE.writes.append("atomic")
        return self

    def __exit__(self, *exc):
        return False


class Recording(types.ModuleType):
    """A fake module of the backend's dataset app: any attribute read or call is recorded (the datasets part of the
    seed must not be reached by a refusal)."""

    def __getattr__(self, name):
        if name.startswith("__"):
            raise AttributeError(name)
        STATE.touched.append("dataset:" + name)
        STATE.writes.append("dataset:" + name)
        return lambda *args, **kwargs: STATE.writes.append("dataset-call:" + name)


class RecordingWork(types.ModuleType):
    """A fake of seed_work.py: any attribute read is recorded (the work part of the seed must not be reached by a refusal)."""

    def __getattr__(self, name):
        if name.startswith("__"):
            raise AttributeError(name)
        STATE.touched.append("work:" + name)
        STATE.writes.append("work:" + name)
        return lambda *args, **kwargs: STATE.writes.append("work-call:" + name)


def install_fakes():
    django = types.ModuleType("django")
    conf = types.ModuleType("django.conf")
    db = types.ModuleType("django.db")
    users = types.ModuleType("users")
    models = types.ModuleType("users.models")

    class Settings:
        @property
        def PROD_SECURITY(self):
            return STATE.prod_security

        @property
        def DATABASES(self):
            return {"default": dict(STATE.db)}

    conf.settings = Settings()
    db.transaction = types.SimpleNamespace(atomic=lambda: FakeAtomic())
    models.User = FakeUser
    django.conf, django.db = conf, db
    users.models = models
    sys.modules.update({"django": django, "django.conf": conf, "django.db": db, "users": users, "users.models": models})
    sys.modules.update({"dataset": Recording("dataset"), "dataset.models": Recording("dataset.models"), "dataset.tasks": Recording("dataset.tasks")})
    sys.modules["seed_work"] = RecordingWork("seed_work")
    for name in ("organizations", "organizations.models", "workspaces", "workspaces.models", "seed_rows", "work_rows", "backend_calls"):
        sys.modules.pop(name, None)


def run_script(stdin=None, target=None, env=None, replace_env=False):
    """Runs the seed in-process; returns (exit code, stdout, stderr)."""
    base = {"SHOONYA_PREVIEW": "1", "ENV": "dev", "SEED_FRONTEND_URL": "http://localhost:3010"}
    base.update(env or {})
    out, err = io.StringIO(), io.StringIO()
    code = 0
    stdin = state_file() if stdin is None else stdin
    with mock.patch.dict(os.environ, base, clear=True), mock.patch.object(sys, "stdin", io.StringIO(stdin)):
        with contextlib.redirect_stdout(out), contextlib.redirect_stderr(err):
            try:
                runpy.run_path(target or TARGET, run_name="__main__")
            except SystemExit as exit_:
                code = exit_.code if exit_.code is not None else 0
    return code, out.getvalue(), err.getvalue()


class SeedGuards(unittest.TestCase):
    def setUp(self):
        STATE.writes, STATE.touched, STATE.outsiders, STATE.prod_security = [], [], 0, False
        STATE.db = {"HOST": "db", "USER": "preview", "NAME": "main"}
        install_fakes()

    def refused(self, code, text, stdin=None, target=None, env=None):
        got, out, err = run_script(stdin=stdin, target=target, env=env)
        self.assertEqual(got, code, err)
        self.assertIn(text, err)
        self.assertIn("refusing: ", err)
        self.assertEqual(STATE.writes, [], "a refusal must not write")
        self.assertLessEqual(set(STATE.touched), {"exclude"}, "a refusal may only count outsiders")
        self.assertNotIn(PASSWORD, out + err, "a refusal prints no password")
        return err

    def test_not_a_preview_container(self):
        self.refused(3, "not a preview container (SHOONYA_PREVIEW is not 1)", env={"SHOONYA_PREVIEW": "0"})

    def test_preview_flag_missing(self):
        env = {"ENV": "dev"}
        with mock.patch.dict(os.environ, env, clear=True), mock.patch.object(sys, "stdin", io.StringIO(state_file())):
            with contextlib.redirect_stderr(io.StringIO()):
                with self.assertRaises(SystemExit) as caught:
                    runpy.run_path(TARGET, run_name="__main__")
        self.assertEqual(caught.exception.code, 3)
        self.assertEqual(STATE.writes, [])

    def test_env_prod(self):
        self.refused(4, "ENV is not dev or ci", env={"ENV": "prod"})

    def test_env_test_and_debug_alone_do_not_pass(self):
        self.refused(4, "ENV is not dev or ci", env={"ENV": "test"})
        self.refused(4, "ENV is not dev or ci", env={"ENV": "", "DEBUG": "true"})

    def test_env_missing(self):
        env = {"SHOONYA_PREVIEW": "1"}
        with mock.patch.dict(os.environ, env, clear=True), mock.patch.object(sys, "stdin", io.StringIO(state_file())):
            with contextlib.redirect_stderr(io.StringIO()):
                with self.assertRaises(SystemExit) as caught:
                    runpy.run_path(TARGET, run_name="__main__")
        self.assertEqual(caught.exception.code, 4)
        self.assertEqual(STATE.writes, [])

    def test_production_security(self):
        STATE.prod_security = True
        self.refused(5, "production settings or a database that is not the preview's")

    def test_database_host(self):
        STATE.db["HOST"] = "elsewhere"
        self.refused(5, "a database that is not the preview's")

    def test_database_user(self):
        STATE.db["USER"] = "someone"
        self.refused(5, "a database that is not the preview's")

    def test_database_name(self):
        STATE.db["NAME"] = "other"
        self.refused(5, "a database that is not the preview's")

    def test_outsider_user(self):
        STATE.outsiders = 2
        self.refused(6, "2 user(s) outside @preview.shoonya.invalid exist")

    def test_catalogue_outside_domain(self):
        tmp = tempfile.mkdtemp(prefix="seed-guards-")
        try:
            bad = copy.deepcopy(CATALOGUE)
            bad["accounts"]["owner"]["email"] = "owner@outside.invalid"
            with open(os.path.join(tmp, "accounts.json"), "w", encoding="utf-8") as handle:
                json.dump(bad, handle)
            shutil.copy(TARGET, os.path.join(tmp, "seed_preview.py"))
            self.refused(7, "outside.invalid", target=os.path.join(tmp, "seed_preview.py"))
            bad = copy.deepcopy(CATALOGUE)
            bad["accounts"]["unverified"]["unverified_email"] = "x@elsewhere.invalid"
            with open(os.path.join(tmp, "accounts.json"), "w", encoding="utf-8") as handle:
                json.dump(bad, handle)
            self.refused(7, "elsewhere.invalid", target=os.path.join(tmp, "seed_preview.py"))
        finally:
            shutil.rmtree(tmp)

    def test_catalogue_inconsistent(self):
        tmp = tempfile.mkdtemp(prefix="seed-guards-")
        try:
            shutil.copy(TARGET, os.path.join(tmp, "seed_preview.py"))

            def check(mutate, text):
                bad = copy.deepcopy(CATALOGUE)
                mutate(bad["accounts"])
                with open(os.path.join(tmp, "accounts.json"), "w", encoding="utf-8") as handle:
                    json.dump(bad, handle)
                self.refused(7, text, target=os.path.join(tmp, "seed_preview.py"))

            check(lambda a: a["invited"].update(invited_by="nobody"), "invited_by")
            check(lambda a: a["manager"].update(role=9), "role")
            check(lambda a: a["owner_plain"].update(superuser=True), "superuser")
            check(lambda a: a["owner"].update(superuser=False), "superuser")
        finally:
            shutil.rmtree(tmp)

    def test_dataset_data_outside_the_domain(self):
        # the datasets' own rows are checked before any write, like the catalogue: an address or a URL on another host
        tmp = tempfile.mkdtemp(prefix="seed-guards-")
        try:
            shutil.copy(os.path.join(SEED_DIR, "accounts.json"), os.path.join(tmp, "accounts.json"))
            shutil.copy(TARGET, os.path.join(tmp, "seed_preview.py"))
            with open(os.path.join(SEED_DIR, "seed_rows.py"), encoding="utf-8") as handle:
                rows_source = handle.read()
            self.assertIn("https://media.preview.shoonya.invalid", rows_source)
            with open(os.path.join(tmp, "seed_rows.py"), "w", encoding="utf-8") as handle:
                handle.write(rows_source.replace("https://media.preview.shoonya.invalid", "https://example.invalid"))
            sys.modules.pop("seed_rows", None)
            self.refused(7, "example.invalid", target=os.path.join(tmp, "seed_preview.py"))
            with open(os.path.join(tmp, "seed_rows.py"), "w", encoding="utf-8") as handle:
                handle.write(rows_source + "\nDATASETS[0]['users'] = ['nobody']\n")
            sys.modules.pop("seed_rows", None)
            self.refused(7, "nobody", target=os.path.join(tmp, "seed_preview.py"))
            with open(os.path.join(tmp, "seed_rows.py"), "w", encoding="utf-8") as handle:
                handle.write(rows_source + "\nDATASETS[0]['rows'] = 41\n")
            sys.modules.pop("seed_rows", None)
            self.refused(7, "kok-sentences", target=os.path.join(tmp, "seed_preview.py"))
            # the edge-cases rows are held to the same tripwire as every other cell (3.0-3b2)
            with open(os.path.join(tmp, "seed_rows.py"), "w", encoding="utf-8") as handle:
                handle.write(rows_source.replace("<b>not bold</b>", "<b>not bold</b> https://example.invalid/x", 1))
            sys.modules.pop("seed_rows", None)
            self.refused(7, "dataset edge-cases row 6 (text)", target=os.path.join(tmp, "seed_preview.py"))
        finally:
            sys.modules.pop("seed_rows", None)
            shutil.rmtree(tmp)

    def test_the_tripwire_refuses_hidden_references_in_any_cell(self):
        tmp = tempfile.mkdtemp(prefix="seed-guards-")
        try:
            shutil.copy(os.path.join(SEED_DIR, "accounts.json"), os.path.join(tmp, "accounts.json"))
            shutil.copy(TARGET, os.path.join(tmp, "seed_preview.py"))
            with open(os.path.join(SEED_DIR, "seed_rows.py"), encoding="utf-8") as handle:
                rows_source = handle.read()
            for text in ("HTTPS://example.invalid/x", "//evil.invalid/x", "www.example.invalid", "JavaScript:alert(1)", "call 9876543210", "a@@b.invalid", "https://[::1]/x", "FTP://x"):
                with open(os.path.join(tmp, "seed_rows.py"), "w", encoding="utf-8") as handle:
                    handle.write(
                        rows_source
                        + "\n_orig = _BUILDERS['kok-qa-derived']\n"
                        + "def _bad():\n    r = _orig()\n    r[3]['answer'] += %r\n    return r\n" % (" " + text)
                        + "_BUILDERS['kok-qa-derived'] = _bad\n"
                    )
                sys.modules.pop("seed_rows", None)
                err = self.refused(7, "dataset kok-qa-derived row 4 (answer)", target=os.path.join(tmp, "seed_preview.py"))
        finally:
            sys.modules.pop("seed_rows", None)
            shutil.rmtree(tmp)

    def test_work_tables_refused_before_any_write(self):
        # the work tables are checked like the datasets: before any write, exit 7, one reason each
        tmp = tempfile.mkdtemp(prefix="seed-guards-")
        try:
            for name in ("accounts.json", "seed_rows.py"):
                shutil.copy(os.path.join(SEED_DIR, name), os.path.join(tmp, name))
            shutil.copy(TARGET, os.path.join(tmp, "seed_preview.py"))
            with open(os.path.join(SEED_DIR, "work_rows.py"), encoding="utf-8") as handle:
                work_source = handle.read()
            mutations = [
                ("a title naming another host", lambda t: t.replace("Kokborok QA review (seed)", "Kokborok https://example.invalid/x (seed)", 1), "example.invalid"),
                ("a note naming another host", lambda t: t.replace("[seed] please check the spelling", "[seed] see http://elsewhere.invalid/a", 1), "elsewhere.invalid"),
                ("an unknown person", lambda t: t + "\nPROJECTS[0]['annotators'].append('nobody')\n", "nobody"),
                ("an unknown workspace", lambda t: t + "\nPROJECTS[0]['workspace'] = 'nowhere'\n", "nowhere"),
                ("an unknown dataset", lambda t: t + "\nPROJECTS[1]['dataset'] = 'missing-rows'\n", "missing-rows"),
                ("a type that does not fit its dataset", lambda t: t + "\nPROJECTS[2]['project_type'] = 'SummarizationEditing'\n", "mixed-audit"),
                ("a collection with a dataset", lambda t: t + "\nPROJECTS[7]['dataset'] = 'kok-qa'\n", "Collection"),
                ("a language the seed may not use", lambda t: t + "\nPROJECTS[0]['src_language'] = 'Klingon'\n", "Klingon"),
                ("a type that needs the prediction user", lambda t: t + "\nPROJECTS[0]['project_type'] = 'AudioSegmentation'\n", "AudioSegmentation"),
                ("a title that does not end in (seed)", lambda t: t.replace("Kokborok QA review (seed)", "Kokborok QA review", 1), "(seed)"),
                ("a script step for a person who does not exist", lambda t: t + "\nSCRIPT[0]['actor'] = 'ghost'\n", "ghost"),
                ("a bookmark of a project that does not exist", lambda t: t + "\nBOOKMARKS.append(('owner', 'ghost-project'))\n", "ghost-project"),
                ("expected states that do not match the task count", lambda t: t + "\nEXPECTED['qa-published']['tasks'] = 61\n", "qa-published"),
                ("an owner notification of a draft project", lambda t: t + "\nOWNER_NOTIFICATIONS[0]['project'] = 'summaries-draft'\n", "summaries-draft"),
                ("an owner notification of a project of the neighbour", lambda t: t + "\nOWNER_NOTIFICATIONS[1]['project'] = 'neighbour'\n", "neighbour"),
                ("an owner notification of an unknown type", lambda t: t + "\nOWNER_NOTIFICATIONS[2]['type'] = 'rejected task'\n", "rejected task"),
                ("an owner notification that is not 50", lambda t: t + "\nOWNER_NOTIFICATIONS.pop()\n", "50"),
                ("a notification title naming another host", lambda t: t.replace("rejected by superchecker", "rejected by https://example.invalid/x", 1), "example.invalid"),
                ("an unread plan for an unknown account", lambda t: t + "\nUNREAD['ghost'] = 1\n", "ghost"),
                ("an unread plan of more than the owner has", lambda t: t + "\nUNREAD['owner'] = 51\n", "owner"),
                ("a schedule of an unknown person", lambda t: t + "\nSCHEDULES[0]['user'] = 'ghost'\n", "ghost"),
                ("a schedule of a person who may not schedule", lambda t: t + "\nSCHEDULES[0]['user'] = 'annotator'\n", "annotator"),
                ("a schedule of a workspace nobody seeded", lambda t: t + "\nSCHEDULES[2]['scope'] = 'nowhere'\n", "nowhere"),
                ("a schedule of an unknown type", lambda t: t + "\nSCHEDULES[1]['project_type'] = 'NoSuchType'\n", "NoSuchType"),
                ("a schedule that is not daily weekly or monthly", lambda t: t + "\nSCHEDULES[1]['schedule'] = 'Hourly'\n", "Hourly"),
                ("enable_mail for an unknown person", lambda t: t + "\nENABLE_MAIL.append('ghost')\n", "ghost"),
                ("the same owner notification twice", lambda t: t + "\nOWNER_NOTIFICATIONS[1] = dict(OWNER_NOTIFICATIONS[0])\n", "listed twice"),
                ("a notification title over 200 characters", lambda t: t + "\n_TITLES['add_member'] += 'x' * 200\n", "over 200 characters"),
                ("a schedule of an organisation that is not the person's", lambda t: t + "\nSCHEDULES[0]['scope'] = 'neighbour'\n", "is not the organisation of owner"),
                ("a report level that is not 1 or 2", lambda t: t + "\nSCHEDULES[0]['level'] = 3\n", "report level 3"),
                ("a Daily schedule with a day", lambda t: t + "\nSCHEDULES[2]['day'] = '3'\n", "the day must be a number"),
                ("a Weekly schedule without a day", lambda t: t + "\nSCHEDULES[0]['day'] = None\n", "the day must be a number"),
                ("a schedule whose enabled is not a boolean", lambda t: t + "\nSCHEDULES[0]['enabled'] = 'yes'\n", "enabled is not true or false"),
                ("two schedules of one person and kind", lambda t: t + "\nSCHEDULES[1]['schedule'] = 'Weekly'\n", "two Weekly schedules"),
                ("a schedule name naming another host", lambda t: t.replace('"Payment Report %s %s (seed)" % (user, schedule)', '"Payment Report %s %s https://example.invalid/x" % (user, schedule)', 1), "example.invalid"),
            ]
            for label, mutate, text in mutations:
                with open(os.path.join(tmp, "work_rows.py"), "w", encoding="utf-8") as handle:
                    handle.write(mutate(work_source))
                self.assertNotEqual(mutate(work_source), work_source, label)
                for name in ("work_rows", "seed_rows"):
                    sys.modules.pop(name, None)
                self.refused(7, text, target=os.path.join(tmp, "seed_preview.py"))
                self.assertNotIn("work:", " ".join(STATE.touched), label)
        finally:
            for name in ("work_rows", "seed_rows"):
                sys.modules.pop(name, None)
            shutil.rmtree(tmp)

    def test_refusals_never_reach_the_work_part(self):
        cases = [
            (3, {"env": {"SHOONYA_PREVIEW": "0"}}, {}),
            (4, {"env": {"ENV": "prod"}}, {}),
            (5, {}, {"prod_security": True}),
            (5, {}, {"db": {"HOST": "db", "USER": "someone", "NAME": "main"}}),
            (6, {}, {"outsiders": 1}),
            (2, {"stdin": ""}, {}),
        ]
        for code, kwargs, state in cases:
            STATE.writes, STATE.touched, STATE.outsiders, STATE.prod_security = [], [], 0, False
            STATE.db = {"HOST": "db", "USER": "preview", "NAME": "main"}
            for name, value in state.items():
                setattr(STATE, name, value)
            sys.modules["seed_work"] = RecordingWork("seed_work")
            got, _, err = run_script(**kwargs)
            self.assertEqual(got, code, (kwargs, state, err))
            self.assertEqual([w for w in STATE.writes if w.startswith("work")], [], (kwargs, state))
            self.assertEqual([t for t in STATE.touched if t.startswith("work")], [], (kwargs, state))

    def test_the_work_part_sits_behind_the_guards(self):
        # structure: main() validates the work tables after the datasets and before the passwords; seed_work is named only
        # inside seed() (after the guards), work_rows only inside validate_work(); no module-level import of either
        with open(TARGET, encoding="utf-8") as handle:
            tree = ast.parse(handle.read())
        functions = dict((node.name, node) for node in tree.body if isinstance(node, ast.FunctionDef))
        main_calls = [n.func.id for n in ast.walk(functions["main"]) if isinstance(n, ast.Call) and isinstance(n.func, ast.Name)]
        self.assertLess(main_calls.index("validate_datasets"), main_calls.index("validate_work"))
        self.assertLess(main_calls.index("validate_work"), main_calls.index("read_passwords"))
        self.assertLess(main_calls.index("read_passwords"), main_calls.index("seed"))
        for node in tree.body:
            if isinstance(node, (ast.Import, ast.ImportFrom)):
                names = [a.name for a in node.names] + [getattr(node, "module", None) or ""]
                for forbidden in ("seed_work", "work_rows", "backend_calls"):
                    self.assertNotIn(forbidden, names, "no module-level import of " + forbidden)
        for name, function in functions.items():
            imported = []
            for n in ast.walk(function):
                if isinstance(n, ast.Import):
                    imported += [a.name for a in n.names]
                elif isinstance(n, ast.ImportFrom):
                    imported.append(n.module or "")
            self.assertEqual("seed_work" in imported, name == "seed", "seed_work is imported only by seed(): " + name)
            self.assertEqual("work_rows" in imported, name in ("validate_work", "validate_inbox"), "work_rows is imported only by validate_work() and validate_inbox(): " + name)
        inbox_calls = [n.func.id for n in ast.walk(functions["validate_work"]) if isinstance(n, ast.Call) and isinstance(n.func, ast.Name)]
        self.assertIn("validate_inbox", inbox_calls, "validate_work() checks the inbox tables too, before any write")
        # the work comes after the datasets, and the work's dates are the last write of the transaction
        with open(TARGET, encoding="utf-8") as handle:
            seed_source = ast.get_source_segment(handle.read(), functions["seed"])
        self.assertLess(seed_source.index("upload_data_to_data_instance("), seed_source.index("seed_work.seed_work("))
        self.assertLess(seed_source.index("seed_work.seed_work("), seed_source.index("seed_work.fix_work_dates("))
        self.assertLess(seed_source.index("DatasetUploadLog.objects.filter"), seed_source.index("seed_work.fix_work_dates("))
        self.assertLess(seed_source.index("seed_work.fix_work_dates("), seed_source.index("manifest = {"))

    def test_the_guards_are_wired_and_the_whitelist_is_exactly_two_tasks(self):
        # structure: guards() enters no_network, no_mail and inline_celery(..., app_class=celery.Celery) with one shared
        # guard; the whitelist is literally the two tasks the views queue; seed() opens its transaction only through
        # guarded_transaction() (so the dataset upload and on-commit hooks are inside the guards) and hands the guard to the work
        with open(os.path.join(SEED_DIR, "seed_work.py"), encoding="utf-8") as handle:
            source = handle.read()
        tree = ast.parse(source)
        functions = dict((node.name, node) for node in tree.body if isinstance(node, ast.FunctionDef))
        allowed = None
        for node in tree.body:
            if isinstance(node, ast.Assign) and any(isinstance(t, ast.Name) and t.id == "ALLOWED_TASKS" for t in node.targets):
                allowed = ast.literal_eval(node.value)
        self.assertEqual(allowed, {"projects.tasks.create_parameters_for_task_creation", "projects.tasks.export_project_in_place"})
        guard_withs = [n for n in ast.walk(functions["guards"]) if isinstance(n, ast.With)]
        calls_in_with = []
        for node in guard_withs:
            for item in node.items:
                call = item.context_expr
                if isinstance(call, ast.Call) and isinstance(call.func, ast.Attribute):
                    keywords = dict((k.arg, ast.get_source_segment(source, k.value)) for k in call.keywords)
                    calls_in_with.append((call.func.attr, keywords))
        by_name = dict(calls_in_with)
        for name in ("no_network", "no_mail", "inline_celery"):
            self.assertIn(name, by_name, name + " is part of the guards")
            self.assertEqual(by_name[name].get("guard"), "guard", name + " records into the shared guard")
        self.assertEqual(by_name["inline_celery"].get("app_class"), "celery.Celery", "send_task is refused too")
        with open(TARGET, encoding="utf-8") as handle:
            seed_source = handle.read()
        seed_tree = ast.parse(seed_source)
        seed_function = [n for n in seed_tree.body if isinstance(n, ast.FunctionDef) and n.name == "seed"][0]
        body = ast.get_source_segment(seed_source, seed_function)
        self.assertIn("with seed_work.guarded_transaction() as guard:", body)
        self.assertNotIn("transaction.atomic", body, "the transaction is opened only inside the guards")
        self.assertIn("report, guard", body)
        guarded = ast.get_source_segment(source, functions["guarded_transaction"])
        self.assertLess(guarded.index("with guards() as guard"), guarded.index("with transaction.atomic():"))
        self.assertLess(guarded.index("hook()"), guarded.index("guard.finish()"))
        self.assertLess(guarded.index("yield guard"), guarded.index("guard.finish()"))
        work = ast.get_source_segment(source, functions["seed_work"])
        self.assertIn("guard.active", work, "the work refuses to run outside the guards")

    def test_refusals_never_reach_the_datasets_part(self):
        cases = [
            (3, {"env": {"SHOONYA_PREVIEW": "0"}}, {}),
            (4, {"env": {"ENV": "prod"}}, {}),
            (5, {}, {"prod_security": True}),
            (5, {}, {"db": {"HOST": "db", "USER": "someone", "NAME": "main"}}),
            (6, {}, {"outsiders": 1}),
            (2, {"stdin": ""}, {}),
        ]
        for code, kwargs, state in cases:
            STATE.writes, STATE.touched, STATE.outsiders, STATE.prod_security = [], [], 0, False
            STATE.db = {"HOST": "db", "USER": "preview", "NAME": "main"}
            for name, value in state.items():
                setattr(STATE, name, value)
            got, _, err = run_script(**kwargs)
            self.assertEqual(got, code, (kwargs, state, err))
            self.assertEqual([w for w in STATE.writes if w.startswith("dataset")], [], (kwargs, state))
            self.assertEqual([t for t in STATE.touched if t.startswith("dataset")], [], (kwargs, state))

    def test_the_datasets_part_sits_behind_the_guards(self):
        # structure: main() runs the guards first; the upload task and the dataset models are named only inside
        # seed(), which main() calls after read_passwords(); nothing at module level imports them
        with open(TARGET, encoding="utf-8") as handle:
            tree = ast.parse(handle.read())
        functions = dict((node.name, node) for node in tree.body if isinstance(node, ast.FunctionDef))
        main_calls = [n.func.id for n in ast.walk(functions["main"]) if isinstance(n, ast.Call) and isinstance(n.func, ast.Name)]
        self.assertEqual(main_calls[0], "check_guards")
        self.assertLess(main_calls.index("check_guards"), main_calls.index("load_catalogue"))
        self.assertLess(main_calls.index("load_catalogue"), main_calls.index("validate_datasets"))
        self.assertLess(main_calls.index("validate_datasets"), main_calls.index("read_passwords"))
        self.assertLess(main_calls.index("read_passwords"), main_calls.index("seed"))
        mentions = []
        for node in tree.body:
            if isinstance(node, (ast.Import, ast.ImportFrom)):
                mentions += [a.name for a in node.names] + [getattr(node, "module", None) or ""]
        self.assertEqual([m for m in mentions if "dataset" in m], [], "no module-level import of the dataset app")
        for name, function in functions.items():
            uses = [n for n in ast.walk(function) if isinstance(n, ast.Name) and n.id == "upload_data_to_data_instance"]
            self.assertEqual(bool(uses), name == "seed", "the upload task is used only by seed(): " + name)

    def test_stdin_missing(self):
        self.refused(2, "stdin is not the accounts file", stdin="")
        self.refused(2, "stdin is not the accounts file", stdin="not json")
        self.refused(2, "stdin is not the accounts file", stdin='{"accounts": []}')

    def test_stdin_lacks_a_password(self):
        err = self.refused(2, "no password for owner", stdin=state_file(drop="owner"))
        self.assertNotIn("pv-", err)

    def test_guards_run_in_order_before_any_write(self):
        STATE.prod_security, STATE.outsiders = True, 3
        self.refused(5, "production settings")
        STATE.prod_security = False
        self.refused(6, "outside")
        STATE.outsiders = 0
        got, _, _ = run_script(env={"ENV": "prod", "SHOONYA_PREVIEW": "0"})
        self.assertEqual(got, 3, "the preview flag is checked before ENV")

    def test_refusals_write_nothing(self):
        cases = [
            (3, {"env": {"SHOONYA_PREVIEW": "0"}}, {}),
            (4, {"env": {"ENV": "prod"}}, {}),
            (5, {}, {"prod_security": True}),
            (5, {}, {"db": {"HOST": "elsewhere", "USER": "preview", "NAME": "main"}}),
            (5, {}, {"db": {"HOST": "db", "USER": "someone", "NAME": "main"}}),
            (5, {}, {"db": {"HOST": "db", "USER": "preview", "NAME": "other"}}),
            (6, {}, {"outsiders": 1}),
            (2, {"stdin": ""}, {}),
            (2, {"stdin": state_file(drop="annotator")}, {}),
        ]
        for code, kwargs, state in cases:
            STATE.writes, STATE.touched, STATE.outsiders, STATE.prod_security = [], [], 0, False
            STATE.db = {"HOST": "db", "USER": "preview", "NAME": "main"}
            for name, value in state.items():
                setattr(STATE, name, value)
            got, out, err = run_script(**kwargs)
            self.assertEqual(got, code, (kwargs, state, err))
            self.assertEqual(STATE.writes, [], (kwargs, state))
            self.assertLessEqual(set(STATE.touched), {"exclude"}, (kwargs, state))
            self.assertNotIn(PASSWORD, out + err)


if __name__ == "__main__":
    unittest.main(verbosity=1)
