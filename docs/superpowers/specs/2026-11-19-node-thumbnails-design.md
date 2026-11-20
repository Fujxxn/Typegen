# Node thumbnails — design (short)

**Why:** node names and hints alone make it slow to tell the ~50 node types apart. A small picture of what each
node does to a stroke lets you pick one at a glance.

**What:** a thumbnail on every node in the brush graph (left of the header) and on every row of the add-node /
jump palette. The in/out type dots in the palette stay.

**Approaches considered**
- *Live render (picked):* run the real node on a fixed sample stroke and draw the result. Never goes stale, new
  nodes get a picture for free, and a graph node's thumbnail can follow its own settings.
- *Hand-drawn icons:* ~50 drawings to make and keep in step with the nodes. Rejected.
- *Thumbnail of the whole brush up to that node:* shows the graph, not the node, so the same node looks different
  everywhere and the palette has nothing to show. Rejected.

**How each kind is drawn** (sample: a hump that ends in a sharp corner and a straight leg)
- Stroke: the bare line. Output: a plain round line.
- Line effects: the node's line drawn with Round line, over the faint original.
- Make points: dots on the faint original.
- Draw the line: the node's own shape.
- Stamp on points: the stamp on Points along, over the faint original.
- Shape effects: the effect on a plain round line.

**Behaviour:** graph thumbnails use the node's settings and redraw as a slider moves; palette thumbnails use the
defaults. Pictures are cached by type + settings and painted a few per frame so opening the palette never stalls.

**Not doing:** thumbnails in the Processor panel; staged surroundings for nodes that read their neighbours
(Follow, Room, Join ends…) — on a lone sample stroke those look close to a plain line.

All of it lives in `nodes-ui.js` and `styles.css`; `brushes.js` is untouched.
