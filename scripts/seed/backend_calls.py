"""Guards for the seed's calls to the backend's own views (3.0-3b), importable without Django so the host can test them
(scripts/tests/seed-calls.test.py).

The seed makes its work by calling the real views as the seeded person who would click the button. A view may queue a
Celery task, send a mail or look up a host; none of that may leave the container:
  inline_celery   a queued task runs inline when it is on a whitelist; any other task, and any send_task, refuses the run
  no_network      a name lookup other than db, redis and localhost refuses the run, and so does a socket connection to any
                  address those names did not resolve to (a raw socket to a literal address is caught at connect)
  no_mail         the locmem mail backend; a message in its outbox refuses the run
  Guard           every refusal is also recorded, so a refusal that a view or a task swallowed with try/except still fails
                  the run when the seed calls Guard.finish() before its transaction commits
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


class Guard:
    """What the guards saw: `calls` (names of the Celery tasks that ran inline), `refusals` (every refusal, also the ones
    a view or a task swallowed with try/except: the exception is gone, the record stays), `checks` (callables that return a
    refusal text, run by finish()), `active` (inside the guards)."""

    def __init__(self):
        self.calls = []
        self.refusals = []
        self.checks = []
        self.active = False
        self.hooks = 0  # on-commit hooks run under the guards

    def refuse(self, message):
        """Records and raises a refusal."""
        self.refusals.append(message)
        raise SeedRefusal(message)

    def finish(self):
        """Raises SeedRefusal when anything was refused during the run, even if the exception was swallowed, or when a
        check fails now (the mail outbox). Called by the seed before its transaction commits, so a swallowed refusal still
        rolls everything back."""
        for check in self.checks:
            message = check()
            if message and message not in self.refusals:
                self.refusals.append(message)
        if self.refusals:
            raise SeedRefusal("%d refusal(s) during the run (some may have been swallowed): %s" % (len(self.refusals), "; ".join(self.refusals[:5])))


@contextlib.contextmanager
def inline_celery(task_class, allowed, app_class=None, guard=None):
    """Within the block `task_class.apply_async` (so `.delay`) runs a task whose name is in `allowed` inline, in this
    process, and refuses every other task; with `app_class`, `send_task` is refused too (it would reach the broker by
    name). The originals come back on exit, also after an error. Yields the Guard (`.calls` lists the task names that ran,
    `.refusals` every refusal)."""
    guard = guard or Guard()
    original = task_class.__dict__["apply_async"]

    def apply_async(self, args=None, kwargs=None, *rest, **options):
        if self.name not in allowed:
            guard.refuse("unexpected Celery task %s" % self.name)
        guard.calls.append(self.name)
        return self(*(args or ()), **(kwargs or {}))

    original_send = app_class.__dict__["send_task"] if app_class is not None else None

    def send_task(self, name, *args, **kwargs):
        guard.refuse("unexpected Celery task %s (send_task)" % name)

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
def no_network(socket_module, allowed=ALLOWED_HOSTS, guard=None):
    """Within the block a name lookup (`getaddrinfo`, and `gethostbyname` where the module has it) for a host not in
    `allowed` raises SeedRefusal, and so does a `socket.socket.connect` or `connect_ex` to an address that is neither one
    of the addresses the allowed names resolved to, nor a loopback address, nor a unix socket path. (libpq, which the
    database driver uses, does not go through these functions: the database host is fixed by the guards of the seed itself.)
    The originals come back on exit. Yields the Guard."""
    guard = guard or Guard()
    names = [n for n in ("getaddrinfo", "gethostbyname", "gethostbyname_ex") if hasattr(socket_module, n)]
    originals = dict((n, getattr(socket_module, n)) for n in names)
    seen = set()  # addresses the allowed names resolved to

    def wrap(name):
        def checked(host, *args, **kwargs):
            if host not in allowed:
                guard.refuse("network lookup refused: %s" % (host,))
            found = originals[name](host, *args, **kwargs)
            if name == "getaddrinfo":
                for item in found:
                    try:
                        seen.add(item[4][0])
                    except (IndexError, TypeError):
                        pass
            return found

        return checked

    def loopback(address):
        return address in ("127.0.0.1", "::1") or str(address).startswith("127.")

    connect_class = getattr(socket_module, "socket", None)
    connect_names = [n for n in ("connect", "connect_ex") if connect_class is not None and hasattr(connect_class, n)]
    # socket.socket inherits connect from the C base class: remember whether the class owns it, to put things back as they were
    connect_originals = dict((n, getattr(connect_class, n)) for n in connect_names)
    connect_owned = dict((n, n in connect_class.__dict__) for n in connect_names)

    def wrap_connect(name):
        def checked(self, address, *args, **kwargs):
            host = address[0] if isinstance(address, (tuple, list)) and address else address
            if isinstance(host, str) and not host.startswith("/") and host not in seen and not loopback(host) and host not in allowed:
                guard.refuse("connection refused: %s" % (host,))
            return connect_originals[name](self, address, *args, **kwargs)

        return checked

    for name in names:
        setattr(socket_module, name, wrap(name))
    for name in connect_names:
        setattr(connect_class, name, wrap_connect(name))
    try:
        yield guard
    finally:
        for name in names:
            setattr(socket_module, name, originals[name])
        for name in connect_names:
            if connect_owned[name]:
                setattr(connect_class, name, connect_originals[name])
            else:
                delattr(connect_class, name)


@contextlib.contextmanager
def no_mail(settings, mail_module, guard=None):
    """Within the block mail goes to Django's in-memory backend and its outbox starts empty. A message in the outbox is a
    refusal: Guard.finish() (called before the transaction commits) and a clean exit of the block both raise it. The mail
    setting comes back on exit. Yields the Guard."""
    guard = guard or Guard()
    previous = settings.EMAIL_BACKEND
    settings.EMAIL_BACKEND = LOCMEM
    if hasattr(mail_module, "outbox"):
        del mail_module.outbox[:]
    else:
        mail_module.outbox = []

    def outbox():
        if mail_module.outbox:
            subjects = ", ".join(str(getattr(m, "subject", "?"))[:60] for m in mail_module.outbox[:5])
            return "%d e-mail(s) would have been sent: %s" % (len(mail_module.outbox), subjects)
        return None

    guard.checks.append(outbox)
    try:
        yield guard
        message = outbox()
        if message:
            guard.refusals.append(message)
            raise SeedRefusal(message)
    finally:
        settings.EMAIL_BACKEND = previous
        if outbox in guard.checks:
            guard.checks.remove(outbox)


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
