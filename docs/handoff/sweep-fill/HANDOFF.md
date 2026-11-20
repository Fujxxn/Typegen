# Sweep & Fill — handoff

A drawing tool for tribal / blade-style vector shapes (sharp tips, sweeping curves, cut-outs). It lives inside **Typegen**, a browser font/lettering editor, but its geometry is self-contained and this folder runs on its own.

## The idea

Every edge of these designs is one long sweep, and every sharp tip is where two sweeps cross. So the user never draws a shape directly:

1. **Drag** draws a construction line. Each stroke becomes one clean curve (a C or an S; a closed loop becomes a smooth circle or egg). Ends are extended a little, and an end that stops near another line is joined to it, so pockets close.
2. **Click** inside a closed pocket and it fills. The fill outline is built from the **exact pieces of the lines between their crossing points**, not traced pixels. Tips are as sharp as the crossing; tails are as long and thin as the two lines are close.
3. **Edit live.** Fills remember their click point (`seed`) and rebuild whenever the lines change. Each line has a dot at the middle of each piece; drag it to bend the curve and every fill follows.
4. **Shift-drag** paint-fills every pocket crossed. **Alt-click** a pocket cuts it out; Alt-click a line deletes it. Clicking a fill again removes it.
5. **Mirror / Turns** copy lines, clicks and bends (symmetric and radial designs).

## Files

| File | What it is |
|---|---|
| `sweepfill.js` | The tool's geometry (pure, no DOM; browser global `SweepFill`, or `require` in Node). |
| `shapetool.js` | Curve fitting it depends on (`ShapeTool`): resampling, smoothing, hesitation removal (`despike`), simplest-curve fitting (`fitSimple`), smooth closed loops (`loopPath`). Load it before `sweepfill.js`. |
| `demo.html` | Standalone page using both files: draw, fill, paint, bend, delete, Mirror/Turns, undo, export SVG. Units are screen pixels. Serve the folder (e.g. `python -m http.server`) and open it. |
| `test.js` | `node test.js`: 9 checks (lens from two arcs, tips on the true crossings, refused clicks, end joining, bending, loops). |
| `typegen-integration.js` | How the tool is wired into Typegen's `app.js`, copied out for reference (not runnable alone). |

## Data model

- **Sweep (line):** `{ closed, core: [cubic...], ext, cubics: [cubic...] }`. A cubic is `[[x,y],[x,y],[x,y],[x,y]]`. `core` is the drawn curve (open lines only); `cubics` adds a straight extension of length `ext` at each end (`withExt` rebuilds it). Closed lines only have `cubics`.
- **Fill (Typegen path):** `{ closed: true, nodes: [{x, y, ix, iy, ox, oy}], fill: true, seed: [x, y], cut?: true }`. Each node has its incoming (`ix`,`iy`) and outgoing (`ox`,`oy`) handles; segment i is the cubic `node[i] -> node[i].o* -> node[i+1].i* -> node[i+1]`.
- **Lines inside Typegen** are stored as paths with `guide: true` (and `ext`), so they save, load and move with the glyph. They are never ink.
- **`px`** in every call = drawing units per screen pixel. It sets tolerances and the fill grid (cell = 0.7 px; at most 1800 cells per side).

## API (`SweepFill`)

- `sweepFromStroke(points, { px, smooth = 0.8, ext = 14 })` → sweep or `null`. `smooth` 0..1 (`ShapeTool.smoothness`) sets how much of the hand's wobble survives.
- `joinEnds(allSweeps, freshSweeps, reach)` → mutates in place. Free ends near another free end meet at their midpoint; ends near another line snap onto it. This includes loose ends already there that a new line comes near.
- `fillAt(sweeps, seed, { px })` → `{ path }` or `{ error }`. Errors: not inside any lines / on a line / the lines do not close round this spot / too small.
- `bendSweep(sweep, pieceIndex, t, [dx, dy])` → new sweep. The point at `t` moves by `d` with the least handle movement; neighbouring pieces stay smooth.
- `nearestLine(sweeps, point, reach)` → `{ si, k, t, d }` or `null`. `piecesOf(sweep)` → the drawn cubics.
- `mirrorSweep`, `turnSweep`, `withExt`, `bez`, `project`, `cross`, `piece`, `nodesToCubics`, `curveList`.

## How `fillAt` works

1. Flatten every cubic (64 steps) and draw it as walls on a grid (0.7 screen px a cell).
2. Flood-fill from the seed (4-connected). Reaching the grid border means the pocket leaks.
3. Trace the pocket plus its walls (Moore neighbourhood) to get the boundary in order.
4. Label each boundary point with the nearest curve (spatial hash), smooth the labels, group them into runs.
5. Each change of run is a corner. Neighbouring pieces of the same line share an end; otherwise solve where the two cubics cross (Newton). Then cut each run's exact sub-cubic between its two corners (de Casteljau).

## Results

The four references were redrawn as lines plus one click, in the real app with simulated mouse events. Score = overlap (intersection over union) with the reference picture.

| Reference | Lines + clicks | Careful hand | Relaxed hand (wobble, hesitations) |
|---|---|---|---|
| Pointed oval with round and egg cut-outs | 3 + 1, Mirror | 91.7% | 83.8% |
| Bat-style crest | 4 + 1, Mirror | 93.4% | 80.2% |
| Four-point star | 4 + 1, Turns ×4 | 97.6% | 82.5% |
| Tribal swoosh with claws | 8 + 1 | 88.9% | 81.3% |

## Known limits / open work

- Not tested by a person with a real mouse or tablet yet; all tests used simulated input.
- A pocket containing an island (a closed line fully inside it) fills without the hole; cut it out with Alt-click instead.
- `fillAt` is grid based (fine at 0.7 px, but slow on huge canvases); fills rebuild on a coarse grid while a line is being bent and finely after.
- Only one handle per piece (bend at the middle). End points are moved with Typegen's separate Edit points tool, or not at all in the demo.
- If a bend opens a pocket (it leaks), that fill keeps its last outline until the pocket closes again.
- Lines are not shown as ink in exports; only fills are.
