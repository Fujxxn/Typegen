# Groups and order of strokes (Illustrator's), design mode

**Why.** Strokes of a drawing should select, group and stack the way objects do in Illustrator: one smooth system.

**Reference.** Illustrator 2025 on this machine: `Illustrator Defaults.kys` (Group Ctrl G, Ungroup Ctrl Shift G, Ungroup All
Alt Shift G, Ctrl / Ctrl Shift with [ ], Paste in Front / Back Ctrl F / B, Next Object Above / Below Ctrl Alt ] [) and its menu
text (Arrange, Isolate Selected Group, Exit Isolation Mode, Back one level, Send to Current Layer).

**What is built** (app-strokes.js, app-strokegroups.js)
- Box select (Move tool): a drag from empty space, also inside a drawing's own bounds, takes every stroke it touches, whole
  groups; Shift turns them on or off. A box that reaches several layers or any non-drawing layer selects layers, as before.
- Groups nest: `st.sg` / `pt.sg` = the ids of the groups it is in, outermost first, joined with `/`. Saved with the stroke, so
  it survives copy, undo, moving to another layer. Grouping gathers the members at the topmost one's place, as Illustrator.
- Isolation: double-click a group; the rest is veiled and can't be picked; a bar shows Layer › Group with a back arrow. Esc, a
  double-click outside, or another layer leaves. What is drawn or pasted inside joins the group.
- Order has two modes (the user asked for both), a switch in Arrange, kept in this browser; default All layers:
  - **All layers**: against pictures, text, other drawings. Part of a drawing first becomes a layer of its own with the same
    look (one undo step). A step forward / backward passes one layer. It stays in its layer group and artboard.
  - **This drawing**: among the strokes of the drawing (pen paths among pen paths: they are always painted over strokes). A
    one-colour drawing shows it only with cuts, looks, Wildstyle. Inside isolation this mode always applies.
- A reordered stroke keeps its place in the seed deck (`st.di`), so its design does not change when it moves in the stack.

**Approaches.** 1 across layers; 2 within the drawing; 3 a colour per stroke (left out: changes paint, materials, export).
Picked by the user: 1 and 2.

**Not built.** Groups of strokes are not rows in the Layers window. Layer groups are app-groups.js.
