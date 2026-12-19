"""Seed the throwaway preview database (organisations, users, workspaces, datasets and their rows).

Run inside the preview web container, by scripts/seed/run-seed.sh, with the accounts state file on stdin:
    python manage.py shell -c "import runpy; runpy.run_path('/seed/seed_preview.py', run_name='__main__')" < accounts.local.json
Passwords come only from stdin (never an argument or the environment) and are never printed.

Guards run in this order before any write; each prints "refusing: <reason>" to stderr and exits with its code:
  3  SHOONYA_PREVIEW is not 1 (not a preview container)
  4  ENV is not dev or ci (DEBUG alone never passes)
  5  production settings, or a database that is not the preview's (host db, user preview, name main: the live compose
     file also calls its host "db" and the name "main" is not distinctive; the database user, which differs there, is
     what tells the preview apart)
  6  a user outside @preview.shoonya.invalid exists
  7  the seed's own data is inconsistent or names an address or a URL outside the domain (the account catalogue, the
     dataset tables and rows of seed_rows.py, the work and inbox tables of work_rows.py (projects, the owner's notifications, the
     unread plan, the scheduled mails); and, before the first write of the work, a
     project that does not fit the backend's registry or the seeded datasets)
  2  stdin is not the accounts state file, or lacks the password of a seeded login account
  1  any other error (the transaction is rolled back; the last line of the traceback is printed)
The datasets are loaded through the backend's own upload task, called inline (the same code path as the upload route,
including its duplicate-file guard and the upload log), inside the seed's one transaction; the seed itself never calls
.delay() and sends no mail. The work (projects, members, tasks, annotations, reviews, super-checks, bookmarks; 3.0-3b) is
made by seed_work.py through the backend's own views as the seeded people, in the same transaction (3.0-3b2 adds the owner's
notifications and who has read what, the scheduled report mails and enable_mail, through the backend's own handler and views): the Celery tasks those
views queue run inline from a whitelist, any other task, any mail and any name lookup other than db, redis and localhost
refuses the run (exit 1, everything rolled back). The guards are entered before the transaction opens and left after it
commits, so they also cover the dataset upload and the hooks registered with transaction.on_commit (those run, still under
the guards, before the commit); every refusal is recorded, so one that a view swallowed with try/except still fails the run.
Success prints one "SEED <created|exists> <kind> <key> id=<id>" line per object, "SEED OK (<n> created, <m> already
there)" and, as the last line, "SEED_MANIFEST <json>".
"""
import json
import os
import sys

DOMAIN = "@preview.shoonya.invalid"
ANCHOR = "2026-12-12T09:00:00Z"
HERE = os.path.dirname(os.path.abspath(__file__))
CATALOGUE_PATH = os.path.join(HERE, "accounts.json")
sys.path.insert(0, HERE)


def refuse(code, message):
    print("refusing: " + message, file=sys.stderr)
    sys.exit(code)


def check_guards():
    """Exits 3, 4, 5 or 6; touches the database only to count users outside the preview domain."""
    if os.environ.get("SHOONYA_PREVIEW") != "1":
        refuse(3, "not a preview container (SHOONYA_PREVIEW is not 1)")
    if os.environ.get("ENV") not in ("dev", "ci"):
        refuse(4, "ENV is not dev or ci")

    from django.conf import settings
    from users.models import User

    database = settings.DATABASES["default"]
    if settings.PROD_SECURITY or (database["HOST"], database["USER"], database["NAME"]) != ("db", "preview", "main"):
        refuse(5, "production settings or a database that is not the preview's")
    outsiders = User.objects.exclude(email__iendswith=DOMAIN).count()
    if outsiders > 0:
        refuse(6, "%d user(s) outside %s exist" % (outsiders, DOMAIN))


