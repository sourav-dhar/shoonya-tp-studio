"""Read-only check of what seed_preview.py created (3.0-3a: accounts, organisations, invite, join request, workspaces;
3.0-3a2: datasets, their rows and upload logs, and what each role may see of them; 3.0-3b: projects, members, tasks,
annotations, reviews, super-checks, bookmarks, notifications and the fixed dates of the work; 3.0-3b2: the owner's 50
notifications and who has read what, the scheduled mails, enable_mail, the edge-case texts).

Run inside the preview web container, with no stdin:
    python manage.py shell -c "import runpy; runpy.run_path('/seed/verify_seed.py', run_name='__main__')"
Prints one line per check ("ok   <name>" or "FAIL <name>: <why>") and a last line "verify: OK (<n> checks)" (exit 0)
or "verify: FAILED (<k> of <n> checks)" (exit 1). It writes nothing and prints no password or hash.
"""
import datetime
import json
import os
import re
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)

RESULTS = []


def check(name, ok, why=""):
    RESULTS.append((name, bool(ok), why))


# the columns each dataset type is compared on (the rest of a row is checked through the metadata mark and the counts)
COMPARED_COLUMNS = {
    "SentenceText": ("text", "language"),
    "TranslationPair": ("input_text", "output_text", "input_language", "output_language"),
    "QuestionAnswer": ("question", "answer", "context"),
    "Summarization": ("text", "summary"),
    "TextAudit": ("text", "language"),
    "SpeechConversation": ("audio_url", "audio_duration"),
    "OCRDocument": ("image_url", "ocr_type"),
}
# what visible_datasets(user) must return (shoonya_backend.scope), by account key
VISIBLE = {"owner": 13, "owner_plain": 12, "manager": 3, "neighbour_owner": 1, "annotator": 0, "reviewer": 0, "nolang": 0}


