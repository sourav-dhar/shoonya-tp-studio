"""Seed the throwaway preview database (organisations, users, workspaces).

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
  7  the seed's own data is inconsistent or names an address outside the domain
  2  stdin is not the accounts state file, or lacks the password of a seeded login account
  1  any other error (the transaction is rolled back; the last line of the traceback is printed)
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
    from django.db import transaction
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

    with transaction.atomic():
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

    manifest = {
        "seedVersion": 1,
        "anchor": seed_rows.ANCHOR,
        "org": dict((name, org.pk) for name, org in orgs.items()),
        "users": dict((key, user.pk) for key, user in users.items()),
        "workspaces": dict((key, ws.pk) for key, ws in workspaces.items()),
    }
    return manifest, report


def main():
    check_guards()
    catalogue = load_catalogue(CATALOGUE_PATH)
    passwords = read_passwords(sys.stdin, catalogue)
    try:
        manifest, report = seed(catalogue, passwords)
    except Exception as error:  # the transaction inside seed() is rolled back
        print("seed failed: %s: %s" % (type(error).__name__, error), file=sys.stderr)
        sys.exit(1)
    for line in report.lines:
        print(line)
    print("SEED OK (%d created, %d already there)" % (report.created, report.existing))
    print("SEED_MANIFEST " + json.dumps(manifest, sort_keys=True))


main()
