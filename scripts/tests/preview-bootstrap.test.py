"""Tests of ops/preview/bootstrap.py with fake django and users.models modules (no Django needed).

    python3 -I scripts/tests/preview-bootstrap.test.py [path to a bootstrap.py copy]

Each case runs the script in-process with runpy and checks the exit code, the message and, for every refusal, that
nothing was written. Run by `npm run test:preview`.
"""
import contextlib
import io
import os
import runpy
import sys
import types
import unittest
from unittest import mock

HERE = os.path.dirname(os.path.abspath(__file__))
TARGET = sys.argv[1] if len(sys.argv) > 1 else os.path.join(HERE, "..", "..", "ops", "preview", "bootstrap.py")
del sys.argv[1:]


class FakeState:
    def __init__(self):
        self.writes = []
        self.outsiders = 0
        self.prod_security = False
        self.db = {"HOST": "db", "USER": "preview", "NAME": "main"}


STATE = FakeState()


class FakeUser:
    ORGANIZATION_OWNER = 5
    id = 41

    def __init__(self, email):
        self.email = email

    def set_password(self, password):
        STATE.writes.append(("set_password", bool(password)))

    def save(self):
        STATE.writes.append(("save", self.email))


class FakeQuerySet:
    def count(self):
        return STATE.outsiders


class FakeManager:
    def exclude(self, **kwargs):
        assert list(kwargs) == ["email__iendswith"], kwargs
        assert kwargs["email__iendswith"] == "@preview.shoonya.invalid", kwargs
        return FakeQuerySet()

    def get_or_create(self, email, defaults=None):
        STATE.writes.append(("get_or_create", email))
        return FakeUser(email), True


FakeUser.objects = FakeManager()


class FakeAtomic:
    def __enter__(self):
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


def run_script(**env):
    """Runs bootstrap.py; returns (exit code, stdout, stderr)."""
    base = {"SHOONYA_PREVIEW": "1", "ENV": "dev", "PREVIEW_BOOTSTRAP_PASSWORD": "pw-for-tests"}
    base.update(env)
    out, err = io.StringIO(), io.StringIO()
    code = 0
    with mock.patch.dict(os.environ, base, clear=True), contextlib.redirect_stdout(out), contextlib.redirect_stderr(err):
        try:
            runpy.run_path(TARGET, run_name="__main__")
        except SystemExit as exit_:
            code = exit_.code if exit_.code is not None else 0
    return code, out.getvalue(), err.getvalue()


class BootstrapGuards(unittest.TestCase):
    def setUp(self):
        STATE.writes, STATE.outsiders, STATE.prod_security = [], 0, False
        STATE.db = {"HOST": "db", "USER": "preview", "NAME": "main"}
        install_fakes()

    def refused(self, code, text, **env):
        got, _, err = run_script(**env)
        self.assertEqual(got, code, err)
        self.assertIn(text, err)
        self.assertEqual(STATE.writes, [], "a refusal must not write")

    def test_not_a_preview_container(self):
        self.refused(3, "SHOONYA_PREVIEW is not 1", SHOONYA_PREVIEW="0")

    def test_preview_flag_missing(self):
        got, _, err = run_script()
        self.assertEqual(got, 0, err)
        STATE.writes = []
        env = {"ENV": "dev", "PREVIEW_BOOTSTRAP_PASSWORD": "x"}
        out, err2 = io.StringIO(), io.StringIO()
        with mock.patch.dict(os.environ, env, clear=True), contextlib.redirect_stderr(err2):
            with self.assertRaises(SystemExit) as caught:
                runpy.run_path(TARGET, run_name="__main__")
        self.assertEqual(caught.exception.code, 3)
        self.assertEqual(STATE.writes, [])

    def test_env_prod(self):
        self.refused(4, "ENV is not dev or ci", ENV="prod")

    def test_env_missing(self):
        env = {"SHOONYA_PREVIEW": "1", "PREVIEW_BOOTSTRAP_PASSWORD": "x"}
        with mock.patch.dict(os.environ, env, clear=True), contextlib.redirect_stderr(io.StringIO()):
            with self.assertRaises(SystemExit) as caught:
                runpy.run_path(TARGET, run_name="__main__")
        self.assertEqual(caught.exception.code, 4)

    def test_env_ci_is_allowed(self):
        got, out, err = run_script(ENV="ci")
        self.assertEqual(got, 0, err)
        self.assertIn("BOOTSTRAP OK 41", out)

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

    def test_empty_password(self):
        self.refused(1, "PREVIEW_BOOTSTRAP_PASSWORD is empty", PREVIEW_BOOTSTRAP_PASSWORD="")

    def test_guards_run_in_order_before_any_write(self):
        STATE.prod_security, STATE.outsiders = True, 3
        self.refused(5, "production settings")
        STATE.prod_security = False
        self.refused(6, "outside")

    def test_success_writes_only_after_the_guards(self):
        got, out, err = run_script()
        self.assertEqual(got, 0, err)
        self.assertIn("BOOTSTRAP OK 41", out)
        self.assertEqual(
            STATE.writes,
            [("get_or_create", "bootstrap@preview.shoonya.invalid"), ("set_password", True), ("save", "bootstrap@preview.shoonya.invalid")],
        )


if __name__ == "__main__":
    unittest.main(verbosity=1)
