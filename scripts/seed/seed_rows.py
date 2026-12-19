"""The preview seed's data tables: pure Python, no Django, so the host can test them (scripts/tests/seed-rows.test.py).

Everything is fixed: names, memberships, dates and the dataset rows (index-based, no randomness). Item i of a table is
dated (i * 7) % 120 days before the anchor. The dataset rows are SYNTHETIC: invented short sentences in English and
Bengali, and syllable placeholders (not real words, no claim to be the language) for Kokborok, the Bengali dialects,
Chakma, Hindi and Urdu; every text starts "[seed NNNN]" and every row carries {"seed": true} in metadata_json. Control
characters (joiners, bidirectional marks) are written as \\u escapes here, never as the character itself.
"""
import csv
import datetime
import hashlib
import io
import json
import re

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
    "Hindi",
    "Khas Bangla",
    "Sylheti",
    "Noakhali",
    "Chittagonian",
    "Cumilla",
    "Mymensingh",
    "Dhakaiya",
    "Urdu",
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


# --- datasets (3.0-3a2) ---------------------------------------------------------------------------------------------

MEDIA_BASE = "https://media.preview.shoonya.invalid"
DATASET_DESCRIPTION = "Synthetic placeholder rows for the preview (seed). Not real data."

# In creation order (a parent comes before its children). `users` are account keys of `org`; the first uploads the file.
# The Bengali dialect languages of the platform (users migration 0037), in the order of its language list:
DIALECTS = ("Khas Bangla", "Sylheti", "Noakhali", "Chittagonian", "Cumilla", "Mymensingh", "Dhakaiya")

DATASETS = [
    {"key": "kok-sentences", "instance_name": "Kokborok sentences (seed)", "dataset_type": "SentenceText", "org": "main",
     "users": ["owner", "manager"], "public_to_managers": False, "parent": None, "rows": 40},
    {"key": "bn-sentences", "instance_name": "Bengali sentences (seed)", "dataset_type": "SentenceText", "org": "main",
     "users": ["owner"], "public_to_managers": True, "parent": None, "rows": 30},
    {"key": "en-kok-pairs", "instance_name": "English to Kokborok pairs (seed)", "dataset_type": "TranslationPair", "org": "main",
     "users": ["owner"], "public_to_managers": False, "parent": None, "rows": 1200},
    {"key": "bn-dialect-pairs", "instance_name": "Bengali to dialect pairs (seed)", "dataset_type": "TranslationPair", "org": "main",
     "users": ["owner"], "public_to_managers": False, "parent": None, "rows": 28},
    {"key": "kok-qa", "instance_name": "Kokborok QA (seed)", "dataset_type": "QuestionAnswer", "org": "main",
     "users": ["owner", "manager"], "public_to_managers": False, "parent": None, "rows": 60},
    {"key": "kok-qa-derived", "instance_name": "Kokborok QA, derived (seed)", "dataset_type": "QuestionAnswer", "org": "main",
     "users": ["owner"], "public_to_managers": False, "parent": "kok-qa", "rows": 10},
    {"key": "kok-summaries", "instance_name": "Kokborok summaries (seed)", "dataset_type": "Summarization", "org": "main",
     "users": ["owner"], "public_to_managers": False, "parent": None, "rows": 20},
    {"key": "mixed-audit", "instance_name": "Mixed-script audit (seed)", "dataset_type": "TextAudit", "org": "main",
     "users": ["owner"], "public_to_managers": False, "parent": None, "rows": 30},
    # no upload: the upload task refuses an empty file
    {"key": "empty-sentences", "instance_name": "Empty sentences (seed)", "dataset_type": "SentenceText", "org": "main",
     "users": ["owner"], "public_to_managers": False, "parent": None, "rows": 0},
    {"key": "speech", "instance_name": "Speech placeholders (seed)", "dataset_type": "SpeechConversation", "org": "main",
     "users": ["owner"], "public_to_managers": False, "parent": None, "rows": 5},
    {"key": "ocr-docs", "instance_name": "OCR placeholders (seed)", "dataset_type": "OCRDocument", "org": "main",
     "users": ["owner"], "public_to_managers": False, "parent": None, "rows": 5},
    {"key": "neighbour-sentences", "instance_name": "Neighbour sentences (seed)", "dataset_type": "SentenceText", "org": "neighbour",
     "users": ["neighbour_owner"], "public_to_managers": False, "parent": None, "rows": 5},
    # 3.0-3b2: texts that stress the screens (right to left, a 5,000-character text, a 300-character word, tag-like text)
    {"key": "edge-cases", "instance_name": "Edge-case texts (seed)", "dataset_type": "TextAudit", "org": "main",
     "users": ["owner"], "public_to_managers": False, "parent": None, "rows": 8},
]

