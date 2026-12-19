"""The preview seed's work (3.0-3b, 3.0-3b2): projects, members, tasks, annotations, reviews, super-checks, export, archive,
bookmarks, the owner's notifications and who has read what, and the scheduled report mails, made through the backend's own
views and functions as the seeded person who would click the button (P-55, P-65, P-66).

Called by seed_preview.seed() inside its one transaction, after the datasets and before the fixed dates. Python 3.7.

What it does, in this order:
  1. refuses (SeedDataMismatch, exit 7) before the first write when a project's type, dataset or people do not fit the
     backend's own registry and the seeded datasets;
  2. creates each project that does not exist yet (natural key: organisation and title) through ProjectViewSet.create, adds
     its annotators, reviewers and super-checkers, publishes it; an existing project is left exactly as it is;
  3. runs work_rows.SCRIPT for the projects created in this run: pulls, saves, reviews, super-checks, export, archive;
  4. compares every created project with work_rows.EXPECTED and refuses the run on any difference;
  5. bookmarks (get-or-create, every run);
  6. the owner's 50 notifications, made with notifications.tasks.create_notification_handler (the function every view calls),
     and, when this run created any notification, the read state: each account of work_rows.UNREAD keeps its newest N
     notifications unread and the older ones are marked seen through the backend's own mark_seen view, as that account;
  7. the scheduled report mails through AnalyticsViewSet.schedule_mail (a disabled one through update_scheduled_mail) and
     enable_email as the owner, for the schedules created in this run.
Nothing leaves the container: queued Celery tasks run inline when they are on a whitelist, any other task, any mail and any
name lookup other than db, redis and localhost refuses the run (backend_calls.py). Dates the views wrote are replaced by
fix_work_dates(), the last write of the seed (P-58).
"""
import contextlib
import copy
import io
import re
import warnings

import backend_calls
import work_rows
from backend_calls import SeedDataMismatch, SeedRefusal, call, view_for

ALLOWED_TASKS = {
    "projects.tasks.create_parameters_for_task_creation",
    "projects.tasks.export_project_in_place",
}
ANNOTATOR, REVIEWER, SUPERCHECKER = 1, 2, 3
KIND_OF = {"annotate": ANNOTATOR, "review": REVIEWER, "supercheck": SUPERCHECKER}
KIND_NAME = {ANNOTATOR: "annotator", REVIEWER: "reviewer", SUPERCHECKER: "superchecker"}
EDITED_STATUSES = ("accepted_with_minor_changes", "accepted_with_major_changes", "validated_with_changes")
NOTES_FIELD = {ANNOTATOR: "annotation_notes", REVIEWER: "review_notes", SUPERCHECKER: "supercheck_notes"}


def check_data(ctx, registry):
    """Raises SeedDataMismatch (nothing written yet) unless every project fits the backend and the seeded entities."""
    for project in work_rows.PROJECTS:
        key, project_type = project["key"], project["project_type"]
        if project_type in work_rows.PREDICTION_TYPES:
            raise SeedDataMismatch("project %s: type %s needs the backend's prediction user (K-64)" % (key, project_type))
        wanted = work_rows.TYPE_INPUT[project_type]
        if wanted is not None:
            info = registry.get_input_dataset_and_fields(project_type)
            if info["dataset_type"] != wanted or info.get("prediction") is not None:
                raise SeedDataMismatch(
                    "project %s: the backend says %s takes %s (prediction %s), the seed says %s"
                    % (key, project_type, info["dataset_type"], info.get("prediction"), wanted)
                )
            dataset = ctx["datasets"].get(project["dataset"])
            if dataset is None or dataset.dataset_type != wanted:
                raise SeedDataMismatch("project %s: dataset %s is not a %s" % (key, project["dataset"], wanted))
        elif project["project_mode"] != "Collection":
            raise SeedDataMismatch("project %s: a type without input must be a Collection project" % key)
        if project["workspace"] not in ctx["workspaces"]:
            raise SeedDataMismatch("project %s: workspace %s is not seeded" % (key, project["workspace"]))
        for person in [project["created_by"]] + project["annotators"] + project["reviewers"] + project["supercheckers"]:
            if person not in ctx["users"]:
                raise SeedDataMismatch("project %s: %s is not a seeded account" % (key, person))
    for step in work_rows.SCRIPT:
        if step["actor"] not in ctx["users"]:
            raise SeedDataMismatch("script: %s is not a seeded account" % step["actor"])


