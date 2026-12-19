"""The preview seed's work tables (3.0-3b, 3.0-3b2): projects, who pulls and annotates what, the states that must result,
the owner's notifications and who has read what, the scheduled report mails, and the fixed dates. Pure Python, no Django,
so the host can test them (scripts/tests/seed-work-rows.test.py).

The work itself is made by seed_work.py through the backend's own views, as the seeded person who would click the button;
this file only says what to make. Everything is fixed (no randomness). Ordinals are 1-based positions in a project's tasks
ordered by id, which is the order of the dataset rows the project was sampled from.
"""
import datetime
import re

import seed_rows

# project type -> the dataset type its registry entry takes as input (projects/project_registry.yaml at the pin in
# ops/ci/core-ref); seed_work.py compares each with the backend's own ProjectRegistry before it writes anything
TYPE_INPUT = {
    "QuestionAnswerEditing": "QuestionAnswer",
    "TranslationEditing": "TranslationPair",
    "ContextualTranslationEditing": "TranslationPair",
    "SemanticTextualSimilarity_Scale5": "TranslationPair",
    "TextAuditing": "TextAudit",
    "SummarizationEditing": "Summarization",
    "MonolingualTranslation": "SentenceText",
    "OCRSegmentCategorization": "OCRDocument",
    "MonolingualCollection": None,
}

# registry types whose input has a "prediction" field: task creation looks up a hard-coded prediction user outside the
# preview domain (projects/tasks.py), so no seeded project may use one (K-64)
PREDICTION_TYPES = (
    "AudioTranscription",
    "AudioSegmentation",
    "AudioTranscriptionEditing",
    "AcousticNormalisedTranscriptionEditing",
    "VerbatimTranscriptionCharacterTagging",
    "StandardizedTranscriptionEditing",
    "OCRTranscription",
    "OCRTranscriptionEditing",
    "OCRSegmentCategorizationEditing",
    "OCRSegmentCategorisationRelationMappingEditing",
    "SentenceSplitting",
)

DESCRIPTION = "[seed] %s for the preview. Placeholder text, not real data."
UPDATE_DESCRIPTION = "[seed] Updated description."


def description(title):
    return DESCRIPTION % title


def _project(key, title, project_type, workspace, dataset, sampling, stage, annotators, tasks, **more):
    project = {
        "key": key,
        "title": title,
        "project_type": project_type,
        "project_mode": "Annotation",
        "org": "main",
        "workspace": workspace,
        "dataset": dataset,
        "sampling": sampling,
        "stage": stage,
        "src_language": None,
        "tgt_language": None,
        "variable_parameters": {},
        "created_by": "owner",
        "annotators": annotators,
        "reviewers": [],
        "supercheckers": [],
        "publish": True,
        "tasks": tasks,
    }
    project.update(more)
    return project


