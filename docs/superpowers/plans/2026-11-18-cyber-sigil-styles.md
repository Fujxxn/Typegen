# Cyber Sigil Styles Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Cyber sigil gets styles (Blade, Precise, Thorn, Scroll, Web) picked on the Switcher (hold Tab) and variations picked on the Variant Switcher (hold Shift + Tab); a styled stroke grows thorns, curls or webbing fitted to the drawing.

**Architecture:** A stroke carries its style in `st.sty`. At glyph build the drawn strokes are linked once, `sigilGrowth` derives child strokes from them, and drawn strokes plus children are linked again and rendered through the unchanged Cyber sigil node chain. Children are flagged `grown` so they never change how a drawn stroke renders.

**Tech Stack:** Plain browser JavaScript (`brushes.js` is the `TGBrush(deps)` factory, `app.js` the app). Unit tests with `node:test` (Node 24). Visual rig run in the app served by the `typegen` dev server (`.claude/launch.json`, port 5173).

**Spec:** `docs/superpowers/specs/2026-11-18-cyber-sigil-styles-design.md`

## Global Constraints

- This folder is not a git repository. Where a plan would commit, run the task's tests instead. Before Task 1, copy `brushes.js`, `app.js`, `index.html` to `backups/pre-sigil-styles-2026-11-18/` (the project's existing convention).
- A stroke with no `sty` on a `flow` brush renders exactly as it does today. A drawn stroke's link (`load`, `budget`, `room`, `roomW`, `webs`, `join`, `host`, `pts`) is identical with and without children present.
- The Cyber sigil preset's nodes and params do not change. No `brushVersion` step (the spec allowed one; nothing needs migrating).
- Names in UI text, help and comments: **the Switcher** (hold Tab), **the Variant Switcher** (hold Shift + Tab).
- Styles apply to every brush with a `flow` node (`flowOf` in app.js), not only `id: 'cybersigil'`.
- Style ids and variants, first variant is the default: `thorn`: `spike`, `hook`, `cross` · `scroll`: `hook`, `spiral`, `pair` · `web`: `lobes`, `cells`, `membrane`. `''` is Blade. Precise is `st.pc = 1`, never a `sty` value.
- `st.sty` format `style|variant|amount`, amount 0 to 1, default `0.6`. It must keep matching the save filter `^[\w.|-]{1,80}$` (app.js line 70).
- At most 250 children per glyph, and drawn + children at most 400 (the `measureStructure` limit).
- Growth never crosses a drawn stroke, leans the way its parent travels, and is denser near joints than on free runs.
- Geometry numbers in this plan are starting values. Task 8 tunes them by eye; unit tests assert properties, not exact coordinates.

## Review Focus

1. A glyph close to 400 strokes: growth thins out evenly across parents instead of stopping at one stroke, and thickness structure is still measured. (Task 3)
2. A stroke that loops and crosses itself, or a closed ring: its growth does not cross its own parent. (Task 3)
3. A tap or a stroke shorter than three widths: no children, no error. (Task 3)
4. A malformed `sty` (`'thorn'`, `'thorn|zzz|9'`, `'claws'` from Ribcage): falls back to the default variant, clamps the amount, or is treated as Blade. (Task 1)
5. Erasing, moving or undoing a styled stroke: its children go, move or return with it, because they are never stored. (Task 6)

---

## File Structure

- `brushes.js` — add `SIGIL_STYLES`, `parseSigilSty`, `sigilGrowth` (beside `linkStrokes`); teach `linkStrokes` / `measureStructure` about `grown` strokes; export the three names.
- `app.js` — `ui.sigilStyle`, `ui.sigilVar`, `ui.sigilGrow`; write `st.sty` on draw; two-pass build; the Switcher and Variant Switcher for flow brushes; strip row; remove Tab-for-Precise.
- `index.html` — help text for Tab / Shift + Tab on Cyber sigil.
- `_test/sigil-load.js` — loads `brushes.js` in Node. Create.
- `_test/sigil-growth.test.js` — unit tests. Create.
- `_test/sigil-styles.js` — in-app visual rig. Create.
- `_test/sigil-refs/` — the five references (`vine`, `ring`, `crescent`, `sword`, `needles` `.png`). Already in place.