@contextlib.contextmanager
def guards():
    """The guards of the whole seed run: no name lookup other than db, redis and localhost (and no socket to anything
    else), no mail, no Celery task but the two on the whitelist, no send_task. Yields the Guard. They are entered by
    guarded_transaction() before the seed's transaction opens, so they also cover the dataset upload and whatever runs
    when the transaction commits."""
    import socket

    import celery
    import celery.app.task
    from django.conf import settings
    from django.core import mail

    guard = backend_calls.Guard()
    with warnings.catch_warnings(), backend_calls.no_network(socket, guard=guard), backend_calls.no_mail(
        settings, mail, guard=guard
    ), backend_calls.inline_celery(celery.app.task.Task, ALLOWED_TASKS, app_class=celery.Celery, guard=guard):
        # the views stamp publish times with a naive datetime.now(); fix_work_dates() replaces every such value
        warnings.filterwarnings("ignore", message=".*received a naive datetime.*", category=RuntimeWarning)
        guard.active = True
        try:
            yield guard
        finally:
            guard.active = False


@contextlib.contextmanager
def guarded_transaction():
    """`with transaction.atomic()` inside the guards. At the end of the block, still inside the transaction, the hooks
    registered with transaction.on_commit run now (under the guards) and the guards are asked whether anything was refused,
    also by code that swallowed the exception: a refusal then rolls the whole run back. Yields the Guard."""
    from django.db import transaction

    with guards() as guard:
        with transaction.atomic():
            yield guard
            connection = transaction.get_connection()
            hooks, connection.run_on_commit = list(connection.run_on_commit), []
            for _savepoints, hook in hooks:
                guard.hooks += 1
                hook()
            guard.finish()


def seed_work(ctx, report, guard):
    """Creates what is missing and returns {"projects": {key: id}, "counts": {...}}. `ctx` holds users, orgs, workspaces
    and datasets (dicts by key of model instances); `guard` is the one guarded_transaction() yielded: the work refuses to
    run outside it."""
    if not isinstance(guard, backend_calls.Guard) or not guard.active:
        raise SeedRefusal("the work must run inside guarded_transaction()")
    result = _run(ctx, report)
    result["celeryRan"] = list(guard.calls)
    return result


