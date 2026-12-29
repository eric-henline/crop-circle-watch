# Archive tools: how they fit together and how to add to them (2026-12-27)

One set of data and small parts in `archive/`; three places use it. No build step, no server, nothing third-party.

| Place | What it is |
| --- | --- |
| `explore/` | Research: filter, sketch, look-alikes, chart, places, table, collections and comparisons |
| `games/` | Where was it found, Draw the other half. Also in the dashboard's box (`games/widget.js`) |
| `play/js/real/` | Any real formation pressed into Fieldcraft: walk inside, trace it |
| `map/` | Each card links to Walk inside and Find similar |

## The data
`archive/build_archive.py` reads `map/sites.js` and `map/reports.js` and writes `archive/data/`:
- `index.js` one small record per formation. Every page loads it
- `masks.js` 80 x 80 drawings, loaded only to compare shapes
- `notes.js` the report's own words and link, loaded only on Explore

`publish_site.sh` runs it. It remembers drawings it has studied, so a rerun takes seconds.
`publish_site.sh` then runs `tools/check_site.sh` (scripts parse, local links exist, archive, games and Fieldcraft tests; about 5 seconds) and stops if anything fails. Add a new test there.
From each drawing it works out symmetry, mirror image, separate pieces and share flattened.
Check by eye with `archive/fold_sheet.py out.png`, and against reports that state a symmetry with `build_archive.py --check`
(8 of 16 agree; in most of the rest the drawing itself really does not show what the report says). The pages say these facts are
worked out by computer and can be wrong.

## Adding things
| To add | Do this |
| --- | --- |
| A fact (soil, moon phase, distance to a monument) | Compute it in `record()` or `shape_facts()`, then one `A.field({...})` in `fields.js`. It becomes a filter, chart axis, table column, comparison line and CSV column |
| A view in Explore | One file calling `Explore.view({ id, label, show(host, rows, page) })`, one line in `explore/index.html` |
| A way to compare a collection | One entry in `PARTS` in `views/collection.js` |
| Something to do with a formation | One `A.action({ id, label, href or run, when })`. Every card shows it |
| A drawing tool | One entry in `DrawPad.tools` |
| A game | One file calling `Games.add({ id, title, line, rounds, most, pool, fits, needs, round })`; name it in `games/index.html` and `games/widget.js`. Daily set, scores, recap and sharing come free |

## Decisions
- **Likeness.** Rings and spokes about the centre; turning or mirroring changes nothing. The average drawing is taken away first:
  without that everything looks 90% alike and the groups are a jumble.
- **Groups** are formed again for whatever is filtered. Alike is 0.6, loosely 0.5, very 0.7, chosen by looking at sheets of them.
- **Collections** stay in the reader's browser (`ccw.collections.v1`). A link carries the name and formations, never the notes.
  Links and files are untrusted: only ids we know get through.
- **"In common"** shows a share here beside the share in the whole archive, and says when a set is too small to mean anything.
- **Charts** say the archive is uneven. Colours belong to a value, so filtering never repaints it.
- **Half game.** Only designs that repeat or mirror, so the missing half can be worked out. Score = how much of yours is right and how much
  of the design you drew, taken together, with colouring the whole half in counted as nought.
- **Fieldcraft** sets your own design aside in storage before a real formation is opened, and returns it on "Back to mine", Clear or reload.
- Lay direction, and the 60 m width where none is recorded, are guesses, and the card says so.

`next/` holds the first previews. Only Tonight's plan there is not superseded; nothing in it is published.