# In creation order (the index is the project's index in the date functions below).
PROJECTS = [
    _project("qa-published", "Kokborok QA review (seed)", "QuestionAnswerEditing", "kok-text", "kok-qa", "f", 1,
             ["annotator", "reviewer", "frozen"], 60),
    _project("translation-review", "English to Kokborok translation (seed)", "TranslationEditing", "kok-text", "en-kok-pairs",
             ("b", 101, 1), 2, ["annotator"], 101, src_language="English", tgt_language="Kokborok", reviewers=["reviewer"]),
    _project("audit-supercheck", "Text audit with super-check (seed)", "TextAuditing", "kok-text", "mixed-audit", "f", 3,
             ["annotator"], 30, src_language="Kokborok", reviewers=["reviewer"], supercheckers=["superchecker"]),
    _project("summaries-draft", "Kokborok summaries, draft (seed)", "SummarizationEditing", "kok-text", "kok-summaries", "f", 1,
             [], 20, src_language="Kokborok", publish=False),
    _project("bn-mono-translation", "Bengali to Khas Bangla (seed)", "MonolingualTranslation", "bengali-text", "bn-sentences", "f", 1,
             ["annotator"], 30, src_language="Bengali", tgt_language="Khas Bangla",
             variable_parameters={"output_language": "Khas Bangla"}),
    _project("dialect-editing", "Bengali dialect drafts (seed)", "TranslationEditing", "bengali-text", "bn-dialect-pairs", "f", 1,
             ["annotator"], 28, src_language="Bengali"),
    _project("contextual", "Contextual translation (seed)", "ContextualTranslationEditing", "bengali-text", "en-kok-pairs",
             ("b", 11, 11), 1, ["reviewer"], 11, src_language="English", tgt_language="Kokborok"),
    _project("collection", "Kokborok sentence collection (seed)", "MonolingualCollection", "kok-text", None, "f", 1,
             ["annotator"], 0, project_mode="Collection", variable_parameters={"language": "Kokborok"}, created_by="manager"),
    _project("archived", "Archived project (seed)", "QuestionAnswerEditing", "kok-text", "kok-qa-derived", "f", 1,
             ["annotator"], 10),
    _project("no-unassigned", "Fully assigned project (seed)", "TranslationEditing", "kok-text", "en-kok-pairs",
             ("b", 10, 21), 1, ["annotator"], 10, src_language="English", tgt_language="Kokborok"),
    _project("similarity", "English to Kokborok similarity (seed)", "SemanticTextualSimilarity_Scale5", "kok-text", "en-kok-pairs",
             ("b", 1, 301), 1, ["annotator"], 1, src_language="English", tgt_language="Kokborok"),
    _project("ocr", "OCR segment categorisation (seed)", "OCRSegmentCategorization", "bengali-text", "ocr-docs", "f", 1,
             ["annotator"], 5, src_language="Bengali"),
    _project("neighbour", "Neighbour project (seed)", "MonolingualTranslation", "neighbour", "neighbour-sentences", "f", 1,
             ["neighbour_owner"], 5, org="neighbour", variable_parameters={"output_language": "English"},
             created_by="neighbour_owner"),
    # 3.0-3b2: the 14th project, over the edge-cases dataset (right to left text, a 5,000-character text, ...); last, so
    # the ids of the 13 before it stay as they were
    _project("edge-audit", "Edge-case text audit (seed)", "TextAuditing", "kok-text", "edge-cases", "f", 1,
             ["annotator"], 8, src_language="Urdu"),
]
PROJECT_INDEX = dict((p["key"], i) for i, p in enumerate(PROJECTS))


# --- the script: what each person does, in order, after every project exists ------------------------------------------

def _pull(project, actor, n, do="pull"):
    return {"project": project, "actor": actor, "do": do, "n": n}


def _mark(project, actor, do, first, last, status, notes=None):
    step = {"project": project, "actor": actor, "do": do, "ordinals": (first, last), "status": status}
    if notes is not None:
        step["notes"] = notes
    return step


def _annotate(project, actor, first, last, status="labeled", notes=None):
    return _mark(project, actor, "annotate", first, last, status, notes)


def _review(project, actor, first, last, status, notes=None):
    return _mark(project, actor, "review", first, last, status, notes)


def _supercheck(project, actor, first, last, status, notes=None):
    return _mark(project, actor, "supercheck", first, last, status, notes)


def _single(project, actor, do, **fields):
    step = {"project": project, "actor": actor, "do": do}
    step.update(fields)
    return step