# Sentences written for the seed: plain, invented, in the same order in both languages.
ENGLISH_SENTENCES = (
    "The sky is clear today.",
    "I walk every morning.",
    "New vegetables have come to the market.",
    "There is a school beside the river.",
    "She likes to drink tea.",
    "There is a pond in our village.",
    "The road is wet after the rain.",
    "Children are playing in the field.",
)
BENGALI_SENTENCES = (
    "আজ আকাশ পরিষ্কার।",
    "আমি প্রতিদিন সকালে হাঁটি।",
    "বাজারে নতুন সবজি এসেছে।",
    "নদীর পাশে একটি স্কুল আছে।",
    "সে চা খেতে ভালোবাসে।",
    "আমাদের গ্রামে একটি পুকুর আছে।",
    "বৃষ্টির পরে রাস্তা ভেজা।",
    "শিশুরা মাঠে খেলছে।",
)
# Syllable placeholders: they look like text of the script, they are not words of any language.
LATIN_SYLLABLES = ("ba", "ra", "tu", "ko", "mi", "ha", "sa", "ni", "pu", "la", "ma", "ti", "do", "wa")
BENGALI_SYLLABLES = ("কা", "রি", "মো", "তু", "নি", "হা", "সে", "বু", "লা", "পি", "দো", "গু")
DEVANAGARI_SYLLABLES = ("का", "री", "मो", "तु", "नि", "हा", "से", "बु", "ला", "पि")
CHAKMA_SYLLABLES = tuple(chr(code) for code in range(0x11103, 0x11127))  # the Chakma letters U+11103-U+11126
# Arabic-script letters (U+0600-U+06FF) in pairs: they read right to left and are not words of any language
URDU_SYLLABLES = ("\u0628\u0627", "\u0631\u0627", "\u062a\u0648", "\u06a9\u0648", "\u0645\u06cc", "\u06c1\u0627", "\u0633\u0627",
                  "\u0646\u06cc", "\u067e\u0648", "\u0644\u0627", "\u0645\u0627", "\u062a\u06cc")
ZWJ, ZWNJ, RLM, RLO = "\u200d", "\u200c", "\u200f", "\u202e"


def marker(n):
    return "[seed %04d]" % n


def tagged(n, text):
    return marker(n) + " " + text


def phrase(syllables, i, words=4):
    """`words` placeholder words built from `syllables`; fixed for a given (syllables, i, words)."""
    return " ".join(
        "".join(syllables[(i * 5 + w * 7 + k * 3) % len(syllables)] for k in range(2 + (i + w) % 3)) for w in range(words)
    )


def long_token(length):
    """One word of `length` Latin placeholder characters without a space."""
    return "".join(LATIN_SYLLABLES[(k * 3) % len(LATIN_SYLLABLES)] for k in range(length))[:length]


def long_text(i, phrases):
    return " ".join(phrase(LATIN_SYLLABLES, i + k, 4) + "." for k in range(phrases))


def _metadata(key):
    return json.dumps({"dataset": key, "seed": True}, sort_keys=True)


def _kok_sentences():
    out = []
    for n in range(1, 41):
        if n <= 20:
            text = phrase(BENGALI_SYLLABLES, n, 4)
        elif n == 37:
            text = 'A & B < C > D "quoted" ' + phrase(LATIN_SYLLABLES, n, 2)  # characters a page must escape
        elif n == 38:
            text = long_token(120)  # a single token the width of a cell cannot hold
        elif n == 39:
            text = long_text(n, 60)  # a long text
        else:
            text = phrase(LATIN_SYLLABLES, n, 4)
        out.append({
            "language": "Kokborok",
            "text": tagged(n, text),
            "context": tagged(n, "context " + phrase(LATIN_SYLLABLES, n + 1, 3)) if n % 5 == 0 else "",
            "domain": ("General", "Education", "Culture", "None")[n % 4],
            "metadata_json": _metadata("kok-sentences"),
        })
    return out


