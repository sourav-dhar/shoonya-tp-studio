"""Docker mutants of the seed's inbox code (3.0-3b2), run by hand against a running, seeded preview stack:

    scripts/preview.sh up --reset --no-frontend
    python3 -I scripts/tests/seed-docker-mutants.py [repository root]

Each mutant is a textual change of scripts/seed/seed_work.py in a scratch copy that is copied into the web container and run
there against a database whose inbox (the owner's notifications, the schedules, enable_mail) has been dropped by SQL, so the
seed would have to make it again. A mutant that sends mail, queues another task, looks up a name or hides a failure must exit 1
with the database unchanged; the last mutant drops the read state and must leave the seed passing (exit 0) and verify_seed.py
failing. The run ends by restoring the inbox with the real seed. Uses only the compose project shoonya-preview. Not part of
npm test (it needs Docker and the preview stack): the two layers it covers, the guards at run time and verify's read-state check,
are Docker-only.
"""

import os, shutil, subprocess, sys, tempfile

ROOT = os.path.abspath(sys.argv[1]) if len(sys.argv) > 1 else os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", ".."))
OUT = tempfile.mkdtemp(prefix="seed-docker-mutants-")
ACC = os.path.join(ROOT, "ops/preview/.state/accounts.local.json")
PROJECT = "shoonya-preview"  # never another compose project
COMPOSE = ["docker", "compose", "-p", PROJECT, "-f", os.path.join(ROOT, "ops/preview/compose.preview.yml")]


def sql(q):
    return subprocess.run(COMPOSE + ["exec", "-T", "db", "psql", "-U", "preview", "-d", "main", "-Atc", q], capture_output=True, text=True, cwd=ROOT).stdout.strip()


def snap():
    return sql("select (select count(*) from notifications_notification), (select count(*) from notifications_notification_reciever_user_id), (select count(*) from django_celery_beat_periodictask), (select count(*) from users_customperiodictask), (select count(*) from \"user\" where enable_mail), (select count(*) from notifications_notification where seen_json is not null)")


def real_seed():
    return subprocess.run(["scripts/preview.sh", "seed"], capture_output=True, text=True, cwd=ROOT)


def drop_inbox():
    owner = sql("select id from \"user\" where username='owner'")
    sql("delete from users_customperiodictask; delete from django_celery_beat_periodictask; update \"user\" set enable_mail=false; delete from notifications_notification_reciever_user_id where notification_id in (select notification_id from notifications_notification_reciever_user_id where user_id=%s); delete from notifications_notification n where not exists (select 1 from notifications_notification_reciever_user_id r where r.notification_id=n.id)" % owner)


def run_mutant(name, filename, old, new, inbox_missing=True):
    if inbox_missing:
        drop_inbox()
    else:
        real_seed()
    tmp = os.path.join(OUT, "mut")
    shutil.rmtree(tmp, ignore_errors=True)
    shutil.copytree(os.path.join(ROOT, "scripts/seed"), tmp)
    path = os.path.join(tmp, filename)
    text = open(path, encoding="utf-8").read()
    assert old in text, name
    open(path, "w", encoding="utf-8").write(text.replace(old, new, 1))
    web = subprocess.run(COMPOSE + ["ps", "-q", "web"], capture_output=True, text=True, cwd=ROOT).stdout.strip()
    subprocess.run(["docker", "exec", web, "rm", "-rf", "/tmp/mut"], check=True)
    subprocess.run(["docker", "cp", tmp, web + ":/tmp/mut"], check=True, capture_output=True)
    before = snap()
    with open(ACC) as handle:
        r = subprocess.run(COMPOSE + ["exec", "-T", "web", "python", "manage.py", "shell", "-c", "import runpy; runpy.run_path('/tmp/mut/seed_preview.py', run_name='__main__')"], stdin=handle, capture_output=True, text=True, cwd=ROOT)
    subprocess.run(["docker", "exec", web, "rm", "-rf", "/tmp/mut"])
    after = snap()
    last = (r.stderr.strip().splitlines() or ["(no stderr)"])[-1][:230]
    print("%-52s exit %d  db %s  | %s" % (name, r.returncode, "unchanged" if before == after else "CHANGED %s -> %s" % (before, after), last), flush=True)