---

### Task 1: Style parsing and the Node harness

**Files:** Create `_test/sigil-load.js`, `_test/sigil-growth.test.js`. Modify `brushes.js` (new code just above `findJoins`, near line 4023; export list on the last line).

**Interfaces:**
- Produces: `require('./sigil-load.js')` returns the `BR` object: it reads `../brushes.js`, evaluates it with `vm`, and calls `TGBrush({ clamp, circleContour, roundStroke, polyArea, smoothLoop })` with `clamp = (v, a, b) => Math.min(b, Math.max(a, v))` and the other four as stubs returning `[]` / `0`.
- Produces: `BR.SIGIL_STYLES` = `{ thorn: ['spike','hook','cross'], scroll: ['hook','spiral','pair'], web: ['lobes','cells','membrane'] }`.
- Produces: `BR.parseSigilSty(sty: string) -> { style, variant, amount } | null`.

- [ ] **Step 1: Write the failing tests**

```js
const test = require('node:test'), assert = require('node:assert');
const BR = require('./sigil-load.js');
test('parseSigilSty', () => {
  assert.deepEqual(BR.parseSigilSty('thorn|hook|0.3'), { style: 'thorn', variant: 'hook', amount: 0.3 });
  assert.deepEqual(BR.parseSigilSty('web'), { style: 'web', variant: 'lobes', amount: 0.6 });
  assert.deepEqual(BR.parseSigilSty('thorn|zzz|9'), { style: 'thorn', variant: 'spike', amount: 1 });
  assert.deepEqual(BR.parseSigilSty('scroll|pair|-2'), { style: 'scroll', variant: 'pair', amount: 0 });
  for (const s of ['', 'claws', 'claws|weave', undefined]) assert.equal(BR.parseSigilSty(s), null);
});
```

- [ ] **Step 2: Run** `node --test _test/sigil-growth.test.js` — expected: FAIL, cannot find `./sigil-load.js`.
- [ ] **Step 3: Write `_test/sigil-load.js`, then `SIGIL_STYLES` and `parseSigilSty` in `brushes.js`, and export both.**
- [ ] **Step 4: Run** `node --test _test/sigil-growth.test.js` — expected: PASS. Also run `node --test _test/` — the existing `material` and `lettering` tests still pass.

---

### Task 2: Grown strokes inside `linkStrokes`

**Files:** Modify `brushes.js` `linkStrokes` (lines 4047-4127) and `measureStructure` (from line 4137). Test: `_test/sigil-growth.test.js`.

**Interfaces:**
- Consumes: strokes are `{ pts: number[] (flat x,y), pr?: number[], w, seed, brush, kind?, sty?, pc?, grown? }`.
- Produces: a stroke with `grown: 1` (a) is never peeled or heeled (the two `TUNE.jointHeel` / `TUNE.jointPeel` blocks skip it), (b) adds nothing to any drawn stroke's `load`, `budget`, `room`, `roomW` or `webs`, whatever its width, (c) still gets its own `join`, `host`, and a `webs` entry for each place it meets a drawn stroke, so Melt can web its joints.

- [ ] **Step 1: Write the failing tests.** Helper `line(x0, y0, x1, y1, w, extra)` builds a 21-point straight stroke.

