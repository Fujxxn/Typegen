# Layers: Typegen against Photoshop 2026

Compared 2026-11-24; selections added the same day. Photoshop's side was read from files that ship readable with it: `Default Keyboard Shortcuts.kys`
(every layer command and key), `TypeLibrary.tlb` (the layer, mask, group and adjustment terms), the Adjustments panel's
descriptors (`Required/UXP/com.adobe.photoshop.adjustments-panel/js/adjustments.js`), `Delete All Empty Layers.jsx`,
`Flatten All Masks.jsx` and Generator's `getDocumentInfo.jsx` (how groups are records in a flat list:
`layerSectionStart / Content / End`). `Photoshop.exe` was not decompiled and no Adobe code was copied: names, keys and
behaviour are Photoshop's, the code is Typegen's own.

## What blocked work, and is now built

| # | Missing | What could not be done | Now |
|---|---|---|---|
| 1 | More than 200 layers | Undo, autosave and reopening read back 200 layers and dropped the rest, silently | Limit 20,000 |
| 2 | Groups | No moving, hiding, fading or blending a set as one; long lists unmanageable | Nested groups: Pass Through or any blend, opacity, mask, hide, lock, fold, drag in and out, duplicate, clip to a group |
| 3 | Layer masks | Nothing could be hidden without destroying it (only model-made masks, only on pictures) | On every layer, adjustment and group: brush, gradient, rectangle, ellipse, lasso, keep only, invert, feather, density, disable, apply |
| 4 | Adjustment layers | Colour could only be changed layer by layer, with no Levels or Curves | All fifteen colour adjustments except Color Lookup |
| 5 | Merge, stamp, rasterize | Layers could never be made one | Merge layers / down / group / visible, stamp, rasterize; plain drawings merge as drawings |
| 6 | Free Transform of several | Several layers could not be scaled or turned together | Ctrl T on a selection or group |
| 7 | Align, distribute | Only by eye or snapping | Eight buttons on the options bar; a group counts as one |
| 8 | Clipped layers' blend | A clipped Multiply or Screen layer drew as Normal: no shading inside a shape | Blends with its base |
| 9 | Copy and paste of several | Ctrl C took one layer | All, with their groups |
| 11 | Pixel selections | No way to say which pixels: no cut-outs, local corrections or masks from a shape or colour | Marquees, lassos (polygonal, magnetic), Object, Quick, Wand and Brush selection, the Select menu, Select and mask; feeding masks, adjustments, Layer via copy / cut, Fill and Content-aware fill |
| 10 | Stacking keys | Bring forward / to front had no keys | Photoshop's keys, and a Layer menu |

## Known differences

- Free Transform of several scales in proportion and turns; it does not stretch one way or skew.
- Masks have hide / reveal at any opacity; there is no painting on one with filters, and no separate vector mask.
- SVG: an adjustment layer makes the whole export one picture; a masked layer, or a group that blends, fades or is masked, goes in as a picture.
- Hue/Saturation has no per-colour ranges; Gradient Map has two colours; Color Balance, Vibrance, Selective Color and Black & White follow the documented behaviour, not Adobe's exact numbers.

## Still missing (slows work, does not stop it), most useful first

1. PSD in and out (no handoff to or from Photoshop with layers).
2. Moving selected pixels directly with the Move tool (Layer via cut does it in two steps); hair refinement in Select and mask; Sky and Focus area.
3. The other ten blend modes (Linear Burn, Linear Dodge, Vivid / Linear / Pin Light, Hard Mix, Subtract, Divide, Darker / Lighter Colour, Dissolve).
4. Smart object instances (one source, many copies that follow it).
5. Blend If.
6. Partial locks (transparency, position).
7. Layer comps; linked layers; layer search and colour labels on layers.
