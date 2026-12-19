"""Tests of the guards around the seed's calls to the backend's views (scripts/seed/backend_calls.py) with fake classes,
a fake socket module, fake settings and a fake mail module: no Django, no Docker.

    python3 -I scripts/tests/seed-calls.test.py

Run by `npm run test:preview`.
"""
import importlib.util
import os
import sys
import types
import unittest

sys.dont_write_bytecode = True  # the seed directory stays clean

HERE = os.path.dirname(os.path.abspath(__file__))
SEED_DIR = os.path.join(HERE, "..", "seed")
spec = importlib.util.spec_from_file_location("backend_calls", os.path.join(SEED_DIR, "backend_calls.py"))
calls = importlib.util.module_from_spec(spec)
spec.loader.exec_module(calls)

ALLOWED = {"projects.tasks.create_parameters_for_task_creation", "projects.tasks.export_project_in_place"}
LOCMEM = "django.core.mail.backends.locmem.EmailBackend"


class FakeTask:
    """The shape of celery.app.task.Task the guard needs: a name, apply_async and a body that runs on call."""

    name = "projects.tasks.create_parameters_for_task_creation"
    ran = []

    def apply_async(self, args=None, kwargs=None, **options):
        raise AssertionError("the original apply_async would have reached the broker")

    def __call__(self, *args, **kwargs):
        FakeTask.ran.append((args, kwargs))
        return "ran"


class OtherTask(FakeTask):
    name = "users.tasks.send_mail_task"


class FakeSocket:
    """A socket module: getaddrinfo answers with a token for each name, and `socket` is a class with connect methods."""

    def __init__(self):
        self.reached = []
        self.connected = []
        outer = self

        class socket:  # noqa: N801 (the name of the real class)
            def connect(self, address):
                outer.connected.append(address)

            def connect_ex(self, address):
                outer.connected.append(address)
                return 0

        self.socket = socket

    def getaddrinfo(self, host, port, *args, **kwargs):
        self.reached.append((host, port))
        return [(2, 1, 6, "", ("resolved-" + str(host), port))]


class FakeSettings:
    EMAIL_BACKEND = "django.core.mail.backends.smtp.EmailBackend"