```js
test('a grown stroke leaves drawn links untouched', () => {
  const host = line(0, 0, 10, 0, 1), other = line(0, 3, 10, 3, 1);
  const kid = line(5, 0, 5, 2.6, 0.9, { grown: 1, kind: 'thorn' });   // as wide as the host on purpose
  const pick = k => ({ join: k.join, host: k.host, pts: k.pts, load: k.load, budget: k.budget, room: k.room, roomW: k.roomW, webs: k.webs });
  const before = BR.linkStrokes([host, other]).map(pick);
  const after = BR.linkStrokes([host, other, kid]);
  assert.deepEqual(after.slice(0, 2).map(pick), before);
  assert.deepEqual(after[2].join, [true, false]);
  assert.ok(after[2].webs.length >= 1);
});
test('a grown thorn is not peeled', () => {
  const host = line(0, 0, 10, 0, 1), kid = line(5, 0, 5, 3, 0.3, { grown: 1, kind: 'thorn' });
  assert.deepEqual(BR.linkStrokes([host, kid])[1].pts, kid.pts);
});
```

- [ ] **Step 2: Run** `node --test _test/sigil-growth.test.js` — expected: both new tests FAIL (links differ; pts were bent).
- [ ] **Step 3: Implement in `linkStrokes` and `measureStructure`.** In `measureStructure` a pair where exactly one stroke is `grown` records contact and a `webs` entry on the grown one only, ties nothing, and is left out of the drawn stroke's room search.
- [ ] **Step 4: Run** the same command — expected: PASS.

---

### Task 3: `sigilGrowth` core and the Thorn style

**Files:** Modify `brushes.js` (new function after `linkStrokes`; export). Test: `_test/sigil-growth.test.js`.

**Interfaces:**
- Consumes: `parseSigilSty`, the links from `linkStrokes(strokes)` (Task 2).
- Produces: `BR.sigilGrowth(strokes, links, opts?) -> child[]`, `opts = { cap?: number = 250, skip?: Set<stroke> }`. A child is `{ pts: number[] (flat), w, seed, brush, kind, grown: 1, parent: number (index into strokes) }`, with `brush` copied from the parent and no `sty`.
- Rules every style follows (Tasks 4 and 5 rely on them): no children from a stroke that has no valid `sty`, has `pc`, `fit`, `thread`, is in `opts.skip`, has `amount` 0, or is shorter than `3 * w`. Children are deterministic from the parent's `seed`. A child that would cross a drawn stroke (its own parent included, away from its root) is shortened to stop `0.5 * w_child` short, and dropped if that leaves it under `1.5 * w_child` long. When more than `cap` children would result, each parent keeps the same share, rounded, never below 1 while `cap >= parents`.
- Thickness and count: `t = clamp((w - 0.3) / 1.2, 0, 1)` (0 thin, 1 thick). Child `w = parent.w * mix(0.22, 0.38, t)`. Spacing along the parent `= parent.w * mix(2.2, 4.5, t) / max(amount, 0.05)`.
- Thorn: roots sit on the parent centre line on the **outside** of bends (spacing halves where curvature is high, doubles on straight runs), plus two extra at every joint the link reports. Length `parent.w * mix(3.5, 2.2, t)`. Each leans 25° toward the parent's direction of travel. Kind `'thorn'`. Variants: `spike` straight, 2 points; `hook` an arc turning 70° back toward the parent; `cross` a mirrored pair at each root, one per side. A free end of the parent (not joined) gets one `thread` child continuing it for `parent.w * 4 * amount`.

- [ ] **Step 1: Write the failing tests**