SCRIPT = [
    # qa-published: a member who is then frozen (their pulled tasks go back), the real pull and save states, an export
    _pull("qa-published", "frozen", 5),
    _single("qa-published", "owner", "remove_annotator", user="frozen"),
    _pull("qa-published", "annotator", 40),
    _annotate("qa-published", "annotator", 1, 5),
    _single("qa-published", "owner", "export"),
    _annotate("qa-published", "annotator", 6, 20),
    _annotate("qa-published", "annotator", 21, 25, "draft"),
    _annotate("qa-published", "annotator", 26, 28, "skipped"),
    _pull("qa-published", "reviewer", 10),
    _annotate("qa-published", "reviewer", 41, 43),
    # translation-review (stage 2): every review status and the send-back loop
    _pull("translation-review", "annotator", 60),
    _annotate("translation-review", "annotator", 1, 50),
    _annotate("translation-review", "annotator", 51, 55, "draft"),
    _pull("translation-review", "reviewer", 50, "pull_review"),
    _review("translation-review", "reviewer", 1, 15, "accepted"),
    _review("translation-review", "reviewer", 16, 23, "accepted_with_minor_changes"),
    _review("translation-review", "reviewer", 24, 27, "accepted_with_major_changes"),
    _review("translation-review", "reviewer", 28, 32, "to_be_revised", "[seed] please check the spelling"),
    _review("translation-review", "reviewer", 33, 35, "draft"),
    _review("translation-review", "reviewer", 36, 37, "skipped"),
    _review("translation-review", "reviewer", 28, 28, "to_be_revised", "[seed] see the second sentence"),
    _annotate("translation-review", "annotator", 28, 30),
    _review("translation-review", "reviewer", 28, 29, "accepted"),
    _single("translation-review", "owner", "update"),
    # audit-supercheck (stage 3): every super-check status and the rejection loop
    _pull("audit-supercheck", "annotator", 30),
    _annotate("audit-supercheck", "annotator", 1, 30),
    _pull("audit-supercheck", "reviewer", 30, "pull_review"),
    _review("audit-supercheck", "reviewer", 1, 28, "accepted"),
    _pull("audit-supercheck", "superchecker", 28, "pull_supercheck"),
    _supercheck("audit-supercheck", "superchecker", 1, 10, "validated"),
    _supercheck("audit-supercheck", "superchecker", 11, 15, "validated_with_changes"),
    _supercheck("audit-supercheck", "superchecker", 16, 20, "rejected", "[seed] the verdict does not match the text"),
    _supercheck("audit-supercheck", "superchecker", 21, 22, "draft"),
    _supercheck("audit-supercheck", "superchecker", 23, 23, "skipped"),
    _review("audit-supercheck", "reviewer", 16, 18, "accepted"),
    _supercheck("audit-supercheck", "superchecker", 16, 17, "validated"),
    # the smaller projects
    _pull("bn-mono-translation", "annotator", 10),
    _annotate("bn-mono-translation", "annotator", 1, 8),
    _pull("dialect-editing", "annotator", 28),
] + [_annotate("dialect-editing", "annotator", row, row) for row in (1, 5, 9, 13, 17, 21, 25)] + [
    _pull("contextual", "reviewer", 11),
    _annotate("contextual", "reviewer", 1, 1),
    _pull("archived", "annotator", 10),
    _annotate("archived", "annotator", 1, 4),
    _single("archived", "owner", "archive"),
    _pull("no-unassigned", "annotator", 10),
    _pull("similarity", "annotator", 1),
    _annotate("similarity", "annotator", 1, 1),
    _single("similarity", "owner", "add_annotators", users=["photo"]),
    _pull("ocr", "annotator", 2),
    _pull("neighbour", "neighbour_owner", 5),
    _annotate("neighbour", "neighbour_owner", 1, 2),
    # edge-audit: the right to left row and the 5,000-character row are done, the rest is left to pull
    _pull("edge-audit", "annotator", 8),
    _annotate("edge-audit", "annotator", 1, 1),
    _annotate("edge-audit", "annotator", 4, 4),
]

BOOKMARKS = [
    ("annotator", "qa-published"),
    ("owner", "qa-published"),
    ("owner", "translation-review"),
    ("reviewer", "audit-supercheck"),
]

