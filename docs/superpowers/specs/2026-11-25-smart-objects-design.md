# Smart objects (PSD phase 2)

Part of `2026-11-24-psd-led-design.md`. What it is for: open a mockup, replace its artwork once, and every copy of it changes,
bent, turned and shaded as it was. And the same for anything drawn in Typegen.

## What the files hold (measured over 137)

| | |
|---|---|
| Smart object layers | 702, every source inside the file; 541 different sources, 161 layers share one with another |
| Sources | 408 layers hold a Photoshop file, 124 PNG, 86 JPEG, 76 PDF (Illustrator), 8 SVG; half under 1 MB, 43 over 20 MB, largest 251 MB |
| Photoshop files inside | 271 opened (those under 30 MB): all read; 211 have one layer, 51 up to five, at most 7; 33 smart objects inside them |
| Place | 653 upright, 49 turned, 14 mirrored, none in perspective |
| Warp | 443 none, 236 a 4 × 4 grid that bends nothing, 23 a bent one; no named styles |
| Smart filters | 109 layers: phase 6; until then such a layer says what is lost before it goes live |

## Decisions

1. **A source is a design or a picture.** `font.design.sources[id] = { name, w, h, pic?: media id, file?: media id, design?: {…} }`.
   `design` is a nested design (layers, groups, boards, its own sources), w × h its page. `pic` is a picture; `file` the original
   file (PSD, PDF, SVG, JPEG) for Export and for opening later. Sources no layer names go when the project is saved.
2. **A smart object is a kind of layer.** `defineKind('smart')`: a box layer, `l.smart = { src }`, with everything a box layer has
   (turn, slant, four corners, the 4 × 4 warp, mask, Layer Style, modifiers, depth effects off). Painted from its source's
   picture: a nested design is drawn with `drawDesignLayers` at the size the layer is seen at, kept per source, size and
   content, so twelve copies draw it once. It is made through its copies' warps as any picture is (`texture` hook).
3. **The stored look stays until something changes.** A PSD's smart object opens as it does now: a picture with live data. The
   first Edit contents, Replace contents or Relink turns it, and every layer sharing its source, into smart layers, in one undo
   step: place and mirror from its quad, warp from its grid, filters named as lost first. Opening a file costs nothing more.
4. **Edit contents opens the source as its own design**, with a bar on top: the project's name › the source's name, Done
   (Esc or Ctrl S there) and Cancel. Editing is the ordinary design mode on the source's layers; nothing is special inside.
   Done is one undo step of the outer design. Undo inside is the inside's own. A picture opens as a design holding that picture.
   A Photoshop file is opened by `psdImport` then (it was not read before). PDF and SVG: SVG is drawn and opens as pictures;
   PDF keeps the stored picture and can be replaced, not edited (no PDF reader here).
5. **Replace contents** takes a picture, a PSD, a project, or the layers on the clipboard. It is fitted as Photoshop does: the same
   scale, the middle kept, so a picture of the same size lands exactly; another shape is fitted inside and said so.
6. **Nesting** up to 8 deep; a source can never hold itself (checked when pasting, replacing and loading).
7. **The outer design's undo** holds sources once, not per step: a step stores a source's text only when it changed
   (the snapshot names the version). Without this a 30 MB mockup would be copied into every step.

## In the app

- Layer › Smart objects and the layer menu: Convert to smart object (Ctrl Alt Shift G was free; checked against `registries.md`),
  New via copy (a source of its own), Edit contents (also double-click, Enter), Replace contents…, Export contents…, Relink to
  file… (the desktop program: the file is watched and read again when it changes; in the browser: picked again), Convert to
  layers, Rasterize.
- The Layers row shows a corner mark on the thumbnail; the status says the source and how many copies share it.
- Duplicate, Ctrl J, Alt drag and paste share the source. Paste into another project carries it.
- Any layer can go in: brush drawings with their locks and engines, text, shapes, 3D frames, wildstyle, masks, adjustments.
- Project files: sources are in `design.sources`, their pictures beside the others; an older Typegen keeps the layer untouched
  (`unknown` kind) and shows its last picture.
- SVG export draws it as a picture, as it does for a picture layer. Every export is drawn from the source, sharp at any size.

## Files

`smart.js` (no DOM: clean, cycles, quad → box + turn + corners, grid → `l.mesh`, what each copy needs), `app-smart.js` (the kind,
making, editing, replacing), hooks in `app-psd.js`. Reading `font.design` in about 250 places is what makes "a design inside a
design" risky, so Edit contents swaps `font.design` for the source's and back, the one place that does, and everything that
keeps the outer one's state (selection, undo, pixel selection, view, autosave) is put aside in one object, `SMART.out`.
Autosave while inside saves the whole project with the source as it stands.

## Checks

- `node --test _test/smart.test.js`: clean, cycles, quads (turned, mirrored), grids, replace fitting.
- `ui.js smart`: made from a drawing, text, shape and 3D frame; three copies, one warped; edit inside, Done, all follow; undo,
  redo; Cancel; nested twice; autosave inside and reload; saved, reopened on an empty store; an older file; copy to another
  project; every way out of Edit contents (mode switch, open project, undo past it).
- `ui.js psd`: a PSD's smart object replaced and edited.
- `measure/psd.js --live`: the user's files with every smart object turned live, scored against the stored picture: what going
  live changes (target: mean ≤ 3 on those without filters).
- Speed: a 12-copy mockup pans at the speed of 12 pictures; Edit contents opens a 5-layer source in under 1 s.

## Not in this phase

Smart filters (6), perspective warp, linked files Photoshop would update by itself, PDF editing, named warp styles (none in the
files), smart-object stacks.