def _run(ctx, report):
    from django.db.models import Count, Max
    from notifications.models import Notification
    from projects.bookmark_views import BookmarkProjectView
    from projects.models import Project, ProjectBookmark
    from projects.registry_helper import ProjectRegistry
    from projects.views import ProjectViewSet
    from tasks.models import Annotation, Task
    from tasks.views import AnnotationViewSet
    from users.models import User

    check_data(ctx, ProjectRegistry.get_instance())
    last_notification = Notification.objects.aggregate(last=Max("id"))["last"] or 0

    # the seed holds users it created with no organisation yet (the organisation is set with an update afterwards): the
    # views read request.user, so they get fresh copies
    actors = dict((key, User.objects.get(pk=user.pk)) for key, user in ctx["users"].items())
    projects, created = {}, {}
    views = {
        "create": view_for(ProjectViewSet, {"post": "create"}),
        "annotators": view_for(ProjectViewSet, {"post": "add_project_annotators"}),
        "reviewers": view_for(ProjectViewSet, {"post": "add_project_reviewers"}),
        "supercheckers": view_for(ProjectViewSet, {"post": "add_project_supercheckers"}),
        "publish": view_for(ProjectViewSet, {"post": "project_publish"}),
        "pull": view_for(ProjectViewSet, {"post": "assign_new_tasks"}),
        "pull_review": view_for(ProjectViewSet, {"post": "assign_new_review_tasks"}),
        "pull_supercheck": view_for(ProjectViewSet, {"post": "assign_new_supercheck_tasks"}),
        "remove_annotator": view_for(ProjectViewSet, {"post": "remove_annotator"}),
        "export": view_for(ProjectViewSet, {"get": "project_export"}),
        "archive": view_for(ProjectViewSet, {"post": "archive"}),
        "update": view_for(ProjectViewSet, {"put": "update"}),
        "patch": view_for(AnnotationViewSet, {"patch": "partial_update"}),
    }

    # --- 2. projects, members, publish ---------------------------------------------------------------------------------
    for row in work_rows.PROJECTS:
        key, org = row["key"], ctx["orgs"][row["org"]]
        project = Project.objects.filter(organization_id=org, title=row["title"]).first()
        if project is not None:
            report.add(False, "project", key, project.pk)
            projects[key] = project
            continue
        creator = actors[row["created_by"]]
        payload = {
            "title": row["title"],
            "description": work_rows.description(row["title"]),
            "is_archived": False,
            "is_published": False,
            "workspace_id": ctx["workspaces"][row["workspace"]].pk,
            "organization_id": org.pk,
            "filter_string": "",
            "label_config": "string",
            "variable_parameters": row["variable_parameters"],
            "project_mode": row["project_mode"],
            "project_type": row["project_type"],
            "required_annotators_per_task": 1,
            "tasks_pull_count_per_batch": 10,
            "max_pending_tasks_per_user": 60,
            "project_stage": row["stage"],
        }
        if row["project_mode"] != "Collection":
            sampling = row["sampling"]
            payload["sampling_mode"] = "f" if sampling == "f" else sampling[0]
            payload["sampling_parameters_json"] = {} if sampling == "f" else {"batch_size": sampling[1], "batch_number": [sampling[2]]}
            payload["dataset_id"] = [ctx["datasets"][row["dataset"]].pk]
        for field in ("src_language", "tgt_language"):
            if row[field]:
                payload[field] = row[field]
        response = call(views["create"], "post", creator, payload, expect=(201,))
        project = Project.objects.get(pk=response.data["id"])
        Project.objects.filter(pk=project.pk).update(created_by=actors[row["created_by"]])
        for role, field in (("annotators", "annotators"), ("reviewers", "reviewers"), ("supercheckers", "supercheckers")):
            if row[field]:
                ids = [ctx["users"][person].pk for person in row[field]]
                call(views[role], "post", creator, {"ids": ids}, expect=(200,), pk=project.pk)
        if row["publish"]:
            call(views["publish"], "post", creator, expect=(200,), pk=project.pk)
        count = Task.objects.filter(project_id=project.pk).count()
        if count != row["tasks"]:
            raise SeedRefusal("project %s has %d tasks, planned %d" % (key, count, row["tasks"]))
        report.add(True, "project", key, project.pk)
        projects[key] = project
        created[key] = project

    # --- 3. the script -------------------------------------------------------------------------------------------------
    task_ids = {}

    def tasks_of(key):
        if key not in task_ids:
            task_ids[key] = list(Task.objects.filter(project_id=projects[key].pk).order_by("id").values_list("id", flat=True))
        return task_ids[key]

    for number, step in enumerate(work_rows.SCRIPT, 1):
        key = step["project"]
        if key not in created:
            continue
        do, actor, project = step["do"], actors[step["actor"]], projects[key]
        where = "step %d (%s %s as %s)" % (number, do, key, step["actor"])
        try:
            if do in ("pull", "pull_review", "pull_supercheck"):
                call(views[do], "post", actor, {"num_tasks": step["n"]}, expect=(200,), pk=project.pk)
            elif do in KIND_OF:
                _mark(views["patch"], Annotation, project, tasks_of(key), actor, step, KIND_OF[do], work_rows.PROJECT_INDEX[key])
            elif do == "remove_annotator":
                call(views[do], "post", actor, {"ids": [ctx["users"][step["user"]].pk]}, expect=(200, 201), pk=project.pk)
            elif do == "add_annotators":
                ids = [ctx["users"][person].pk for person in step["users"]]
                call(views["annotators"], "post", actor, {"ids": ids}, expect=(200,), pk=project.pk)
            elif do == "export":
                response = call(views[do], "get", actor, expect=(200,), pk=project.pk)
                if "Export Started" not in str(response.data):
                    raise SeedRefusal("the export did not start: %s" % str(response.data)[:200])
            elif do == "archive":
                call(views[do], "post", actor, expect=(200,), pk=project.pk)
            elif do == "update":
                row = work_rows.PROJECTS[work_rows.PROJECT_INDEX[key]]
                body = {
                    "title": row["title"],
                    "description": work_rows.UPDATE_DESCRIPTION,
                    "project_type": row["project_type"],
                    "project_mode": row["project_mode"],
                    "max_pending_tasks_per_user": 60,
                    "tasks_pull_count_per_batch": 15,
                }
                for field in ("src_language", "tgt_language"):
                    if row[field]:
                        body[field] = row[field]
                call(views[do], "put", actor, body, expect=(200,), pk=project.pk)
            else:
                raise SeedRefusal("unknown step %r" % do)
        except SeedRefusal as refusal:
            raise SeedRefusal("%s: %s" % (where, refusal))

    # --- 4. every created project must be what the plan says -------------------------------------------------------------
    for key, project in created.items():
        expected = work_rows.EXPECTED[key]
        got_status = _histogram(Task.objects.filter(project_id=project.pk), "task_status", Count)
        _same(key, "task_status", got_status, expected.get("task_status", {}))
        for kind, name in KIND_NAME.items():
            got = _histogram(Annotation.objects.filter(task__project_id=project.pk, annotation_type=kind), "annotation_status", Count)
            _same(key, name, got, expected.get(name, {}))

    # --- 5. bookmarks --------------------------------------------------------------------------------------------------
    bookmarks = 0
    for who, key in work_rows.BOOKMARKS:
        response = call(BookmarkProjectView.as_view(), "post", actors[who], expect=(200, 201), project_id=projects[key].pk)
        row = ProjectBookmark.objects.get(user_id=ctx["users"][who].pk, project_id=projects[key].pk)
        report.add(response.status_code == 201, "bookmark", "%s:%s" % (who, key), row.pk)
        bookmarks += 1

    # --- 6. the owner's notifications and the read state ------------------------------------------------------------
    _owner_notifications(actors, projects, report)
    _read_state(actors, last_notification)

    # --- 7. scheduled report mails and enable_email ------------------------------------------------------------------
    _schedules(ctx, actors, report)

    counts = {"tasks": {}, "taskStatus": {}}
    for key, project in projects.items():
        counts["tasks"][key] = Task.objects.filter(project_id=project.pk).count()
        counts["taskStatus"][key] = _histogram(Task.objects.filter(project_id=project.pk), "task_status", Count)
    counts["annotations"] = Annotation.objects.filter(task__project_id__in=[p.pk for p in projects.values()]).count()
    counts["bookmarks"] = bookmarks
    counts["notifications"] = {}
    for key, user in actors.items():
        received = Notification.objects.filter(reciever_user_id=user.pk)
        counts["notifications"][key] = {"total": received.count(), "unread": sum(1 for n in received if not _seen(n, user))}
    counts["scheduledMails"] = _schedule_counts(actors)
    return {"projects": dict((key, project.pk) for key, project in projects.items()), "counts": counts}


