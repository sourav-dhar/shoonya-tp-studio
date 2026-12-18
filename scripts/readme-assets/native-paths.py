#!/usr/bin/env python3
"""Turn the native-script language names into SVG path data (native-names.json).

GitHub renders README images with whatever fonts the reader's system has, and many systems have
no Chakma (or even Bengali) font. Converting the few native-script words to outlines makes them
render the same everywhere. The outlines come from the same fonts the app self-hosts:
  - Anek Bangla (variable, instanced at wght 700, wdth 100)  for Bengali script
  - Noto Sans Chakma (regular)                               for Chakma
Both are SIL OFL 1.1 (Fontsource packages in node_modules). Shaping is done by HarfBuzz, so
conjuncts (for example the ষ্ণ in বিষ্ণুপ্রিয়া) are correct.

Setup (once, a venv OUTSIDE the repo):  python3 -m venv ~/.venvs/readme-assets && ~/.venvs/readme-assets/bin/pip install uharfbuzz fonttools brotli
Run from the repository root:           ~/.venvs/readme-assets/bin/python scripts/readme-assets/native-paths.py
"""
import io
import json
import os
import sys

import uharfbuzz as hb
from fontTools.ttLib import TTFont
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
from fontTools.varLib import instancer

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
FS = os.path.join(ROOT, "node_modules")

# Fontsource ships woff2 only; fontTools reads it (needs brotli) and re-saves it as plain TrueType.
def load(path, axes=None):
    font = TTFont(path)
    if axes:
        font = instancer.instantiateVariableFont(font, axes)
    font.flavor = None
    buf = io.BytesIO()
    font.save(buf)
    return buf.getvalue()

def bengali_bytes():
    path = os.path.join(FS, "@fontsource-variable/anek-bangla/files/anek-bangla-bengali-wght-normal.woff2")
    font = TTFont(path)
    axes = {a.axisTag: a.defaultValue for a in font["fvar"].axes}
    axes["wght"] = 700
    return load(path, {k: v for k, v in axes.items() if k in ("wght", "wdth")})

FONTS = {
    "bengali": bengali_bytes(),
    "chakma": load(os.path.join(FS, "@fontsource/noto-sans-chakma/files/noto-sans-chakma-chakma-400-normal.woff2")),
}

WORDS = {
    # key: (font, text, language tag)
    "trp":        ("bengali", "ককবরক", "trp-Beng"),
    "ccp":        ("chakma", "𑄌𑄋𑄴𑄟𑄳𑄦", "ccp-Cakm"),
    "bpy":        ("bengali", "বিষ্ণুপ্রিয়া", "bpy-Beng"),
    "bn":         ("bengali", "বাংলা", "bn"),
    "khas":       ("bengali", "খাস বাংলা", "bn"),
    "syl":        ("bengali", "সিলেটি", "syl-Beng"),
    "oak":        ("bengali", "নোয়াখালী", "bn"),
    "ctg":        ("bengali", "চট্টগ্রামী", "ctg-Beng"),
    "cumilla":    ("bengali", "কুমিল্লা", "bn"),
    "mymensingh": ("bengali", "ময়মনসিংহ", "bn"),
    "dhakaiya":   ("bengali", "ঢাকাইয়া", "bn"),
}


def outline(font_bytes, text):
    face = hb.Face(font_bytes)
    font = hb.Font(face)
    buf = hb.Buffer()
    buf.add_str(text)
    buf.guess_segment_properties()
    hb.shape(font, buf, {"kern": True, "liga": True})
    scale = 1000.0 / face.upem
    x = 0.0
    parts = []
    for info, pos in zip(buf.glyph_infos, buf.glyph_positions):
        svg = SVGPathPen(None, ntos=lambda v: ("%.1f" % v).rstrip("0").rstrip("."))
        # font units (y up) to the SVG sheet: scale to 1000 per em, flip y, move to the pen position
        pen = TransformPen(svg, (scale, 0, 0, -scale, (x + pos.x_offset) * scale, -pos.y_offset * scale))
        font.draw_glyph_with_pen(info.codepoint, pen)
        parts.append(svg.getCommands())
        x += pos.x_advance
    return " ".join(p for p in parts if p), x * scale


def main():
    out = {}
    for key, (fontkey, text, lang) in WORDS.items():
        d, width = outline(FONTS[fontkey], text)
        out[key] = {"text": text, "lang": lang, "font": fontkey, "width": round(width, 1), "d": d}
    target = os.path.join(os.path.dirname(__file__), "native-names.json")
    with open(target, "w", encoding="utf-8") as fh:
        json.dump(out, fh, ensure_ascii=False, indent=1)
    print("wrote", target, "(%d words)" % len(out))


if __name__ == "__main__":
    main()