```js
const arc = (w, sty) => /* a quarter circle of radius 6 around (0,0), from angle 0 to 90°, 31 points */;
const grow = (S, opts) => BR.sigilGrowth(S, BR.linkStrokes(S), opts);
test('no style, no growth', () => {
  assert.deepEqual(grow([arc(1)]), []);
  assert.deepEqual(grow([arc(1, 'thorn|spike|0')]), []);
  assert.deepEqual(grow([{ ...arc(1, 'thorn'), pc: 1 }]), []);
  assert.deepEqual(grow([line(0, 0, 2, 0, 1, { sty: 'thorn' })]), []);          // shorter than 3 widths
  assert.deepEqual(grow([{ pts: [1, 1], w: 1, seed: 1, brush: 'cybersigil', sty: 'thorn' }]), []);   // a tap
});
test('thorns root on the parent, outside the bend, and repeat', () => {
  const S = [arc(1, 'thorn|spike|0.6')], kids = grow(S).filter(k => k.kind === 'thorn');
  assert.ok(kids.length >= 3);
  for (const k of kids) {
    assert.ok(Math.abs(Math.hypot(k.pts[0], k.pts[1]) - 6) < 0.5);              // root on the arc
    const n = k.pts.length; assert.ok(Math.hypot(k.pts[n - 2], k.pts[n - 1]) > 6);   // tip outside it
    assert.equal(k.grown, 1); assert.equal(k.parent, 0); assert.ok(k.w < 0.4 * 1);
  }
  assert.deepEqual(grow(S), grow(S));
});
test('thin strokes grow more, finer pieces than thick ones', () => {
  const thin = grow([arc(0.3, 'thorn')]).length, thick = grow([arc(1.5, 'thorn')]).length;
  assert.ok(thin > thick);
});
test('cross doubles, hook bends', () => {
  const spike = grow([arc(1, 'thorn|spike')]).filter(k => k.kind === 'thorn');
  assert.equal(grow([arc(1, 'thorn|cross')]).filter(k => k.kind === 'thorn').length, 2 * spike.length);
  assert.ok(grow([arc(1, 'thorn|hook')]).filter(k => k.kind === 'thorn').every(k => k.pts.length > 4));
});
test('growth never crosses a drawn stroke', () => {
  const wall = /* an arc of radius 7.2 around (0,0), same sweep, w 0.5, no sty */;
  for (const k of grow([arc(1, 'thorn'), wall])) assert.ok(!crosses(k.pts, wall.pts));
  const loop = /* a figure-of-eight, w 0.6, sty 'thorn' */;
  for (const k of grow([loop])) assert.ok(!crosses(k.pts.slice(4), loop.pts));   // away from its root
});
test('the cap spreads evenly and skip is honoured', () => {
  const S = Array.from({ length: 20 }, (_, i) => line(0, i * 9, 40, i * 9, 0.3, { sty: 'thorn|cross|1' }));
  const kids = grow(S, { cap: 60 });
  assert.ok(kids.length <= 60);
  for (let i = 0; i < 20; i++) assert.ok(kids.some(k => k.parent === i));
  assert.ok(grow(S, { cap: 60, skip: new Set([S[0]]) }).every(k => k.parent !== 0));
});
```

`crosses(a, b)` is a test helper: true when any segment of flat polyline `a` properly intersects any segment of `b`.

- [ ] **Step 2: Run** `node --test _test/sigil-growth.test.js` — expected: FAIL, `BR.sigilGrowth is not a function`.
- [ ] **Step 3: Implement `sigilGrowth` with the Thorn style and export it.** Curvature and the outside of a bend come from the parent's own points resampled every `0.5 * w`; joints come from `links[i].join` and `links[i].webs`.
- [ ] **Step 4: Run** the same command — expected: PASS.

---

### Task 4: The Scroll style

**Files:** Modify `brushes.js` (`sigilGrowth`). Test: `_test/sigil-growth.test.js`.

**Interfaces:**
- Consumes: the child shape and shared rules of Task 3.
- Produces, for `scroll`: at each **free** end of the parent (`links[i].join[e]` false) one curl child, kind `''`, a spiral that starts tangent to the parent's end and tightens. Its radius is `min(parent.w * mix(4, 2.5, t), 0.45 * room)` where `room` is the distance from the end to the nearest other drawn stroke; under `1.2 * parent.w` of room, no curl. Buds: on the **inside** of long bends, at the Task 3 spacing times 2, a small curl of half that radius. Variants: `hook` turns 200°; `spiral` turns 450°; `pair` is `hook` with every bud doubled (two curls from one root, opening opposite ways along the parent).