def _seen(notification, user):
    return bool((notification.seen_json or {}).get(str(user.pk)))


def _owner_notifications(actors, projects, report):
    """The owner's notifications (work_rows.OWNER_NOTIFICATIONS) that do not exist yet, by title and type. The backend's own
    function makes each one; it swallows its errors and prints, so the notification is looked up afterwards."""
    from notifications.models import Notification
    from notifications.tasks import create_notification_handler
    from tasks.models import Task

    owner = actors["owner"]
    for row in work_rows.OWNER_NOTIFICATIONS:
        project = projects[row["project"]]
        title = work_rows.notification_title(row["type"], project.title, project.pk)
        found = Notification.objects.filter(title=title, notification_type=row["type"], reciever_user_id=owner.pk).first()
        label = "owner:%s:%s" % (row["type"], row["project"])
        if found is not None:
            report.add(False, "notification", label, found.pk)
            continue
        task_id = None
        if row["type"] in work_rows.TASK_LINK_TYPES:
            task_id = Task.objects.filter(project_id=project.pk).order_by("id").values_list("id", flat=True).first()
        with contextlib.redirect_stdout(io.StringIO()):
            create_notification_handler(title, row["type"], [owner.pk], project.pk, task_id)
        found = Notification.objects.filter(title=title, notification_type=row["type"], reciever_user_id=owner.pk).first()
        if found is None:
            raise SeedRefusal("the notification %s was not made (the backend's handler swallowed an error)" % label)
        report.add(True, "notification", label, found.pk)


