"""Tests of the guards and inputs of scripts/seed/seed_preview.py with fake django and users.models modules.

    python3 -I scripts/tests/seed-guards.test.py [path to a seed_preview.py copy]

Each case runs the script in-process with runpy and checks the exit code, the message and, for every refusal, that
nothing was written and that the database was touched at most to count users outside the preview domain. The seed's
own data step is not run here (it needs Django); tests/seed-real.test.sh runs it. Run by `npm run test:preview`.
"""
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
    for name in ("organizations", "organizations.models", "workspaces", "workspaces.models", "seed_rows"):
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