# What must exist after each project's script, counted from the database (task status; annotation status per annotation
# type). seed_work.py compares each created project with this and refuses the run on any difference; verify_seed.py
# compares again later.
EXPECTED = {
    "qa-published": {
        "tasks": 60,
        "task_status": {"exported": 5, "annotated": 18, "incomplete": 37},
        "annotator": {"labeled": 23, "draft": 5, "skipped": 3, "unlabeled": 19},
    },
    "translation-review": {
        "tasks": 101,
        "task_status": {"reviewed": 29, "annotated": 19, "incomplete": 53},
        "annotator": {"labeled": 48, "to_be_revised": 2, "draft": 5, "unlabeled": 5},
        "reviewer": {"accepted": 17, "accepted_with_minor_changes": 8, "accepted_with_major_changes": 4,
                     "to_be_revised": 2, "unreviewed": 14, "draft": 3, "skipped": 2},
    },
    "audit-supercheck": {
        "tasks": 30,
        "task_status": {"super_checked": 17, "reviewed": 9, "annotated": 4},
        "annotator": {"labeled": 30},
        "reviewer": {"accepted": 26, "rejected": 2, "unreviewed": 2},
        "superchecker": {"validated": 12, "validated_with_changes": 5, "rejected": 2, "unvalidated": 6, "draft": 2,
                         "skipped": 1},
    },
    "summaries-draft": {"tasks": 20, "task_status": {"incomplete": 20}},
    "bn-mono-translation": {
        "tasks": 30,
        "task_status": {"annotated": 8, "incomplete": 22},
        "annotator": {"labeled": 8, "unlabeled": 2},
    },
    "dialect-editing": {
        "tasks": 28,
        "task_status": {"annotated": 7, "incomplete": 21},
        "annotator": {"labeled": 7, "unlabeled": 21},
    },
    "contextual": {
        "tasks": 11,
        "task_status": {"annotated": 1, "incomplete": 10},
        "annotator": {"labeled": 1, "unlabeled": 10},
    },
    "collection": {"tasks": 0},
    "archived": {
        "tasks": 10,
        "task_status": {"annotated": 4, "incomplete": 6},
        "annotator": {"labeled": 4, "unlabeled": 6},
    },
    "no-unassigned": {"tasks": 10, "task_status": {"incomplete": 10}, "annotator": {"unlabeled": 10}},
    "similarity": {"tasks": 1, "task_status": {"annotated": 1}, "annotator": {"labeled": 1}},
    "ocr": {"tasks": 5, "task_status": {"incomplete": 5}, "annotator": {"unlabeled": 2}},
    "neighbour": {
        "tasks": 5,
        "task_status": {"annotated": 2, "incomplete": 3},
        "annotator": {"labeled": 2, "unlabeled": 3},
    },
    "edge-audit": {
        "tasks": 8,
        "task_status": {"annotated": 2, "incomplete": 6},
        "annotator": {"labeled": 2, "unlabeled": 6},
    },
}
# The notifications the views produce for the projects above on a fresh database (the owner's own are OWNER_NOTIFICATIONS):
# a row per notification (type counted once, a receiver counted per notification it received). Notifications whose
# project no longer exists (a project deleted and made again) are not counted: verify_seed.py ignores them.
EXPECTED_NOTIFICATIONS = {
    "total": 33,
    "types": {"add_member": 17, "publish_project": 13, "remove_member": 1, "project_update": 1, "task_update": 1},
    "receivers": {"annotator": 28, "manager": 23, "reviewer": 12, "frozen": 3, "neighbour_owner": 2, "superchecker": 2, "photo": 1},
}
TOTAL_TASKS = 319
TOTAL_ANNOTATIONS = 333


# --- notifications (3.0-3b2) --------------------------------------------------------------------------------------------
# The owner is a member of no project, so the views notified it of nothing: its 50 notifications are made with
# notifications.tasks.create_notification_handler, the function every view calls, with the views' own title templates and
# links. The types are the backend's NOTIF_TYPES; task_reject is made here only: no view produces it (K-65).
NOTIF_TYPES = ("publish_project", "add_member", "remove_member", "project_update", "task_update", "task_reject")
TASK_LINK_TYPES = ("task_update", "task_reject")  # these link to a task of the project (as the view's task_update does)
_TITLES = {
    "publish_project": "%(id)s:%(title)s Project has been published",
    "add_member": "%(title)s:%(id)s New annotators have been added to the project",
    "remove_member": "%(title)s:%(id)s Some annotators have been removed from this project",
    "project_update": "%(title)s:%(id)s Project has been updated",
    "task_update": "%(title)s : %(id)s Some tasks annotated by you in this project have been sent back for revision",
    "task_reject": "%(title)s : %(id)s Some tasks reviewed by you in this project have been rejected by superchecker",
}


def notification_title(kind, project_title, project_id):
    """The title the backend's views give a notification of this type (KeyError for a type that has none)."""
    return _TITLES[kind] % {"title": project_title, "id": project_id}


def _owner_notifications():
    """Every type for every published project of the main organisation, project by project in PROJECTS order, until 50
    (a draft project has no publish notification: it is left out)."""
    keys = [p["key"] for p in PROJECTS if p["org"] == "main" and p["publish"]]
    return [{"type": kind, "project": key} for key in keys for kind in NOTIF_TYPES][:50]


OWNER_NOTIFICATIONS = _owner_notifications()

# How many of an account's notifications stay unread: the newest N of those that belong to a project that exists; the
# older ones are marked seen through the backend's own mark_seen view, as that account. An account that is not listed
# keeps everything unread (frozen, neighbour_owner); admin and nolang have none.
UNREAD = {"owner": 10, "annotator": 3, "reviewer": 2, "manager": 1, "superchecker": 0, "photo": 1}


