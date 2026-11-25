# PSD phase 1: open a PSD. Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The user's PSDs open in Typegen looking as Photoshop stored them, with a score for each file.

**Architecture:** `psd.js` (`TGPsd`, a factory, no DOM) reads a file by byte ranges into records, descriptors and pixels. `psd-map.js` (`TGPsdMap`, no DOM) turns records into Typegen layers, groups, masks, styles and adjustments. `app-psd.js` runs both in a worker, stores the pictures and puts the result in the design. `_test/measure/psd.js` scores every file against its own stored picture.

**Tech Stack:** classic scripts, worker from a factory's source, `DecompressionStream`, `OffscreenCanvas`, `node --test`.

**Spec:** `docs/superpowers/specs/2026-11-24-psd-led-design.md`, phase 1.

## Global Constraints

- The reader is written from Adobe's published file format document and the files themselves; no Adobe code.
- A file is never read whole; every size and count is checked against the file's length before anything is allocated.
- Unknown blocks are skipped and counted in `doc.notes`, never an error. A broken file fails with what and where.
- 1 PSD pixel = 1 px at 100% (`1 / Z100` unit). Colours convert through the file's profile to 8-bit sRGB.
- A cancelled or failed import changes nothing and deletes every record it stored. One undo step.
- Records an import stores carry `from: 'psd'` and `t`; only those are ever cleaned up (older than 7 days, unnamed by project, autosave and snapshots, at start-up).
- Private files: none of the user's PSDs, names or pictures is committed or sent anywhere; `training-data/psd/`, `passes/psd/`.
- Target: every file of the 24 opens; mean difference ≤ 3 and ≤ 2% of 32 px tiles over 12 for at least 18 of 24.

## Review Focus

1. A PSD cut short, or a PNG renamed `.psd`: a plain message, nothing changed (Task 1, 4).
2. A 1 GB file, and one with 573 layers: progress moves, Cancel works, memory returns (Task 4).
3. A layer with no pixels, one of one pixel, one wholly off the canvas, a hidden group with masks: all present, none drawn wrong (Task 2, 3).
4. The same file opened twice, undone, saved as a project and reopened on a fresh profile: same picture (Task 4).
5. A CMYK file with no profile, a 16-bit file, a grey file, a 32-bit one: open, with one line saying what was converted (Task 1).

---

### Task 1: `psd.js`, the reader

**Files:** Create `psd.js`, `_test/psd.test.js`, `_test/tools/make-psd.js` (writes small PSDs for tests: depth 8 / 16 / 32, RGB / CMYK / Gray, raw / RLE / zip / zip with prediction, PSD and PSB, groups, masks, clipping, tags).

**Produces:**
- `TGPsd.source(blob | Uint8Array) → { size, read(at, n) → Promise<Uint8Array> }`
- `TGPsd.open(source) → Promise<doc>`: `{ psb, w, h, depth, mode, channels, ppi, icc, guides: [{ axis, at }], light: { angle, altitude }, hasComposite, layers, tree, patterns, links, notes }`
- `doc.layers[i]`, bottom first: `{ name, id, l, t, r, b, channels: [{ id, at, size }], blend, opacity, fill, clip, visible, locked: { transparency, pixels, position, all }, label, mask, vector, ranges, section (0 layer, 1 open group, 2 closed, 3 end), groupBlend, tags: { key: { at, size } } }`
- `doc.tree`: nested `[{ layer, children? }]`, bottom first. `doc.tag(layer, key) → Promise<Uint8Array | null>`
- `doc.pixels(layer) → Promise<{ l, t, w, h, rgba } | null>`, `doc.maskPixels(layer) → Promise<{ l, t, w, h, data, outside } | null>`
- `doc.composite(side) → Promise<{ w, h, rgba }>` averaged down while read, on white
- `TGPsd.descriptor(u8, at = 0) → { value, end }`, `TGPsd.engineData(u8) → object`, `TGPsd.path(u8, w, h) → { subpaths: [{ closed, op, pts: [[ax, ay, x, y, bx, by]] }], invert, disabled }`
- `TGPsd.profile(icc, mode) → { name, toRgb(u8 planes, n, out) } | null`
- Parsers: `layerFx`, `text`, `smart`, `fill`, `stroke`, `adjustment`, `artboard` from a tag's bytes to plain objects.