def load_catalogue(path):
    """The committed catalogue, checked; exits 7 when it is inconsistent or names an address outside the domain."""
    try:
        with open(path, encoding="utf-8") as handle:
            catalogue = json.load(handle)
        accounts = catalogue["accounts"]
        domain = catalogue["domain"]
    except (OSError, ValueError, KeyError, TypeError) as error:
        refuse(7, "the account catalogue cannot be read (%s)" % type(error).__name__)
    if "@" + domain != DOMAIN:
        refuse(7, "the catalogue domain is %s, not %s" % (domain, DOMAIN[1:]))
    superusers = []
    for key, account in accounts.items():
        for field in ("email", "unverified_email"):
            address = account.get(field)
            if address is not None and not address.lower().endswith(DOMAIN):
                refuse(7, "%s of %s is %s, which is not on %s" % (field, key, address, DOMAIN))
        if account.get("role") not in (1, 2, 3, 4, 5, 6):
            refuse(7, "role of %s is not 1-6" % key)
        if account.get("invited_by") is not None and account["invited_by"] not in accounts:
            refuse(7, "invited_by of %s names no account" % key)
        if account.get("org") not in ("main", "neighbour", None):
            refuse(7, "org of %s is not main, neighbour or null" % key)
        if account.get("source") not in ("seed", "bootstrap"):
            refuse(7, "source of %s is not seed or bootstrap" % key)
        if account.get("source") == "seed" and account.get("superuser"):
            superusers.append(key)
    if len(superusers) != 1:
        refuse(7, "exactly one seeded account must be a superuser (found %d)" % len(superusers))
    return catalogue


def validate_datasets(catalogue):
    """The dataset tables and rows of seed_rows.py, checked before any write; exits 7 when they are inconsistent or
    name an address or a URL outside the preview domain. Pure Python: no database."""
    import seed_rows

    accounts = catalogue["accounts"]
    seen = []
    for dataset in seed_rows.DATASETS:
        key = dataset["key"]
        if key in seen:
            refuse(7, "dataset %s is listed twice" % key)
        if dataset["org"] not in ("main", "neighbour"):
            refuse(7, "dataset %s: org is not main or neighbour" % key)
        if not dataset["users"]:
            refuse(7, "dataset %s has no users" % key)
        for user in dataset["users"]:
            account = accounts.get(user)
            if account is None or account.get("source") != "seed" or account.get("org") != dataset["org"]:
                refuse(7, "dataset %s names user %s, who is not a seeded account of its organisation" % (key, user))
        if dataset["parent"] is not None and dataset["parent"] not in seen:
            refuse(7, "dataset %s: its parent %s is not listed before it" % (key, dataset["parent"]))
        seen.append(key)
        rows = seed_rows.rows_for(key)
        if len(rows) != dataset["rows"]:
            refuse(7, "dataset %s has %d rows but its table says %d" % (key, len(rows), dataset["rows"]))
        for number, row in enumerate(rows, 1):
            for column, value in row.items():
                if not isinstance(value, str):
                    continue
                for problem in seed_rows.foreign_reference(value):
                    refuse(7, "dataset %s row %d (%s): %s" % (key, number, column, problem))
                if column in ("language", "input_language", "output_language") and value not in seed_rows.PLATFORM_LANGUAGES_USED:
                    refuse(7, "dataset %s row %d: %s is not a language the seed may use" % (key, number, value))