def verify_datasets(seed_rows, orgs, users, limit, platform_languages, DatasetInstance, DatasetUploadLog, apps, visible_datasets):
    user_keys = dict((u.pk, k) for k, u in users.items())
    instances = {}
    total_logs = 0
    for row in seed_rows.DATASETS:
        key, org = row["key"], orgs.get(row["org"])
        found = list(DatasetInstance.objects.filter(organisation_id=org, instance_name=row["instance_name"])) if org else []
        check("dataset %s exists once" % key, len(found) == 1, "found %d" % len(found))
        if len(found) != 1:
            continue
        instance = found[0]
        instances[key] = instance
        check("dataset %s type" % key, instance.dataset_type == row["dataset_type"], instance.dataset_type)
        check("dataset %s description" % key, instance.instance_description == seed_rows.DATASET_DESCRIPTION)
        check("dataset %s public_to_managers" % key, instance.public_to_managers == row["public_to_managers"])
        got_users = sorted(user_keys.get(pk, "?%s" % pk) for pk in instance.users.values_list("pk", flat=True))
        check("dataset %s users" % key, got_users == sorted(row["users"]), str(got_users))
        parent = instances.get(row["parent"]) if row["parent"] else None
        check(
            "dataset %s parent" % key,
            instance.parent_instance_id == (parent.pk if parent else None),
            "parent %s" % instance.parent_instance_id,
        )

        model = apps.get_model("dataset", row["dataset_type"])
        items = model.objects.filter(instance_id=instance.pk)
        check("dataset %s row count" % key, items.count() == row["rows"], "%d rows, expected %d" % (items.count(), row["rows"]))
        if row["rows"]:
            marked = items.filter(metadata_json__seed=True, metadata_json__dataset=key).count()
            check("dataset %s rows are marked as seed data" % key, marked == row["rows"], "%d marked" % marked)
            columns = COMPARED_COLUMNS[row["dataset_type"]]
            expected = [tuple(r[c] for c in columns) for r in seed_rows.rows_for(key)]
            stored = list(items.order_by("id").values_list(*columns))
            same = len(stored) == len(expected) and all(
                tuple(str(x) for x in a) == tuple(str(x) for x in b) for a, b in zip(stored, expected)
            )
            check("dataset %s rows equal the seed's rows (%s)" % (key, ", ".join(columns)), same)
            languages = set()
            for column in ("language", "input_language", "output_language"):
                if column in columns:
                    languages |= set(items.values_list(column, flat=True))
            check("dataset %s languages are platform languages" % key, languages <= platform_languages, str(sorted(languages - platform_languages)))

        logs = list(DatasetUploadLog.objects.filter(instance_id=instance.pk))
        total_logs += len(logs)
        check("dataset %s upload logs" % key, len(logs) == (1 if row["rows"] else 0), "%d logs" % len(logs))
        if row["rows"] and len(logs) == 1:
            log = logs[0]
            text = seed_rows.csv_text(key)
            check("dataset %s upload log is the seeded file" % key, log.sha256 == seed_rows.sha256_hex(text) and log.rows_imported == row["rows"] and log.filename == "seed-%s.csv" % key and log.repeat_count == 0)
            check("dataset %s upload log is by %s" % (key, row["users"][0]), row["users"][0] in users and log.uploaded_by_id == users[row["users"][0]].pk)
            check("dataset %s upload log date" % key, log.created_at <= limit, str(log.created_at))
    check("upload logs in all: one per dataset with rows", total_logs == len([r for r in seed_rows.DATASETS if r["rows"]]), "%d logs" % total_logs)
    if "en-kok-pairs" in instances:
        pairs = apps.get_model("dataset", "TranslationPair").objects.filter(instance_id=instances["en-kok-pairs"].pk).count()
        check("en-kok-pairs has at least 1,000 rows (large pages)", pairs >= 1000, "%d rows" % pairs)
    if "mixed-audit" in instances:
        audit = list(apps.get_model("dataset", "TextAudit").objects.filter(instance_id=instances["mixed-audit"].pk).order_by("id").values_list("text", flat=True))
        check("mixed-audit holds a 2,000-character row", any(len(t) == 2000 for t in audit))
        check("mixed-audit ends in a duplicate pair", len(audit) == 30 and audit[28] == audit[29])
    total = sum(r["rows"] for r in seed_rows.DATASETS)
    stored_total = sum(
        apps.get_model("dataset", t).objects.filter(instance_id__in=[i.pk for i in instances.values()]).count()
        for t in sorted(set(r["dataset_type"] for r in seed_rows.DATASETS))
    )
    check("1,441 rows in all", stored_total == total == 1441, "%d stored, %d expected" % (stored_total, total))
    if "edge-cases" in instances:
        edge = list(apps.get_model("dataset", "TextAudit").objects.filter(instance_id=instances["edge-cases"].pk).order_by("id").values_list("text", "language"))
        texts = [text for text, _ in edge]
        check("edge-cases holds a right-to-left row (Urdu, Arabic-script letters)", len(edge) == 8 and edge[0][1] == "Urdu" and re.search("[\u0600-\u06ff]{4}", texts[0]) is not None)
        check("edge-cases holds a bidirectional row (Arabic-script letters, a Latin word, digits)", len(edge) == 8 and all(re.search(p, texts[1]) for p in ("[\u0600-\u06ff]{2}", "[A-Za-z]{3}", "[0-9]{4}")))
        check("edge-cases holds a 300-character word", any(re.fullmatch(r"\[seed 0003\] \S{300}", t) for t in texts))
        check("edge-cases holds a 5,000-character text", len(texts) == 8 and len(texts[3]) == 5000, "%s" % [len(t) for t in texts])
        check("edge-cases keeps its joiners and bidirectional marks", len(texts) == 8 and "\u200d" in texts[4] and "\u200c" in texts[4] and "\u200f" in texts[7] and "\u202e" in texts[7])
        check("edge-cases keeps tag-like text as text", len(texts) == 8 and texts[5].endswith("<b>not bold</b> <script>not run</script>"))
        check("edge-cases keeps spaces, a tab and line breaks", len(texts) == 8 and "   padded\twith a tab\n\nand two line breaks   " in texts[6], repr(texts[6:7]))
    for key, want in sorted(VISIBLE.items()):
        if key in users:
            got = visible_datasets(users[key]).count()
            check("visible datasets of %s (%d)" % (key, want), got == want, "%d" % got)
    if "manager" in users:
        names = sorted(visible_datasets(users["manager"]).values_list("instance_name", flat=True))
        want = sorted(r["instance_name"] for r in seed_rows.DATASETS if r["key"] in ("kok-sentences", "kok-qa", "bn-sentences"))
        check("the manager sees kok-sentences, kok-qa and bn-sentences", names == want, str(names))
    if "owner_plain" in users:
        check(
            "owner_plain sees no dataset of the neighbour",
            not visible_datasets(users["owner_plain"]).filter(instance_name="Neighbour sentences (seed)").exists(),
        )
    return instances