# --- scheduled report mails (3.0-3b2) -------------------------------------------------------------------------------
# user, report level (1 organisation, 2 workspace), the organisation or workspace key, project type, schedule, day (the
# crontab's day of the week for Weekly, of the month for Monthly), enabled. Made through AnalyticsViewSet.schedule_mail as
# that user; a disabled one gets one update_scheduled_mail. The preview runs no Celery beat: they stay pending.
SCHEDULES = [
    {"user": "owner", "level": 1, "scope": "main", "project_type": "TranslationEditing", "schedule": "Weekly", "day": "1", "enabled": True},
    {"user": "owner", "level": 1, "scope": "main", "project_type": "QuestionAnswerEditing", "schedule": "Monthly", "day": "1", "enabled": False},
    {"user": "manager", "level": 2, "scope": "kok-text", "project_type": "TextAuditing", "schedule": "Daily", "day": None, "enabled": True},
]
ENABLE_MAIL = ["owner", "manager"]  # enable_email as owner for these two
SCHEDULE_CHANGED = seed_rows.ANCHOR_DATETIME  # PeriodicTask.date_changed


def schedule_name(user, schedule):
    """The name of the periodic task: the view's own name holds the address and the time of the call."""
    return "Payment Report %s %s (seed)" % (user, schedule)


def schedule_date(k):
    """CustomPeriodicTask.created_at of the k-th schedule."""
    return seed_rows.dated(k)


# --- fixed values and dates (P-58) ------------------------------------------------------------------------------------

def ordinals(spec):
    """The ordinals of an (first, last) pair, both inclusive."""
    first, last = spec
    return list(range(first, last + 1))


def lead_time(i):
    """The lead time (seconds) written with the i-th save: 30 to 629, fixed."""
    return 30.0 + (i * 37) % 600


def project_dates(i):
    """(created_at, published_at) of project i: 130 days before the anchor plus i hours; published a day later."""
    created = seed_rows.ANCHOR_DATETIME - datetime.timedelta(days=130) + datetime.timedelta(hours=i)
    return created, created + datetime.timedelta(days=1)


_KIND_DAYS = {1: 2, 2: 1, 3: 0}  # annotator annotation, reviewer annotation, super-check annotation


def annotation_date(ordinal, project_index, kind):
    """The date of the annotation of kind 1 (annotator), 2 (reviewer) or 3 (super-check) on task `ordinal` of project
    `project_index`: seed_rows.dated(ordinal) minus 2, 1 or 0 days minus the project index in hours. Later kinds are
    later; none is after the anchor."""
    return seed_rows.dated(ordinal) - datetime.timedelta(days=_KIND_DAYS[kind], hours=project_index)


def notification_date(rank):
    """Rank 0 is the newest notification (the highest id): the anchor; six hours older per rank."""
    return seed_rows.ANCHOR_DATETIME - datetime.timedelta(hours=6 * rank)


def bookmark_date(k):
    """The k-th bookmark (index in BOOKMARKS): k days before the anchor."""
    return seed_rows.ANCHOR_DATETIME - datetime.timedelta(days=k)


# --- answers --------------------------------------------------------------------------------------------------------

_TAG = re.compile(r"<(TextArea|Choices)\s+name=\"([^\"]*)\"\s+toName=\"([^\"]*)\"[^>]*>")
_FIRST_CHOICE = re.compile(r"<Choice\s[^>]*?value=\"([^\"]*)\"")


def result_from_label_config(config, variant):
    """The annotation result the label editor would send for a label config: for every TextArea a text item, for every
    Choices its first choice. The payload is JSX-like, not strict XML, so this is regex based. `variant` makes the texts
    differ from task to task."""
    items = []
    for number, found in enumerate(_TAG.finditer(config)):
        tag, name, to_name = found.group(1), found.group(2), found.group(3)
        item = {"id": "seed-%d" % number, "from_name": name, "to_name": to_name}
        if tag == "TextArea":
            item["type"] = "textarea"
            item["value"] = {"text": ["[seed] answer %s" % variant]}
        else:
            end = config.find("</Choices>", found.end())
            choice = _FIRST_CHOICE.search(config, found.end(), end if end >= 0 else len(config))
            item["type"] = "choices"
            item["value"] = {"choices": [choice.group(1) if choice else ""]}
        items.append(item)
    return items