def validate_work(catalogue):
    """The work tables of work_rows.py, checked before any write; exits 7 when they are inconsistent or any text names an
    address or a URL outside the preview domain. Pure Python: no database."""
    import seed_rows
    import work_rows

    accounts = catalogue["accounts"]
    datasets = dict((d["key"], d) for d in seed_rows.DATASETS)
    workspaces = dict((w["key"], w) for w in seed_rows.WORKSPACES)
    titles = []
    for project in work_rows.PROJECTS:
        key = project["key"]
        if project["title"] in titles or not project["title"].endswith(" (seed)") or len(project["title"]) > 100:
            refuse(7, "project %s: the title is repeated, does not end in (seed) or is over 100 characters" % key)
        titles.append(project["title"])
        workspace = workspaces.get(project["workspace"])
        if workspace is None or workspace["org"] != project["org"]:
            refuse(7, "project %s: workspace %s is not a seeded workspace of its organisation" % (key, project["workspace"]))
        if project["dataset"] is not None and (project["dataset"] not in datasets or datasets[project["dataset"]]["org"] != project["org"]):
            refuse(7, "project %s: dataset %s is not a seeded dataset of its organisation" % (key, project["dataset"]))
        if project["project_type"] not in work_rows.TYPE_INPUT or project["project_type"] in work_rows.PREDICTION_TYPES:
            refuse(7, "project %s: type %s is not one the seed may use" % (key, project["project_type"]))
        for language in [project["src_language"], project["tgt_language"]] + list(project["variable_parameters"].values()):
            if language is not None and language not in seed_rows.PLATFORM_LANGUAGES_USED:
                refuse(7, "project %s: %s is not a language the seed may use" % (key, language))
        wanted = work_rows.TYPE_INPUT[project["project_type"]]
        if project["dataset"] is not None and datasets[project["dataset"]]["dataset_type"] != wanted:
            refuse(7, "project %s: dataset %s is a %s, but %s takes %s" % (key, project["dataset"], datasets[project["dataset"]]["dataset_type"], project["project_type"], wanted))
        if (project["project_mode"] == "Collection") != (project["dataset"] is None):
            refuse(7, "project %s: a Collection project has no dataset and an Annotation project has one" % key)
        for person in [project["created_by"]] + project["annotators"] + project["reviewers"] + project["supercheckers"]:
            account = accounts.get(person)
            if account is None or account.get("source") != "seed" or account.get("org") != project["org"]:
                refuse(7, "project %s names %s, who is not a seeded account of its organisation" % (key, person))
        if key not in work_rows.EXPECTED or work_rows.EXPECTED[key]["tasks"] != project["tasks"]:
            refuse(7, "project %s has no matching entry in the expected states" % key)
        for text in (project["title"], work_rows.description(project["title"])):
            for problem in seed_rows.foreign_reference(text):
                refuse(7, "project %s: %s" % (key, problem))
    for number, step in enumerate(work_rows.SCRIPT, 1):
        if step["project"] not in work_rows.PROJECT_INDEX or step["actor"] not in accounts:
            refuse(7, "script step %d names %s as %s: not a project or a seeded account" % (number, step["project"], step["actor"]))
        for problem in seed_rows.foreign_reference(step.get("notes", "")):
            refuse(7, "script step %d: %s" % (number, problem))
    for problem in seed_rows.foreign_reference(work_rows.UPDATE_DESCRIPTION):
        refuse(7, "the update description: %s" % problem)
    for user, project in work_rows.BOOKMARKS:
        if user not in accounts or project not in work_rows.PROJECT_INDEX:
            refuse(7, "bookmark %s:%s names an account or a project that does not exist" % (user, project))
    validate_inbox(catalogue)