- [ ] **Step 1: Write the failing tests**

```js
const turn = pts => /* total absolute heading change along a flat polyline, in degrees */;
test('a free end curls, a joined end does not', () => {
  const free = grow([line(0, 0, 12, 0, 0.5, { sty: 'scroll|hook' })]);
  assert.equal(free.filter(k => turn(k.pts) > 150).length >= 2, true);          // both ends are free
  const host = line(12, -5, 12, 5, 0.5), into = line(0, 0, 12, 0, 0.5, { sty: 'scroll|hook' });
  const ends = grow([into, host]).filter(k => Math.hypot(k.pts[0] - 12, k.pts[1]) < 1);
  assert.equal(ends.length, 0);
});
test('spiral turns further than hook; pair doubles the buds', () => {
  const big = v => Math.max(...grow([line(0, 0, 12, 0, 0.5, { sty: 'scroll|' + v })]).map(k => turn(k.pts)));
  assert.ok(big('spiral') > big('hook') + 150);
  const buds = v => grow([arc(0.5, 'scroll|' + v)]).filter(k => Math.hypot(k.pts[0], k.pts[1]) < 6.3 && turn(k.pts) > 90).length;
  assert.ok(buds('pair') >= 2 * buds('hook') - 2 && buds('pair') > buds('hook'));
});
test('a curl fits the room it has', () => {
  const wall = line(13.5, -5, 13.5, 5, 0.5);
  for (const k of grow([line(0, 0, 12, 0, 0.5, { sty: 'scroll|spiral' }), wall])) assert.ok(!crosses(k.pts, wall.pts));
});
```

- [ ] **Step 2: Run** `node --test _test/sigil-growth.test.js` — expected: the three new tests FAIL (no children for `scroll`).
- [ ] **Step 3: Implement the Scroll style in `sigilGrowth`.**
- [ ] **Step 4: Run** the same command — expected: PASS.

---

### Task 5: The Web style

**Files:** Modify `brushes.js` (`sigilGrowth`). Test: `_test/sigil-growth.test.js`.

**Interfaces:**
- Consumes: the shared rules of Task 3; `links[i].room` / `frac` (distance to the nearest stroke running alongside, per fraction of the stroke).
- Produces, for `web`: wherever another drawn stroke runs within `reach = parent.w * mix(10, 6, t)` of the parent, bridge children from the parent's centre line to that neighbour's centre line, kind `'body'`, each a shallow arc bowing toward the parent's start, spaced at the Task 3 spacing. A stroke with no neighbour in reach gets no bridges. Variants: `lobes` bridge `w = parent.w * 0.38`, bow 0.25 of its length; `cells` straight bridges at an even spacing fitted to a whole number over the shared run, plus one `thorn` child (a finial, length `1.5 * parent.w`) continuing each bridge past the neighbour's far side; `membrane` bridge `w = parent.w * 0.12`, kind `'thread'`, bow 0.4, spacing times 0.6. `lobes` and `membrane` add needles: `thread` children radiating past the neighbour, one for every third bridge.

- [ ] **Step 1: Write the failing tests**

