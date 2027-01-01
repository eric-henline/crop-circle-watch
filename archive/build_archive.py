#!/usr/bin/env python3
"""Turns the field map's data into the shared archive every research and game page reads.

  data/index.js   window.ARCHIVE_INDEX  one small record per formation (all pages load this)
  data/masks.js   window.ARCHIVE_MASKS  id -> 80x80 one-bit drawing (only pages that compare shapes)
  data/notes.js   window.ARCHIVE_NOTES  id -> the report's own words, and its link (research pages)

Run after the map's data changes (publish_site.sh does it for you):
  ../analytics/fieldmap/.venv/bin/python archive/build_archive.py [--check]
--check compares the symmetry it works out with the reports that state one.

To add a fact about every formation: compute it in record() or shape_facts(), then describe it
once in archive/fields.js. Filters, charts, tables and comparisons pick it up from there."""
import base64, hashlib, inspect, json, os, re, subprocess, sys
from multiprocessing import Pool
import numpy as np
from PIL import Image
from scipy import ndimage

HERE = os.path.dirname(os.path.abspath(__file__))
MAP = os.path.join(HERE, "..", "map")
FOLD, FLIP = 0.42, 0.76                   # how alike a drawing must be to itself, turned or mirrored
MASK = 80                                  # must match N in likeness.js
MONTHS = "Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split()
COUNTIES = ("Wiltshire Hampshire Oxfordshire Somerset Dorset Devon Warwickshire Worcestershire Cambridgeshire Gloucestershire "
            "Berkshire Buckinghamshire Bedfordshire Hertfordshire Staffordshire Essex Surrey Sussex Scotland Kent Norfolk Suffolk "
            "Lincolnshire Leicestershire Northamptonshire Yorkshire Cornwall Wales").split()


def load():
    js = ('global.window={};for(const f of ["sites","reports"])(0,eval)(require("fs").readFileSync(f+".js","utf8"));'
          'console.log(JSON.stringify([window.MAP_SITES,window.MAP_REPORTS]))')
    return json.loads(subprocess.run(["node", "-e", js], cwd=MAP, capture_output=True, text=True, check=True).stdout)


# ---------- words -> facts ----------
def size_in(note):
    """The first plain diameter in a report's note. Lengths that say something else (a distance) are left alone."""
    m = re.search(r"(?:~|approx\.? |roughly |about )?(\d{2,3})\s?(?:m|metres|meters)\b(?! (?:north|south|east|west|from|of|away|above))", note or "")
    if m and 10 <= int(m.group(1)) <= 300:
        return int(m.group(1))
    m = re.search(r"(\d{2,3})\s?(?:ft|feet)\b(?! (?:north|south|east|west|from|of|away|above))", note or "")
    return round(int(m.group(1)) * 0.3048) if m and 30 <= int(m.group(1)) <= 990 else 0


def crop_in(note):
    n = (note or "").lower()
    for word, crop in (("barley", "barley"), ("rape", "rape"), ("canola", "rape"), ("maize", "maize"), ("wheat", "wheat")):
        if re.search(r"\b%s" % word, n):
            return crop
    return ""


def county(place):
    hits = [c for c in COUNTIES if c in place]
    return max(hits, key=lambda c: place.rfind(c)) if hits else "Elsewhere in the UK"


def plain(note):
    return re.sub(r"[*`]", "", re.sub(r"\[([^\]]*)\]\([^)]*\)", r"\1", note or "")).strip()


# ---------- drawing -> facts ----------
def normalised(path, n):
    """The drawing's alpha, centred on its box and scaled to its furthest point. Same framing as likeness.js."""
    a = np.asarray(Image.open(os.path.join(MAP, path)).convert("RGBA"))[..., 3]
    ys, xs = np.nonzero(a > 127)
    if len(xs) < 50:
        return None
    cx, cy = (xs.min() + xs.max()) / 2, (ys.min() + ys.max()) / 2
    r = np.hypot(xs - cx, ys - cy).max() * 1.03
    im = Image.fromarray(a)
    k = max(1, int(2 * r / (n * 2)))              # shrink a big picture first: resampling all of it is the slow part
    if k > 1:
        im = im.reduce(k); cx, cy, r = (cx + .5) / k - .5, (cy + .5) / k - .5, r / k
    m = 2 if n > 200 else 4
    im = im.transform((n * m, n * m), Image.EXTENT, (cx - r, cy - r, cx + r, cy + r), Image.BILINEAR)
    return np.asarray(im.resize((n, n), Image.BOX)).astype(float) / 255