class SeedCalls(unittest.TestCase):
    def setUp(self):
        FakeTask.ran = []

    def test_allowed_task_runs_inline(self):
        with calls.inline_celery(FakeTask, ALLOWED) as guard:
            result = FakeTask().apply_async((), {"project_id": 7})
            self.assertEqual(result, "ran")
            # delay() is apply_async(args, kwargs): a task queued with positional arguments runs the same way
            FakeTask().apply_async((1, 2), None)
        self.assertEqual(FakeTask.ran, [((), {"project_id": 7}), ((1, 2), {})])
        self.assertEqual(guard.calls, ["projects.tasks.create_parameters_for_task_creation"] * 2)

    def test_unexpected_task_refused(self):
        with calls.inline_celery(FakeTask, ALLOWED):
            with self.assertRaises(calls.SeedRefusal) as caught:
                OtherTask().apply_async((), {"x": 1})
        self.assertIn("users.tasks.send_mail_task", str(caught.exception))
        self.assertIn("unexpected Celery task", str(caught.exception))
        self.assertEqual(FakeTask.ran, [], "the body of a refused task never runs")

    def test_patch_restored_after_exit(self):
        original = FakeTask.__dict__["apply_async"]
        with calls.inline_celery(FakeTask, ALLOWED):
            self.assertIsNot(FakeTask.__dict__["apply_async"], original)
        self.assertIs(FakeTask.__dict__["apply_async"], original)
        with self.assertRaises(RuntimeError):
            with calls.inline_celery(FakeTask, ALLOWED):
                raise RuntimeError("the seed failed inside the block")
        self.assertIs(FakeTask.__dict__["apply_async"], original)
        with self.assertRaises(AssertionError):
            FakeTask().apply_async((), {})  # the original again

    def test_app_send_task_refused(self):
        class FakeApp:
            def send_task(self, name, *args, **kwargs):
                raise AssertionError("the original send_task would have reached the broker")

        original = FakeApp.__dict__["send_task"]
        with calls.inline_celery(FakeTask, ALLOWED, app_class=FakeApp):
            with self.assertRaises(calls.SeedRefusal) as caught:
                FakeApp().send_task("anything.at_all")
        self.assertIn("anything.at_all", str(caught.exception))
        self.assertIs(FakeApp.__dict__["send_task"], original)

    def test_network_names_limited(self):
        fake = FakeSocket()
        original = fake.getaddrinfo
        with calls.no_network(fake):
            self.assertEqual(fake.getaddrinfo("db", 5432)[0][4][0], "resolved-db")
            fake.getaddrinfo("redis", 6379)
            fake.getaddrinfo("localhost", 8000)
            fake.getaddrinfo("127.0.0.1", 8000)
            fake.getaddrinfo("::1", 8000)
            for host in ("media.preview.shoonya.invalid", "mailpit", "other.invalid", "::2", "", None):
                with self.assertRaises(calls.SeedRefusal) as caught:
                    fake.getaddrinfo(host, 443)
                self.assertIn("network lookup refused", str(caught.exception))
        self.assertEqual([h for h, _ in fake.reached], ["db", "redis", "localhost", "127.0.0.1", "::1"])
        self.assertEqual(fake.getaddrinfo, original)

    def test_connections_limited_to_what_the_allowed_names_resolved_to(self):
        fake = FakeSocket()
        original = fake.socket.__dict__["connect"]
        original_ex = fake.socket.__dict__["connect_ex"]
        with calls.no_network(fake) as guard:
            fake.getaddrinfo("redis", 6379)  # the address redis-py would then connect to
            fake.socket().connect(("resolved-redis", 6379))
            fake.socket().connect(("127.0.0.1", 8000))
            fake.socket().connect(("::1", 8000, 0, 0))
            fake.socket().connect("/var/run/some.sock")
            for address in (("stranger", 80), ("203.0.113.9", 443)):
                for method in ("connect", "connect_ex"):
                    with self.assertRaises(calls.SeedRefusal) as caught:
                        getattr(fake.socket(), method)(address)
                    self.assertIn("connection refused", str(caught.exception))
        self.assertEqual(len(fake.connected), 4, "the refused connections never reached the original")
        self.assertEqual(len(guard.refusals), 4)
        self.assertIs(fake.socket.__dict__["connect"], original)
        self.assertIs(fake.socket.__dict__["connect_ex"], original_ex)

    def test_connect_inherited_from_a_base_class_is_guarded_and_restored(self):
        # socket.socket inherits connect from the C base class and does not own it
        class Base:
            def connect(self, address):
                return "connected"

        class Sock(Base):
            pass

        module = types.SimpleNamespace(socket=Sock, getaddrinfo=lambda host, port, *a, **k: [(2, 1, 6, "", (host, port))])
        with calls.no_network(module):
            with self.assertRaises(calls.SeedRefusal):
                Sock().connect(("stranger", 80))
            self.assertEqual(Sock().connect(("127.0.0.1", 80)), "connected")
        self.assertNotIn("connect", Sock.__dict__, "the class does not own connect again")
        self.assertEqual(Sock().connect(("stranger", 80)), "connected")

    def test_a_swallowed_refusal_still_fails_the_run(self):
        # a view or a task that catches the exception does not hide the refusal: it is recorded and finish() raises
        fake = FakeSocket()
        settings = FakeSettings()
        mail = types.SimpleNamespace(outbox=[])
        with calls.no_network(fake) as guard:
            with calls.no_mail(settings, mail, guard=guard):
                with calls.inline_celery(FakeTask, ALLOWED, guard=guard):
                    guard.finish()  # nothing refused yet: clean
                    try:
                        OtherTask().apply_async((), {})
                    except Exception:  # swallowed, as `try: view() except Exception: pass` would
                        pass
                    try:
                        fake.getaddrinfo("elsewhere.invalid", 80)
                    except Exception:
                        pass
                    with self.assertRaises(calls.SeedRefusal) as caught:
                        guard.finish()
        self.assertEqual(len(guard.refusals), 2)
        self.assertIn("send_mail_task", str(caught.exception))
        self.assertIn("elsewhere.invalid", str(caught.exception))
        self.assertIn("swallowed", str(caught.exception))

    def test_finish_sees_a_mail_before_the_block_ends(self):
        # the mail check also runs from finish(), which the seed calls inside its transaction, so a message sent from an
        # on_commit hook still rolls the run back
        settings = FakeSettings()
        mail = types.SimpleNamespace(outbox=[])
        with self.assertRaises(calls.SeedRefusal):
            with calls.no_mail(settings, mail) as guard:
                mail.outbox.append(types.SimpleNamespace(subject="sent by a hook"))
                with self.assertRaises(calls.SeedRefusal) as caught:
                    guard.finish()
                self.assertIn("sent by a hook", str(caught.exception))
                raise caught.exception
        self.assertEqual(settings.EMAIL_BACKEND, "django.core.mail.backends.smtp.EmailBackend")

    def test_mail_outbox_must_stay_empty(self):
        settings = FakeSettings()
        previous = settings.EMAIL_BACKEND
        mail = types.SimpleNamespace(outbox=[types.SimpleNamespace(subject="left over from before")])
        with calls.no_mail(settings, mail):
            self.assertEqual(settings.EMAIL_BACKEND, LOCMEM)
            self.assertEqual(mail.outbox, [], "the outbox is emptied on entry")
        self.assertEqual(settings.EMAIL_BACKEND, previous)
        with self.assertRaises(calls.SeedRefusal) as caught:
            with calls.no_mail(settings, mail):
                mail.outbox.append(types.SimpleNamespace(subject="Weekly report"))
        self.assertIn("1 e-mail(s)", str(caught.exception))
        self.assertIn("Weekly report", str(caught.exception))
        self.assertEqual(settings.EMAIL_BACKEND, previous)
        # an error inside the block is not hidden by the outbox check, and the setting is restored
        with self.assertRaises(RuntimeError):
            with calls.no_mail(settings, mail):
                mail.outbox.append(types.SimpleNamespace(subject="x"))
                raise RuntimeError("boom")
        self.assertEqual(settings.EMAIL_BACKEND, previous)
        # a module without an outbox yet (Django creates it on the first send) works too
        bare = types.SimpleNamespace()
        with calls.no_mail(settings, bare):
            self.assertEqual(bare.outbox, [])

    def test_call_refuses_an_unexpected_status(self):
        sent = []

        class Factory:
            def post(self, path, data, format=None, **extra):
                sent.append(("post", path, data, format, extra))
                return "request"

            def get(self, path, data=None, **extra):
                sent.append(("get", path, data, extra))
                return "request"

        def authenticate(request, user=None):
            sent.append(("as", user.username))

        testing = types.ModuleType("rest_framework.test")
        testing.APIRequestFactory, testing.force_authenticate = Factory, authenticate
        package = types.ModuleType("rest_framework")
        package.test = testing

        def view(request, **kwargs):
            sent.append(("view", kwargs))
            return types.SimpleNamespace(status_code=403, data={"message": "x" * 400})

        view.__name__ = "ProjectViewSet"
        user = types.SimpleNamespace(username="annotator")
        saved = dict((n, sys.modules.get(n)) for n in ("rest_framework", "rest_framework.test"))
        sys.modules.update({"rest_framework": package, "rest_framework.test": testing})
        try:
            with self.assertRaises(calls.SeedRefusal) as caught:
                calls.call(view, "post", user, {"a": 1}, expect=(201,), pk=5)
            message = str(caught.exception)
            self.assertTrue(message.startswith("post ProjectViewSet as annotator: HTTP 403: "), message)
            self.assertLessEqual(len(message), 120 + 300)
            self.assertIn(("view", {"pk": 5}), sent)
            self.assertIn(("post", "/", {"a": 1}, "json", {"HTTP_HOST": "localhost"}), sent)
            self.assertIn(("as", "annotator"), sent)
            ok = calls.call(view, "get", user, expect=(200, 201, 403), pk=1)
            self.assertEqual(ok.status_code, 403)
            self.assertTrue(any(s[0] == "get" for s in sent))
        finally:
            for name, module in saved.items():
                if module is None:
                    sys.modules.pop(name, None)
                else:
                    sys.modules[name] = module


if __name__ == "__main__":
    unittest.main(verbosity=1)