def validate_inbox(catalogue):
    """The owner's notifications, who has read what and the scheduled mails (3.0-3b2), checked before any write; exits 7
    when they are inconsistent or a title names an address or a URL outside the preview domain. Pure Python."""
    import seed_rows
    import work_rows

    accounts = catalogue["accounts"]
    projects = dict((p["key"], p) for p in work_rows.PROJECTS)
    workspaces = dict((w["key"], w) for w in seed_rows.WORKSPACES)
    rows = work_rows.OWNER_NOTIFICATIONS
    if len(rows) != 50:
        refuse(7, "the owner's notifications are %d, not 50" % len(rows))
    taken = set()
    for number, row in enumerate(rows, 1):
        project = projects.get(row["project"])
        if row["type"] not in work_rows.NOTIF_TYPES:
            refuse(7, "owner notification %d: %s is not a notification type" % (number, row["type"]))
        if project is None or project["org"] != "main" or not project["publish"]:
            refuse(7, "owner notification %d names project %s, which is not a published project of the main organisation" % (number, row["project"]))
        if (row["type"], row["project"]) in taken:
            refuse(7, "owner notification %d (%s, %s) is listed twice" % (number, row["type"], row["project"]))
        taken.add((row["type"], row["project"]))
        title = work_rows.notification_title(row["type"], project["title"], 999999)
        if len(title) > 200:
            refuse(7, "owner notification %d: the title is over 200 characters" % number)
        for problem in seed_rows.foreign_reference(title):
            refuse(7, "owner notification %d: %s" % (number, problem))
    for person, unread in work_rows.UNREAD.items():
        account = accounts.get(person)
        # (an unknown account is also refused by the count check below, since it has no notifications: this check only names it
        # better, so no test can tell a seed without it from one with it: an equivalent mutant, listed in seed-mutants.py)
        if account is None or account.get("source") != "seed":
            refuse(7, "the unread plan names %s, who is not a seeded account" % person)
        have = len(rows) if person == "owner" else work_rows.EXPECTED_NOTIFICATIONS["receivers"].get(person, 0)
        if not 0 <= unread <= have:
            refuse(7, "the unread plan keeps %d of %s's %d notifications unread" % (unread, person, have))
    keys = set()
    for number, schedule in enumerate(work_rows.SCHEDULES, 1):
        person = schedule["user"]
        account = accounts.get(person)
        if account is None or account.get("source") != "seed":
            refuse(7, "schedule %d names %s, who is not a seeded account" % (number, person))
        if account["role"] not in (4, 5):
            refuse(7, "schedule %d: %s (role %s) may not schedule reports (organisation owners and managers only)" % (number, person, account["role"]))
        if schedule["level"] == 1:
            if schedule["scope"] != account["org"]:
                refuse(7, "schedule %d: %s is not the organisation of %s" % (number, schedule["scope"], person))
        elif schedule["level"] == 2:
            workspace = workspaces.get(schedule["scope"])
            if workspace is None or workspace["org"] != account["org"] or (account["role"] != 5 and person not in workspace["managers"]):
                refuse(7, "schedule %d: %s is not a workspace of %s that %s manages" % (number, schedule["scope"], account["org"], person))
        else:
            refuse(7, "schedule %d: the report level %r is not 1 or 2" % (number, schedule["level"]))
        if schedule["project_type"] not in work_rows.TYPE_INPUT or schedule["project_type"] in work_rows.PREDICTION_TYPES:
            refuse(7, "schedule %d: %s is not a project type the seed may use" % (number, schedule["project_type"]))
        if schedule["schedule"] not in ("Daily", "Weekly", "Monthly"):
            refuse(7, "schedule %d: %s is not Daily, Weekly or Monthly" % (number, schedule["schedule"]))
        if (schedule["day"] is None) != (schedule["schedule"] == "Daily") or (schedule["day"] is not None and not str(schedule["day"]).isdigit()):
            refuse(7, "schedule %d: the day must be a number, and only a Daily schedule has none" % number)
        if not isinstance(schedule["enabled"], bool):
            refuse(7, "schedule %d: enabled is not true or false" % number)
        if (person, schedule["schedule"]) in keys:
            refuse(7, "schedule %d: %s has two %s schedules (their names would be the same)" % (number, person, schedule["schedule"]))
        keys.add((person, schedule["schedule"]))
        for problem in seed_rows.foreign_reference(work_rows.schedule_name(person, schedule["schedule"])):
            refuse(7, "schedule %d: %s" % (number, problem))
    for person in work_rows.ENABLE_MAIL:
        account = accounts.get(person)
        if account is None or account.get("source") != "seed":
            refuse(7, "enable_mail names %s, who is not a seeded account" % person)


def read_passwords(stream, catalogue):
    """{key: password} for every seeded login account, from the accounts state file on stdin; exits 2 otherwise."""
    try:
        state = json.load(stream)
        entries = state["accounts"]
        if not isinstance(entries, dict):
            raise TypeError("accounts is not an object")
    except (ValueError, KeyError, TypeError):
        refuse(2, "stdin is not the accounts file (run scripts/preview.sh seed, which pipes ops/preview/.state/accounts.local.json)")
    passwords = {}
    for key, account in catalogue["accounts"].items():
        if account["source"] != "seed" or not account["login"]:
            continue
        entry = entries.get(key)
        password = entry.get("password") if isinstance(entry, dict) else None
        if not isinstance(password, str) or not password:
            refuse(2, "no password for %s in the accounts file on stdin (run scripts/preview.sh seed to refresh it)" % key)
        passwords[key] = password
    return passwords


class Report:
    """What the run did; printed only after the transaction committed."""

    def __init__(self):
        self.lines = []
        self.created = 0
        self.existing = 0

    def add(self, created, kind, key, pk):
        self.lines.append("SEED %s %s %s id=%s" % ("created" if created else "exists", kind, key, pk))
        if created:
            self.created += 1
        else:
            self.existing += 1