SEND = "from django.core.mail import send_mail; send_mail('x', 'y', 'a@preview.shoonya.invalid', ['b@preview.shoonya.invalid'])"
M = [
    ("a mail sent while scheduling", "seed_work.py", "        first_of.add(row[\"user\"])\n", "        first_of.add(row[\"user\"])\n        " + SEND + "\n"),
    ("a mail sent, exception swallowed", "seed_work.py", "        first_of.add(row[\"user\"])\n", "        first_of.add(row[\"user\"])\n        try:\n            " + SEND + "\n        except Exception:\n            pass\n"),
    ("another Celery task queued by name (send_task)", "seed_work.py", "        report.add(True, \"notification\", label, found.pk)\n", "        report.add(True, \"notification\", label, found.pk)\n        from shoonya_backend.celery import celery_app; celery_app.send_task('celery.backend_cleanup')\n"),
    ("send_task swallowed", "seed_work.py", "        report.add(True, \"notification\", label, found.pk)\n", "        report.add(True, \"notification\", label, found.pk)\n        try:\n            from shoonya_backend.celery import celery_app; celery_app.send_task('celery.backend_cleanup')\n        except Exception:\n            pass\n"),
    ("the report task of the schedule queued with .delay", "seed_work.py", "        first_of.add(row[\"user\"])\n", "        first_of.add(row[\"user\"])\n        from workspaces.tasks import send_user_reports_mail_ws; send_user_reports_mail_ws.delay(ws_id=1, user_id=1, project_type='TextAuditing', period='Daily')\n"),
    ("a name lookup for the mail host, swallowed", "seed_work.py", "    live = set(Project.objects.values_list(\"pk\", flat=True))\n", "    live = set(Project.objects.values_list(\"pk\", flat=True))\n    import socket\n    try:\n        socket.getaddrinfo('mailpit', 1025)\n    except Exception:\n        pass\n"),
    ("the backend's handler fails inside (title too long)", "seed_work.py", "        title = work_rows.notification_title(row[\"type\"], project.title, project.pk)\n        found = Notification", "        title = work_rows.notification_title(row[\"type\"], project.title, project.pk) + 'x' * 200\n        found = Notification"),
]
for i, (name, f, old, new) in enumerate(M):
    run_mutant(name, f, old, new)
# a rerun that makes the schedules again (no natural-key check): the view answers 400 "Schedule already exists"
run_mutant("schedules made again on a rerun (no existence check)", "seed_work.py", "        existing = _schedule_rows(user.pk, row).first()\n", "        existing = None\n", inbox_missing=False)


def read_state_dropped():
    """The seed without its read state passes, verify names it."""
    drop_inbox()
    tmp = os.path.join(OUT, "mut")
    shutil.rmtree(tmp, ignore_errors=True)
    shutil.copytree(os.path.join(ROOT, "scripts/seed"), tmp)
    path = os.path.join(tmp, "seed_work.py")
    text = open(path, encoding="utf-8").read()
    old = "    if not Notification.objects.filter(pk__gt=last_notification).exists():\n        return\n"
    assert old in text
    open(path, "w", encoding="utf-8").write(text.replace(old, "    return\n"))
    web = subprocess.run(COMPOSE + ["ps", "-q", "web"], capture_output=True, text=True, cwd=ROOT).stdout.strip()
    subprocess.run(["docker", "cp", tmp, web + ":/tmp/mut"], check=True, capture_output=True)
    with open(ACC) as handle:
        r = subprocess.run(COMPOSE + ["exec", "-T", "web", "python", "manage.py", "shell", "-c", "import runpy; runpy.run_path('/tmp/mut/seed_preview.py', run_name='__main__')"], stdin=handle, capture_output=True, text=True, cwd=ROOT)
    verify = subprocess.run(COMPOSE + ["exec", "-T", "web", "python", "manage.py", "shell", "-c", "import runpy; runpy.run_path('/seed/verify_seed.py', run_name='__main__')"], stdin=subprocess.DEVNULL, capture_output=True, text=True, cwd=ROOT)
    subprocess.run(["docker", "exec", web, "rm", "-rf", "/tmp/mut"])
    failed = [line[:150] for line in verify.stdout.splitlines() if not line.startswith("ok")]
    print("%-52s exit %d  verify: %s" % ("the read state dropped (seed passes, verify fails)", r.returncode, " | ".join(failed)), flush=True)
    return r.returncode == 0 and any(line.startswith("FAIL owner:") for line in failed)


ok = read_state_dropped()
drop_inbox(); r = real_seed(); print("restored:", r.stdout.strip().splitlines()[0] if r.stdout.strip() else r.stderr[-200:], snap())
shutil.rmtree(OUT, ignore_errors=True)
sys.exit(0 if ok else 1)