def _histogram(queryset, field):
    counts = {}
    for value in queryset.values_list(field, flat=True):
        counts[value] = counts.get(value, 0) + 1
    return counts


def verify_work(seed_rows, work_rows, orgs, users, workspaces, instances, limit, domain):
    """The work of seed_work.py (3.0-3b): every project as planned, its members, task and annotation states, the loops'
    counters, what was exported, bookmarks, notifications, dates, and nothing left behind by the Celery tasks."""
    from django.db.models import F
    from django_celery_beat.models import PeriodicTask
    from django_celery_results.models import TaskResult
    from notifications.models import Notification
    from projects.models import Project, ProjectBookmark, ProjectTaskRequestLock
    from tasks.models import Annotation, Task

    user_keys = dict((u.pk, k) for k, u in users.items())

    def keys(queryset):
        return sorted(user_keys.get(pk, "?%s" % pk) for pk in queryset.values_list("pk", flat=True))

    projects = {}
    for index, row in enumerate(work_rows.PROJECTS):
        key, org = row["key"], orgs.get(row["org"])
        found = list(Project.objects.filter(organization_id=org, title=row["title"])) if org else []
        check("project %s exists once" % key, len(found) == 1, "found %d" % len(found))
        if len(found) != 1:
            continue
        project = found[0]
        projects[key] = project
        workspace = workspaces.get(row["workspace"])
        check("project %s type, mode, stage" % key, (project.project_type, project.project_mode, project.project_stage) == (row["project_type"], row["project_mode"], row["stage"]), "%s %s %s" % (project.project_type, project.project_mode, project.project_stage))
        check("project %s workspace" % key, workspace is not None and project.workspace_id_id == workspace.pk)
        want_datasets = [instances[row["dataset"]].pk] if row["dataset"] in instances else []
        check("project %s dataset" % key, sorted(project.dataset_id.values_list("pk", flat=True)) == want_datasets)
        check("project %s is_published, is_archived" % key, (project.is_published, project.is_archived) == (row["publish"], key == "archived"), "%s %s" % (project.is_published, project.is_archived))
        check("project %s created_by" % key, project.created_by_id == users[row["created_by"]].pk)
        later = [u for step in work_rows.SCRIPT if step["project"] == key and step["do"] == "add_annotators" for u in step["users"]]
        check("project %s annotators" % key, keys(project.annotators) == sorted(row["annotators"] + later), str(keys(project.annotators)))
        check("project %s reviewers" % key, keys(project.annotation_reviewers) == sorted(row["reviewers"]), str(keys(project.annotation_reviewers)))
        check("project %s super-checkers" % key, keys(project.review_supercheckers) == sorted(row["supercheckers"]), str(keys(project.review_supercheckers)))
        check("project %s frozen users" % key, keys(project.frozen_users) == (["frozen"] if key == "qa-published" else []), str(keys(project.frozen_users)))
        check("project %s languages" % key, (project.src_language, project.tgt_language) == (row["src_language"], row["tgt_language"]), "%s %s" % (project.src_language, project.tgt_language))
        check("project %s text starts with [seed]" % key, project.title.endswith(" (seed)") and project.description.startswith("[seed]"))
        check("project %s dates" % key, project.created_at <= limit and (project.published_at is None or project.published_at <= limit))
        check("project %s published_at is set exactly when published" % key, (project.published_at is not None) == project.is_published)

        expected = work_rows.EXPECTED[key]
        tasks = Task.objects.filter(project_id=project.pk)
        check("project %s task count" % key, tasks.count() == expected["tasks"], "%d tasks, expected %d" % (tasks.count(), expected["tasks"]))
        check("project %s task statuses" % key, _histogram(tasks, "task_status") == expected.get("task_status", {}), str(_histogram(tasks, "task_status")))
        for kind, name in ((1, "annotator"), (2, "reviewer"), (3, "superchecker")):
            got = _histogram(Annotation.objects.filter(task__project_id=project.pk, annotation_type=kind), "annotation_status")
            check("project %s %s annotations" % (key, name), got == expected.get(name, {}), str(got))

        order = list(tasks.order_by("id"))
        if key == "translation-review":
            counts = [(n, t.revision_loop_count["review_count"]) for n, t in enumerate(order, 1) if t.revision_loop_count["review_count"]]
            check("translation-review: tasks 28-32 went round the review loop once", counts == [(n, 1) for n in range(28, 33)], str(counts))
        elif key == "audit-supercheck":
            counts = [(n, t.revision_loop_count["super_check_count"]) for n, t in enumerate(order, 1) if t.revision_loop_count["super_check_count"]]
            check("audit-supercheck: tasks 16-20 went round the super-check loop once", counts == [(n, 1) for n in range(16, 21)], str(counts))
        else:
            check("project %s: no revision loop" % key, all(t.revision_loop_count == {"review_count": 0, "super_check_count": 0} for t in order))
        # the answer a finished task stands on
        finished = {"annotated": 1 if row["stage"] == 1 else None, "exported": 1, "reviewed": 2 if row["stage"] == 2 else None, "super_checked": 3}
        wrong = []
        for task in order:
            kind = finished.get(task.task_status)
            if kind is None:
                continue
            if task.correct_annotation_id is None or task.correct_annotation.annotation_type != kind:
                wrong.append(task.pk)
        check("project %s: finished tasks point at the right annotation" % key, not wrong, "tasks %s" % wrong[:5])
        exported = [t for t in order if t.task_status == "exported"]
        check("project %s: exported tasks write back into their own row" % key, all(t.output_data_id == t.input_data_id for t in exported), "%d exported" % len(exported))
    check("one project per planned row", len(projects) == len(work_rows.PROJECTS), "%d projects" % len(projects))
    check("the five exported tasks of qa-published", Task.objects.filter(project_id__title="Kokborok QA review (seed)", task_status="exported").count() == 5)

    seeded = [p.pk for p in projects.values()]
    check("%d tasks in all" % work_rows.TOTAL_TASKS, Task.objects.filter(project_id__in=seeded).count() == work_rows.TOTAL_TASKS)
    check("%d annotations in all" % work_rows.TOTAL_ANNOTATIONS, Annotation.objects.filter(task__project_id__in=seeded).count() == work_rows.TOTAL_ANNOTATIONS)

    bookmarks = sorted((b.user.username, b.project.title) for b in ProjectBookmark.objects.all())
    wanted = sorted((who, work_rows.PROJECTS[work_rows.PROJECT_INDEX[key]]["title"]) for who, key in work_rows.BOOKMARKS)
    check("bookmarks are exactly the planned ones", bookmarks == wanted, str(bookmarks))
    check("bookmark dates", not ProjectBookmark.objects.filter(bookmarked_at__gt=limit).exists())

    bad_links = [n.pk for n in Notification.objects.all() if not (n.on_click or "").startswith("/projects/")]
    check("every notification links to a project", not bad_links, "notifications %s" % bad_links[:5])
    outsiders = [(n.pk, u.email) for n in Notification.objects.all() for u in n.reciever_user_id.all() if not u.email.lower().endswith(domain)]
    check("every notification receiver is on %s" % domain, not outsiders, "%s" % outsiders[:3])
    check("notification dates", not Notification.objects.filter(created_at__gt=limit).exists())
    check("annotation dates are not after the anchor", not Annotation.objects.filter(task__project_id__in=seeded).filter(created_at__gt=limit).exists() and not Annotation.objects.filter(task__project_id__in=seeded).filter(updated_at__gt=limit).exists() and not Annotation.objects.filter(task__project_id__in=seeded, annotated_at__gt=limit).exists())
    stamps = list(Annotation.objects.filter(task__project_id__in=seeded).values_list("updated_at", flat=True))
    check("annotations span at least 90 days", bool(stamps) and (max(stamps) - min(stamps)).days >= 90, "%s" % ((max(stamps) - min(stamps)) if stamps else "none"))
    check("no work date lies in the future", not Project.objects.filter(published_at__gt=limit).exists())

    verify_inbox(work_rows, projects, users, limit, user_keys)

    # who did the work: the annotations' authors and the tasks' reviewer links follow the script
    for key, project in projects.items():
        steps = [st for st in work_rows.SCRIPT if st["project"] == key]
        removed = set(st["user"] for st in steps if st["do"] == "remove_annotator")
        wanted = {
            1: set(st["actor"] for st in steps if st["do"] == "pull") - removed,
            2: set(st["actor"] for st in steps if st["do"] == "pull_review"),
            3: set(st["actor"] for st in steps if st["do"] == "pull_supercheck"),
        }
        for kind, name in ((1, "annotator"), (2, "reviewer"), (3, "super-check")):
            authors = set(Annotation.objects.filter(task__project_id=project.pk, annotation_type=kind).values_list("completed_by__username", flat=True))
            check("project %s: %s annotations are by %s" % (key, name, sorted(wanted[kind])), authors == wanted[kind], str(sorted(authors)))
        wrong = []
        for task in Task.objects.filter(project_id=project.pk):
            for kind, field in ((2, "review_user_id"), (3, "super_check_user_id")):
                author = Annotation.objects.filter(task_id=task.pk, annotation_type=kind).values_list("completed_by_id", flat=True).first()
                if getattr(task, field) != author:
                    wrong.append((task.pk, field))
        check("project %s: review and super-check users of the tasks follow the annotations" % key, not wrong, str(wrong[:3]))
        bad_parent = Annotation.objects.filter(task__project_id=project.pk, annotation_type__in=(2, 3)).exclude(parent_annotation__task_id=F("task_id")).count()
        check("project %s: every review and super-check has a parent on the same task" % key, bad_parent == 0, "%d" % bad_parent)

    check("no Celery result row (nothing reached the worker)", TaskResult.objects.count() == 0, "%d rows" % TaskResult.objects.count())
    check("no periodic task runs a project task", not PeriodicTask.objects.filter(task__startswith="projects.tasks.").exists())
    check("no pull lock is left behind", ProjectTaskRequestLock.objects.count() == 0, "%d locks" % ProjectTaskRequestLock.objects.count())