- [ ] Tests first, on made files: header, resources, names (UTF-16), rects, blend, opacity, tree, masks with a default of 0 and 255, clipping, each compression × depth × mode gives the same pixels, PSB lengths, composite size and colour, descriptors of each type, engine data with nested dicts and escapes, paths, every parser, a sRGB and a matrix profile, a 4-channel table profile, cut files at 40 places all rejected without a hang, a bogus count rejected before allocating.
- [ ] Reads every file of the corpus: `node _test/measure/psd-read.js` lists files, layers, notes; none throws.

### Task 2: `psd-map.js`, PSD to Typegen

**Produces:** `TGPsdMap.plan(doc, { z: 30 }) → { name, boards, guides, groups, layers: [{ out (a layer as a project file holds it, without media), pixels: 'stored' | { fill } | { shape } | null, mask, live }], report: [{ layer, kind, says }] }`

- Blend names, with `psBlend` kept when Typegen lacks it and the nearest drawn: lbrn multiply, lddg screen, vLit / lLit hard-light, pLit overlay, hMix hard-light, dkCl darken, lgCl lighten, fsub difference, fdiv color-dodge, diss source-over.
- Pass-through groups: no `blend`; others `blend` as named, `source-over` for Normal.
- Pixel mask: outside 0 → `base: 'hide'`, op `m` v 1; outside 255 → `base: 'reveal'`, op `m` v 0 of the mask turned over. Density, feather (px / Z100), disabled → `on: false`.
- Styles per the spec's table, `Scl ` applied, `uglg` resolved to the document's light with `global: false`; size and distance limits in `layerfx.js` go to 9 units (250 px, Photoshop's own limit is 250 / 30000).
- Adjustments: levl, curv, hue2, brit + CgEd, nvrt, post, thrs, expA, vibA, blnc, blwh, mixr, selc; others reported. CMYK as the spec says.
- [ ] Unit tests on made files: each row above, nested groups two deep with masks, clipped layers on a group, artboards with their rects, a hidden layer, locks, fills, shapes with a stroke, text and smart object live data, the report.

### Task 3: drawing what has no pixels

**Files:** `psd-draw.js` (`TGPsdDraw`, OffscreenCanvas): solid / gradient (five kinds, stops with opacity, reverse, scale, angle, align) / pattern fills over a rectangle, shapes by path with their operations, fill, and stroke (inside, centre, outside, dashes, caps, joins), vector masks, vector with pixel mask together.
- [ ] Scene `psd-draw`: each drawn and checked at chosen pixels.

### Task 4: `app-psd.js`

**Produces:** `psdImport(file, { place: bool, at }) → Promise<report>`, File › Open PSD… and Place (and the existing Open / Place / drop taking `.psd` / `.psb`), a progress card with Cancel, Help › PSD report, *Make editable* for one-style text, look `psd` (`{ type, id }`), media-store cleanup.
- [ ] Scene `psd`: a made PSD opened (layers, groups, masks, clip, styles, blend, guides, boards pinned), drawn and compared with its own composite, undone in one step, saved as a project and reopened on an empty store, placed as one group with a mask, dropped, cancelled midway (store as before), broken file refused; Make editable on text; retouch drops `l.psd`, moving keeps it; cleanup removes only old marked records.
- [ ] `autoupdate.py`: each face's PostScript name in `/fonts` (`p`), with its test.

### Task 5: the measure

**Files:** `_test/measure/psd.js`: opens each file in headless Edge over a local server that serves only the listed files, scores, writes `passes/psd/`.
- [ ] `training-data/psd/files.txt` (the 24 and all). Score, look at the worst by eye, fix, repeat until the target or a listed cause with its phase.
- [ ] Docs, map, `check.js --full`, review, merge.