_PROJECT_LINK = re.compile(r"/projects/(\d+)")


def _read_state(actors, last_notification):
    """When this run made a notification: every account of work_rows.UNREAD keeps its newest N notifications (of a project
    that exists) unread; the older ones go through mark_seen as that account. A run that made none touches nothing, so a
    walk's own reading survives a rerun. Marking only ever adds a 'seen', and the newest are never marked."""
    from notifications.models import Notification
    from notifications.views import mark_seen
    from projects.models import Project

    if not Notification.objects.filter(pk__gt=last_notification).exists():
        return
    live = set(Project.objects.values_list("pk", flat=True))
    for who, keep in work_rows.UNREAD.items():
        user = actors[who]
        mine = []
        for notification in Notification.objects.filter(reciever_user_id=user.pk).order_by("-id"):
            found = _PROJECT_LINK.match(notification.on_click or "")
            if found and int(found.group(1)) in live:
                mine.append(notification)
        older = [n.pk for n in mine[keep:] if not _seen(n, user)]
        if older:
            call(mark_seen, "patch", user, {"notif_id": older}, expect=(200,))


_SCHEDULE_NUMBER = {"Daily": 1, "Weekly": 2, "Monthly": 3}


def _schedule_rows(user_id, row):
    from users.models import CustomPeriodicTask

    return CustomPeriodicTask.objects.filter(
        user_id=user_id, schedule=_SCHEDULE_NUMBER[row["schedule"]], project_type=row["project_type"], report_level=row["level"]
    )


def _schedules(ctx, actors, report):
    """The scheduled mails that do not exist yet (by person, schedule, type and level), through the view a person uses; the
    disabled one is switched off with the view that does it. enable_email, as the owner, for a person who got a schedule in
    this run. Nothing runs: the preview has no Celery beat."""
    from users.views import AnalyticsViewSet, UserViewSet

    schedule_view = view_for(AnalyticsViewSet, {"post": "schedule_mail"})
    toggle_view = view_for(AnalyticsViewSet, {"patch": "update_scheduled_mail"})
    enable_view = view_for(UserViewSet, {"post": "enable_email"})
    first_of = set()
    for number, row in enumerate(work_rows.SCHEDULES):
        user = actors[row["user"]]
        scope = ctx["orgs"][row["scope"]] if row["level"] == 1 else ctx["workspaces"][row["scope"]]
        label = "%s:%s:%s" % (row["user"], row["schedule"], row["project_type"])
        existing = _schedule_rows(user.pk, row).first()
        if existing is not None:
            report.add(False, "schedule", label, existing.pk)
            continue
        body = {
            "report_level": row["level"],
            "id": scope.pk,
            "project_type": row["project_type"],
            "schedule": row["schedule"],
            "schedule_day": row["day"],
        }
        call(schedule_view, "post", user, body, expect=(200,), pk=user.pk)
        made = _schedule_rows(user.pk, row).get()
        if not row["enabled"]:
            call(toggle_view, "patch", user, {"task_id": made.pk}, expect=(200,), pk=user.pk)
        report.add(True, "schedule", label, made.pk)
        first_of.add(row["user"])
    for person in work_rows.ENABLE_MAIL:
        if person in first_of:
            call(enable_view, "post", actors["owner"], {"user_id": actors[person].pk, "enable_mail": True}, expect=(200,))


def _schedule_counts(actors):
    from users.models import CustomPeriodicTask

    counts = {}
    for key, user in actors.items():
        tasks = list(CustomPeriodicTask.objects.filter(user_id=user.pk).select_related("celery_task"))
        if tasks:
            counts[key] = {"total": len(tasks), "disabled": sum(1 for t in tasks if not t.celery_task.enabled)}
    return counts


def _histogram(queryset, field, count):
    return dict((row[field], row["n"]) for row in queryset.values(field).annotate(n=count("id")))