```js
const onLine = (x, y, s) => /* distance from (x,y) to flat polyline s.pts */;
test('bridges span the gap and land on both strokes', () => {
  const a = line(0, 0, 20, 0, 0.5, { sty: 'web|lobes' }), b = line(0, 3, 20, 3, 0.5);
  const br = grow([a, b]).filter(k => k.kind === 'body');
  assert.ok(br.length >= 3);
  for (const k of br) { const n = k.pts.length; assert.ok(onLine(k.pts[0], k.pts[1], a) < 0.25 && onLine(k.pts[n - 2], k.pts[n - 1], b) < 0.25); }
});
test('alone, or out of reach, nothing is bridged', () => {
  assert.equal(grow([line(0, 0, 20, 0, 0.5, { sty: 'web' })]).filter(k => k.kind === 'body').length, 0);
  assert.equal(grow([line(0, 0, 20, 0, 0.5, { sty: 'web' }), line(0, 30, 20, 30, 0.5)]).length, 0);
});
test('cells are evenly spaced with a finial each; membrane is hair-thin', () => {
  const pair = v => [line(0, 0, 20, 0, 0.5, { sty: 'web|' + v }), line(0, 3, 20, 3, 0.5)];
  const cells = grow(pair('cells')), xs = cells.filter(k => k.kind === 'body').map(k => k.pts[0]).sort((p, q) => p - q);
  const gaps = xs.slice(1).map((x, i) => x - xs[i]);
  assert.ok(Math.max(...gaps) - Math.min(...gaps) < 0.05);
  assert.equal(cells.filter(k => k.kind === 'thorn').length, xs.length);
  assert.ok(grow(pair('membrane')).every(k => k.kind === 'thread' && k.w <= 0.5 * 0.13));
});
```

- [ ] **Step 2: Run** `node --test _test/sigil-growth.test.js` — expected: the three new tests FAIL.
- [ ] **Step 3: Implement the Web style in `sigilGrowth`.**
- [ ] **Step 4: Run** `node --test _test/` — expected: every test PASSES.

---

### Task 6: Wire growth into the app

**Files:** Modify `app.js`: `ui` (line 164), stroke creation (lines 1382-1388), glyph build (lines 543-577). Create `_test/sigil-styles.js`.

**Interfaces:**
- Consumes: `BR.SIGIL_STYLES`, `BR.sigilGrowth`, `BR.linkStrokes`.
- Produces: `ui.sigilStyle` (`''`, `'precise'`, `'thorn'`, `'scroll'`, `'web'`; default `''`), `ui.sigilVar` (`{ thorn: 'spike', scroll: 'hook', web: 'lobes' }`), `ui.sigilGrow` (`0.6`). `preciseOn()` becomes `ui.sigilStyle === 'precise'`; `ui.precise`, `preciseKey`, `preciseHeld` are removed here and their Tab handlers in Task 7.
- Produces: on stroke creation with a flow brush, `st.pc = 1` when `preciseOn()`; otherwise, when `ui.sigilStyle` is a key of `BR.SIGIL_STYLES` and `st.kind` is `''`, `'body'` or `'spindle'`, `st.sty = [style, variant, amount].join('|')`.
- Produces: in the build, after `links = BR.linkStrokes(real)`: `grown = BR.sigilGrowth(real, links, { cap: Math.min(250, 400 - real.length), skip })` where `skip` holds the stroke in hand while `drag` is set. When `grown.length`, link `real.concat(grown)` again and render from that list and those links; `prepareHeels` runs on the final list; a child takes its parent's place in `orderOf`. The grown list is cached per glyph on a signature of every `real` stroke's `pts`, `w`, `seed`, `sty`, `pc`, `kind`, and reused when the signature matches.
- Produces: `window.sigilStyleTest({ style, variant, w, amount, gestures?, keep? })` in `_test/sigil-styles.js`, modelled on `ironTest` in `_test/iron.js`: draws fixed gestures into glyph 69 with pointer events using `brush:cybersigil`, then `window.sigilShow()` displays the glyph enlarged. Default gestures: one long S carrier, two blades leaving it, one stroke running alongside it, three strokes meeting at a point.

