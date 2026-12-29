# Fieldcraft: design plan (2026-12-18)

A crop circle drawing toy for Crop Circle Watch. You look straight down on a
living wheat field and press your own formation into it: freehand, or with
stake-and-rope circles, planks and polygons, with live symmetry, mirroring,
select/drag, and a replant brush to undo crop you didn't mean to flatten.

Lives at `dashboard/play/`. Same rules as the rest of the site: no build step,
no third-party code, every script is an external file (CSP `script-src 'self'`),
works from `file://` and from GitHub Pages.

---

## 1. Research: what makes drawing toys fun

| Finding | Source | What we do with it |
| --- | --- | --- |
| **Low floor, high ceiling, wide walls.** Easy to start, room for experts, many kinds of result. | Resnick & Silverman 2005; Resnick & Myers | One-click tools that look good at once (floor); snapping, concentric guides, exact metres (ceiling); freehand + geometry + symmetry (walls). |
| **Symmetry turns scribbles into art.** Weave Silk mirrors every stroke so crude input resolves into something beautiful. | Silk reviews; symmetry-drawing patent | Live N-fold kaleidoscope + mirror while drawing. The single biggest "wow per effort" feature. |
| **Toys beat goals for relaxed creativity.** Townscaper: "no goal", simple interaction, a clear split of labour between player and algorithm; no wrong answers. | Stålberg interviews (PC Gamer, Game Developer) | No score, no fail state. The field does the hard part (swirled lay, shadows, wind); the player only decides shapes. |
| **Juice = feedback in excess of input.** Toys are "almost purely juice". Townscaper's plunks and thuds carry its tactility. | Game-feel survey (arXiv 2011.09201) | Chaff particles when stomping, crunch sound, rope + stake when making circles, birds that scatter from the cursor, the dawn reveal. |
| **Fast exploration needs undo/history.** Users flash undo/redo to compare versions. | Shneiderman creativity-support principles; Terry & Mynatt | Unlimited undo/redo (Cmd-Z / Shift-Cmd-Z), autosave, share links. |
| **Real technique is stake, rope and plank.** Centre stake + tape sets the radius; a board on ropes flattens; construction lines lay out complex designs. | Wikipedia; HowStuffWorks; makers' accounts | The circle tool *is* a stake and rope (drag the radius out, read it in metres). The line tool is the plank. Tramlines exist in the field like real ones. |
| **Skill-independent creativity** is what keeps beginners. | Drawing-game roundups | Brush smoothing (lazy rope), snapping, symmetry. |

## 2. Experience

1. Page opens straight onto the field from above: golden wheat, tramlines,
   hedgerow, cloud shadows drifting, gusts rolling silver waves across the crop,
   a flock of rooks crossing now and then (with ground shadows).
2. A small, quiet toolbar. A one-line hint suggests the circle tool.
3. Drawing flattens crop instantly with a realistic swirled lay and a shadow
   wall on the sun side.
4. "Reveal" hides the UI and plays a dawn: night blue to golden morning light,
   camera eases to frame the formation. The payoff moment.
5. Export PNG, or copy a share link (design packed into the URL hash).

### Realism target: 80% real, 20% stylized
- Real: aerial wheat texture, laid crop paler and directional (sheen depends on
  lay direction vs. sun, which is why real swirls are visible), wall shadows
  scaled by sun height, tramlines, cloud shadows, hedgerow and neighbouring fields.
- Stylized: slightly warm grade, clean shape edges, soft vignette, glowing UI.

## 3. Architecture

```
play/
  index.html            page shell, loads scripts in order (no modules: file:// must work)
  play.css              UI; reads ../theme.css tokens, no hardcoded colours except the field shader
  js/core.js            CC namespace: registries, event bus, document store, undo
  js/geom.js            vectors, 2x3 affine matrices, symmetry instances, hit helpers
  js/laymap.js          rasterises the document into the lay map (R = laid, GB = lay direction)
  js/wind.js            CC.wind: direction, strength, gusts; read by both views, the birds and the sound
  js/glsl/              shader code: noise, wind and land (shared with 3D), field2d (the top view)
  js/renderer.js        draws the top view with glsl/field2d.js
  js/reveal3d.js        CC.reveal3d, the way in to 3D; fetches field3d/ on first use
  js/field3d/           the 3D view, one part to a file (section 17)
  js/camera.js          pan/zoom, screen<->world
  js/overlay.js         2D overlay canvas: guides, selection, previews, ambient layers
  js/audio.js           WebAudio synth (wind bed, crunch, thunk); no sound files
  js/ui.js              toolbar, auto-built option panels, menus, hints, keyboard
  js/app.js             boot: wires everything, input routing, autosave, share links
  js/shapes/*.js        one file per shape type   (registerShape)
  js/tools/*.js         one file per tool          (registerTool)
  js/ambient/*.js       birds, chaff particles     (registerAmbient)
```