def _bn_sentences():
    return [{
        "language": "Bengali",
        "text": tagged(n, BENGALI_SENTENCES[(n - 1) % 8]),
        "context": "",
        "domain": "General",
        "metadata_json": _metadata("bn-sentences"),
    } for n in range(1, 31)]


def _en_kok_pairs():
    out = []
    for n in range(1, 1201):
        text = ENGLISH_SENTENCES[(n - 1) % 8]
        translation = phrase(LATIN_SYLLABLES, n, 4)
        if n == 1000:
            text = 'He said "go" & she said <wait> > stop.'
        elif n == 1199:
            translation = long_token(150)
        out.append({
            "input_language": "English",
            "output_language": "Kokborok",
            "input_text": tagged(n, text),
            "output_text": tagged(n, translation),
            "machine_translation": "",
            "context": tagged(n, "context " + phrase(LATIN_SYLLABLES, n + 3, 3)) if n % 100 == 0 else "",
            "metadata_json": _metadata("en-kok-pairs"),
        })
    return out


def _bn_dialect_pairs():
    return [{
        "input_language": "Bengali",
        "output_language": DIALECTS[(n - 1) // 4],
        "input_text": tagged(n, BENGALI_SENTENCES[(n - 1) % 4]),
        "output_text": tagged(n, phrase(BENGALI_SYLLABLES, n, 3)),
        "machine_translation": "",
        "context": "",
        "metadata_json": _metadata("bn-dialect-pairs"),
    } for n in range(1, 29)]


def _kok_qa():
    out = []
    for n in range(1, 61):
        question = phrase(LATIN_SYLLABLES, n, 4) + "?"
        answer = tagged(n, phrase(LATIN_SYLLABLES, n + 2, 3))
        if n == 59:
            question = 'Is A & B < C > D "quoted"?'
        if n == 60:
            answer = ""  # an unanswered question
        out.append({
            "language": "Kokborok",
            "question": tagged(n, question),
            "answer": answer,
            "context": tagged(n, "passage " + long_text(n, 3)) if n <= 20 else "",
            "metadata_json": _metadata("kok-qa"),
        })
    return out


def _kok_qa_derived():
    return [{
        "language": "Kokborok",
        "question": tagged(n, "derived " + phrase(LATIN_SYLLABLES, n + 40, 4) + "?"),
        "answer": tagged(n, phrase(LATIN_SYLLABLES, n + 42, 3)),
        "context": "",
        "metadata_json": _metadata("kok-qa-derived"),
    } for n in range(1, 11)]


def _kok_summaries():
    out = []
    for n in range(1, 21):
        out.append({
            "language": "Kokborok",
            "text": tagged(n, long_text(n, 40 if n == 19 else 6)),
            "summary": "" if n == 20 else tagged(n, phrase(LATIN_SYLLABLES, n, 4) + "."),
            "metadata_json": _metadata("kok-summaries"),
        })
    return out


def _mixed_audit():
    out = []
    for n in range(1, 31):
        language = "Kokborok"
        number = 29 if n == 30 else n  # rows 29 and 30 are the same row on purpose (a duplicate pair)
        if n <= 5:
            language, text = "Chakma", phrase(CHAKMA_SYLLABLES, n, 4)
        elif n <= 10:
            text = phrase(LATIN_SYLLABLES, n, 3) + " 2026 12"
        elif n == 11:
            text = phrase(LATIN_SYLLABLES, n, 2) + " \ufffd " + phrase(LATIN_SYLLABLES, n + 1, 2)  # a junk glyph
        elif n == 12:
            # a row of exactly 2,000 characters (marker and space included), ending in a letter
            base = long_text(n, 150)[: 1999 - len(tagged(n, ""))].rstrip(" .")
            text = base + "a" * (2000 - len(tagged(n, base)))
        elif n <= 24:
            text = phrase(LATIN_SYLLABLES, n, 4)
        elif n <= 28:
            language, text = "Hindi", phrase(DEVANAGARI_SYLLABLES, n, 4)
        else:
            text = phrase(LATIN_SYLLABLES, 29, 4)
        out.append({"language": language, "text": tagged(number, text), "metadata_json": _metadata("mixed-audit")})
    return out


def _speech():
    return [{
        "language": "Kokborok",
        "domain": "",
        "scenario": tagged(n, "placeholder scenario"),
        "speaker_count": 1,
        "speakers_json": json.dumps([{"speaker_id": 1, "name": "Speaker one (seed)"}]),
        "audio_url": "%s/audio/seed-%02d.wav" % (MEDIA_BASE, n),
        "audio_duration": 12.5,
        "metadata_json": _metadata("speech"),
    } for n in range(1, 6)]


def _ocr_docs():
    return [{
        "file_type": "PNG",
        "image_url": "%s/ocr/seed-%02d.png" % (MEDIA_BASE, n),
        "page_number": 1,
        "language": "Bengali",
        "ocr_type": "PR",
        "ocr_domain": "OT",
        "metadata_json": _metadata("ocr-docs"),
    } for n in range(1, 6)]


def _neighbour_sentences():
    return [{
        "language": "English",
        "text": tagged(n, "neighbour " + phrase(LATIN_SYLLABLES, n, 3)),
        "context": "",
        "domain": "General",
        "metadata_json": _metadata("neighbour-sentences"),
    } for n in range(1, 6)]


def _edge_cases():
    """Eight rows for the screens that must not break (3.0-3b2): right to left text and bidirectional text, one word of
    300 characters, a text of exactly 5,000 characters, joiners, tag-like text shown as text, spaces, a tab and line
    breaks, and bidirectional marks inside Latin text. Each starts with the marker; control characters are escapes."""
    texts = [
        # 1 right to left: placeholder syllables of Arabic-script letters
        ("Urdu", phrase(URDU_SYLLABLES, 1, 6)),
        # 2 the same with a Latin word and digits in the middle (bidirectional text)
        ("Urdu", phrase(URDU_SYLLABLES, 2, 3) + " tuko 2026 12 " + phrase(URDU_SYLLABLES, 3, 3)),
        # 3 one word of 300 characters without a space
        ("Kokborok", long_token(300)),
    ]
    # 4 exactly 5,000 characters, the marker included, ending in a letter
    base = long_text(4, 400)[: 4999 - len(tagged(4, ""))].rstrip(" .")
    texts.append(("Kokborok", base + "a" * (5000 - len(tagged(4, base)))))
    # 5 emoji joined with zero-width joiners, and Bengali with zero-width non-joiners
    family = ZWJ.join(["\U0001f469", "\U0001f469", "\U0001f467", "\U0001f466"])
    worker = "\U0001f469\U0001f3fd" + ZWJ + "\U0001f4bb"
    texts.append(("Bengali", family + " " + worker + " " + ZWNJ.join(BENGALI_SYLLABLES[:4]) + " " + ZWNJ.join(BENGALI_SYLLABLES[4:8])))
    texts += [
        # 6 tag-like text with no attribute, URL or event handler: the screens must show it as text (K-73)
        ("English", "<b>not bold</b> <script>not run</script>"),
        # 7 leading and trailing spaces, a tab and two line breaks
        ("English", "   padded\twith a tab\n\nand two line breaks   "),
        # 8 a right-to-left mark and a right-to-left override inside Latin text
        ("English", "left " + RLM + "mark " + RLO + "override then more latin text"),
    ]
    return [{"language": language, "text": tagged(n, text), "metadata_json": _metadata("edge-cases")} for n, (language, text) in enumerate(texts, 1)]


_BUILDERS = {
    "kok-sentences": _kok_sentences,
    "bn-sentences": _bn_sentences,
    "en-kok-pairs": _en_kok_pairs,
    "bn-dialect-pairs": _bn_dialect_pairs,
    "kok-qa": _kok_qa,
    "kok-qa-derived": _kok_qa_derived,
    "kok-summaries": _kok_summaries,
    "mixed-audit": _mixed_audit,
    "empty-sentences": lambda: [],
    "speech": _speech,
    "ocr-docs": _ocr_docs,
    "neighbour-sentences": _neighbour_sentences,
    "edge-cases": _edge_cases,
}


def rows_for(key):
    """The rows of dataset `key` as a list of dicts with the same keys, in file order (CSV-ready; KeyError if unknown)."""
    return _BUILDERS[key]()


def csv_text(key):
    """The CSV file the seed uploads for `key`: header from the row keys, "\n" line ends; "" for a dataset without rows."""
    data = rows_for(key)
    if not data:
        return ""
    out = io.StringIO(newline="")
    writer = csv.DictWriter(out, fieldnames=list(data[0]), lineterminator="\n")
    writer.writeheader()
    writer.writerows(data)
    return out.getvalue()


def sha256_hex(text):
    """SHA-256 of the UTF-8 bytes of `text` (what the upload route computes for the uploaded file)."""
    return hashlib.sha256(text.encode("utf-8")).hexdigest()


# --- the exit-7 tripwire -------------------------------------------------------------------------------------------

_URL = re.compile(r"([A-Za-z][A-Za-z0-9+.-]*)://([^/\s?#\"'<>]*)")
_SCHEMES = re.compile(
    r"(?<![A-Za-z0-9+.-])(javascript|vbscript|data|file|ftp|ftps|sftp|tel|sms|mailto|callto|about|blob|ws|wss|http|https):", re.I
)
_PHONE = re.compile(r"(?<![\w])\+?\d(?:[\s().-]{0,3}\d){6,}")
_HOST = re.compile(r"[a-z0-9-]+(?:\.[a-z0-9-]+)*", re.A)
_ADDRESS = re.compile(r"[A-Za-z0-9._%+-]+@([A-Za-z0-9.-]+)", re.A)


def _on_domain(host):
    host = host.lower()
    return bool(_HOST.fullmatch(host)) and (host == EMAIL_DOMAIN_NAME or host.endswith("." + EMAIL_DOMAIN_NAME))


def foreign_reference(text):
    """Why `text` refers to anything off the preview domain: [] when it does not.

    Allowed: http(s) URLs and e-mail addresses whose ASCII host is `preview.shoonya.invalid` or below it. Refused: any
    other scheme in any case (javascript:, ftp:, tel:, mailto:, data:, file: ...), `//host`, `www.`, userinfo, a port,
    an IPv6 literal, localhost and every other host, a non-ASCII host, `x@@y` and a bare `@name`, and a phone-like run
    of seven or more digits. Pure Python, used by the seed's exit-7 check and by the tests on the generated rows."""
    problems = []
    for found in _URL.finditer(text):
        scheme, authority = found.group(1).lower(), found.group(2)
        if scheme not in ("http", "https"):
            problems.append("%s:// names a scheme the seed never uses" % found.group(1))
        elif "@" in authority or ":" in authority:
            problems.append("%s://%s has userinfo, a port or an IPv6 literal" % (found.group(1), authority[:60]))
        elif not _on_domain(authority):
            problems.append("%s://%s names the host %s, which is not on %s" % (found.group(1), authority[:60], authority[:60], EMAIL_DOMAIN_NAME))
    rest = _URL.sub(" ", text)
    for found in _SCHEMES.finditer(rest):
        problems.append("%s: is a scheme the seed never uses" % found.group(1))
    if "//" in rest:
        problems.append("a protocol-relative '//' reference")
    if re.search(r"(?<![A-Za-z0-9])www\.", rest, re.I):
        problems.append("a www. host")
    for token in re.findall(r"[^\s]*@[^\s]*", rest):
        token = token.rstrip(".,;:)!?\"'")
        found = _ADDRESS.fullmatch(token)
        if not found or not _on_domain(found.group(1)):
            problems.append("the address %s is not on %s" % (token[:60], EMAIL_DOMAIN_NAME))
    if _PHONE.search(rest):
        problems.append("a phone-like run of digits")
    return problems