def shape_facts(path):
    """fold: how many ways round it repeats (0 = none, 99 = plain round). mirror, pieces, laid share."""
    n = 256
    a = normalised(path, n)
    on = a > 0.5
    laid = float(on.sum() / (np.pi * (n / 2 / 1.03) ** 2))
    size = ndimage.sum(on, *(lambda l: (l[0], range(1, l[1] + 1)))(ndimage.label(on, np.ones((3, 3)))))
    pieces = int((np.asarray(size) > n * n * 0.00015).sum())
    # Rings about a centre, blurred. The centre that repeats best wins: the box, the middle of the mass, or close by.
    soft = ndimage.gaussian_filter(a, 2.4)
    cy, cx = ndimage.center_of_mass(on)
    T = 360
    th = np.arange(T) * 2 * np.pi / T
    rr = np.arange(3, n // 2, 2.0)

    def polar(x, y):
        p = ndimage.map_coordinates(soft, [y + rr[:, None] * np.sin(th), x + rr[:, None] * np.cos(th)], order=1, prefilter=False)
        return p * np.sqrt(rr)[:, None]

    def repeats(p):
        """Only what changes on the way round each ring counts, so a near-round blob cannot pass for a 16-fold design."""
        q = p - p.mean(1, keepdims=True)
        whole = ((p - p.mean()) ** 2).sum() or 1
        f = np.fft.rfft(q, axis=1)
        own = (q * q).sum() or 1
        return np.fft.irfft((np.abs(f) ** 2).sum(0), T) / own, float((np.fft.irfft((f * f).sum(0), T) / own).max()), float(own / whole)

    # the turned likeness at every angle a k-fold design must repeat at; the worst of them decides
    def holds(turn, k):
        return min(np.interp(j * T / k, np.arange(T), turn) for j in range(1, k // 2 + 1))

    best = None
    for x, y in [((n - 1) / 2, (n - 1) / 2), (cx, cy)]:
        for dx, dy in [(0, 0), (1.5, 0), (-1.5, 0), (0, 1.5), (0, -1.5)]:
            turn, flip, wob = repeats(polar(x + dx, y + dy))
            score = max(holds(turn, k) for k in (2, 3, 5, 7)) + flip
            if best is None or score > best[0]:
                best = (score, turn, flip, wob)
    _, turn, flip, wob = best
    if wob < 0.07:
        fold = 99
    else:
        fold = max([k for k in range(2, 25) if holds(turn, k) > FOLD], default=0)
    return dict(fold=fold, mirror=1 if flip > FLIP or fold == 99 else 0, pieces=pieces, laid=round(laid * 100))


CACHE = os.path.join(HERE, "data", ".facts-cache.json")


FACTS = {}


def key(path):
    code = "".join(inspect.getsource(f) for f in (normalised, shape_facts, mask)) + repr((FOLD, FLIP))
    return hashlib.sha1(code.encode() + open(os.path.join(MAP, path), "rb").read()).hexdigest()


def study(path):
    return [shape_facts(path), mask(path)] if normalised(path, 16) is not None else None


def study_new(paths):
    """Facts are remembered until the picture or this code changes, so a rebuild only studies what is new."""
    was = json.load(open(CACHE)) if os.path.exists(CACHE) else {}
    keys = {p: key(p) for p in paths}
    new = [p for p in paths if keys[p] not in was]
    if new:
        with Pool(3, os.nice, (10,)) as pool:           # three gentle workers: leaves the Mac usable
            was.update(zip([keys[p] for p in new], pool.map(study, new, 8)))
    FACTS.update({p: was[keys[p]] for p in paths})
    with open(CACHE, "w") as f:
        json.dump({keys[p]: was[keys[p]] for p in paths}, f)


def mask(path):
    m = normalised(path, MASK) * 255 > 90       # a little under half, so thin lines survive
    return base64.b64encode(np.packbits(m)).decode()


# ---------- one record ----------
def record(src, kind):
    if kind == "site":
        y, m, d = src["date"].split("-")
        o = dict(id=src["id"], name=src["name"], year=int(y), month=int(m), when="%d %s %s" % (int(d), MONTHS[int(m) - 1], y),
                 place=src["place"], area=county(src["place"]), uk=1, lat=round(src["lat"], 4), lon=round(src["lon"], 4), km=0,
                 size=src["diameter_m"], sized="map", rot=src.get("rotation_deg") or 0, crop=crop_in(src["location_note"]))
        note, url = "", src.get("source_url", "")
    else:
        note, url = plain(src["note"]), src.get("url", "")
        year = src["year"] if src["year"] and src["year"] > 1000 else 0
        m = next((i + 1 for i, k in enumerate(MONTHS) if k in (src["when"] or "")), 0)
        z = size_in(note)
        o = dict(id=src["id"], name=re.sub(r"\s+%s$" % src["year"], "", src["name"]), year=year, month=m, when=src["when"] or (str(year) if year else ""),
                 place=src["place"], area=src.get("country") or county(src["place"]), uk=0 if src.get("iso") else 1,
                 lat=round(src["lat"], 4), lon=round(src["lon"], 4), km=src["km"], size=z, sized="note" if z else "", rot=0, crop=crop_in(note),
                 notice=src.get("notice", ""))           # words that go with the picture; the games and the Fieldcraft picker leave these out
    o["glyph"] = src["glyph"]
    if o["glyph"]:
        o.update(FACTS[o["glyph"]][0])
    return {k: v for k, v in o.items() if v not in ("", None)}, note, url


def write(name, var, value, lines=False):
    p = os.path.join(HERE, "data", name)
    js = lambda v: json.dumps(v, ensure_ascii=False, separators=(",", ":")).replace("\u2028", " ").replace("\u2029", " ")
    if lines:
        body = "[\n" + ",\n".join(js(v) for v in value) + "\n]"
    else:
        body = "{\n" + ",\n".join(js(k) + ":" + js(v) for k, v in value.items()) + "\n}"
    text = "/* GENERATED by archive/build_archive.py. Do not hand-edit. */\nwindow.%s = %s;\n" % (var, body)
    with open(p, "w") as f:
        f.write(text)
    print("  %-10s %4d KB" % (name, len(text.encode()) // 1024))


WORDS = dict(two=2, three=3, four=4, five=5, six=6, seven=7, eight=8, nine=9, ten=10, twelve=12)


def check(records, notes):
    """How often the worked-out symmetry agrees with a report that states one."""
    good = 0; said = 0
    for r in records:
        m = re.search(r"\b(two|three|four|five|six|seven|eight|nine|ten|twelve|\d{1,2})[- ]?(?:fold|pointed)", notes.get(r["id"], [""])[0], re.I)
        if not m or "fold" not in r:
            continue
        w = m.group(1).lower(); want = WORDS.get(w) or int(w); said += 1
        ok = r["fold"] == want; good += ok
        print("  %-3s said %2d, worked out %2d  %s" % ("ok" if ok else "NO", want, r["fold"], r["id"]))
    print(" ", good, "of", said, "agree")


def main():
    sites, reports = load()
    records, masks, notes = [], {}, {}
    study_new([src["glyph"] for src in sites + reports if src["glyph"]])
    for kind, rows in (("site", sites), ("report", reports)):
        for src in rows:
            if src["id"] == "stonehenge":
                continue
            if src["glyph"] and not FACTS[src["glyph"]]:
                print("  no usable drawing:", src["id"]); src["glyph"] = ""
            r, note, url = record(src, kind)
            records.append(r)
            if note or url:
                notes[r["id"]] = [note, url]
            if "glyph" in r:
                masks[r["id"]] = FACTS[r["glyph"]][1]
    if "--check" in sys.argv:
        return check(records, notes)
    ids = [r["id"] for r in records]
    assert len(ids) == len(set(ids)), "two formations share an id"
    write("index.js", "ARCHIVE_INDEX", records, True)
    write("masks.js", "ARCHIVE_MASKS", masks)
    write("notes.js", "ARCHIVE_NOTES", notes)
    print("  %d formations, %d with a drawing, %d with a size" % (len(records), len(masks), sum("size" in r and r["size"] > 0 for r in records)))


if __name__ == "__main__":
    main()
