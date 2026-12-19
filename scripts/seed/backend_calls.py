"""Guards for the seed's calls to the backend's own views (3.0-3b), importable without Django so the host can test them
(scripts/tests/seed-calls.test.py).

The seed makes its work by calling the real views as the seeded person who would click the button. A view may queue a
Celery task, send a mail or look up a host; none of that may leave the container:
  inline_celery   a queued task runs inline when it is on a whitelist; any other task, and any send_task, refuses the run
  no_network      a name lookup other than db, redis and localhost refuses the run
  no_mail         the locmem mail backend; a message in its outbox at the end refuses the run
  call            one view call as one user; an unexpected HTTP status refuses the run
Every refusal raises SeedRefusal; the seed's transaction is rolled back and the run exits 1 (7 for SeedDataMismatch: the
tables do not fit, nothing of the work was written).
"""
import contextlib
import io

ALLOWED_HOSTS = ("db", "redis", "localhost", "127.0.0.1", "::1")
LOCMEM = "django.core.mail.backends.locmem.EmailBackend"


class SeedRefusal(Exception):
    """The seed would have left the container, or a view refused what the seed asked of it."""


class SeedDataMismatch(SeedRefusal):
    """The seed's own tables do not fit the backend or the seeded entities; raised before the first write of the work."""


class _Guard:
    def __init__(self):
        self.calls = []


@contextlib.contextmanager
def inline_celery(task_class, allowed, app_class=None):
    """Within the block `task_class.apply_async` (so `.delay`) runs a task whose name is in `allowed` inline, in this
    process, and refuses every other task; with `app_class`, `send_task` is refused too (it would reach the broker by
    name). The originals come back on exit, also after an error. Yields an object whose `.calls` lists the task names
    that ran."""
    guard = _Guard()
    original = task_class.__dict__["apply_async"]

    def apply_async(self, args=None, kwargs=None, *rest, **options):
        if self.name not in allowed:
            raise SeedRefusal("unexpected Celery task %s" % self.name)
        guard.calls.append(self.name)
        return self(*(args or ()), **(kwargs or {}))

    original_send = app_class.__dict__["send_task"] if app_class is not None else None

    def send_task(self, name, *args, **kwargs):
        raise SeedRefusal("unexpected Celery task %s (send_task)" % name)

    task_class.apply_async = apply_async
    if app_class is not None:
        app_class.send_task = send_task
    try:
        yield guard
    finally:
        task_class.apply_async = original
        if app_class is not None:
            app_class.send_task = original_send


@contextlib.contextmanager
def no_network(socket_module, allowed=ALLOWED_HOSTS):
    """Within the block a name lookup (`getaddrinfo`, and `gethostbyname` where the module has it) for a host not in
    `allowed` raises SeedRefusal. The originals come back on exit."""
    names = [n for n in ("getaddrinfo", "gethostbyname", "gethostbyname_ex") if hasattr(socket_module, n)]
    originals = dict((n, getattr(socket_module, n)) for n in names)

    def wrap(name):
        def checked(host, *args, **kwargs):
            if host not in allowed:
                raise SeedRefusal("network lookup refused: %s" % (host,))
            return originals[name](host, *args, **kwargs)

        return checked

    for name in names:
        setattr(socket_module, name, wrap(name))
    try:
        yield
    finally:
        for name in names:
            setattr(socket_module, name, originals[name])


@contextlib.contextmanager
def no_mail(settings, mail_module):
    """Within the block mail goes to Django's in-memory backend and its outbox starts empty. On a clean exit a message
    in the outbox raises SeedRefusal naming the subjects. The mail setting comes back on exit."""
    previous = settings.EMAIL_BACKEND
    settings.EMAIL_BACKEND = LOCMEM
    if hasattr(mail_module, "outbox"):
        del mail_module.outbox[:]
    else:
        mail_module.outbox = []
    try:
        yield
        if mail_module.outbox:
            subjects = ", ".join(str(getattr(m, "subject", "?"))[:60] for m in mail_module.outbox[:5])
            raise SeedRefusal("%d e-mail(s) would have been sent: %s" % (len(mail_module.outbox), subjects))
    finally:
        settings.EMAIL_BACKEND = previous


_VIEWS = {}


def view_for(viewset, action_map):
    """`viewset.as_view(action_map)`, built once."""
    key = (viewset, tuple(sorted(action_map.items())))
    if key not in _VIEWS:
        _VIEWS[key] = viewset.as_view(action_map)
    return _VIEWS[key]


def call(view, method, user, data=None, expect=(200, 201), **kwargs):
    """One call of a view as `user`, the way the router would make it (request factory and forced authentication, no
    HTTP). Returns the response; raises SeedRefusal when its status is not in `expect`. The prints some views make are
    dropped so that the seed's own output stays the report."""
    from rest_framework.test import APIRequestFactory, force_authenticate

    factory = APIRequestFactory()
    if method == "get":
        request = factory.get("/", data, HTTP_HOST="localhost")
    else:
        request = getattr(factory, method)("/", data, format="json", HTTP_HOST="localhost")
    force_authenticate(request, user=user)
    with contextlib.redirect_stdout(io.StringIO()):
        response = view(request, **kwargs)
    if response.status_code not in expect:
        shown = str(getattr(response, "data", ""))[:300]
        name = getattr(view, "__name__", "view")
        raise SeedRefusal("%s %s as %s: HTTP %s: %s" % (method, name, user.username, response.status_code, shown))
    return response
