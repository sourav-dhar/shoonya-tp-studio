"""The preview seed's data tables: pure Python, no Django, so the host can test them (scripts/tests/seed-rows.test.py).

Everything is fixed: names, memberships and dates. Item i of a table is dated (i * 7) % 120 days before the anchor.
"""
import datetime

ANCHOR = "2026-12-12T09:00:00Z"
ANCHOR_DATETIME = datetime.datetime(2026, 12, 12, 9, 0, 0, tzinfo=datetime.timezone.utc)

MAIN_ORG = "Shoonya TP preview (seed)"
NEIGHBOUR_ORG = "Neighbour organisation (seed)"
EMAIL_DOMAIN_NAME = "preview.shoonya.invalid"

# The languages the seed may use (the platform's own: utils.constants.LANG_CHOICES in the backend; verify_seed.py
# checks them against it).
PLATFORM_LANGUAGES_USED = (
    "English",
    "Bengali",
    "Kokborok",
    "Chakma",
    "Khas Bangla",
    "Sylheti",
    "Noakhali",
    "Chittagonian",
    "Cumilla",
    "Mymensingh",
    "Dhakaiya",
)

# In creation order. `created_by` is also a member (the create view adds the creator); `owner` is a member of every
# main workspace.
WORKSPACES = [
    {
        "key": "kok-text",
        "workspace_name": "Kokborok text (seed)",
        "org": "main",
        "created_by": "owner",
        "members": ["owner", "manager", "annotator", "reviewer", "superchecker", "frozen", "photo"],
        "managers": ["manager"],
        "frozen": ["frozen"],
        "is_archived": False,
        "public_analytics": True,
    },
    {
        "key": "bengali-text",
        "workspace_name": "Bengali text (seed)",
        "org": "main",
        "created_by": "owner",
        "members": ["owner", "annotator", "reviewer"],
        "managers": [],
        "frozen": [],
        "is_archived": False,
        "public_analytics": False,
    },
    {
        "key": "archived",
        "workspace_name": "Archived workspace (seed)",
        "org": "main",
        "created_by": "owner",
        "members": ["owner"],
        "managers": [],
        "frozen": [],
        "is_archived": True,
        "public_analytics": False,
    },
    {
        "key": "empty",
        "workspace_name": "Empty workspace (seed)",
        "org": "main",
        "created_by": "owner",
        "members": ["owner"],
        "managers": [],
        "frozen": [],
        "is_archived": False,
        "public_analytics": False,
    },
    {
        "key": "neighbour",
        "workspace_name": "Neighbour workspace (seed)",
        "org": "neighbour",
        "created_by": "neighbour_owner",
        "members": ["neighbour_owner"],
        "managers": [],
        "frozen": [],
        "is_archived": False,
        "public_analytics": True,
    },
]


def day_offset(i):
    """Days before the anchor of item i: always 0 to 119."""
    return (i * 7) % 120


def dated(i):
    """The fixed date of item i (UTC), never later than the anchor."""
    return ANCHOR_DATETIME - datetime.timedelta(days=day_offset(i))
