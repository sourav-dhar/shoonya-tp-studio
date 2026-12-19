"""Seed the throwaway preview database (organisations, users, workspaces).

Run inside the preview web container, by scripts/seed/run-seed.sh, with the accounts state file on stdin:
    python manage.py shell -c "import runpy; runpy.run_path('/seed/seed_preview.py', run_name='__main__')" < accounts.local.json
Passwords come only from stdin (never an argument or the environment) and are never printed.

Guards run in this order before any write; each prints "refusing: <reason>" to stderr and exits with its code:
  3  SHOONYA_PREVIEW is not 1 (not a preview container)
  4  ENV is not dev or ci (DEBUG alone never passes)
  5  production settings, or a database that is not the preview's (host db, user preview, name main: the live compose
     file also calls its database host "db")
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


def seed(catalogue, passwords):
    """Creates what is missing; returns the manifest. Filled in with the data step."""
    return {"seedVersion": 1, "anchor": ANCHOR}


def main():
    check_guards()
    catalogue = load_catalogue(CATALOGUE_PATH)
    passwords = read_passwords(sys.stdin, catalogue)
    try:
        manifest = seed(catalogue, passwords)
    except Exception as error:  # the transaction inside seed() is rolled back
        print("seed failed: %s: %s" % (type(error).__name__, error), file=sys.stderr)
        sys.exit(1)
    print("SEED_MANIFEST " + json.dumps(manifest, sort_keys=True))


main()