### The document (the only state that matters)
```js
{ v: 1, field: { size: 240, theme: "wheat" },
  objects: [ { id, type: "circle", mode: "flatten" | "plant",
               sym: { n: 6, mirror: true, cx: 120, cy: 120 } | null,
               ...shape params in metres } ] }
```
- Plain JSON: undo is a snapshot stack, autosave is `localStorage`, share is the
  hash, PNG is a render. Bump `v` and add a migration in `core.js` when it changes.
- Objects are vector; the lay map is re-rasterised from them in order, so later
  objects win (replant over flatten and vice versa). That is what makes
  select/drag/undo free.
- Symmetry is stored **on the object**, so a 6-fold flower moves as one thing.

### Registries (how new things get added)

| Add a... | Write one file that calls | Contract |
| --- | --- | --- |
| Shape | `CC.registerShape(def)` | `rasterize(ctx, o, paint)`, `transform(o, M)`, `bounds(o)`, `hit(o, p, tol)`, `outline(ctx, o)` |
| Tool | `CC.registerTool(def)` | `id, label, key, icon, options[], onDown/onMove/onUp, drawOverlay` |
| Ambient effect | `CC.registerAmbient(def)` | `update(dt, world)`, `draw(ctx, cam)` |
| Field theme | `CC.registerTheme(def)` | shader colour set (wheat, barley, rapeseed...) |
| Menu action | `CC.registerAction(def)` | `id, label, run()` |

Tool `options` are declared data (`range`, `segmented`, `toggle`), and `ui.js`
builds the option bar from them. A new tool needs no UI code. Then add one
`<script>` line to `index.html`.

### Rendering
- **Lay map**: 2048x2048 canvas over the 240 m field (11.7 cm/px). Black =
  standing. Flattened pixels: R=255, G/B = cos/sin of lay direction. Circles use
  a conic gradient (tangential swirl with a slight spiral), strokes and planks
  lay along their direction. Uploaded to the GPU only when the document changes.
- **Field shader** (`renderer.js`): procedural, all in world metres, AA'd by
  pixel footprint. Standing crop = layered noise + drill rows + head speckle;
  wind = travelling gust field that brightens and shifts the crop; laid crop =
  paler, streaked along the lay direction, sheen by direction vs sun; shadows
  by marching the lay map toward the sun (length = crop height / tan(elevation));
  edge occlusion; cloud shadows; hedgerow + neighbouring fields; time-of-day grade.
- **Overlay** (2D canvas): previews, rope, selection, guides, birds, particles.

## 4. Tools in v1

| Tool | Key | Options |
| --- | --- | --- |
| Select / move | V | Mirror selection (H / V axis), duplicate, delete, bring to front/back |
| Stomp brush (freehand) | B | width 0.5-12 m, smoothing |
| Replant brush (eraser) | E | width |
| Stake and rope (circle) | C | Disc / Ring, ring thickness, Flatten / Replant |
| Plank (straight path) | L | width, Flatten / Replant |
| Polygon / star | P | sides 3-12, star on/off, inner ratio, Disc / Outline, thickness |

Global: symmetry fold 1-12 (keys 1-9) + mirror (M), snap on/off, time of day,
sound, undo/redo, fit view (F), reveal (R), new field, export PNG, share link.
Hold Alt while drawing a shape to invert Flatten/Replant. Shift = angle/size snap.

## 5. Later (the plan leaves room for these)

- **Trace a real formation**: load a `glyph.json` from `../glyph-extractor`
  as a faint ghost to trace (a `registerAction` + overlay layer).
- **Challenges** (opt-in): recreate a famous formation, scored by overlap
  with its glyph. Kept out of the default mode (Townscaper lesson: scores change
  how people play).
- **Upgrades / unlocks**: tool defs already carry an optional `unlock` field;
  a `progress.js` module could gate e.g. a garden roller (wide brush) or laser
  surveyor (extra snaps) behind designs made. Not on in v1.
- More shapes: arcs/crescents, spiral, grid lattice, text-free glyph stamps.
- Field themes: green barley, rapeseed yellow, night harvest moon.
- Gallery of player designs (would need a server; out of scope for a static site).
- Walking-height view (a second camera) once the top-down is solid.

## 6. Round 2 (2026-12-19): crops, sun, wildlife, sound, 3D trial

**Which crops.** Formations are named most often in wheat, then barley, grass
and oilseed rape; maize and oats are rare (counted from `index/formations.json`).
England grows ~1.5 M ha wheat, ~0.67 M ha barley, ~0.28 M ha oilseed rape at
1 June 2026 (Defra). The season opens in rape in April, peaks in barley and
wheat in June-July, and maize carries it into August-September. Mature wheat is
darker than barley; barley's long awns give it a silky, shimmering look.

