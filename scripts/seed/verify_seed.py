"""Read-only check of what seed_preview.py created (3.0-3a: accounts, organisations, invite, join request, workspaces).

Run inside the preview web container, with no stdin:
    python manage.py shell -c "import runpy; runpy.run_path('/seed/verify_seed.py', run_name='__main__')"
Prints one line per check ("ok   <name>" or "FAIL <name>: <why>") and a last line "verify: OK (<n> checks)" (exit 0)
or "verify: FAILED (<k> of <n> checks)" (exit 1). It writes nothing and prints no password or hash.
"""
import datetime
import json
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)

RESULTS = []


def check(name, ok, why=""):
    RESULTS.append((name, bool(ok), why))


def main():
    import seed_rows
    from organizations.models import Invite, Organization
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

    for row in seed_rows.WORKSPACES:
        org = orgs[row["org"]]
        workspace = Workspace.objects.filter(organization=org, workspace_name=row["workspace_name"]).first() if org else None
        check("workspace %s exists" % row["key"], workspace is not None)
        if workspace is None:
            continue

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

    failed = [r for r in RESULTS if not r[1]]
    for name, ok, why in RESULTS:
        print(("ok   " + name) if ok else ("FAIL %s: %s" % (name, why)))
    if failed:
        print("verify: FAILED (%d of %d checks)" % (len(failed), len(RESULTS)))
        sys.exit(1)
    print("verify: OK (%d checks)" % len(RESULTS))


main()
