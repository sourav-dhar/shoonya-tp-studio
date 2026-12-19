"""Create the throwaway bootstrap login of the preview database.

Run inside the preview web container, by scripts/preview.sh:
    python manage.py shell -c "import runpy; runpy.run_path('/ops/bootstrap.py', run_name='__main__')"
with PREVIEW_BOOTSTRAP_PASSWORD in the environment (never on a command line).

Guards run before any write; each prints its reason to stderr and exits with its code:
  3  SHOONYA_PREVIEW is not 1 (not a preview container)
  4  ENV is not dev or ci
  5  production settings, or a database that is not the preview's (host db, user preview, name main)
  6  a user outside @preview.shoonya.invalid exists (not a preview database)
  1  anything else (for example an empty password)
Success prints "BOOTSTRAP OK <user id>" and exits 0.
"""
import os
import sys

DOMAIN = "@preview.shoonya.invalid"
EMAIL = "bootstrap" + DOMAIN


def refuse(code, message):
    print("refusing: " + message, file=sys.stderr)
    sys.exit(code)


def main():
    if os.environ.get("SHOONYA_PREVIEW") != "1":
        refuse(3, "not a preview container (SHOONYA_PREVIEW is not 1)")
    if os.environ.get("ENV") not in ("dev", "ci"):
        refuse(4, "ENV is not dev or ci")

    from django.conf import settings
    from django.db import transaction
    from users.models import User

    database = settings.DATABASES["default"]
    # The live compose file also calls its database host "db" and the name "main" is not distinctive: the database user
    # (another one there) is what tells the preview apart; all three are checked.
    if settings.PROD_SECURITY or (database["HOST"], database["USER"], database["NAME"]) != ("db", "preview", "main"):
        refuse(5, "production settings or a database that is not the preview's")
    outsiders = User.objects.exclude(email__iendswith=DOMAIN).count()
    if outsiders > 0:
        refuse(6, "%d user(s) outside %s exist" % (outsiders, DOMAIN))
    password = os.environ.get("PREVIEW_BOOTSTRAP_PASSWORD", "")
    if not password:
        print("PREVIEW_BOOTSTRAP_PASSWORD is empty", file=sys.stderr)
        sys.exit(1)

    with transaction.atomic():
        user, _ = User.objects.get_or_create(
            email=EMAIL,
            defaults={"username": "bootstrap", "invited_by": None},
        )
        user.role = User.ORGANIZATION_OWNER
        user.is_superuser = True
        user.is_staff = True
        user.is_active = True
        user.is_approved = True
        user.has_accepted_invite = True
        user.first_name = "Preview"
        user.last_name = "Bootstrap (throwaway)"
        user.organization = None
        user.set_password(password)
        user.save()
    print("BOOTSTRAP OK %s" % user.id)


main()