- [ ] **Step 1:** Start the `typegen` dev server, load `_test/sigil-styles.js` in the page, and record a baseline: `sigilStyleTest({ style: '' })`, then save `typegen.gpath(69)`'s path data as text. This is the "old drawings do not change" reference.
- [ ] **Step 2: Implement the `ui` fields, stroke creation and two-pass build.**
- [ ] **Step 3: Check Blade is unchanged.** Run `sigilStyleTest({ style: '' })` again — expected: path data identical to the Step 1 text.
- [ ] **Step 4: Check growth appears and follows its parent.** Run `sigilStyleTest({ style: 'thorn' })` — expected: `typegen.font.glyphs[69].strokes.length` equals the number of gestures (children are not stored) and the rendered glyph shows spikes. Erase one styled stroke with the eraser tool: its spikes go. Undo: they return. Move a styled stroke: the spikes move with it.
- [ ] **Step 5: Check the live draw.** While dragging a new styled stroke no growth shows on it; on release it appears. Console shows no errors.
- [ ] **Step 6: Run** `node --test _test/` — expected: PASS.

---

### Task 7: The Switcher, the Variant Switcher and the strip

**Files:** Modify `app.js`: Tab handlers (lines 4749-4784), `ribHudOpen` neighbourhood (line 4665), strip (lines 3617-3624), cursor label (line 934), blurb (line 4795). Modify `brushes.js` preset comment (line 5685). Modify `index.html` help (line 253).

**Interfaces:**
- Consumes: `wingHud`, `wingHudDraw`, `wingHudClose`, `wingHudStep` (unchanged); `ui.sigilStyle`, `ui.sigilVar`, `ui.sigilGrow` (Task 6).
- Produces: `SIGIL_STYLE_LIST` and `SIGIL_VARIANTS` in the `wingHud` row shape `[id, name, text, svg]`, with these names and texts:
  - Blade — "The plain blade. Nothing is added."
  - Precise — "The plain blade, kept exactly where you draw it. For tracing a picture."
  - Thorn — "Spikes on the outside of bends and where strokes meet." Variants: Spike "Short and straight." · Hook "Thin arcs that curve back." · Cross "A spike on each side."
  - Scroll — "Free ends curl into hooks; small curls bud off long bends." Variants: Hook "An open hooked end." · Spiral "A tighter, full curl." · Pair "Two curls from one point."
  - Web — "Bridges to the stroke alongside, leaving cells between." Variants: Lobes "Fat bridges, round holes." · Cells "Even dividers, a finial outside each." · Membrane "Hair-thin bridges, stretched holes."
- Produces: `sigilHudOpen(sub: boolean) -> boolean`. With a flow brush in hand and the brush tool: `sub` false opens the Switcher titled "Cyber sigil style" over `SIGIL_STYLE_LIST`, `pick` sets `ui.sigilStyle`; `sub` true opens the Variant Switcher titled "<Style> variation" over that style's variants, `pick` sets `ui.sigilVar[style]`; for Blade and Precise it opens with one row "No variations". `keys` text: `scroll to switch<br><kbd>Tab</kbd> style &nbsp; <kbd>Shift</kbd><kbd>Tab</kbd> variation`. `preview` is `sigilPreview(cvs, id)`, built like `ribPreview`: it renders a fixed three-stroke sample with that style or variation through `BR.linkStrokes`, `BR.sigilGrowth` and `BR.evalBrush`.
- Produces: in the keydown handler the flow-brush branch calls `sigilHudOpen(e.shiftKey)` instead of setting `preciseKey`; the two `preciseKey` keyup / blur listeners are deleted.
- Produces: on the strip for a flow brush, the Precise switch is replaced by a `choice` part titled "Style" over the five styles, and, when the style has growth, a `sliders` row "Growth" 0 to 1 step 0.05 bound to `ui.sigilGrow`. The cursor label shows the style's name when it is not Blade.
- Copy: `index.html` line 253 becomes two rows — `Tab with Cyber sigil`: "The Switcher: hold and scroll to pick a style (Blade, Precise, Thorn, Scroll, Web). It stays until you pick another." and `Shift Tab with Cyber sigil`: "The Variant Switcher: variations of the style in hand." The blurb becomes "Tribal and cyber-sigil blades. Hold Tab for styles, Shift + Tab for variations." The preset comment's Precise line names the Switcher instead of Tab-hold.