**New modules** (all plain scripts, same `CC` namespace):

| File | What it owns |
| --- | --- |
| `js/crops.js` | `CC.registerCrop`: shader kind, height, spacing, ear size, colours, season, sound profile. One call adds a crop. |
| `js/sun.js` | Solar position at 51.35 N from day of year + local solar time; light colour keyed by elevation; moon fallback at night. |
| `js/ambient/ground.js` | Roe deer (graze, look up, bound away from the cursor) and brown hares (lope, sit up). Spawn only close up and in daylight. |
| `js/ambient/kite.js` | A red kite circling a drifting thermal; shadow sweeps the crop. |
| `js/ambient/birds.js` | Rooks/jackdaws: loose groups, flap cycle (wrist fold, fingered primaries, foreshortening), glides; projected, stretched, blurred shadows. |
| `lab/three-field.html` | three.js r187 trial (vendored, MIT): 190k instanced 3D stalks, real shadows, reads the saved design via `laymap.js`. Menu: "See it in 3D (trial)". |

**Renderer.** Far: statistical canopy (unchanged idea). Near: per-crop geometry
(wheat ears with spikelets, barley ears + awns, rape flowers, maize leaf
rosettes with tassels, grass blades + seed heads). Laid crop: lay streaks at
three scales + a zoom-adaptive combed layer (two octaves blended so zooming
never shimmers); close up, individual stalks in three layers lying along the
push direction with their heads downstream, lit with Kajiya-Kay hair shading
(why the halves of a swirl read light and dark). Wind is a train of small waves
running downwind on slow gusts; each wave face is lit or shaded by the sun.
Adaptive pixel ratio drops from 2 to 0.85 if frames run slow.

**Sound** (`audio.js`). Tools call `CC.audio.press(m2, mode)` with the area
going down; the engine turns the rate into a rustle band, a hiss band and
random stem snaps per square metre, deeper and fuller for bigger pushes.
`CC.audio.complete(m2, isCircle)` plays the stand settling (falling whoosh,
thud, late snaps) and, for a circle, a quiet pentatonic tone, lower for bigger
circles. Each crop's `sound` field sets the character.

**UI.** Undo/Redo dock bottom-left (always visible; top-centre on small
screens). Right panel in three foldable sections (Crop, Pattern, Sun with a
dial: sun on the rim at its bearing, today's arc, the stake's shadow). Crop
picker moves the date into season and says so. On phones the sections become
three tabs. Own warm palette (walnut, cream, straw gold, surveyor-tape red)
instead of the site's neon, which read as a dashboard over a field.