def seed(catalogue, passwords):
    """Creates what is missing, in one transaction, by natural key; returns (manifest, report). Never prints a password.

    An existing user keeps everything but a password that no longer matches the state file; fixed dates are written
    again on every run with QuerySet.update(), which bypasses auto_now and auto_now_add.
    """
    import seed_rows
    from dataset.models import DatasetInstance, DatasetUploadLog
    import seed_work
    from dataset.tasks import upload_data_to_data_instance
    from django.apps import apps
    from organizations.models import Invite, Organization
    from users.models import User
    from workspaces.models import Workspace

    report = Report()
    accounts = [(key, account) for key, account in catalogue["accounts"].items() if account["source"] == "seed"]
    index = dict((key, i) for i, (key, _) in enumerate(accounts))
    users, new_users, orgs = {}, set(), {}

    def ensure_user(key):
        account = catalogue["accounts"][key]
        user = User.objects.filter(email=account["email"]).first()
        if user is None:
            photo = ""
            if account.get("profile_photo"):
                photo = os.environ["SEED_FRONTEND_URL"].rstrip("/") + account["profile_photo"]
            user = User(
                email=account["email"],
                username=key,
                role=account["role"],
                first_name=account["first_name"],
                last_name=account["last_name"],
                languages=list(account["languages"]),
                is_superuser=account["superuser"],
                is_staff=account["superuser"],
                is_active=account["active"],
                is_approved=account["approved"],
                has_accepted_invite=account["accepted_invite"],
                unverified_email=account.get("unverified_email", ""),
                # the real flow always sets both codes with unverified_email; verify_email_updation needs both
                old_email_update_code=account.get("old_email_update_code", ""),
                new_email_verification_code=account.get("new_email_verification_code", ""),
                profile_photo=photo,
                organization=None,
                invited_by=None,
            )
            if account["login"]:
                user.set_password(passwords[key])
            else:
                user.set_unusable_password()
            user.save()
            new_users.add(key)
        elif account["login"] and not user.check_password(passwords[key]):
            user.set_password(passwords[key])
            user.save(update_fields=["password"])
        report.add(key in new_users, "user", key, user.pk)
        users[key] = user

    def ensure_org(name, title, creator_key):
        org = Organization.objects.filter(title=title).first()
        created = org is None
        if created:
            org = Organization.objects.create(
                title=title, email_domain_name=seed_rows.EMAIL_DOMAIN_NAME, created_by=users[creator_key]
            )
        report.add(created, "organisation", name, org.pk)
        orgs[name] = org

    with seed_work.guarded_transaction() as guard:
        ensure_user("neighbour_owner")
        ensure_org("neighbour", seed_rows.NEIGHBOUR_ORG, "neighbour_owner")
        ensure_user("owner")
        ensure_org("main", seed_rows.MAIN_ORG, "owner")
        for key, _ in accounts:
            if key not in users:
                ensure_user(key)

        # organisation and inviter of the users created in this run (both exist now)
        for key in sorted(new_users, key=index.get):
            account = catalogue["accounts"][key]
            inviter = users[account["invited_by"]].pk if account.get("invited_by") else None
            organisation = orgs[account["org"]].pk if account.get("org") else None
            User.objects.filter(pk=users[key].pk).update(organization_id=organisation, invited_by_id=inviter)

        for key, account in accounts:
            if account.get("invite_code"):
                invite, created = Invite.objects.get_or_create(
                    invite_code=account["invite_code"], defaults={"user": users[key], "organization": orgs[account["org"]]}
                )
                report.add(created, "invite", key, invite.pk)

        workspaces = {}
        for number, row in enumerate(seed_rows.WORKSPACES):
            org = orgs[row["org"]]
            workspace = Workspace.objects.filter(organization=org, workspace_name=row["workspace_name"]).first()
            created = workspace is None
            if created:
                workspace = Workspace.objects.create(
                    organization=org,
                    workspace_name=row["workspace_name"],
                    created_by=users[row["created_by"]],
                    is_archived=row["is_archived"],
                    public_analytics=row["public_analytics"],
                )
            workspace.members.add(*[users[k] for k in row["members"]])
            if row["managers"]:
                workspace.managers.add(*[users[k] for k in row["managers"]])
            if row["frozen"]:
                workspace.frozen_users.add(*[users[k] for k in row["frozen"]])
            report.add(created, "workspace", row["key"], workspace.pk)
            workspaces[row["key"]] = workspace

        # datasets (3.0-3a2): created by (organisation, name); the rows go in only when the instance was created in this
        # run, through the backend's own upload task called inline (as the upload route calls it: duplicate-file guard,
        # advisory lock, one transaction per file, upload log). Nested in this transaction it is a savepoint: a failed
        # upload raises, and the whole run is rolled back.
        datasets, data_items = {}, {}
        for number, row in enumerate(seed_rows.DATASETS):
            org = orgs[row["org"]]
            instance = DatasetInstance.objects.filter(organisation_id=org, instance_name=row["instance_name"]).first()
            created = instance is None
            model = apps.get_model("dataset", row["dataset_type"])
            if created:
                instance = DatasetInstance.objects.create(
                    organisation_id=org,
                    instance_name=row["instance_name"],
                    instance_description=seed_rows.DATASET_DESCRIPTION,
                    dataset_type=row["dataset_type"],
                    public_to_managers=row["public_to_managers"],
                    parent_instance_id=datasets[row["parent"]].pk if row["parent"] else None,
                )
            instance.users.add(*[users[k] for k in row["users"]])
            # parent_instance_id is a plain integer, not a foreign key: nothing follows a parent that was deleted and
            # created again, so an existing child is pointed at the parent's current id
            parent_id = datasets[row["parent"]].pk if row["parent"] else None
            if instance.parent_instance_id != parent_id:
                instance.parent_instance_id = parent_id
                instance.save(update_fields=["parent_instance_id"])
            if created and row["rows"] > 0:
                text = seed_rows.csv_text(row["key"])
                upload_data_to_data_instance(
                    dataset_string=text,
                    pk=instance.pk,
                    dataset_type=row["dataset_type"],
                    content_type="csv",
                    deduplicate=False,
                    file_sha256=seed_rows.sha256_hex(text),
                    filename="seed-%s.csv" % row["key"],
                    uploaded_by=users[row["users"][0]].pk,
                    force_duplicate=False,
                )
            data_items[row["key"]] = model.objects.filter(instance_id=instance.pk).count()
            if created and data_items[row["key"]] != row["rows"]:
                raise RuntimeError("dataset %s holds %d rows, expected %d" % (row["key"], data_items[row["key"]], row["rows"]))
            report.add(created, "dataset", row["key"], instance.pk)
            datasets[row["key"]] = instance

        # the work (3.0-3b): projects, members, tasks, annotations, reviews, super-checks and bookmarks, made through the
        # backend's own views as the seeded people (see seed_work.py); it comes after the datasets it samples
        work = seed_work.seed_work(
            {"users": users, "orgs": orgs, "workspaces": workspaces, "datasets": datasets}, report, guard
        )

        # fixed dates, written after every other write of the run
        for key, user in users.items():
            when = seed_rows.dated(index[key])
            User.objects.filter(pk=user.pk).update(date_joined=when, activity_at=when)
        Organization.objects.filter(pk=orgs["neighbour"].pk).update(
            created_at=seed_rows.dated(0), updated_at=seed_rows.dated(0)
        )
        Organization.objects.filter(pk=orgs["main"].pk).update(created_at=seed_rows.dated(1), updated_at=seed_rows.dated(1))
        for number, row in enumerate(seed_rows.WORKSPACES):
            Workspace.objects.filter(pk=workspaces[row["key"]].pk).update(created_at=seed_rows.dated(number))
        for number, row in enumerate(seed_rows.DATASETS):
            DatasetUploadLog.objects.filter(instance_id=datasets[row["key"]].pk).update(created_at=seed_rows.dated(number))
        seed_work.fix_work_dates(work["projects"])

    manifest = {
        "seedVersion": 1,
        "anchor": seed_rows.ANCHOR,
        "org": dict((name, org.pk) for name, org in orgs.items()),
        "users": dict((key, user.pk) for key, user in users.items()),
        "workspaces": dict((key, ws.pk) for key, ws in workspaces.items()),
        "datasets": dict((key, instance.pk) for key, instance in datasets.items()),
        "projects": work["projects"],
        "counts": dict(work["counts"], dataItems=data_items),
    }
    return manifest, report


def main():
    check_guards()
    catalogue = load_catalogue(CATALOGUE_PATH)
    validate_datasets(catalogue)
    validate_work(catalogue)
    passwords = read_passwords(sys.stdin, catalogue)
    try:
        manifest, report = seed(catalogue, passwords)
    except Exception as error:  # the transaction inside seed() is rolled back
        from backend_calls import SeedDataMismatch

        if isinstance(error, SeedDataMismatch):  # the tables do not fit the backend: nothing of the work was written
            refuse(7, str(error))
        print("seed failed: %s: %s" % (type(error).__name__, error), file=sys.stderr)
        sys.exit(1)
    for line in report.lines:
        print(line)
    print("SEED OK (%d created, %d already there)" % (report.created, report.existing))
    print("SEED_MANIFEST " + json.dumps(manifest, sort_keys=True))


main()