def verify_inbox(work_rows, projects, users, limit, user_keys):
    """3.0-3b2: the notifications the views made, the owner's 50, who has read what, the scheduled mails and enable_mail."""
    import re
    from django_celery_beat.models import PeriodicTask
    from notifications.models import Notification
    from tasks.models import Task
    from users.models import CustomPeriodicTask

    live = dict((p.pk, key) for key, p in projects.items())
    views, owner_rows, per_user = [], [], {}
    for n in Notification.objects.all():
        found = re.match(r"/projects/(\d+)", n.on_click or "")
        if not (found and int(found.group(1)) in live):
            continue  # the notification of a project that was deleted and made again
        receivers = [u.username for u in n.reciever_user_id.all()]
        (owner_rows if "owner" in receivers else views).append((n, receivers))
        for u in n.reciever_user_id.all():
            per_user.setdefault(u.username, []).append((n, u))

    # what the views made: only for their people, never for the owner
    expected_views = work_rows.EXPECTED_NOTIFICATIONS
    types, receivers = {}, {}
    for n, who in views:
        types[n.notification_type] = types.get(n.notification_type, 0) + 1
        for person in who:
            receivers[person] = receivers.get(person, 0) + 1
    check("notifications of the projects: %d in all" % expected_views["total"], len(views) == expected_views["total"], "%d" % len(views))
    check("notifications by type", types == expected_views["types"], str(sorted(types.items())))
    check("notifications by receiver", receivers == expected_views["receivers"], str(sorted(receivers.items())))

    # the owner's own: 50, made with the backend's handler, every type, one receiver, the views' titles and links
    wanted = {}
    for row in work_rows.OWNER_NOTIFICATIONS:
        project = projects.get(row["project"])
        if project is not None:
            wanted[(row["type"], work_rows.notification_title(row["type"], project.title, project.pk))] = row["project"]
    stored = dict(((n.notification_type, n.title), n) for n, _ in owner_rows)
    check("the owner has %d notifications of the projects" % len(work_rows.OWNER_NOTIFICATIONS), len(owner_rows) == len(work_rows.OWNER_NOTIFICATIONS) == 50, "%d" % len(owner_rows))
    check("the owner's notifications are the planned types and titles", set(stored) == set(wanted) and len(stored) == len(owner_rows), "%d stored, %d planned" % (len(stored), len(wanted)))
    owner_types = {}
    for n, _ in owner_rows:
        owner_types[n.notification_type] = owner_types.get(n.notification_type, 0) + 1
    check("the owner has every notification type", sorted(owner_types) == sorted(work_rows.NOTIF_TYPES), str(sorted(owner_types.items())))
    check("every notification of the owner has the owner alone as receiver", all(who == ["owner"] for _, who in owner_rows))
    bad = []
    for (kind, title), key in wanted.items():
        n = stored.get((kind, title))
        if n is None:
            continue
        project = projects[key]
        first = Task.objects.filter(project_id=project.pk).order_by("id").values_list("id", flat=True).first()
        want = "/projects/%d/task/%d" % (project.pk, first) if kind in work_rows.TASK_LINK_TYPES and first else "/projects/%d" % project.pk
        if n.on_click != want or n.priority != 1:
            bad.append((kind, key, n.on_click))
    check("the owner's notifications link to their project, or a task of it", not bad, str(bad[:3]))

    # who has read what: the newest N of an account's notifications stay unread, the rest were marked seen through mark_seen
    for key, user in sorted(users.items()):
        mine = sorted(per_user.get(key, []), key=lambda pair: -pair[0].pk)
        unread = sum(1 for n, u in mine if not (n.seen_json or {}).get(str(u.pk)))
        want = min(work_rows.UNREAD[key], len(mine)) if key in work_rows.UNREAD else len(mine)
        check("%s: %d notification(s) of the projects, %d unread" % (key, len(mine), want), unread == want, "%d unread of %d" % (unread, len(mine)))
        if key in work_rows.UNREAD:
            newest = mine[: work_rows.UNREAD[key]]
            check("%s: the newest %d are the unread ones" % (key, work_rows.UNREAD[key]), all(not (n.seen_json or {}).get(str(u.pk)) for n, u in newest))
    check("admin and nolang have no notification", not per_user.get("admin") and not per_user.get("nolang"))
    check("notification seen_json names only receivers", all(set((n.seen_json or {}).keys()) <= set(str(u.pk) for u in n.reciever_user_id.all()) for n, _ in views + owner_rows))

    # scheduled report mails: three, as the view makes them, one disabled, never run, no mail sent
    tasks = list(CustomPeriodicTask.objects.select_related("celery_task", "celery_task__crontab", "user", "organization", "workspace").order_by("id"))
    check("%d scheduled mails" % len(work_rows.SCHEDULES), len(tasks) == len(work_rows.SCHEDULES), "%d" % len(tasks))
    numbers = {"Daily": 1, "Weekly": 2, "Monthly": 3}
    for k, row in enumerate(work_rows.SCHEDULES):
        name = "scheduled mail %s %s %s" % (row["user"], row["schedule"], row["project_type"])
        found = [t for t in tasks if user_keys.get(t.user_id) == row["user"] and t.schedule == numbers[row["schedule"]] and t.project_type == row["project_type"] and t.report_level == row["level"]]
        check(name + " exists once", len(found) == 1, "found %d" % len(found))
        if len(found) != 1:
            continue
        t = found[0]
        task = t.celery_task
        scope_ok = (t.organization is not None and t.workspace is None and t.organization.title == seed_rows_title(row["scope"])) if row["level"] == 1 else (t.workspace is not None and t.organization is None and t.workspace.workspace_name == "Kokborok text (seed)")
        check(name + " is for its organisation or workspace", scope_ok, "%s %s" % (t.organization, t.workspace))
        check(name + " is enabled=%s" % row["enabled"], task.enabled == row["enabled"], str(task.enabled))
        crontab = task.crontab
        got_cron = (crontab.minute, crontab.hour, crontab.day_of_month, crontab.day_of_week)
        want_cron = ("0", "6", row["day"] if row["schedule"] == "Monthly" else "*", row["day"] if row["schedule"] == "Weekly" else "*")
        check(name + " runs at 06:00 on its day", got_cron == want_cron, str(got_cron))
        check(name + " calls the report task", task.task == ("organizations.tasks.send_user_reports_mail_org" if row["level"] == 1 else "workspaces.tasks.send_user_reports_mail_ws"), task.task)
        check(name + " is named and dated by the seed", task.name == work_rows.schedule_name(row["user"], row["schedule"]) and task.date_changed == work_rows.SCHEDULE_CHANGED and t.created_at == work_rows.schedule_date(k) and t.created_at <= limit, "%s %s %s" % (task.name, task.date_changed, t.created_at))
        check(name + " never ran", task.total_run_count == 0 and task.last_run_at is None)
        check(name + " holds no address", "@" not in task.kwargs and task.name.count("@") == 0, task.kwargs)
    own = list(PeriodicTask.objects.exclude(name="celery.backend_cleanup"))
    check("no periodic task but the scheduled mails", sorted(p.name for p in own) == sorted(work_rows.schedule_name(r["user"], r["schedule"]) for r in work_rows.SCHEDULES), str(sorted(p.name for p in own)))
    from users.models import User
    enabled = sorted(User.objects.filter(enable_mail=True).values_list("username", flat=True))
    check("enable_mail is on for %s and nobody else" % " and ".join(work_rows.ENABLE_MAIL), enabled == sorted(work_rows.ENABLE_MAIL), str(enabled))


