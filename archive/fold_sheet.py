#!/usr/bin/env python3
"""Contact sheet of drawings grouped by worked-out symmetry, to check by eye.  python archive/fold_sheet.py out.png [per row]"""
import json, os, re, sys
from PIL import Image, ImageDraw
H = os.path.dirname(os.path.abspath(__file__)); rows = {}
for r in json.loads(re.search(r"= (\[.*\]);", open(os.path.join(H, "data/index.js")).read(), re.S).group(1)):
    if "glyph" in r: rows.setdefault(r["fold"], []).append(r)
W = int(sys.argv[2]) if len(sys.argv) > 2 else 16; sheet = Image.new("RGB", (60 + W * 90, len(rows) * 92), (74, 67, 38)); d = ImageDraw.Draw(sheet)
for y, k in enumerate(sorted(rows)):
    d.text((6, y * 92 + 36), "%s\n(%d)" % (k, len(rows[k])), fill="white"); step = max(1, len(rows[k]) // W)
    for x, r in enumerate(rows[k][::step][:W]):
        im = Image.open(os.path.join(H, "..", "map", re.sub(r"(\.\w+)$", r"_thumb\1", r["glyph"]))).convert("RGBA").resize((84, 84)); sheet.paste(im, (60 + x * 90, y * 92 + 4), im)
        if r["mirror"]: d.rectangle((60 + x * 90, y * 92 + 88, 60 + x * 90 + 84, y * 92 + 90), fill=(92, 225, 255))
sheet.save(sys.argv[1])