def _same(project, kind, got, want):
    for status in sorted(set(got) | set(want)):
        if got.get(status, 0) != want.get(status, 0):
            raise SeedRefusal("project %s: %s %s %d != %d" % (project, kind, status, got.get(status, 0), want.get(status, 0)))


def _edited(result):
    """The same result with " (edited)" added to every text: what a reviewer who accepts with changes sends."""
    result = copy.deepcopy(result)
    for item in result:
        value = item.get("value", {})
        if isinstance(value.get("text"), list):
            value["text"] = [text + " (edited)" for text in value["text"]]
    return result


def _mark(patch_view, Annotation, project, task_ids, actor, step, kind, project_index):
    """PATCH the actor's own annotation of `kind` on each task of the step's ordinals."""
    for ordinal in work_rows.ordinals(step["ordinals"]):
        task_id = task_ids[ordinal - 1]
        annotation = Annotation.objects.get(task_id=task_id, completed_by_id=actor.pk, annotation_type=kind)
        body = {
            "task_id": task_id,
            "annotation_status": step["status"],
            "lead_time": work_rows.lead_time(ordinal),
        }
        if kind == ANNOTATOR:
            body["result"] = work_rows.result_from_label_config(project.label_config, ordinal)
            body["annotation_notes"] = step.get("notes", "[seed]")
        else:
            parent = annotation.parent_annotation
            result = parent.result
            body["result"] = _edited(result) if step["status"] in EDITED_STATUSES else result
            body["parent_annotation"] = parent.pk
            if "notes" in step:
                body[NOTES_FIELD[kind]] = step["notes"]
        call(patch_view, "patch", actor, body, expect=(200,), pk=annotation.pk)


def fix_work_dates(projects):
    """Writes every date of the work last, with QuerySet.update() (it bypasses auto_now and auto_now_add), so that no
    stored value keeps the time the views ran (P-58). `projects` is the manifest's {key: id}. Same result on every run."""
    from django_celery_beat.models import PeriodicTask
    from notifications.models import Notification
    from projects.models import Project, ProjectBookmark
    from tasks.models import Annotation, Task
    from users.models import CustomPeriodicTask, User

    for key, project_id in projects.items():
        index = work_rows.PROJECT_INDEX[key]
        created_at, published_at = work_rows.project_dates(index)
        fields = {"created_at": created_at}
        if Project.objects.filter(pk=project_id, is_published=True).exists():
            fields["published_at"] = published_at
        Project.objects.filter(pk=project_id).update(**fields)

        position = dict((task_id, n) for n, task_id in enumerate(Task.objects.filter(project_id=project_id).order_by("id").values_list("id", flat=True), 1))
        by_date, with_annotated = {}, {}
        for pk, task_id, kind, annotated_at in Annotation.objects.filter(task__project_id=project_id).values_list(
            "pk", "task_id", "annotation_type", "annotated_at"
        ):
            when = work_rows.annotation_date(position[task_id], index, kind)
            by_date.setdefault(when, []).append(pk)
            if annotated_at is not None:
                with_annotated.setdefault(when, []).append(pk)
        for when, pks in by_date.items():
            Annotation.objects.filter(pk__in=pks).update(created_at=when, updated_at=when)
        for when, pks in with_annotated.items():
            Annotation.objects.filter(pk__in=pks).update(annotated_at=when)

    for rank, pk in enumerate(Notification.objects.order_by("-id").values_list("pk", flat=True)):
        Notification.objects.filter(pk=pk).update(created_at=work_rows.notification_date(rank))
    for number, (who, key) in enumerate(work_rows.BOOKMARKS):
        ProjectBookmark.objects.filter(user__username=who, project_id=projects[key]).update(bookmarked_at=work_rows.bookmark_date(number))
    # the scheduled mails: the name the view gave (it holds the address and the time of the call) and the dates
    for number, row in enumerate(work_rows.SCHEDULES):
        for task in _schedule_rows(User.objects.filter(username=row["user"]).values_list("pk", flat=True).first(), row):
            PeriodicTask.objects.filter(pk=task.celery_task_id).update(
                name=work_rows.schedule_name(row["user"], row["schedule"]), date_changed=work_rows.SCHEDULE_CHANGED
            )
            CustomPeriodicTask.objects.filter(pk=task.pk).update(created_at=work_rows.schedule_date(number))