def seed_rows_title(scope):
    import seed_rows

    return seed_rows.MAIN_ORG if scope == "main" else seed_rows.NEIGHBOUR_ORG


def main():
    import seed_rows
    import work_rows
    from dataset.models import DatasetInstance, DatasetUploadLog
    from django.apps import apps
    from organizations.models import Invite, Organization
    from shoonya_backend.scope import visible_datasets
    from users.models import User
    from utils.constants import LANG_CHOICES
    from workspaces.models import Workspace

    with open(os.path.join(HERE, "accounts.json"), encoding="utf-8") as handle:
        catalogue = json.load(handle)
    domain = "@" + catalogue["domain"]
    accounts = [(k, a) for k, a in catalogue["accounts"].items() if a["source"] == "seed"]
    platform_languages = set(value for value, _ in LANG_CHOICES)
    limit = seed_rows.ANCHOR_DATETIME + datetime.timedelta(days=1)

    orgs = {}
    for name, title in (("neighbour", seed_rows.NEIGHBOUR_ORG), ("main", seed_rows.MAIN_ORG)):
        found = list(Organization.objects.filter(title=title))
        check("organisation %s exists once" % name, len(found) == 1, "found %d" % len(found))
        orgs[name] = found[0] if found else None
    if orgs["neighbour"] and orgs["main"]:
        check("the neighbour organisation id is lower than main's", orgs["neighbour"].pk < orgs["main"].pk)

    users = {}
    for key, account in accounts:
        user = User.objects.filter(email=account["email"]).first()
        check("user %s exists" % key, user is not None)
        if user is None:
            continue
        users[key] = user
        want_org = orgs[account["org"]].pk if account["org"] and orgs[account["org"]] else None
        check("user %s role" % key, user.role == account["role"], "role %s" % user.role)
        check("user %s organisation" % key, user.organization_id == want_org, "organisation %s" % user.organization_id)
        check("user %s languages" % key, sorted(user.languages or []) == sorted(account["languages"]), "%s" % (user.languages,))
        check(
            "user %s languages are platform languages" % key,
            set(user.languages or []) <= platform_languages,
        )
        check("user %s superuser flag" % key, user.is_superuser == account["superuser"])
        check("user %s is_active" % key, user.is_active == account["active"])
        check("user %s is_approved" % key, user.is_approved == account["approved"])
        check("user %s has_accepted_invite" % key, user.has_accepted_invite == account["accepted_invite"])
        check("user %s password usable == login" % key, user.has_usable_password() == account["login"])
        want_inviter = users[account["invited_by"]].pk if account.get("invited_by") in users else None
        check("user %s invited_by" % key, user.invited_by_id == want_inviter, "invited_by %s" % user.invited_by_id)
        check("user %s dates" % key, user.date_joined <= limit and user.activity_at <= limit)
        if account.get("unverified_email"):
            check("user %s unverified_email" % key, user.unverified_email == account["unverified_email"])
        if account.get("unverified_email"):
            check(
                "user %s e-mail change codes" % key,
                user.old_email_update_code == account["old_email_update_code"]
                and user.new_email_verification_code == account["new_email_verification_code"],
            )
        if account.get("profile_photo"):
            check("user %s profile_photo" % key, user.profile_photo.endswith(account["profile_photo"]), user.profile_photo)
    check("only owner is a superuser among the seeded users", [k for k, u in users.items() if u.is_superuser] == ["owner"])
    outsiders = User.objects.exclude(email__iendswith=domain).count()
    check("every user is on %s" % domain, outsiders == 0, "%d outside" % outsiders)

    for name, org in orgs.items():
        if org is None:
            continue
        creator = "neighbour_owner" if name == "neighbour" else "owner"
        check("organisation %s creator" % name, creator in users and org.created_by_id == users[creator].pk)
        check("organisation %s dates" % name, org.created_at <= limit and org.updated_at <= limit)

    for key, account in accounts:
        if not account.get("invite_code"):
            continue
        invite = Invite.objects.filter(invite_code=account["invite_code"]).first()
        check(
            "invite %s" % account["invite_code"],
            invite is not None and key in users and invite.user_id == users[key].pk
            and orgs["main"] is not None and invite.organization_id == orgs["main"].pk,
        )

    if orgs["main"]:
        pending = sorted(User.objects.filter(organization=orgs["main"], is_approved=False).values_list("username", flat=True))
        check("pending users of main are exactly requested", pending == ["requested"], str(pending))

    workspaces = {}
    for row in seed_rows.WORKSPACES:
        org = orgs[row["org"]]
        workspace = Workspace.objects.filter(organization=org, workspace_name=row["workspace_name"]).first() if org else None
        check("workspace %s exists" % row["key"], workspace is not None)
        if workspace is None:
            continue
        workspaces[row["key"]] = workspace

        def keys(queryset):
            by_pk = dict((u.pk, k) for k, u in users.items())
            return sorted(by_pk.get(pk, "?%s" % pk) for pk in queryset.values_list("pk", flat=True))

        check("workspace %s members" % row["key"], keys(workspace.members) == sorted(row["members"]), str(keys(workspace.members)))
        check("workspace %s managers" % row["key"], keys(workspace.managers) == sorted(row["managers"]))
        check("workspace %s frozen users" % row["key"], keys(workspace.frozen_users) == sorted(row["frozen"]))
        check("workspace %s is_archived" % row["key"], workspace.is_archived == row["is_archived"])
        check("workspace %s public_analytics" % row["key"], workspace.public_analytics == row["public_analytics"])
        check(
            "workspace %s created_by" % row["key"],
            row["created_by"] in users and workspace.created_by_id == users[row["created_by"]].pk,
        )
        check("workspace %s created_at" % row["key"], workspace.created_at <= limit)

    instances = verify_datasets(seed_rows, orgs, users, limit, platform_languages, DatasetInstance, DatasetUploadLog, apps, visible_datasets)
    verify_work(seed_rows, work_rows, orgs, users, workspaces, instances, limit, domain)

    failed = [r for r in RESULTS if not r[1]]
    for name, ok, why in RESULTS:
        print(("ok   " + name) if ok else ("FAIL %s: %s" % (name, why)))
    if failed:
        print("verify: FAILED (%d of %d checks)" % (len(failed), len(RESULTS)))
        sys.exit(1)
    print("verify: OK (%d checks)" % len(RESULTS))


main()