- [ ] **Step 1: Implement the lists, `sigilHudOpen`, `sigilPreview`, the handler change, the strip parts and the copy.**
- [ ] **Step 2: Check the Switcher.** With Cyber sigil in hand hold Tab — expected: the card opens beside the pointer with five rows; scrolling moves the lit row and the sample redraws; releasing Tab closes it; the next stroke uses the pick, and so does the one after.
- [ ] **Step 3: Check the Variant Switcher.** Pick Thorn, hold Shift + Tab — expected: Spike, Hook, Cross. Pick Hook, switch to Web and back to Thorn — expected: Hook is still picked. With Blade in hand — expected: one row, "No variations".
- [ ] **Step 4: Check Precise.** Pick Precise and draw a shaky line — expected: `st.pc === 1`, no `sty`, the line is not smoothed, the strip shows Precise lit. Tapping Tab no longer toggles anything.
- [ ] **Step 5: Check other brushes.** Ribcage: Tab still opens "Ribcage style". Wing blade: Tab and Shift + Tab unchanged. A brush with no flow node and no ribs: Tab still peeks the glyphs.
- [ ] **Step 6: Run** `node --test _test/` and read the browser console — expected: PASS, no errors.

---

### Task 8: Match the references by eye

**Files:** Modify `brushes.js` (the starting values in `sigilGrowth`), `_test/sigil-styles.js` (add `sigilStyleSheet()`), `brush-match-log.md` (new section "Cyber sigil styles").

**Interfaces:**
- Consumes: `sigilStyleTest`, `sigilShow` (Task 6); references in `_test/sigil-refs/`.
- Produces: `window.sigilStyleSheet()` — renders all nine variations at `w` 0.3 and `w` 1.2 on one canvas, labelled.

Pairing: Thorn/spike ↔ `crescent.png` · Thorn/hook and Thorn/cross ↔ `needles.png` · Scroll (all) ↔ `vine.png` · Web/lobes ↔ `sword.png` · Web/cells ↔ `ring.png` · Web/membrane ↔ `needles.png`.

- [ ] **Step 1:** For one pairing, write gestures of five to ten strokes that follow the reference's carrier lines (not its ornament), run `sigilStyleTest` with them, screenshot the render beside the reference.
- [ ] **Step 2:** List ten visible differences between render and reference. Fix them in `sigilGrowth` (numbers first, mechanism only when numbers cannot reach it). Re-render. Add a row to `brush-match-log.md`: what changed, what improved, what was reverted.
- [ ] **Step 3:** Repeat Steps 1-2 for each pairing until a round's ten differences are all matters of taste rather than of the genre's three rules (carrier, shallow growth that thins to a point, density at joints).
- [ ] **Step 3b: Holes in thick ink.** The spec asks for small holes punched where a thick stroke's mass is widest (crescent, sword). After the Thorn and Web rounds, add them for `t > 0.6`: one hole per joint of a styled stroke, diameter `0.35 *` the local ink width, never closer than its own diameter to the ink's edge. Use carve children routed through the build's existing `carves` list, or a `holes` contour, whichever leaves Blade output identical; record the choice in the log. Expected: `sigilStyleTest({ style: 'thorn', w: 1.2 })` shows holes at the three-stroke meeting point and none at `w: 0.3`.
- [ ] **Step 4: Mixed test.** One glyph using Thorn, Scroll and Web strokes at `w` 0.3 and `w` 1.2. Expected: it reads as one drawing; if a style's growth looks pasted on, its child thickness or taper is off the shared rule and is fixed there.
- [ ] **Step 5: Speed.** A glyph of 40 styled strokes — expected: releasing a stroke rebuilds in under 150 ms (`performance.now()` around the build), dragging stays smooth.
- [ ] **Step 6: Run** `node --test _test/` — expected: PASS (property tests must still hold after tuning; change a test only when the spec's rule changed, and say so in the log). Repeat Task 6 Step 3 — Blade output still identical to the baseline.