**3D verdict.** The three.js trial looks the most real (true parallax, stalks
shadowing stalks, walls with depth), but it is heavy: ~190k stalks at 4-9 fps
in the app's preview pane (needs timing in a real browser), and it is a
module page (needs http, not file://). Recommendation: keep the 2D top-down
engine for drawing (fast, works on phones), and grow the 3D view into the
"walk the field / drone reveal" mode: LOD (dense stalks only near the camera,
the 2D shader as the far ground texture), smaller shadow map, then wire it
into Reveal.

## 7. Round 3 (2026-12-19): 3D reveal, speed, wind, UI

**3D reveal** (`js/reveal3d.js`, ES module; three.js r187 is only fetched the first time Reveal is pressed).
Reveal now flies a drone from the top-down view down to an oblique view at sunrise, then slowly orbits;
drag to look, scroll to zoom, Esc or "Back to drawing" to leave. The 2D field stops rendering while 3D is up.
How it stays fast:
- Far: the home field is one 601x601 height map baked on the CPU from the lay map each reveal
  (standing top, tramlines, headland, laid amount box-blurred ~0.5 m, normals). Real walls, real shadows.
  Gusts and broad canopy colour are computed per vertex, not per pixel.
- Near: real ribbon stalks on a world-fixed jittered lattice sorted by radius (instanceCount = radius),
  centred just ahead of the camera; only when the camera is under ~34 m up. The height map drops to soil inside.
- Shadow map re-rendered only when the sun moves or stalks are visible.
- Governor: 5 quality steps (pixel ratio 2 to 0.8, stalk radius 11 to 3.5 m, shadow 4096/2048); never runs in a hidden tab.
- Measured GPU time per frame (`CC.reveal3d.bench()`, 1280x800, this Mac): drone 6.8 ms at DPR 2
  (was 19.3 ms before baking), close-up 9.8 ms at step 1 (66k stalks), 6.7 ms at step 2.
Shared code: `CC.renderer.GLSL_BASE` / `GLSL_WIND` (noise and gusts), so both views agree.

**Drawing speed.** The lay map keeps a dirty rectangle: a drag restores and re-uploads only the area the
shape covers (`LM.take(key)`, `LM.pixels(rect)`), ~0.4 ms per move for a 20 m circle, instead of a full
16 MB redraw and upload every pointer move.

**Wind.** `gustField()` replaces the straight wave train: separate gusts ("cat's paws") on a moving cell
grid, each with its own timing, size, strength and drift; they appear, spread into a fan downwind and die.
Inside a gust the stalks ripple; between gusts the field only shivers.

**UI.** Circle and polygon tools show a dashed ghost of the next shape under the cursor (last size used);
a click without dragging places it. Option bar is a fixed-width two-column grid; options that do not
apply stay in place, dimmed (no more jumping). Polygon/Star is now a segmented "Shape" choice.
Side panel narrower (208 px) and tighter; Time track shows night/dawn/day for the chosen date,
Date track shows the crop's season; thin tick labels under each.
Birds fly lower (5-10 m) so their shadows sit close; kite at 22 m.

Known limits: hedges and trees are simple blobs; height-map walls show small saw-teeth seen edge-on
from far away; no birds in 3D yet; drawing happens in 2D only.

## 8. Drawing in 3D, sky and trees (2026-12-19)

**3D button / D key** puts the whole game in 3D: same tools, same document, undo, symmetry.
- `CC.camera.proj`: while set, camera.js sends toWorld/toScreen/zoomAt/pan/animateTo to the 3D view
  (field3d/orbit.js `projection`), and keeps `cam.mpp` at the 3D metres-per-pixel near the target. Tools are unchanged.
- Picking: ray from the camera, marched onto the baked crop surface (`heightAt`), 4 iterations.
- Controls: left = tool; right-drag or two-finger scroll = turn; wheel / pinch = zoom toward the cursor;
  Space- or middle-drag = move. Reveal from 3D plays in place and hands the view back.
- Live updates (`syncLay`): dirty rectangles from the lay map are uploaded straight into the three.js
  texture (`texSubImage2D` on its GL handle) and only that patch of the height map is re-baked with
  grid normals (`bakeRegion`, attribute update ranges). A whole-map rebuild after each commit is
  diffed against a kept copy, so only real changes re-bake (~45 ms once per finished shape).
- Guides: the tools' overlay is drawn in field metres into a 2048 canvas around the pointer and laid
  on the crop as a self-lit texture; labels stay on the screen overlay (`O.labelCtx`).
- Measured (bench, 1280x800): idle 11.4 ms, dragging a circle 14.3 ms average.

**Sky**: a dome shader with zenith/horizon gradient, sun glow, and cirrus (fbm streaked along the
wind on a plane far overhead, drifting, warm-lit at low sun); fog matches the horizon colour.
**Trees and hedges**: crowns are merged lumpy spheres with smooth normals, vertex AO and leaf-clump
noise; trees on trunks every 25-95 m along hedge lines plus a few lone oaks; hedge = overlapping lumps.
Cost: drone view 10.3 ms at DPR 2 (was 6.8 ms without the scenery).

## 9. Lay direction, gust bending, dock buttons, flowing time (2026-12-19)

- **Lay**: real formations are folded round the shape (swirls run clockwise or anticlockwise, neighbouring
  circles often opposite; layered floors). Circle, polygon and line tools have a **Lay** option
  (Clockwise/Anticlockwise; Forward/Reverse for lines); **X** flips it, or flips the selection
  (Select tool button "Flip lay": `spin` for circles/polygons, `rev` for planks/strokes).
  Filled polygons/stars now lay each centre-to-edge wedge parallel to its edge (seams into the corners)
  with a small swirl at the centre (polygon.js rasterize). The drag-turn spin guess is gone.
- **Gusts bend the crop (3D)**: far field vertices dip and shift downwind by the stalk lean
  (0.04 + 0.62 gust) and normals tip downwind; near stalks lean a bit more. Colour tint reduced.
- **Fit / Clear** moved out of the menu into the Undo dock (2x2; one row on phones). `dock: true` on an action hides it from the menu.
- **Clock** (`CC.clock`, app.js): `settings.timeFlow` (default on, saved). Day ≈ 40 s per game hour;
  rate x(1 + 30 n²) with n = depth below 4° sun elevation → a July day ≈ 11 min, darkness ≈ 20 s.
  Date +1 day per 150 s, independently. Sliders and presets hold the clock briefly. Freeze button in the Time row.
  3D sun key quantised to 0.01 h so shadows refresh a few times a second, not every frame.

## 10. Realism pass (self-improve, 2026-12-19)

- 3D laid floor: `lic3` (noise smeared along the lay) at 4 scales instead of world-axis noise, so swirls spiral; laid mat height 7-12 cm (lumps follow the lay; shadow pass flat); 0.05 sheen tilt along the lay.
- 3D walls: stem striations (fade by pixel size), dark base, heads at the top; standing tops uneven (±12%).
- 2D: laid wheat/barley albedo lowered ~11%; tone shoulder `x/(1+0.45x)*1.274`, 70% on luminance so hue holds; canopy clumps smoothed; ear texture tied to pixel size at mid zoom.
- Cost: drone 13.3 ms, low 15.0 ms at DPR 2 (governor drops quality if needed). Log: `.claude/self-improve/LOG.md`.


## 11. UI and play pass (2026-12-19)

Plan and research: `PLAN_ui-and-play_2026-12-19.md`.

- Look (first version, replaced the same day, see the last bullet): field notebook. `play.css` rewritten: matte paper cards (`--paper`, `--ink`, `--rule`), no blur or glass; chosen = solid ink fill; Reveal and stamps barn red (`--stamp`); `body.is-night` (ui.js, light night > 0.6) swaps to dark paper. Old token names (`--text-0`, `--bg-0`, ...) alias the new ones.
- Type: Newsreader for headings/labels (sentence case, italic labels), Bricolage Grotesque for buttons and tabular numbers; faces declared in `play.css` from `../fonts`.
- Overlay (canvas) colours are fixed in `overlay.js`, not read from CSS tokens (the tokens now flip at night and are dark ink by day).
- `.fc-stage > canvas` only: a descendant selector stretched every canvas in the UI (book thumbnails) to full screen.
- Commissions (`js/commissions.js`): targets are ordinary doc objects; mask by each shape's own `rasterize` with flat paint; score = IoU on a 128 grid over the padded target box vs lay map R > 127; 75/85/93 % = 1/2/3 stamps; best in `fieldcraft.commissions.v1`. Snap offers the target pegs (toolkit `snapPoint`), not the radii (sizes judged by eye). Guide drawn by `app.js drawOverlay` via `CC.commission.drawGuide` (so 2D and 3D). Bar button, menu item (`feature: true`), stamp + `audio.stamp(n)`.
- Your design is stashed in `fieldcraft.stash.v1` when a commission starts and restored on Drop/Done or on the next load. Never rely on undo alone across a clear: undo does not survive a reload.
- Narrow layouts: phone top row = back, history (icons), bar; Commissions bar button hidden on phones (menu has it); 601-900 px history sits right of the title.

- Revised same day at the user's request ("menus look worse; make them transparent again and professional"): panels are now smoked glass (`--glass` rgba(14,11,7,0.62) + 20px blur), cream text, selected = lit glass tile (`--chosen`), Reveal warm gold. Serif only on headings; labels and body in Bricolage. The notebook version is kept in `$TMPDIR/fc_bak/play.notebook.css` only.
- Glass contrast: panels dim the field behind them (`--veil` = blur + brightness 0.62) instead of only darkening the fill, so the field still shows through yet grey labels (`--ink-3`) stay >= 4.5:1 over the brightest crops at noon. Re-measure after any change to `--glass`, `--veil` or `--ink-3` (sample the field canvas under `.fc-side`). Focus rings are gold (`--accent`); red (`--stamp`) is only for stamps.

## 12. Thinner glass, tractor lines, wind (2026-12-19, later)
- **Glass**: `--glass` 0.32, `--veil` blur 14px / brightness 0.5, a soft text shadow on panels; `--ink-3`
  lightened to #c8bca0 (`--ink-2` #ddd2b9) to hold 4.77:1 over barley at noon (worst 40 px cell, measured).
- **Option bar** compacted: 500 px wide, 24-26 px buttons, small labels; about 93 px tall (was ~140).
- **Tractor lines**: setting `tramlines` (Crop section toggle, key T). `uTram` multiplies the tramline mask in the
  2D shader, the 3D `tram()` and the CPU height bake, so the tracks and their dip go together.
- **Wind** ideas considered: diurnal wind (calm nights, afternoon peak), gust count tied to strength,
  wind-blown chaff, trees swaying, springback behind a gust, coherent "honami" bands, gust sound per
  direction. Done now:
  - `wind` setting (Auto / Calm / Breeze / Gusty, in the Sun section). Auto: 0.25 at 03:00 rising to ~1.1 at
    15:00, times a per-day "weather" factor 0.8-1.25. The level eases toward its target, so a change rolls in.
  - Gust count follows strength: a cell is active when its hash > 0.86 - 0.28 * uGust (GLSL and the JS mirror).
  - Blown chaff (particles.js): pale streaks lifted and carried downwind while a gust crosses the 2D view.
  - 3D hedges and tree crowns lean downwind with the same `windAt()` gusts, plus a slow flutter.
  - Not done: springback, honami bands (patchy ripple was chosen earlier), directional wind sound.

## 13. Neighbouring fields and hedgerows (2026-12-20)
- `neighbour()` (renderer.js, shared with 3D as `CC.glsl.land`): five field kinds, each with a row
  direction and a 12-18 m headland where the rows turn to run around the field. Pasture (tussocks, sheep tracks,
  sheep), mown hay (light/dark mower bands, windrows), ploughed or drilled soil (furrows, plough lands, green rows,
  tramlines), stubble (straw rows, swaths or round bales with shadows), ripening cereal (rows, tramlines, gust sheen).
  Fine stripes fade to their mean below a pixel or two (`stripeAA`, `lineAA`), so a zoomed-out view has no moiré.
- Hedges: `hedgeAt()` is a height field of round bushes (2.6 m apart, ragged outlines, the odd gap) with trees
  (7-14 m) in about 6 of 10 stretches of 20 m. Shaded as lit domes with leaf-clump bumps; shadows march toward the
  sun over the heights (14 jittered steps, up to 55 m), about 5 ms a frame zoomed out at low sun.
- 3D: the ground uses the same `neighbour()`; hedge lumps 3-4 m wide and 2-3 m tall; a tree every 14-48 m;
  haze starts at 260 m (was 180) and the ground plane is 15 fields across.
- Glass thinner again: `--glass` 0.22, `--glass-deep` 0.52, `--veil` brightness 0.43; `--ink-3` #d0c4a9 (>= 5.0:1).
- "Anticlockwise" lay label is now "Reverse".

## 14. Leafy trees, natural stalks (2026-12-20)
- Trees and hedges (3D): each crown lump is a dark core (64% size for trees, 72% for hedges) wrapped in alpha-cut
  leaf cards: quads carrying a canvas-drawn leaf cluster, normals pointing out of the lump (soft volume shading),
  tinted per instance. Hedge lumps every 2.4 m. Tree leaves cast dappled shadows; hedge leaves do not (their cores
  do). Cost about +5.5 ms/frame at quality 1 (R3.bench); the quality governor absorbs it.
- Stalks: heights vary by patch (+-10%), plant (0.8-1.18), late tillers (22%, 0.72-0.8, greener) and stragglers
  (1.5%, x1.22). Sway = own rate (tall ones slower) + small waves running downwind at ~1.5 m/s, stronger in gusts.
  Stems lean up to ~12 deg in random directions. Laying is continuous (bent part way at the edge of a lay); stalks
  just outside a lay lean out over it (from the lay gradient). Laid stalks kink at the first node and their tips
  follow the swirl. Ears nod by crop (`uNod`: wheat 0.35, barley 0.75, rape 0.05, maize 0, grass 0.5).
- GLSL gotcha: `patch` is a reserved word in GLSL ES 3.0.

## 15. Wind from footage, countryside, clouds (2026-12-24)
- **Reference** (Wikimedia Commons): "Wind waves in a corn field in Germany.webm", "ASMR field of wheat - nature.webm";
  also looked at "Calmly waving grass and flowers.ogv", "Eragrostis Curvula Grass Blown by Wind.webm".
- **What it shows**: many small patches a few metres across, a dark edge paired with a bright one, wider than deep, gone
  in 1-2 s; the crop springs back once. Brightness autocorrelation in 1/6 s steps: 1 .61 .10 -.28 -.43 -.39 -.23 -.05 .03;
  flicker 1.0-1.2 %. Ours: 1 .76 .27 -.13 -.36 -.48 -.47 -.34 -.17 .03; 1.1 %. Near stalks spring at 1.4-2 Hz.
  Wave SPEED could not be measured (no scale, moving camera): 4.4 m/s is a guess.
- **Model**: `puffs()` in glsl/wind.js adds short-lived ringing patches on top of `gustField`. `windAt` returns
  -0.25..1 (negative on the backswing); `slope` is the puffs alone. Both views use them.
- **Wind map** (3D): `paintWind()` bakes bend, puffs and gust into a 640 px half-float map once a frame; stalks, canopy
  and leaves read it (`windHere`). Low view: 37.6 -> about 10-15 ms a frame, together with 8 stalk segments and
  half-rate shadows.
- **Trees**: four habits (oak, ash, lime, hawthorn), leaf sprays through the depth of each bough, light through leaves,
  cores that break into leaves up close. Hedges are full to the ground.
- **Far country**: `hill()` lifts the land past 530 m; about 22 copses and hedge lines, one lumpy shape in four quarters.
- **Clouds**: `CLOUD_F` ray-marches cumulus (900-1900 m) into a 1536x448 sky map, 1/24 per frame, and the sky fades
  between finished maps. Skipped when the camera looks down. Coverage varies by day. Shadows cross the 3D field with the
  same formula as the 2D view (replaced in section 16).
- **Lay walls** (3D): grid vertices near an outline slide onto it, so edges follow the curve instead of stepping.
- **Checking**: load `lab/wind-boot.js` in the game page, wait for `setupDone`, then `WC.repeat` (autocorrelation, flicker),
  `sheet([[crop, hour, view, time], ...], height)` (four views at once), `med()` (ms a frame). It changes the crop, hour and
  wind settings: put them back. The lab folder is not published, apart from `vendor/`.

## 16. Adjustable wind, second realism pass (2026-12-25)
- **Numbers** live in `js/wind-settings.js` (`CC.WIND`); shaders read them as `W_name` from `uW[19]`, in the file's order.
  `CC.wind.set(o)` changes them live, `CC.wind.send(x, y, strength)` starts one gust, `CC.timeScale` slows the wind clock.
- **Gusts** (`gustBody`): fingers along the front, strongest just behind it, long streaks inside, and stalks at the flanks
  pushed outward (`gustSide`, alpha of the 3D wind map). The CPU copy used for sound leaves out fingers and streaks.
- While drawing, the 3D view uses the 2D clock (`CC.wind.time`), so the sound matches the gust on screen. Test scripts set
  `S.freeClock` to pin the time themselves.
- After the change: autocorrelation 1 .75 .28 -.14 -.43 -.57 -.53 -.35 -.15; flicker 1.1 %.
- **Trees**: leaves in tufts, each lit on top and dark beneath, darker where boughs meet; trunk and limbs (`limbs()`);
  alpha restored with distance so far crowns stay full. Copses have leaf cards too.
- **Clouds**: billows from a tiling 64^3 cell-noise texture (`puffTexture`), 34 m steps, map 3072x768 over 128 frames
  (phones 1536x448 over 64). The sky slides each finished map with the wind (`cloudUV`), so slow painting does not blur.
  Ground shadows now come from the same clouds (`cloudOver`) in 3D; the 2D view keeps its own pattern.
- **Crops**: `uForm` 1 = rape (petals cut out in the shader), 2 = maize (pointed, arching, ribbed leaves).
- Gotcha: a negative colour into `pow()` gives NaN, seen as white sparkles; `lin()` clamps.

## 17. The 3D view in modules, laid crop and rape (2026-12-25)
`field3d/view.js` builds the parts and runs the frame; `view` is the object they share.

| File | What it does |
| --- | --- |
| `settings.js`, `uniforms.js`, `meter.js` | quality steps and small maths; every shared shader value; drawing time |
| `glsl.js`, `crop-material.js`, `pass.js` | `splice()` into three's shaders (a missing piece throws); crop materials; painting into a map |
| `field-maps.js` | wind (512 px) and cloud shade (128 px) over the field, once a frame |
| `ground.js` + `.glsl.js` | the field as a height map in 10 x 10 tiles, and its upkeep while drawing |
| `stalks.js` + `.glsl.js`, `far-stalks.js`, `rape.glsl.js`, `lay.glsl.js` | real plants near the camera; the rape plant; flattened crop |
| `land.js`, `plants.js`, `foliage.js`, `leaves.js` | farmland; where trees and hedges stand; their shapes; their materials |
| `sky.js`, `light.js`, `orbit.js`, `guides.js` | sky and clouds; sun and shadows; camera; the tools' guides |

- **Laid crop** (from close-up and overhead photographs): a circle lies in concentric rings a board (0.9 m) wide, 2 degrees
  off the ring, and only its middle turns in to a whorl (`paint.rings()` in laymap.js). R in the lay map dips from 255 to
  224 at each join; `lapAt()` draws the line there, and anything above 127 still counts as flattened. Within the rings,
  stems lie in curved locks lapped over one another, each within 5 degrees of the lay (`layFan()` turns the painted locks
  and the real stalks alike). Half way between the lay at a lock and at the pixel is the chord of their arc: that bends it.
- **Standing crop, near to far**: `stalks.js` (dense, to 11 m), then `far-stalks.js` (to 95 m: 8 m patches, one geometry in
  random order, so fewer and broader plants with distance), over the height map, which sinks 30% between them. Stalks are
  up or down, nothing between: an earlier version leaned the edge stalks over the lay, and it looked wrong.
- **Strong gusts**: `bendOf()` in glsl/wind.js adds up to 22 degrees above a bend of 0.25 and leaves light wind alone. The
  dial is `strongPush`. The height map takes half of the extra, as a sheet would fold.
- **Rape** is cut out of a 17 cm ribbon in the fragment shader: buds, four-petalled flowers, pods, leaves.
- **Cost of the far stalks and rings** (ms a frame, 988 x 1113, against the version before, same minute): low 10.4 to 12.3,
  walls 12.9 to 14.8, laid 14.8 to 15.7, rape 16.4 to 18.7.
- **Speed before that** (ms a frame, 1027 x 1093, quality 1, same busy Mac): laid close 14.3 to 10.3, laid middle distance 13.8 to
  10.1, low 11.4 to 8.1, drone 13.7 to 9.9. From: tiles out of view skipped, a third of the leaves on plants beyond our own hedges, no
  detail worked out where it cannot show, guides sent to the GPU only when something moved.
- **Gotchas**: `#ifdef` looks only at what is above it, so a define made in a later chunk is silently off (it had hidden
  barley's awns and rape's flowers): `LIT` is now set on the material. Materials built by one function need
  `customProgramCacheKey`, or three.js gives them all the first one's program.
- `lab/render-check.js` compares 13 fixed views before and after a change. The split into modules changed none of them.

## 18. Smooth 3D, closer look at laid crop (2026-12-26)

- **Quality follows real drawing time.** `meter.js` asks the graphics chip how long a frame took. The governor used to go by the
  time between frames, but a browser hands out fewer frames to a window that is not in front (67 and 200 ms apart, even
  with 3D off), so it stripped the stalks away for no reason. Down a step above 14.5 ms; up only if the next step should
  fit in 11 ms, and four times as patient after a rise that had to be undone. Stalks grow and shrink into a new step.
- **Even pacing**: at most one frame in 12.5 ms, so a 120 Hz screen shows a steady 60 rather than a mix of 8 and 17 ms.
- **Ready before it is wanted**: `view.prepare()` compiles the shaders and draws one hidden frame, once the page has been quiet
  (not on phones or metered connections). 3D then opens in 20 to 40 ms. The ground is re-shaped only for a new crop.
- **Fewer triangles** (low view, thousands): 5,064 to 3,914. Near stalks come in 2 m tiles, so those out of view are
  skipped; half of them cast shadows, drawn broader; the far country is in 12 slices and its cores have a quarter of the faces.
- **Laid crop up close**: round stems, grain in the ears, dark gaps between locks, one stray in seventy. Real laid stems take
  on the painted floor's brightness by 9 m, so no ring shows where they end, and they stop short of the standing crop.
- **Outlines**: a wall vertex may slide 0.58 m to the outline (a grid square's diagonal). At 0.4 m some corners were left
  behind and circles had saw-tooth edges from the air.

- **Calmer gusts**: matched to footage, the swing back past upright left light and dark bands behind every puff, and the crop
  read as water. Now that swing is 40% as strong, puffs are fewer, broader (1.4) and weaker (0.8), and stalks side by side
  answer up to 0.3 s apart. The gust itself leans harder (0.74, was 0.62) and shows as one paler patch. The wind lab's
  match score against the footage is lower for it, on purpose.

- **Gotcha, there since the first stalks**: a geometry with no `normal` attribute is flat shaded by three.js without a word, whatever
  `objectNormal` the shader works out. Every stalk was lit as a face turned to the camera; laid ones went near black
  against the sun. The attribute is now listed (its values are not used). Also: a stem thinner than a pixel is sampled
  beside itself, so varyings that run -1 to 1 across it go far past that. Clamp them before raising them to a power.
- `lab/match-check.js` compares real stalks with the painted field they stand in for: `await matchCheck(x, z)`; 1 is a match.

- **No ripples, lasting gusts** (replaces "Calmer gusts" above and the wave model of section 15 as the default): any crest running
  across the wind, however soft, made the whole field read as water. `puffs()` is off (`puffPush` 0; the wind lab can
  still show it). Unevenness now comes from `streaks()`: long, ragged, lying along the wind, no swing back.
  A gust is no longer a bump that rolls past. Its front sweeps over a patch, it blows there for 5-10 s, dies away over
  3.5 s and returns after a lull, four times in about the same place before the wind picks another (`gustLast`,
  `gustLull`). `CC.wind.gustAt` is the one JavaScript copy; the sound and `lab/wind-check.js` both use it.
- **Gotcha**: the 3D canvas is made ahead of time, so it must start `hidden`, or it covers the flat view in black.

## Loading designs safely (2026-12-24)

Saved designs, files and share links all pass through `CC.migrate`, which drops
any object that could stop the field drawing. A new shape should list `needs`
(numbers it cannot be drawn without), `defaults` (stand-ins for the rest) and,
if numbers are not enough, `valid(o)`. Limits: 5000 objects, 16 symmetry folds.

Touch: tips avoid naming keys on touch screens. In the 3D reveal one finger
turns and two zoom; while drawing in 3D, two fingers move, zoom and twist.
