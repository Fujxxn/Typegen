# Cyber sigil brush: match log

Goal: redraw the tribal reference image with the Cyber sigil brush and get as close to a pixel match as possible.

Score = overlap of my shape and the reference (intersection / union). 100% would be identical.
Two scores are tracked every cycle:

- **A, one thickness**: each blade is one stroke with a single thickness.
- **B, with thickness along the stroke**: same strokes, plus thickness varied along each one, within what pen
  pressure or the Thickness tool allows (5% to 300%).

Ceiling = the same strokes drawn as plain round lines with the exact measured thickness. No brush can beat it
without a change to how strokes are measured or rendered.

## Settled before this log (do not revisit without new evidence)

| Decision | Evidence |
|---|---|
| Heavy metaball webbing between blades is wrong for this image | Tried three times; each cost 2 to 9 points (extra fill along blades, not just at joins) |
| Bigger root flare (bulb 1.6 to 1.8) does not help | 82.5% and lower against 83.2% baseline |
| Needle tip node (fixed-length point) scores the same as a proportional taper | 83.0 to 83.3% against 82.7%; kept as a node, not as a fix |
| Random thorns grown by the brush cannot recreate a specific image | Redraw fell apart; Branches is parked unplugged |
| Smoothing must not move the line far | Allowing ~1 cell of drift dropped the redraw to 55%; now capped near a quarter cell |
| A blob at the start of every stroke is not acceptable | User feedback: strokes must be clean blade arcs |
| Thickness along a liquid stroke is random (no link to bends or ends) | Correlation 0.10 and 0.06 in the measurements |

## Known tension

The reference's blades are thick at the root (they are buried in the body). A brush that makes every stroke thick
at the start looks like a blob when the stroke stands alone. Fix to try this round: keep an end thick only when it
actually sits inside another stroke.

## Cycles

| # | Change | A | B | Ceiling | Kept? |
|---|---|---|---|---|---|
| start | Brush as shipped last turn (clean blade, pointed both ends, light smoothing) | 76.7% | not valid (script produced blobs) | 91.0% | baseline |
| 1 | Measuring: keep hairlines (no clean-up pass), sample every 2 px. Brush: an end that sits inside another stroke stays thick instead of tapering (Taper `joined`). Round line drawn finer for thin lines | 75.5% | 81.3% | 91.6% | yes |
| 2 | Measuring: fixed a half-pixel error (points were at pixel corners, not centres; thickness was half a pixel off). Offsets 0.5 / 0.25 / 0.1 / 0 tried, 0.1 is best | 75.8% | 82.7% | 95.3% | yes |
| 3 | Reviewer #1: blades right width but shifted sideways 1 to 2 px, hairlines doubled (smoothing moving clean lines); ink webs missing at joins. Fix: Smooth now measures how shaky the line is and only corrects that much. New node Joined ends, feeding a Metaball, for webbing at joins only | 80.0% | 91.1% | 95.3% | yes |
| 3b | Join webbing strength: size 1.0 / blend 0.5 costs 6 points (85.2%). Sizes 0.6 to 0.9 make no difference either way (91.1%). Set to 0.85 / 0.25, length 0.7 | 80.0% | 91.1% | 95.3% | kept light |
| 4 | Measuring at 2x resolution (sub-pixel centre lines). Thickness offset calibrated: 0.3 / 0.1 / -0.1 / -0.3 tried, -0.1 kept | 80.9% | 92.7% | 95.6% | yes |
| 5 | Reviewer #2: roots consistently too thin and outer halves too fat with one thickness; stubs and hairlines too fat; bulbous tips in B. Fix: Taper profile start 0.45 / end 0.8 / curve 0.75 (nine combinations scored; curve 1.0 and end 1.0 are worse), Bulb ends limited to joined ends at 1.25, thickness edits no longer pushed to 300% at needle tips | 82.7% | 92.1% | 95.6% | yes |
| 6 | Measuring: snap each centre-line point to the thickest spot beside it (a thinned skeleton can sit a pixel off-centre). Add one dab of the brush at each meeting point of blades (the pad of ink there is wider than any single blade). 27 strokes + dabs | 87.5% | 95.7% | 98.0% | yes |
| 6b | Without the dabs: A 65.9% (before a fitting bug was fixed), B 94.2%, ceiling 97.5%. Dabs are worth about 0.5 to 1.5 points | | | | dabs kept |
| 6c | Bug: a very short stroke is all taper, so matching its average thickness asked for an absurd width (A fell to 75.2%). Thickness now capped at 1.5x the blade's real widest point | 87.5% | 95.7% | 98.0% | yes |
| 7 | Probe: with Smooth switched off, B is 97.9% (ceiling 98.0%). Smooth was the whole remaining gap in B. Thickness blur inside Smooth cut from 34 passes to 3 | | 96.3% | 98.0% | blur cut kept |
| 7b | Tried making Smooth adaptive (measure the shake, correct only that much). REJECTED: it only detects fine jitter, so slow hand wobble came straight back (shaky-stroke test turned lumpy again). Slow wobble cannot be told apart from an intended curve. Smooth stays a fixed-strength setting; do not retry adaptivity | 89.7% | 96.3% | 98.0% | reverted |
| 7c | With one thickness, picking 85% of the average-matching thickness scores better (0.8 to 0.9 all about 89.5%; 1.0 gives 87.5%) | 89.7% | | | yes |
| 8 | Reviewer #3: a round disc on the right arm (a two-point stroke given an oversized thickness), hairlines fat because they were chained into one stroke with a blade. Fix: cap thickness at 1.1x the blade's widest point; cut strokes where a hairline meets a blade | | | | see 8b |
| 8b | First version of the hairline cut also cut the needle tip off every blade (47 strokes, A fell to 82.0%). Now only thin runs longer than 30 px count as hairlines (35 strokes) | 89.0% | 97.5% | 98.0% | yes, neutral |
| 9 | Thickness offset re-checked after snapping (0.1 and 0.3): ceiling 98.0% and 97.4%. No gain | | | 98.0% | no change |

## Where it stopped

| Setting | A, one thickness | B, with thickness along the stroke |
|---|---|---|
| Smooth 0.85 (the preset: clean sweeps from a shaky hand) | 86.9% | 90.9% |
| Smooth 0.15 (careful tracing) | 89.0% | 97.5% |
| Ceiling (plain round lines, exact thickness) | | 98.0% |

Stopped after cycle 9: the last three cycles moved every score by half a point or less.

What the remaining error is, per reviewer #3:

- **Ceiling, 2%**: small wedges of ink at inside corners (largest: where the body ring meets the tail), three hairlines sitting about one pixel off, one tip slightly short.
- **B, a further 0.5%**: slight over-thickness at hairline junctions and a few short tips.
- **A, about 9% more**: one thickness per blade cannot place each blade's own belly; roots and counters end up over-filled.

Not reached: 100%. Getting past 98% needs something that is not a stroke (exact outlines), i.e. image tracing.

## Correction (found while exporting the redraw as a project file)

The "dab at each meeting point" from cycle 6 was not 21 dabs, it was 359: the measuring script put one at every
small fork of the skeleton, including spurious forks along blade edges. Scores from cycle 6 onward were inflated,
the one-thickness score most of all. Dabs are now placed only where three or more blades meet (21 of them).

| Setting | A, one thickness | B, with thickness along the stroke |
|---|---|---|
| Cyber sigil preset (Smooth 0.85) | 78.6% | 86.1% |
| Cyber sigil — precise preset (Smooth 0.15) | 82.6% | 97.0% (96.7% at the project file's scale) |
| Ceiling | | 97.6% |

Without any dabs: B 96.9%, ceiling 97.5%. The dabs are worth about 0.1 point; they are kept (21) but do not matter.
The one-thickness score is back to the ~83% plateau measured in three earlier rounds; the 89% figures were an artefact.

## Strokes that interact (after the user reported the presets "don't work" when drawn by hand)

Reference for the idea: The Well Tarot's Blender node build ("Create the most lethal Cyber Sigil Generator with nodes!"),
as described by a browser project that credits it: lines are thickened, put on a grid, blurred, and the outline re-cut,
so tips become points and crossings stay webbed.

Test input from here on is a ROUGH attempt, not a perfect trace: 18 plain lines, one thickness each, a shaking hand,
no hairlines, no dabs, and strokes that should start on the body stopping slightly short of it.

| # | Change | Rough-attempt overlap | Kept? |
|---|---|---|---|
| R0 | Strokes not interacting (how the brush behaved before) | 56.8%: blades float apart, nothing connects | baseline |
| R1 | New Melt node (all ink in a glyph blurred and re-cut together) + stroke linking (an end inside or just short of another stroke joins it and stays thick) | 66.7%: connected and webbed, but body far too heavy and joined ends bulge out as knobs | yes |
| R2 | A joined end is never thicker than 80% of the stroke it joins (tucks inside it). Melt blur 0.7 -> 0.45. Thickness picked between a blade's average and widest instead of at its widest | 72.7% | yes |
| R2b | Melt blur 0.3 / 0.45 / 0.7: 72.5 / 72.7 / 72.7 (does not matter much). Taper end 0.6: 74.4 but fatter (extra ink up 40%). Taper curve 1.0: 69.6 | | blur 0.45, taper unchanged |

Still wrong in the rough attempt: the body's inner holes fill in (lines there are closer together than they are thick),
and the upper and lower halves do not connect where a short linking stroke was left out of the test input.

## Load and Room: thickness decided by the whole drawing

Problem left after R2: holes in the body filled in, and one thickness per stroke could not put each blade's widest
point in the right place. Both come from each stroke shaping itself without knowing the rest of the drawing.

Mechanism:

- **Load.** The drawing is treated as one connected structure. Cut it at a point and it falls into two parts; the
  smaller part is what that point carries. Thickness follows that. Tips carry nothing (needles), a long blade's root
  carries the blade (thick), the trunk carries most of the design (thickest). Closed loops cannot be cut in one place,
  so a loop is lifted to its heaviest point.
- **Room.** A stroke thins where another runs alongside, keeping a channel of white. A stroke it is joined to does not
  count near the joint (while the gap is just the two spreading apart from where they meet).

Check against the reference itself (1660 measured points): half-thickness rises steadily with load, from 0.023 cells
at load under 0.25 to 0.37 at load 6 to 8, then levels off around 0.3. Roughly 16-fold from tips to trunk.
Log-log correlation 0.41 over all points; the scatter is mostly hairlines that sit on loops.

| # | Change | Rough-attempt overlap | Kept? |
|---|---|---|---|
| R3 | Load + Room, first settings (reach 5.5, curve 0.5), thickness still picked per stroke | 71.8% | superseded |
| R3b | Same settings, ONE thickness for the whole drawing (1.1 / 0.9 / 1.3) | 44.5 / 51.6 / 42.1%: far too heavy, almost every point reaches full width | no |
| R4 | Settings refitted to the measured curve: reach 8, curve 0.8, one thickness 0.65 for everything. Eight combinations scored (61.2 to 73.1%) | **73.1%** | yes |
| R4b | Room gap 0 / 0.3 / 0.45 / 0.6 and Melt blur 0.25 / 0.45 / 0.7: all within 72.6 to 73.1% | | gap 0.45, blur 0.45 |

R4 scores the same as R2 (72.7%), but R2 needed a thickness picked by eye for each of the 18 strokes and R4 uses one
slider for the whole drawing. The holes in the body now stay open and the two halves connect.
Do not go back to a per-stroke Taper for this brush.
| R5 | Bug found by the in-app check: exactly at a joint the "ignore the stroke I am joined to" test failed, so Room squeezed the root of every joined blade to its minimum. Fixed. Also rounded off the corner where load peaks on a lone stroke | **73.6%** | yes |
| R5b | One thickness 0.6 / 0.65 / 0.7: 71.7 / 73.6 / 70.9%. Reach 10: 72.2%. Room gap 0.3: 73.4% | | 0.65, reach 8, gap 0.45 |

## Five mechanisms for the five differences (built, then measured one at a time)

Same rough attempt as above. "Before" = Load + Room + Melt everywhere, one thickness, no picture: 73.6%.

| # | Mechanism | Result | Verdict |
|---|---|---|---|
| 1 | **Junction budget**: side branches give up width to the line they grow from | 68.3% at 0.25, 72.0% at 0.10, 73.0% at 0.05: worse the stronger it is | REJECTED. In this reference short spurs are thick at the root; handing width down contradicts it. Left in the Load node as `branching`, default 0 |
| 1b | Loop lifting (suspected cause of the heavy body): 1.0 / 0.6 / 0.3 / 0 | 73.6 / 73.6 / 73.7 / 73.4% | Not the cause. Unchanged |
| 2 | **Magnetic tracing**: strokes snap onto the middle of the ink in the tracing image | First version (jump to deepest ink in reach) 72.5%: it jumped to fatter neighbours. Fixed to climb only the blade it is on: 74.0%; with Smooth held back on snapped strokes: 77.2% | KEPT. Smooth cap on snapped strokes 0.4 / 0.55 / 0.7 / 0.85 gives 80.7 / 79.2 / 77.4 / 77.4% (two sizes); 0.4 leaves kinks at every branch, so 0.55 is shipped |
| 3 | **Angle-aware webbing**: web only at joints, in proportion to the angle | 73.3% (was 73.6%). With everything else on: by angle 80.6%, everywhere 80.7%, off 80.1% | KEPT for character, not score: hard inside corners went from 13 to 24 (reference 18) |
| 4 | **Follow-through**: carry free ends on past where the hand stopped | 73.6% at 0.3, 72.9% at 0.6, 71.1% at 1.2 | NOT A FIX here: the test strokes already reach the true tips, so it only adds ink. Node kept, switched off in the preset (length 0) |
| 5 | **Weight classes**: a much thinner stroke attaches without loading or squeezing the rest | Hairlines and small spurs now drawable: perimeter 5,500 -> 6,337 (reference 6,644), fine ink 856 -> 2,118 (reference 1,700). Overlap 79.7% with them, 80.7% without | KEPT. Costs a point of overlap, restores the detail |

Found on the way:

- The heavy body (difference 1) was neither loops nor webbing. It is short strokes inside the body drawn at the same
  thickness as the trunk. Nothing in the structure says those should be thin. **Two blade sizes** (0.65 and 0.35,
  the thinner for strokes whose typical width is under 0.3) fixes most of it: 77.2% -> 80.8%, extra ink halved.
- A blade drawn in two goes pinched at the join (the "tuck inside what you join" rule). Tuck now scales with the
  angle, so a stroke that simply continues another is not pinched.
- Snapped strokes came out serrated (whole-pixel snapping); the crest is now placed between pixels.

| Rough attempt | Overlap |
|---|---|
| One thickness, no picture (start of this round) | 73.6% |
| + magnetic tracing | 77.3% |
| + two blade sizes, Smooth cap 0.55 on snapped strokes (shipped) | 79.2% |
| + hairlines and small spurs drawn | about 79% |

Open: with two sizes the body shows one hole where the reference has two (the ring is not closing in the rough input).

## Round: thickness and tips from the picture — 2026-11-17
Test input throughout: rough attempt (shaky lines, roots stop short of the body, free tips left undrawn, hairlines and spurs drawn), magnetic tracing on.

Kept:
- **Thickness from the image** (`inkWidths`, `st.fit`): a snapped stroke takes its width along its length from the ink under it. No brush size to pick.
- **Needle completion** (`growToTips`): a stroke that stops early walks on along the ink to the tip. Starts from the crest, not the raw end.
- **Swelling allowed**: completion used to stop the moment the ink got thicker, so a blade that widens at an elbow was cut off. Now it may swell to 1.3x the fattest part already drawn; past that it has hit another blade and backs out to its thinnest point. Tips 60% undrawn: 77.1% -> 93.1%. Tips 80% undrawn: 89.0%.
- **Tips are not roots**: a thin end of a measured stroke is never "carried on" to a nearby blade (was drawing stray threads, false 13,000 px hole).
- Measured strokes skip Follow, Load, Room and Melt webbing (the picture already contains them).
- `TUNE.measured` 0.1 (Smooth cap for measured strokes), `TUNE.inkTrim` 0.35.

Scores (overlap with reference): 79.2% (snap + two sizes) -> 92.6% -> 93.3% (tips 35% undrawn). Holes [2291, 702] vs reference [2402, 705].

Tried, do not revisit:
- inkTrim 0.6 / 0.85: 92.1% / 91.1% (too thin). 0.45: 93.1%.
- Smooth cap 0.3 / 0.2 for measured strokes: 92.6% / 93.1% (0.1 = 93.2%).
- Web/melt on measured strokes: double-counts the joint pads.

Correction: the first "60% short" result (77.1%) was partly a test bug - strokes with two free ends lost 60% from each end and vanished. Fixed in rough.js (the fraction is shared between the two ends).

Known gap: at 80% undrawn one blade is lost (the stub left at its root is too short to give a heading).
Verified in the app with synthetic pointer input on a drawn test picture (blade with a belly, stroke stopped at 30%): reaches the tip within 8 px of 640, width 37.8 px, valid outline. Not drawn by a human hand.

## Round: stress test of traced strokes — 2026-11-17
Rig: `harness/stress.py cases.json` (19 sloppy-input cases on the rough attempt, app point spacing 0.18), `harness/fuzz.py` (26 awkward stroke sets x 4 presets, no picture), `harness/dbg.py` (lists the strokes a case produced).

| case | before | after |
|---|---|---|
| baseline, app point spacing | 92.0 | 93.3 |
| picture 900 px tall (what the app used) | 88.6 | 92.0 |
| picture 450 px tall | 81.4 | 91.9 |
| shake x3 / x6 | 88.5 / 84.1 | 92.8 / 90.3 |
| drawn 0.3 / 0.6 cell to one side | 90.1 / 88.5 | 92.5 / 88.9 |
| tip-to-root | 91.5 | 93.1 |
| overshoot 0.5 / 1.5 cells | 90.8 / 88.5 | 93.1 / 93.1 |
| fast hand, points 0.6 apart | 86.8 | 93.0 |
| every blade drawn twice | 92.1 | 93.1 |
| blurred picture | 90.4 | 91.4 |
| faint grey scan | 54.6 | 93.3 |
| light ink on dark page | 6.8 | 93.3 |
| light ink on transparent page | 54.6 | 93.3 |
| mild everything at once | 86.9 | 90.6 |

Causes found and fixes kept:
- **Ink was "dark pixels"** (fixed threshold 128, white page assumed). Now `inkMask`: Otsu split, page = what the border is made of, see-through page handled. App no longer paints the picture onto white first.
- **Everything is measured in pixels, and the app shrank pictures to 900 px.** `fieldFromImage` works at 1200-1600 px tall, enlarging small pictures.
- **Sparse points cut corners.** `evenPoints`: spline to 3 px spacing before snapping; `thinPoints` drops redundant points after (position + thickness within 0.5 px).
- **Overshoot drew threads over white and walled off gaps.** `fitToInk` drops the parts of a stroke that are off the ink; a stroke that hops between shapes becomes several strokes; a stroke not over ink at all stays an ordinary stroke (and is no longer marked traced).
- **Needle completion ran through the body and out along other blades** (strokes 2-3x too long, three strokes sharing one tip). `inkFork`: ring test for three or more arms; the walk stops at a joint unless there is a clear way straight on and only thinner side arms. With that, the thickness guard is loosened to 2.2x so a stroke drawn from the thin end runs back to its root.
- **Tiny strokes became balls of full brush size.** Short strokes are fitted too; leftover stubs shorter than they are thick are dropped.
- **A stretch drawn beside the ink zigzagged between two neighbours.** Each off-ink stretch goes to one side as a whole, preferring ink no earlier stroke has traced (`inkTaken`).
- **Pen pressure overwrote the measured thickness** with an array of the wrong length (stylus users only). Measured thickness now wins.
- Pressure values are clamped to 0-4 (a value of 50 took 1.5 s in Liquid).

Fuzz: all 104 cases fine (no crash, no bad numbers, none slow).

Still weak, known:
- Drawn a full blade-width (0.6 cell) to the side: 88.9%. Where a hairline lies between two blades the stroke takes the hairline. Ambiguous; left.
- A walk stops at a joint with an equally thick side branch, so a spine with big branches needs one stroke per section.
- A tiny dab next to a blade can snap to the blade and trace all of it (seen with the test's hairline specks).

Tried, do not revisit: thickness guard 1.3x with the fork test (strokes drawn from the tip never reach the root); "on ink" threshold 0.6 px (drops hairlines 1-2 px wide; 0.25 is right).

App check (synthetic pointer input, 200x320 pale-on-navy picture): field 750x1200; spine drawn from past the tip to 50% reaches the tip (0.7 px) and runs back to the first joint; pen stroke keeps measured thickness; stroke on empty page stays ordinary; a hop becomes two strokes and one undo removes both. Not drawn by a human hand.

## Round: branched blades drawn freehand (no picture) — 2026-11-17
User: "very difficult to create branched blades"; clarified the app is for drawing such designs freehand, not tracing.
Rig: `_test/fork.js` (run `forkTest()` in the app served from localhost): draws the reference's lower-left fork eight ways with mouse-like pointer events (one event per screen pixel) and compares with the same blades traced from the picture.

Test mistake found first: sparse synthetic pointer events make the app's stabiliser lag and cut corners. Freehand tests must send dense events. (Earlier freehand numbers from the app pane with ~45 events per stroke are not valid.)
Scale note: the app's default frame is 16 rows, so the reference is 96 px per cell there; the harness used 46. Anything measured in cells is twice as large in the app.

| way of drawing the fork | before | after |
|---|---|---|
| stem to long tip, then branch from the fork | 64.6 | 71.0 |
| branch starts 20 px short of the blade | 64.9 | 71.4 |
| branch starts across the blade | 65.8 (pinched open at the joint) | 71.5 |
| branch drawn tip to blade | 64.6 (after root rule alone: club at the tip) | 70.9 |
| one V stroke | 59.2 | 54.0 (now a proper fork; the number drops because the V has no stem) |
| shaky hand 8 px | 58.0 | 65.6 |
| with the small spur | 66.3 (spur a fat hump) | 70.5 |

Causes and fixes kept:
- **A stem drawn in the open came to a needle** (thickness came only from "how much hangs off both sides"). Load node, new setting `grow: from the start` (default): a stroke open at both ends is thick where the hand began and a needle where it stopped; what it carries further along is carried back to its start. `butt` = the short point at the root. `from the middle` is the old behaviour.
- **A stroke drawn into another stroke** has its root at that joint (needle at its open start), whichever way it was drawn.
- **A short spur became a fat hump**: its tip was within "carry on" reach of the blade it grew from, so both ends counted as joined. An end is now only carried on if it is heading for the other stroke.
- **Strokes crossing or forking at a narrow angle pinched each other open at the joint** (Room). Joint exclusion widened (4x gap + 0.8 w).
- **A V or zigzag drawn in one go** is cut at each sharp corner (over ~100 degrees) into separate strokes, so the corner is a joint.
- Zero-width stroke gave NaN with the new butt taper; guarded. Fuzz: 104/104 fine.

Cost: whole-design freehand attempt (one thickness, test rig stroke directions) 74.8% with `from the middle`, 72.2% with `from the start`. Accepted for predictability when building by hand. Traced scores unchanged (93.3 baseline, 90.6 mild-everything).
Not done: freehand blades are a little fatter mid-length than the reference's; shaky input still shows as an uneven belly.

## Round: push freehand above 92% — NOT reached — 2026-11-17
Goal from user: freehand accuracy above 92%; then "each stroke strictly redraws the user's stroke in the reference's stroke language".

Result: freehand fork 71% -> ~80% (seven of eight ways; one V stroke 65%, very shaky hand 70%). Whole design freehand: one size 74.7%, own size per stroke 76.3%, and 78.8% with a perfectly steady hand on the exact centre lines. 92% not reached. Traced stays 93.3%.

Why 92% is out of reach freehand (measured, not assumed):
- Ceiling test: exact reference centre lines, no shake, the right brush size for every stroke -> 78.8-81.6% depending on model. So the hand is not the limit; the thickness rule is.
- With each stroke's exact thickness from the picture the same lines give 97% (earlier round). The 16-18 points in between are each blade's individual thickness in the reference (e.g. blades of 484, 522, 250, 215, 319 px have root half-widths 22, 15, 16, 14, 13 - unrelated to length or position). No rule from structure can know that; only the user (brush size, Thickness tool) or the picture (tracing) can.
- IoU on thin blades is harsh: 3 px too fat on each side of a 25 px blade is already -20%.

Kept:
- `TUNE.smoothTol` 0.3: Smooth may move a line a third as far as before. It was shifting lines up to 8 px (ref px) off where they were drawn. Fork 74.8 -> 81.8 in the search. (App scale: 96 px per cell, not the harness's 46.)
- Decoration does not join: a hairline touching a blade's end no longer makes that end "joined" (it was turning needle tips into clubs).
- New node **Blade language** (`profile`): thickness profiles for blade / spur / spindle / body measured on the reference (`harness/language.py` -> `SIGIL_LANGUAGE`). Available in the node menu; NOT in the preset.
- Load node: new optional settings `tip` (share of a stroke's own length that tapers) and `body` (trunk gain). Defaults 1 and 0 = unchanged behaviour.
- brushVersion 14 (presets refreshed).

Tried, do not revisit:
- Blade language in the preset instead of Load: whole design 78.8 vs 78.5 (same), fork 74 vs 80 (worse). Averaged profiles are not better than Load's taper.
- Load `tip` 0.45 / `body` 0.5 (plateau then taper, fatter trunk): fork 80 vs 85 steady. Worse.
- Tuning reach / curve / butt / melt blur / melt off / room gap on the ceiling test: all within 79-81.6%. Parameter tuning is exhausted.
- Smooth amount 0 on the ceiling test: 79.6 vs 78.8 - Smooth is not what limits a steady hand.

## Round: easy thickness control and blade / thread switch — 2026-11-17
User asked for "ultra easy thickness control (similar to Photoshop)" and a switch between thin droplet-like threads strung between branches and blades.

Added (app.js, brushes.js, help text):
- `[` / `]`: brush size while brush, line or thickness tool is in hand (was: previous / next glyph). Other tools still step glyphs; `,` / `.` always step glyphs.
- Alt + drag left / right (either mouse button): brush size, ring and number shown, no ink. Alt + scroll still works.
- Shift + `[` / `]`: thin / fatten the stroke under the pointer (12% per press).
- `X`: blade <-> thread. A thread stroke is 12% of the brush size, flagged `thread: 1`. Shift + X converts the stroke under the pointer. Also in the brush flyout. Cursor shows a dashed ring with the thread's dot.
- `threadLine` in brushes.js: thinnest mid-way, a small bead where an end meets another stroke, an open end runs out to nothing. Used by Load and Blade language when `CUR.thread`; Room never squeezes a thread; a thread's ends reach 0.35 cell for something to hang on.

App check (synthetic input): size keys 0.5 -> 0.6 -> 0.55; Alt-drag changes size and makes no stroke; thread between two blades joins both ends (bead each side), thread into the open tapers; Shift+X converts and undo restores; thread flag survives save. Fuzz 104/104.
Test mistakes this round (not app bugs): guessed screen coordinates missed the strokes; a 100 px Alt-drag hit the size cap and gave a wrong zoom for the test.

## Change: thread is a held mode — 2026-11-17
User: "remove conversion and make it a hold draw... shift + x + draw = threads".
- Removed: X toggle, Shift+X convert, the flyout entry.
- Now: threads are drawn only while Shift + X are both held; releasing either key (or the window losing focus) returns to blades.
App check (synthetic keys/pointer): plain X does nothing; held -> thread stroke joined at both ends; release -> next stroke is a blade.

## Round: hold-a-key stroke kinds — 2026-11-17
User: single-button hold-downs; implement all suggested effects.

While a key is held (brush tool, node brush), the stroke drawn is that kind; release = blade. Stored as `st.kind`.
| key | kind | what it does | where |
|---|---|---|---|
| X | thread | thin strand, bead at joined ends (was Shift+X) | `threadLine` |
| D | spindle | pointed both ends, fattest mid-way (reference's spindle profile) | `kindLine` |
| F | body | full width end to end, 1.2x | `kindLine` |
| Q | thorn | widest at root, tapers the whole way; root flips to a joined end | `kindLine` |
| K | claw | tip keeps turning, tighter and tighter, the way the hand was turning | `clawPath` |
| J | web | fills the pocket between the drawn line and the joint of the two blades it spans; elsewhere a body stroke | `webFill` |
| O | carve | spindle-shaped slit cut out of all brush ink in the glyph | `carveInk` (canvas paint, rub out, re-trace, `thinLoop`) |
| 1-5 | size presets 0.12 / 0.2 / 0.3 / 0.45 / 0.65 | tap, stays set | app.js |

Notes:
- Web and carve strokes are kept out of `linkStrokes` (they are not structure), skip magnetic tracing and corner splitting.
- Carve re-traces the glyph's brush ink: coarse (250k px) while a stroke is being drawn, fine (2.5M px) after. Measured ~12-16 ms per pointer event with one carve present. Without `thinLoop` the outline had 8272 commands; with it 205.
- Cursor shows a dashed ring and the kind's name while a key is held.

App check (synthetic input): all seven kinds draw and save; web fills a fork's pocket; carve cuts; undo/redo fine; fuzz 104/104; freehand 74.7 and traced 93.3 unchanged.
Not checked: whether holding a letter while drawing feels right on a real keyboard + mouse/stylus; carve on very large glyphs; web between strokes that do not actually meet.
Test mistake: first run timed out because carve was re-traced at full resolution on every pointer event (110 ms per frame) - that was a real performance bug, fixed by the coarse pass.

## Round: Circuit lines brush as board artwork — 2026-11-17
User reference: hand-taped PCB artwork (even traces, 45° runs, drilled pads). Then: a panel of elements; then "every element should interact with the other strokes perfectly".

Built:
- Node **Circuit trace** (`circuit`): one node draws everything, from `circuitSkeleton` (centre lines / dots / fill outline). The app uses the same skeleton to decide what touches what.
- Stroke kinds `bare`, `bundle`, `pad`, `via`, `ring`, `plane`, picked in the **Circuit elements** panel (opens while a circuit brush is in hand). Pads, vias, rings and fills are kept out of `linkStrokes`.
- Holes come back as `holes` and are cut with `carveInk(..., crisp)`.
- `circuitFinish` (on release): corners to the board grid (default 0.5), route as 0/45/90 legs, ends moved onto the dot or trace they were let go near, leg order chosen for clearance, one-step jogs folded. Stroke stored routed (`rt: 1`).
- Joins are worked out on every rebuild (`circuitTouch`), so a pad disappears when something is later drawn onto that end.

Found on the way:
- Sparse synthetic drags get cut short by the stabiliser (same test mistake as the fork round). Rig: `_test/circuit.js`, `circuitTest()`, dense events.
- Carve's `smoothLoop` smeared a 135° inside corner into a long wedge once a glyph had holes. Hence `crisp` (polyline outline, up to 110 px per cell).
- Rerouting only the last leg after an end snapped left a stair-step; now rerouted from the drawn corners.

Measured (hidden pane): 13 ms per pointer move and 0.2 s on release with 18 strokes in the glyph.
Not checked: drawn by a human hand; grid 0 and 0.25; trace widths other than 0.22; bundle lane ends do not snap onto other elements (only their pads go when they touch something).

## Round: fewer kinds, tap-to-keep keys, how-to thumbnails — 2026-11-18
User: claw and web have no use in the reference; wants easier switching by shortcut; wants small animated thumbnails showing how each stroke kind is used on the reference.
Note: the brush status strip (`#brushBar`, `ui.latch`, circuit kinds) was added by other work on this project; this round builds on it.

- Removed claw (K) and web (J) from the keys, names and strip. Engine code (`clawPath`, `webFill`) left in so strokes already saved as those kinds still draw.
- Kind keys are spring-loaded: hold = that kind for the strokes drawn while down; tap (under 0.35 s, nothing drawn) = keep it on; tap again or B = plain blade. Pressing a kind key from another tool switches to the brush.
- Thumbnails: hovering a kind in the strip shows a looping demo (`DEMOS`, `showDemo` in app.js). Each is a real stroke of the reference (centre line from the measured skeleton) drawn by the real Cyber sigil brush over a faint crop of `assets/sigil-ref.png`. Carve fills the reference's small slit first, then cuts it.
- Bug caught in test: the B reset sat after the tool-key return and never ran; moved before it.
App check (synthetic keys): tap D from Move -> brush + spindle kept; hold Q -> one thorn, back to spindle; tap D again -> off; X then B -> blade; K and J do nothing. All six demos render (checked as stills, with requestAnimationFrame shimmed because the test pane was hidden). Fuzz 104/104.
Not checked: the hover tooltips with a real mouse, and how the animation looks in motion.

## Round: demos that match the reference, tools fitted to their reference strokes — 2026-11-18
User: the animated demo is inaccurate and does not match the reference; make the tools better, the demo better, or both. Did both.

Measured first (`_test/demofit.js`, run `demoFit()` in the app): each stroke kind drawn along a reference stroke's exact centre line, compared with that stroke's own ink (discs of the measured half-width). Best brush size searched per stroke.
| kind on ref stroke | before | after fitting |
|---|---|---|
| blade on 28 / 26 / 0 / 1 | 81.9 / 81.8 / 85.7 / - | 85.1 / 84.4 / 88.5 / 85.0 (each at its own best Load setting) |
| spindle on 2 / 8 | 86.6 / 79.9 | unchanged |
| body on 20 / 18 | 78-81 flat / 72.5 | 81.0 measured flare on 20 |
| thorn on 27 / 23 / 11 | below 89 | 89.7 / 90.3 / 80.6 |
| thread on 31 | 34.4 | 39.0 (a 3 px line: overlap is not a meaningful measure) |

Tool changes kept:
- Thorn taper exponent 0.85 -> 1.2 (`TUNE.thornCurve`).
- Body: even width, flaring only into an end that is joined, using the measured body profile (`TUNE.bodyMeasured`).
- Thread bead 2.2 -> 0.8 (`TUNE.threadBead`); the reference's threads barely swell.
- Load in the preset: reach 8 -> 10, curve 0.8 -> 0.7. Whole design one size 74.7 -> 74.8, own size 76.3 -> 76.8. brushVersion 16.
Tried, not kept: measured spur profile for thorn (worse than the formula on 2 of 3 spurs).

Demo changes:
- Why it looked wrong: guessed brush sizes, 8-16 point centre lines, and the stroke drawn alone over a faint picture, so its root (which really sits inside a joint) showed as a ball.
- Now: 14-36 points with the reference's own half-width at each; brush size = the fitted one; the rest of the reference is shown grey with this one stroke lifted out; the reference's own stroke is shown in blue and the brush's stroke in black on top, so any blue left over is the mismatch. Asset is now 512x768.
Checked as stills (mid and finished) for all six kinds. Not watched in motion or hovered with a real mouse.
Honest limit: single strokes reach 80-90% of their reference stroke; the rest is each blade's individual shape (same finding as the whole-design ceiling).

## Round: body shape, carve order, view on open — 2026-11-18
User: body "turned into a normal brush stroke instead of snapping into the cool arcs and curves"; drawing over a carved area does not work; canvas starts cropped on open.

1. **Arcs came back: `TUNE.smoothTol` 0.3 -> 1.** CORRECTION of the "push freehand above 92%" round. Limiting Smooth to a third raised overlap scores (strokes in those tests were drawn exactly on the reference lines) but let hand wobble through: at the default zoom a 2-screen-pixel wobble is 0.07 cell and stayed visible, so every stroke lost its clean sweep. The user noticed it on Body. Cost on the scores: freehand one size 74.8 -> 72.3, own size 76.8 -> 72.6. Accepted. Do not lower smoothTol again for overlap; hand wobble is a screen-pixel thing and cell-based tolerance cannot tell it from intent.
2. **Body shape**: was a flat 1.2x sausage (the "measured" variant only flared when joined). Now always waisted: `bodyWaist` 0.82 mid-way, swelling by `bodyArc` 2.2 to `bodyFlare` 1.7 at a joined end or `bodyOpen` 1.25 at an open one; its line is also ironed into one clean arc.
3. **Carve cuts only what was drawn before it.** It used to cut all brush ink in the glyph, so nothing could be drawn across a slit. Outlines are now stamped with their stroke's place in the drawing order; each carve is applied to the ink before it, later strokes go on top. Ink that flows between strokes (Melt, metaballs) counts as there from the start. Circuit drill holes still cut everything (unchanged).
4. **View refits until the user moves it.** It fitted once, to whatever size the window first reported, which in the app window is often smaller than the final size. Now `view.user` is set by pan / zoom and cleared by fit; while it is clear, every size change refits.
App check (synthetic input): body between two blades is waisted with flares into both joints; later stroke is inked across a slit; outline valid. NOT verified: the refit-on-resize (the test pane was hidden, where resize observers do not fire) - logic checked by reading only. Fuzz 104/104. Traced 93.3 unchanged.

## Round: Sign script brush — 2026-11-17
User reference: "Onehart." sign-painter script, white on black, worn printed edge. Asked for a brush that makes such lettering easy.

Built (brushes.js; brushVersion 17 so saved projects pick the preset up):
- Node **Script contrast** (`contrast`): thickness from the heading of the line. Fat along `angle` (100 = down, leaning with the slant), thin the other way; `thin` 0.28, `sharp` 1.4, eased over `ease` 1.2 widths. `stroke: either way` makes it fat along the angle whichever way it is drawn.
- Node **Worn line** (`worn`): Round line whose two edges and caps are roughened independently (`rough` 0.5, `grain` 0.25); the centre line is untouched. `rough` 0 = Round line.
- Preset **Sign script**: Stroke -> Smooth 0.8 -> Pressure 0.5 -> Script contrast -> Worn line -> Output. No Load / Room / Melt: touching strokes simply overlap.

Checked: "Oneh." centre lines written in code and run through the preset (looks like the reference's stroke language; compared by eye, no overlap score); one synthetic mouse stroke in the app with the preset picked (draws, no console errors, undone after).
Not checked: drawn by a human hand; a real overlap score against the reference; export to a font file.
Known: the status strip still offers Thread / Spindle / Body / Thorn / Carve for this brush; only Carve does anything, the others need a Load node.

### Sign script: grit — 2026-11-17
User: "reference image is more grainy, gritty". The first Worn line only had soft wobble (smooth noise, outline redrawn as curves).
- Worn line, new setting `grit`: a different offset at every outline point (sand) plus short inward chips; the outline is kept as straight segments so the nicks stay sharp. 0 = as before.
- Preset: rough 0.6, grain 0.3, grit 1. brushVersion 18.
Checked: "One." in code at 95 px per cell, by eye against the reference; 18 ms for 3 letters + dot. Cost: about 5,400 outline points for those (was a few hundred), so exported fonts get heavier. Not checked: drawn by hand, export.

## Round: Ironwork brush (wrought-iron gate work) — 2026-11-17
User reference: a sheet of wrought-iron gates and grilles. Asked for a brush like Circuit lines: any element for the stroke, always fitting the other strokes. Design note: `docs/superpowers/specs/2026-11-17-ironwork-brush-design.md`.

Built (brushVersion 19 so saved projects pick the preset up):
- Node **Wrought iron** (`iron`), preset **Ironwork** (`ironwork`), panel **Ironwork elements** (`#p-iron`, `ui.iron`), same elements in the status strip.
- Stroke kinds: `''` bar, `scroll`, `twist`, `wave`, `hoop` (ring), `frame`, `arch`, `spear`. Iron strokes stay out of `linkStrokes` and ignore the held kind keys.
- On release `ironFinish` stores the tidy centre line (`rt: 1`) as a real polyline (a ring is its circle, a wave its wavy line), so eraser and move see an ordinary line.
  - bar / twist / wave: snapped to 45° steps within `snap` degrees, free ends on the grid (0.25), an end within `max(1.5 w, 0.45)` of another piece is carried on or cut back to its centre line. Judged from where the hand let go, not from the grid-snapped end.
  - scroll: smoothed; an end near another piece is laid alongside it when it arrives within about 57° of its direction, else it stops on the centre line.
  - ring: click climbs to the middle of the gap and fills it (cap 2.5 x Ring size, else default size); drag = centre + radius, radius nudged to touch.
  - spear: jumps to the nearest end of a straight piece and points along it.
- On every rebuild `BR.ironLayout` (drawing order): a scroll end touching anything is a joint, a free end gets a spiral sized `clamp(0.2 x length, 1.2 w, curl x w)`, allowed to grow 35% and stopped where it would touch a neighbour, its own sweep or its other curl. Collars at joints and curl contacts.

App check (`_test/iron.js`, `ironTest()`, shaky dense pointer events): an 18-stroke gate (arch, rails overshooting and stopping short, uprights, twist, mirrored scrolls, ring clicked off-centre, wave, post + spear, heart, dragged ring, C scroll) comes out with every bar end on a centre line, the clicked ring touching frame and upright, curls not crossing anything. A bar laid over a curled end removes that curl and adds a collar (checked through `ironLayout`). Save / reload keeps kinds and shapes. `circuitTest()` still gives the same strokes. No console errors.
Measured: 0.2-1.9 ms per pointer event while drawing that gate; `ironLayout` of 40 scrolls 7.6 ms.
First run caught: reach of 0.3 left a rail 0.4 short of the frame unwelded and an overshoot uncut once the grid had moved the end; the cursor label showed "undefined" for iron kinds.
Not checked: drawn by a real hand; undo / eraser / move on iron strokes; widths other than 0.22; grid 0; the sliders (wave and ring sliders only affect strokes drawn afterwards, curl / twist / collars are live); dark-on-light look of collars at large widths.
Known limits: no mirroring; a scroll drawn as a spiral by hand still gets a curl added; a curl only yields to something drawn onto the scroll's own end point, not onto the curl.

## Round: Ironwork elements reshaped to the references — 2026-11-17
User (with two new references: a scrollwork double gate, a railing gate with fleur-de-lis ornaments): "the elements are extremely different from the reference image".
What was wrong: every element was one even-thickness line; curls were a loose 1.25-turn hook capped at a fifth of the stroke; the spear was a plain leaf; nothing sat on the bars; frames were as thin as bars.

Changed (brushVersion 20: the Ironwork preset is replaced on load):
- **Curl = volute.** `ironSpiral` is now an equal-angle spiral (each turn `tight` 0.55 x the one before), the bar thinning to `taper` 0.4 of its width at the tip, up to `turns` 2.25. It stops when a turn would touch the previous one or bend tighter than 0.75 of the bar. Curl size `clamp(0.3 x length, 2.2 w, curl 7 x w)`. Lines now carry a thickness per point (`wid`).
- **Finial** (kind still `spear`): fleur-de-lis - pointed leaf, two petals curling out from a banded neck.
- **Knot** (new kind `knot`): click on a bar for a bead between two bands with four petals; lies along the bar and snaps to the grid along it, so knots on neighbouring bars line up.
- **Frame weight** 2: frames and arches are drawn (and fitted) twice as heavy as bars.
- Bar width on first opening 0.12 (was 0.22). Panel sliders added: Curl winding, Tip thickness, Frame weight, Finial size, Knot size.
CORRECTION of the first Ironwork round: its curl formula (Archimedean, `t^1.5`) and spear shape are gone.

App check (`ironTest()`, rewritten after the second reference): heavy arch, rail, five uprights with finials clicked beside their ends and two rows of knots clicked roughly level, a scroll heart, side scrolls, a ring, an S scroll in the open. All finials sit on bar ends, both knot rows land on one grid line each, volutes wind about two turns with thin tips, the S scroll's curl beside the arch stays small and stops at it. Up to 6.6 ms per pointer event. No console errors.
Caught on the way: curls under ~2.2 w only made a quarter-turn hook, because the stop rule compared against a next turn that did not exist yet; now it only applies after one full turn.
Not checked: by hand; undo / eraser / move; the knot and finial at large bar widths; first reference's leaf-tipped bars and husks (not built).

## Round: Ironwork - recreating the two gate references — 2026-11-17
User: "do another pass and try recreating the reference images identically". References copied to `_test/iron-ref-railing-gate.png` (cast railing gate, 735x1125) and `_test/iron-ref-scroll-gate.webp` (forged double gate, 1200x1393).
Rig: `_test/irongates.js` - `await ironGate('railing' | 'scroll')` draws the left half with real pointer events and Mirror on, `ironGateView(crop, overlay)` shows reference | brush or the brush over the reference in red. Coordinates are in the picture's pixels: bars, rails and ornament heights of the railing gate were measured from the image (column / row ink profiles); the scroll gate was traced by eye from gridded enlargements.

Built for it (brushVersion 21):
- **Mirror** (panel checkbox, `ui.mirror`, `ironMirror`): a finished stroke gets a twin across the glyph's centre line unless it is its own mirror image.
- **Post** (`post`): a bar at Frame weight. **Husk** (`husk`): two pointed leaves round a spike; clicked near a free bar end it caps the end. **Basket** (`basket`): pointed cage with four curls.
- **Knot reshaped** from the reference's own unit (measured: hooks 2.1 bar-widths out, 2.1 tall, bead 0.5 beyond): vase swelling + one pair of thick hooks + bead; it points up the bar, or the way it is dragged. CORRECTION of the four-petal knot of the previous round.
- **Join reach** (`reach`, bar-widths, default 2.5) replaces the fixed `max(1.5 w, 0.45)`: at a small scale the fixed 0.45 cell welded scroll ends that should have curled.
- A scroll end landing on the very end of an open piece carries on from it instead of lying alongside (was a kink).
- Curl fitting is now order-independent: two rounds, first against bare pieces, then against each other's first-round curls, so mirrored scrolls stay mirrored.

Speed (found because the scroll gate locked the page up):
- Outlining re-sampled every centre line, straight bars included: 31.7 -> 9.7 ms per pointer move at 80 strokes once removed.
- `ironLayout` was quadratic in points: 2.5 s for 300 scrolls. Now bounding boxes, only the nearby stretch of each neighbour, lines thinned to 1.2 half-widths for the test, early exit, and "if the largest curl is clear, don't fit": 1.0 s for 300 densely packed scrolls (every curl touching something).
- While a stroke is drawn the other strokes' layout is computed once and kept on the drag (`ironPlans(g, skip, drag)`, `BR.ironLayout(items, prev)`): 4 ms per move for the stroke in hand with 300 scrolls. `ironFinish` reuses it.
- Bug caught by reload: a local `far` shadowed the new `far()` helper and the app failed to start. Renamed.

Results:
- Railing gate (53 strokes): bars, gable, rail, every knot, the baskets and the eave scrolls sit on the reference in the overlay. Different: bars are even where the reference's are turned balusters; the crown is a finial where the reference has a pierced casting; bar-top buds are small fleurs; no half-knots under the gable; no collar at the eave.
- Scroll gate (204 strokes): posts, rails, arch, bar field with husks, rings, crest and bottom-panel scrolls are all there and read as the same gate, but it is a likeness, not a copy: scroll paths were traced by eye from ~10 points each, volutes are the brush's own spiral rather than each scroll's, the lyre/oval and the small scrolls under the arch are simplified, the corkscrew finials, lock plate, hinges and buds are missing.
Honest limit: identical is not reachable by this route. The brush fixes the shape of every curl and ornament; the references are hand-forged / cast pieces whose every scroll differs.
Measured with the whole 204-stroke gate in the glyph: 35 ms per pointer move, 0.33 s on pointer down, 0.29 s on release, one full `ironLayout` 245 ms. Outlines of untouched strokes are now kept during a drag (`ironInk`), which did not bring the 35 ms down, so the rest of that time is outside the iron code (building / drawing the glyph from ~1000 outlines); not profiled further.
Not checked: by hand; undo / eraser / move on iron strokes; Mirror with the line tool; knots on slanted bars.

## Round: Ironwork - scroll gate from its own centre lines — 2026-11-17
User picked "Scroll gate accuracy" after the by-eye recreation came out as a likeness only.
Changed approach: the thin work's centre lines are extracted from the picture (`_test/iron_trace.py`: threshold 150, heavy areas masked out, Zhang-Suen thinning, pieces chained through junctions where they run straight on, 12 smoothing passes, corner points kept; buds and knobs become dots). `ironGate('traced')` puts those 271 lines (plus mirror twins, 36 dots, three posts, a husk and the finial: 623 strokes) into the glyph as finished strokes - NOT drawn through the pointer - and the brush renders them. Loads in 0.2 s.

Brush changes this needed (all useful by hand too):
- A scroll end already wound into its own spiral (more than 270° of turning in its last stretch) is no longer given a second curl; it thins to a tip. This removes the "hand-drawn spiral gets a curl on top" limit of the first round.
- `ends` setting (curl / taper / plain), checkbox "Curl free scroll ends" in the panel: off = free ends thin to a tip and nothing is curled.
- A curve whose points are far apart is stepped finer before it is outlined (the resampling removed for speed last round is back for that case only); without it sparse lines came out broken.
- Test hooks on `window.typegen`: `refresh()`, `gpath`.
- The comparison view now draws the app's own outline. It used the exported font before, which at this scale (1 picture pixel = 0.7 font unit) rounds every curve into a staircase - the "lumpy" look in the previous round was partly that.

Measured (ink of one picture within 3 px of the other's, picture resolution): whole gate 90.7 % of the reference covered, 96.5 % of the brush's ink on the reference; left leaf (the traced one) 93.0 / 99.6; right leaf (the left one mirrored) 88.3 / 93.4; bottom panel left 93.4 / 99.8; crest left 95.2 / 99.5; bar field left 91.7 / 99.7.
What the number does not see: the reference mask uses the same threshold as the trace, so the faint 3 px vertical bars that fell under it are missing from both. Threshold 185 picks them up but fuses neighbouring scrolls; kept 150.
Still different: breaks in some thin bars; every line is one even width with thinned tips (the reference's swell and its ball ends are not reproduced); buds are plain dots; no lock plate, hinges or corkscrew finials; post finials are the brush's own.
Not done: drawing this gate by hand through the brush - the by-eye version of the previous round is still the measure of that.

## Round: Ironwork - polishing the traced scroll gate — 2026-11-17
User: "keep polishing". Score added to the rig: `ironGateScore(box, tol, dark)` -> covered / onRef (ink within `tol` px, both ways) and iou (plain pixel overlap, so line weight counts).

| step | covered (3 px) | brush on ref (3 px) | iou |
|---|---|---|---|
| previous round (left leaf traced, mirrored; even width, thinned tips) | 87.9 | 96.9 | 51.6 |
| thickness along each line taken from the picture | 89.5 | 96.7 | 55.3 |
| both leaves traced instead of mirroring the left | 95.0 | 99.5 | 71.0 |
(First row re-measured this round on the same view; last round's 90.7 / 96.5 was a slightly different trace.) At 1 px tolerance the final gate is 90.3 / 97.1.

- **Thickness along a stroke**: `ironLayout` items may carry `pr` (the stroke's own per-point thickness); a tidied stroke with a matching `pr` is drawn with it (`own`). The trace now writes the bar's measured thickness at every kept point (`ws`); the rig turns it into `pr`, + 0.8 px because the picture reads thin (0.8 / 1.4 / 2.0 tried: 0.8 gave the best overlap). Hand-drawn strokes are unaffected: `ironFinish` still drops `pr`.
- **Both leaves traced** (`iron_trace.py ... 1200`; a smaller last argument traces the left leaf only and tells the rig to mirror).
Tried, not kept:
- Counting anything darker than 195 that runs 21 px straight up as ink, to recover the faint upright bars: it fused bars with the husk leaves beside them, the lumps became dots and their lines were dropped (bar field 91.7 -> 89.0).
- Bridging gaps along a line's heading on a loose rule (40 px, mean grey): 77 bridges, many wrong, stray diagonals across the bar field that the 3 px score barely showed (brush on ref 98.0) but the picture did. Now only ends that face each other on one line with greyish pixels all the way between: 4 bridges, brush on ref 99.5.
Lesson: the tolerance score hides thin wrong lines; look at the picture as well as the number.
Still different: about 5 % of the reference's ink has nothing near it (mostly faint upright bars and what the heavy mask removes: lock plate, hinge collars); buds are dots; post finials are the brush's own.
Not verified: the final render by eye - the browser pane returned stale or mis-scaled screenshots for the last two renders, so the last state rests on the scores. Basic `ironTest()` still passes.

## Round: Ironwork - strokes that read their surroundings — 2026-11-17
User: "keep fixing, invent new mechanisms to create what we want, make brushes smarter, make synergistic strokes"; then, mid-round: "focus on smart brush features to get what we want" (i.e. not more tracing).

New mechanisms (`BR.ironMulti`: one stroke becomes several fitted pieces; the app's `ironFinish` now returns the finished strokes and mirrors each):
- **Pales** (`pales`, slider Pale spacing): a drag lays evenly spaced bars across it; each is cast both ways to the nearest piece and runs between the two hits, so under an arch they get the arch's heights. Between two pieces no bar sits on a wall; drawn along a rail the bars stand on it.
- **Fill** (`fill`): a click casts four rays to find the cell, then composes a heart of two scrolls from its floor, or one S scroll if the cell is over 1.6 times taller than wide. The motif is at most 1.1 x the cell's height wide and sits where clicked. Not enclosed = nothing.
- **Ornament rows**: a knot / husk / basket dragged across two or more bars puts one on each crossing.
- **Self-capping tops** (`tops`: none / husk / finial, checkbox "Cap free bar tops"): the upward end of a straight bar that touches nothing gets a cap in `ironLayout`; it goes when the end is joined or an ornament is put there by hand.
- **Curls share room**: other scrolls' curls now count as solid rounds (two spirals could interleave without touching), and fitting runs three rounds with the middle one splitting the difference, so facing curls settle on equal sizes instead of both collapsing. CORRECTION of the two-round scheme of the recreation round.

Bug found by looking at it: since outlining stopped re-sampling, every straight bar was drawn as a spindle (the smooth outliner rounds a 4-corner outline). Bars are now exact rectangles with round ends. This affected the two previous rounds' renders and scores.

App check (`ironTest({ smart: true })`, real pointer events, `tops: finial`): 9 strokes drawn -> 30 in the glyph: 7 pales ending on the arch at 7 different heights, 7 knots, 7 husks, two hearts whose four curls come out 0.41 / 0.41 / 0.39 / 0.39, a ring in the gap between them, a finial on the free post. 0.8 ms per pointer event. Checked by eye in the app's own outline.
Not checked: by hand; Pales on slanted drags; Fill in non-rectangular cells (it only looks along the two axes); undo of a multi-piece stroke (one checkpoint is taken at pointer down, so it should undo as one - not verified); the traced-gate scores after the bar fix.

## Round: Ironwork - Fill motifs, with three review passes — 2026-11-17
User: "More Fill motifs", then mid-round "also 3 passes of review, criticise, and fix cycle".
Built: `motif` setting (auto / heart / s / lyre / cees / quatre / rings) with a "Fill motif" picker in the panel. Every motif is ordinary scrolls and rings laid into a unit box, so curls still fit to the room. Rig: `ironTest({ motifs: true, adv: 12 })` draws a sheet of ten framed cells with one Fill click each; `ironShow()` shows glyph E from the app's own outline; a stroke entry may carry brush settings as a third item.

Pass 1 - looked at the sheet. Heart in a 3 x 3.25 cell was unreadable (curls sized by the brush's Curl size filled both lobes); quatrefoil was a small cluster. Fix: each motif scroll carries `cr`, the largest its curls may be, in proportion to the motif (stored on the stroke, kept on save / load); quatrefoil redrawn as arcs of the circle that fills the cell.
Pass 2 - quatrefoil now read as a wheel with nicks. Fix: each lobe's ends turn in towards the middle before curling. Also tested: Fill with Mirror on (twins made), Fill under an arch.
Pass 3 - under the arch the heart stretched to the full 9-cell height. Fix: motifs keep their proportions in height as well (`span` / `rise`): standing motifs rise at most 1.15 (heart) or 1.5 (lyre) widths from the floor, the others sit round the click. Undo re-tested on the right target (the first try sent the key to `window`; the handler is on `document`): a 7-bar Pales stroke undoes in one step (9 -> 2 strokes) and redoes (9).
Checked by eye after pass 3: all ten cells of the sheet, and a mirrored arch with C scrolls, hearts and quatrefoils.
Known, not fixed: Fill only looks along the two axes from the click, so under a curved top the C scrolls' outer ends run through the arch; Pales and Fill show only a plain bar / dot while the pointer is down, the pieces appear on release.

## Round: Ironwork - motif snapping, and a panel with no sliders — 2026-11-17
User: "polish snappings on all motifs ... remove all the slider settings and make it more intuitive instead of having many sliders".

Panel: the 16 sliders are gone (every number is still in the node editor). What is left: the element pictures, the hint, a second row of motif pictures that shows while Fill is in hand (replaces the dropdown), and four checkboxes (Mirror, Curl free scroll ends, Cap free bar tops, Collars at joins). Bar width is the size control of the brush strip. Sizes now come from the gesture:
- knot / husk / basket: as long as the drag along the bar (click, or a short drag just to turn it over = usual size; 0.75x to 3x).
- finial: as long as the drag (0.5x to 3x), also when it jumps onto a bar end.
- pales: take the spacing of bars already standing that way (median gap), and skip a position where a bar already stands.
- ring, scroll curls: unchanged (drag / room).

Motif snapping (`ironMulti`, fill):
- The cell is felt, not assumed square: after the four rays from the click, probes near both sides find the top and floor there, then probes near the top and floor find the sides, twice. A probe that would remove more than a third of the cell is ignored (it has met a neighbour's curl, not a wall).
- Faces, not padding: a motif's centre line may reach to where its edge meets the wall's edge (0.8 of its half-width in), so motifs touch what holds them. Heart, lyre and S shapes widened to reach x = 0 and 1 of their box.
- Slots: a cell wider than the motif is divided into equal slots, the motif takes the clicked one, centred; the same up a tall cell for motifs that do not stand on the floor. Standing motifs take their floor where they stand.
- Rings always touch each other; if they cannot reach both ends they sit as a group in the middle.

Review (looked at each render):
1. First render: all motifs reached the walls, but rings had gaps between them and the heart in the long bottom cell had vanished - the probes landed on the C scrolls' curls next door and collapsed the box. Fixed (one-third rule, ring spacing).
2. Second render: mirrored arch gate - C scrolls now sit inside the curve of the arch (they ran through it before), lyres touch both sides, quatrefoil and hearts along the bottom rail. A click inside a heart that is already there fills the heart's own inside with a smaller one: consistent with "fill the cell you clicked", left as is.
Numbers: pales drawn beside two bars 0.75 apart came out 0.747 apart; knot click 0.40 long, dragged 0.9 down the bar 0.89 long and turned over; husk dragged 1.2 -> 1.17; finial dragged 2.5 -> 2.5. Motif sheet 36 strokes, 0.6 ms per pointer event.
Not checked: the panel by eye at its real size (only that it has 0 sliders, 7 motif buttons, 4 checkboxes); by hand; saved projects that relied on changed slider values keep them (they are node settings) but can now only change them in the node editor.

## Round: Ironwork - a whole gate from one drag — 2026-11-17
User: "can you make it easier to make nicer looking gate designs with lesser effort?"; then, mid-round, three reference pictures with no text (the railing gate again, an arched gate with ring rows and a grid of mirrored scrolls, a red gate with an arch inside an arch).
Built: element **Gate** (`gate`, first in the panel; a row of design pictures shows while it is in hand, setting `gate`). `ironMulti` runs a short script of the existing smart strokes inside the dragged box - frame, rails, a Pales drag, ornament-row drags, Fill clicks - each fitted to the pieces before it, and returns ordinary pieces. While dragging, the frame is shown.
- **Railing**: arch, rail, pales ending on the arch, a row of knots, a row of husks, rings along the bottom.
- **Scroll grid** (after the second new reference): arch, rail at the springing, bars the whole height, three more rails, a ring in every top and bottom cell, an S scroll in every cell of two tiers leaning alternate ways (new motif `z` = S mirrored), a quatrefoil under the arch.
- **Scrolls**: arch in two leaves, C scrolls and lyres above the rail, hearts below.
- **Panels**: flat frame in three bands - quatrefoils, bars with knots, hearts.
Fill changes that came out of it: a click on the middle of a cell centres the motif (an even number of slots drops to one fewer); an S may be drawn out to 4.2 times its width to fill a narrow cell; a row of Fill clicks made by a design all see the band as it was before the first.
Review: (1) Scrolls came out lopsided - a centre quatrefoil took the left of two slots and blocked the left heart; replaced by an even row of hearts and the band made lower. (2) Scroll grid: rosette small and off-centre, S scrolls short in their tiers; fixed by the two Fill changes above. Looked at after each fix.
App check (real drags): three gates in one glyph = 116 pieces from 3 strokes, up to 8.7 ms per pointer event while dragging the third; one undo removes a whole gate (113 -> 36 strokes) and redo restores it.
Not built: the third reference's arch inside an arch; finials on the gates. Not checked: by hand; very small or very wide boxes (under 20 bar-widths either way gives nothing).

## Round: Ironwork - arch-in-arch gate design — 2026-11-17
User: "Yes, add it" (the nested-arch layout of the third reference).
Built: Gate design `nested` ("Arch in arch"): a light outer arch (new: a gate piece may carry `wk`, a width factor, here 1 / Frame weight, so the outer frame is bar-thin and the inner one heavy), a heavy inner arch, centre bar, two inner rails with a few short bars and a row of knots between them, C scrolls under the inner arch, lyres standing on the bottom, a rail and two S scrolls (leaning opposite ways) in each side strip, a small pair of C scrolls in the crescent between the arches.
Review (looked at the render beside the reference): first version had the knot band crowded at the centre and the lower inner gate half empty with small hearts; the band now has few bars (spacing doubled) and sits higher, and lyres replace the hearts.
App check (one real drag): 33 pieces, 1 ms per pointer event; one undo removes the gate (33 -> 0), redo restores it; the design row shows 5 pictures.
Different from the reference: its inner gate has one large heart of nested scrolls across both leaves and a second cluster below - here C scrolls and lyres; its side strips have upright bars as well as scrolls.

## Round: Ironwork - scroll curls reshaped — 2026-11-18
User: "the scrolls need fixing" (no detail). My reading: the look of the curls - a small tight snail hooked onto a nearly straight arm, thinning to a hair - against the references, where the arm bends into the spiral, keeps its weight and ends in a ball. Not confirmed with the user.
Changed (`ironSpiral`, defaults):
- **Lead-in**: over the first 1.3 rad of turning the radius comes in from about 2.5x the curl's (`r = R (1 + 0.9 u^2)` for u < 0), so curvature builds up instead of jumping. Where that leaves the curl under 0.6 of its size (no room to swing) the plain tight curl is tried and kept if it is 1.25x larger.
- Scrolls laid by Fill (those with `cr`) always use the tight curl: their paths already arrive curving, and with the lead-in their curls collapsed to dots (seen in the first render of this round, fixed).
- Defaults: Curl turns 2.25 -> 1.4, Tip thickness 0.4 -> 0.75 (even weight), tip ball 1.5 -> 1.8, Curl size 7 -> 5 (the lead-in makes the whole curl larger for the same number).
Looked at: hand-drawn C, S and two scrolls off a bar; Scrolls and Scroll grid gates. Up to 3.5 ms per pointer event.
Not checked: by hand; curl-against-curl sharing with the lead-in (the round discs used for it assume the tight curl's centre); older renders in this log predate this shape.

## Round: Ironwork - scroll bodies fitted to clean curves — 2026-11-18
User: "they still look wobbly and crooked instead of a clean sharp arching curve" (after the curl reshaping; so the previous round's reading - the curls - was only part of it: the body of the scroll was the complaint).
Cause: `ironSmooth` averaged the drawn points. Averaging keeps the hand's wobble, only softer, and keeps every corner of a roughly dragged line.
Changed: `ironSmooth` now fits instead of smoothing. One cubic is laid through the whole stroke with its end headings taken from the stroke (short-chord angle corrected by the long-chord angle, which is exact for an arc); if it strays more than `total x (0.02 + 0.09 x Smoothing)` it is cut once - at the point where the heading has swung furthest if the stroke is an S, else where the fit is worst - and each half fitted, meeting without a corner. At most two curves per scroll.
Review: first version allowed four pieces at a tighter tolerance and cut at the worst point; drawn from deliberately rough 4-5 point polylines with heavy shake it followed the corners and the S still kinked. Second version (above): C sweeps come out as one clean arch, the S as two.
Looked at: seven shaky scrolls drawn from rough polylines (shake 0.12 at bar width 0.12). 5 ms per pointer event at most.
Still crooked: where a scroll's end is let go close to another scroll's end, the join that lays it alongside (`ironRest`) can leave a sharp turn in its last stretch - seen once in the test where two ends crowded each other. Not fixed.
Not checked: by hand; strokes with more than one change of bend (a W would be forced into two curves).

## Round: Wing blade brush (mecha wing / lance silhouettes) — 2026-11-18
User references: two flat silhouettes of long straight lances meeting in hubs of angular fins (an X of four, and a mirrored pair). Asked for a brush that makes them easy.
Built (brushVersion 22 adds the preset to saved projects):
- Node **Wing blade** (`wing`), preset **Wing blade** (`wingblade`). Status strip: Lance / Shard / Mirror (`ui.wing`, `ui.mirror`).
- A stroke is a lance (`wingLance`): root where the hand starts, straight if it bows under `straight` of its length (else faceted corners), a stepped notch on each edge near the root, a point at the end.
- **Shared hubs** (`BR.wingLayout`, every rebuild): lances starting within 0.9 widths of each other are one hub. The first one owns it and grows the fins (`wingFins`) in the gaps between the blades; behind blades that all go one way the fin is longest (`tail`). A lance begun near a hub is snapped onto it on release (`wingSnap`).
- **Shard**: one fin by hand; drawn from a hub it takes that direction, so no fin grows there.
- **Mirror**: twin across the glyph's centre line, stored with `fl` and the same seed, so its fins are the mirror image. One undo removes both.
- Wing strokes stay out of `linkStrokes`, magnetic tracing and corner splitting.
App check (`_test/wing.js`, `wingTest('pair' | 'cross')`, shaky dense pointer events): second reference from 3 strokes with Mirror (6 in the glyph), first from 7. Looked at both renders. 0.1-0.3 ms per pointer event. Undo 6 -> 4, redo 6; `fl` survives serialize.
Tuned by eye: taper exponent 1.3, tip 0.3, fin width 0.2 of its length, fin spacing 0.9 rad, shorter fins on a balanced (X) hub.
Not checked: by a real hand; curved lances; Mirror with the line tool; export to a font. Different from the references: fins are generated, so each hub's exact spikes are not the picture's - use Shard to place specific ones.

## Round: Ironwork - clean joins — 2026-11-18
User: "Yes, fix joins" (the sharp turn where a scroll end lands near another piece).
Cause: `ironRest` cut the last part off the fitted curve and patched on a new tail (a Hermite piece, or a displaced copy), which did not have to agree in bend with the rest.
Changed: `ironRest` is gone. In `ironFinish` a scroll end near another piece is moved to where it lands - alongside, touching, if it arrives within about 57° of something straight; otherwise onto the centre line - the move is eased back along the last 35-60 % of the scroll, and then the whole scroll is fitted again by `ironSmooth`, with the heading at a laid-alongside end fixed to the host's direction. So a joined scroll is one or two clean curves like a free one.
- "Something straight" is tested where it lands (the host must run on straight for two bar-widths each way), so a scroll is never laid alongside a curl or a tight bend.
- A free end with no room for even the smallest curl now finishes plain with its ball instead of squeezing in a knot (was a small blob).
Looked at (rough polylines, shake 0.1): scrolls leaving a bar and a rail steeply, coming down to lie along a bar and along a rail, starting at another scroll's end, ending beside another scroll: all clean arcs, joins flow in, no small knots (0 curls under 0.16). 4.6 ms per pointer event at most.
Not checked: by hand; a scroll whose two ends both lie alongside something.

## Round: Wing blade - overlay tests, reshaped pieces, switches — 2026-11-18
User: "the shapes arent accurate enough....do overlay tests"; then, mid-round: "add multiple toggles for different types of shapes and designs".
References copied to `_test/wing-ref-pair.png` (706x577, 48 px per cell) and `_test/wing-ref-cross.png` (823x370, 58 px per cell).
Rig `_test/wingfit.js`: `await wingFit('pair' | 'cross')` draws the stroke set through real pointer events and overlays it on the picture (white both, blue reference only, red brush only; `crop` enlarges a part); `await wingTune(...)` puts the strokes in directly and nudges each one's root, tip, width and piece while the overlap improves (the best the pieces can do).

Measured on the references, and what changed (CORRECTION of the first Wing blade round's shapes):
- Blades are wedges with a blunt, slanted end, not needles with notches. End width is about 4 % of the blade's LENGTH (12-17 px on every blade, whatever its root width), so `tip` is now a share of length. Notch default 0.
- Edges bow: width = tip + (root - tip) * (1 - t^2.2) fits the fat blades within 2 px (`belly` 2.2). A straight wedge left the optimiser choosing blunt slabs instead.
- Fins are a few broad thorns sized from the blade's length (about 0.2 of it), not many thin kites sized from its width. `size` is now a share of length, fin spacing 1.05 rad, no barbs or spurs.
- Hub reach 0.9 -> 0.5 widths (it was pulling separate roots together).
- New pieces: **Spike** (wedge to a sharp point), **Plate** (faceted slab for the body between hubs). **Shard** is now a thorn with a wide foot. Switches in the strip (they change the brush's node settings, so every stroke of the brush): Fins, Feathers (two shorter pointed blades fanned beside each lance, `feathers` / `fan`), Notch, Straight, plus Mirror.
- brushVersion 23 (preset replaced on load; `size` and `tip` changed meaning).

| overlap (iou) | pair, drawn | cross, drawn | pair, placed directly | cross, placed directly |
|---|---|---|---|---|
| first version, strokes placed by eye, spikes as shards | 48.0 | 49.9 | | |
| wedge + thorns, same strokes | 57.5 | 51.6 | 56.6 | 52.2 |
| strokes tuned (straight wedge) | 75.3 | 79.5 | 75.7 | 80.0 |
| + bowed edge, two body plates in the cross | 68.7 | 85.9 | 75.9 | 89.2 |
Drawn = pointer events with a shaky hand (0.03 cell; 0.08 cell gives 68.8 / 85.2). Final: pair covered 86.2 / on reference 77.2; cross 93.1 / 91.7.
Pair drawn (68.7) is below pair placed (75.9) because the inner lance's root is 15 px from the outer one's and snaps onto its hub. Not changed: the snap is the feature; the test is the awkward case.
Test mistakes: I first read a 4 px strip in the overlay as a large offset (checked the outline numbers: correct); `Image.decode()` never settles in a hidden pane, so the rig loads pictures with `createImageBitmap`.
Still different (looked at both overlays): the pair's hub - its spikes curve and the body between them is not a simple slab; the thin lances lose a lot of score to 2-4 px of edge. Cross: slivers along blade edges and at two tips.
Not checked: by a real hand; auto fins against the references (they are generated, so they cannot match specific spikes - the tests place every spike as a piece); Feathers / Notch / Straight only checked to switch on and draw; export.

## Round: Ironwork - scroll flows into its curl — 2026-11-18
User (picture of a scroll with the stretch just before the curl circled): "the curves aren't smooth enough".
What the picture showed: body and curl each smooth, but the body ran almost straight to its end and then turned at the curl's tightness - a jump in bend at the hand-over. The polar lead-in of the curl round did not cure it: it only moved the jump to where the lead-in began.
Changed (`ironLayout`, `blend`): the curl is fitted tight again (no lead-in; `lead` is always 0, the fallback logic is idle). At assembly the scroll is cut back `min(0.45 x length, 3.2 x curl radius)` before its end, the curl is entered five steps (about a fifth of a turn) in, and one cubic joins the two: it leaves the scroll along the scroll's heading and arrives in the curl with the curl's heading, its handle there set from the cubic's end-curvature formula so it arrives as tight as the curl is at that point. Applies to hand-drawn and Fill scrolls alike.
Looked at (rough polylines, shake 0.1, whole view and enlarged): five scrolls, C and S: the bend builds up steadily into every curl, no flat-then-turn. 0.8 ms per pointer event.
Not checked: by hand; Fill motifs and gate designs with the blend (not re-rendered this round); other strokes join to the blended line, but curl fitting still tests the un-blended curl, which the blend only cuts inside of.

## Round: Wing blade - Body, Auto, Weld; mirror line; no root snap — 2026-11-18
User: "keep perfecting accuracy, find new mechanisms and ways to make it work, do smart mini AI strokes".

| overlap (iou), drawn with pointer events | pair | cross |
|---|---|---|
| end of last round | 68.7 (20 strokes in glyph) | 85.9 (15 strokes, two of them hand-drawn body plates) |
| this round, pieces picked by hand | 81.7 | 86.1 (13 strokes, no body drawn) |
| this round, every stroke drawn as Auto | 80.9 | 82.4 |
| shaky hand 0.08 cell | 81.2 | 85.6 |
Placed directly (`wingTune`): pair 82.6, cross 87.1. Final covered / on reference: pair 93.6 / 86.5, cross 92.0 / 93.1.

New mechanisms:
- **Body** (`body` 2.5, switch in the strip; `wingWelds` in `wingLayout`): two roots that stop within 2.5 blade-widths of each other are bridged shoulder to shoulder (convex outline of the two root sections). A ring of blades closes into a body with nothing drawn there. Cross without its two body plates: 76.3 with Body off, 86.1 on.
- **Auto** piece (`wingPick`, now the default in the strip): a stroke decides what it is on release - both ends in ink and stubby = plate; shorter than 4.5 widths = shard; rooted in the flank of a blade (past its first 12 %) = spike; else lance. Costs 0.8 (pair) and 3.7 (cross) against hand-picked pieces; on the cross it calls the short blunt stubs shards where the fit prefers lances.
- **Weld** (`weld`, switch, default OFF): a flat web in the crotch wherever two pieces cross or one is rooted in another, deeper at narrow angles. Measured 0 / 0.15 / 0.3 / 0.5: no gain on either reference (pair 75.4 / 75.5 / 75.3 / 74.9 at that stage, cross unchanged) - the pair's crotches are open. Kept as a look, not as accuracy.

Found by the overlays:
- The pair picture's mirror line is at x = 355, not the picture's middle (353): axis 353 / 354 / 355 / 356 / 357 gave 74.9 / 78.5 / 80.0 / 78.6 / 74.5. The rig now takes `axis`.
- CORRECTION of the first Wing blade round: moving a lance's root onto a nearby hub cost 6 points on the pair (roots 10 px apart). A blade now stays exactly where it is drawn; hubs are found by nearness only (`wingSnap` is used by Auto, nothing is moved).
- Shard profile straightened (0.62 of the foot at half way, was 0.48 at 45 %): the fit kept choosing lances for thorns.
- brushVersion 25 (another session took 24 for its own preset).
Note: the final runs had Weld at 0.5 (left over in the test page's saved brush); by the sweep above that is within half a point of off.
Still different (both overlays looked at): pair hub - curved spikes and the mass between them; a 2-3 px sliver along the long lances. Cross: the lower-left blade's underside and the upper-right blade's root.
Not checked: by a real hand; Auto on designs other than these two; Body with roots of very different widths; Feathers / Notch.

## Round: Ironwork - five improvements — 2026-11-18
User: "find 5 ways to make this brush better and implement them". Chosen for effort saved while drawing:
1. **Live preview of multi-piece strokes.** A gate, pales or an ornament row is shown as its real pieces while the pointer is down (`ironPlans`: `BR.ironMulti` against the kept layout on every move, carried as the stroke's `ghost`; `buildContours` draws the ghost). Was a plain bar / frame until release.
2. **Fill again = next motif.** Pieces a Fill click makes are tagged (`fg` group, `fm` motif; kept on save). A Fill click inside a tagged group's box removes that group and fills with the next of heart, lyre, cees, quatre, s, rings. Mirror twins are not tagged.
3. **Bars fall into rhythm.** In `ironFinish`, a straight piece drawn parallel to two or more bars at a regular spacing moves onto the next place in the row if it is within 0.34 of the spacing of it.
4. **Ornaments line up.** A knot / husk / basket clicked on a bar takes the level of the same ornament on a neighbouring bar if that lands within 0.9 of its size.
5. **Mirror follows the frame.** `ironMirror` reflects across the middle of the smallest frame or arch round the stroke's first point; outside any frame, the middle of the glyph as before.
App check (real pointer events, numbers read back):
- 1: a gate half-dragged shows 187 outlines with 1 stroke in the glyph, 1.5 ms per move; 27 strokes on release.
- 2: six more clicks on a filled cell gave lyre, cees, quatre, s, rings, heart; the glyph kept 3 strokes' worth each time (frame + motif).
- 3: beside bars at 2 and 2.75, bars drawn at about 3.45 and 5.3 landed on 3.5 and 5.
- 4: knots clicked at -3, -3.3 and -2.75 on three bars all sit at -2.78; one clicked 3.5 lower stayed apart.
- 5: in a frame from 14 to 22 in a 30-wide glyph, a bar at 15.5 got its twin at 20.5; a bar at 3 outside the frame got its twin at 27.
No console errors. Looked at the released gate.
Not checked: by hand; the preview with Mirror on (twins appear only on release); cycling a motif that a Gate design placed (those are not tagged); rhythm snapping can move a bar the user wanted off-rhythm by up to a third of the spacing.

## Round: Wing blade - mech pieces, one-drag wings, looks, its own panel — 2026-11-18
User: "upgrade the system even further and go 5x more in depth for customizations and cooler mech style panels, wings, etc closely following the same style".

Built (brushVersion 26; another session's Dot matrix preset holds 24):
- **Panel** (`panel`): armour plate along the drag in five cuts (`wingPanel`): chamfer, split, vent, arm, shield. Width = brush size x `panelW`.
- **Strut**, **Joint**: thin bar with a pinned boss each end; a faceted pivot with pin hole and lugs (click, or drag to size and turn).
- **Cuts** (`wingCut`): panel lines, slots and pin holes are outlines wound the other way, so they take ink out of their own piece only; another piece lying over the spot stays solid. No raster carve involved.
- **Wing** (`wing`, `BR.wingMulti`): one drag = spar + feathers as ordinary strokes, in five layouts: fan, comb, two tiers, stack, crest. Feathers go to the side the stroke bows towards (below the spar if straight). `quills`, `spread`, `sweep`, `falloff`. One undo removes the whole wing; Mirror twins every piece.
- **Blade end** (`tipStyle`: cut, point, chisel, fork), **blade edge** (`edge`: clean, stepped, serrated), **panel line** on lances (`seam`).
- **Looks**: Lancer, Seraph, Heavy, Razor, Raptor - one click sets end, edge, belly, end width, side feathers, panel lines, fins.
- **The look travels with the stroke** (`st.sty`, `wingStyleOf` / `wingStyled`): end, edge, panel line, notch, side feathers, fan, belly, end width for blades; the cut for a panel. Changing the look changes what is drawn next, not what is there. Found on the first test sheet: all five panels showed the last cut picked, because the cut was a brush setting. Body, Weld, Fins, Straight and fin length stay brush-wide.
- **Wing blade panel** (`#p-wing`, `layout.wing`, opens with the brush like the Ironwork one): piece pictures, layout pictures (Wing in hand), cut pictures (Panel in hand), looks, blade end, blade edge, switches. Sliders only for the piece in hand, three or four at a time. The strip keeps the pieces and Mirror; the switches moved to the panel.

App check (`_test/wing.js`: `wingTest('wings' | 'parts' | 'mech')`, real pointer events; looked at each): six wings in five layouts (48 strokes from 6 drags, up to 0.7 ms per pointer event); five armour cuts all different, strut, clicked and dragged joint, a lance in each of the five looks side by side; a mirrored assembly (arm panels, comb + fan wings, joints, struts, shields, vent spine: 34 strokes from 7). A wing undoes in one step (7 -> 0). Panel opens, shows Feathers / Spread / Shortening for a fan wing.
Overlay regression: cross 86.2, pair 82.3 (were 86.1 / 81.7).
Test trap: the pane kept a stale nodes-ui.js after the other session changed it and the app failed to start; fetch each file with `cache: 'reload'` before reloading.
Not checked: by a real hand; the panel by eye beyond one screenshot (the lower half was off screen); sliders dragged by a pointer; export to a font file with cut outlines (the app's canvas fill is correct; the font's fill rule was not looked at); stepped and serrated edges are small at this size; cuts on lances vanish where another piece overlaps them.

## Round: Wing blade - mech pieces reworked to the references' rules — 2026-11-18
User: "the new shapes dont match the previous aesthetic...find out reasons why....atleast 5", then "Yes, rework them".
Seven reasons found (measured on the references and on the test sheets at 56 px per cell): interior cut-outs (references 0.1-0.3 % of ink, sheets 4-5 %); perfect regularity (comb feathers all 46 deg, all 0.70 apart; reference neighbours differ ~11 deg and ~25 % in length); constant-width bars; stubby 3:1 slabs with parallel edges against 6:1-16:1 tapering blades; pieces symmetric about their own axis; 45 deg chamfers and regular polygons; parts assembled with gaps instead of fused into one mass.

CORRECTION of the previous round's pieces (brushVersion 27):
- **Armour** (was Panel; `wingPanel`): five solid cuts with no lines or holes inside - Slab (one shoulder steps in), Twin (two blades, open V), Rake (three uneven fingers), Arm (knuckle + one spur), Guard (lopsided kite with a back hook). Broad root, slanted end, one edge straighter than the other, key points moved by the stroke's seed. Width capped at 0.3 of the length; `panelW` 2.4 -> 1.8. Saved ids unchanged (chamfer / split / vent / arm / shield).
- **Hub** (was Joint; `wingHub`): 5-7 thorns of different lengths round a small core, one of them longer. No pin hole, no lugs.
- **Link** (was Strut; `wingLink`): a bar tapering 0.8 -> 0.2 of the half-width with a lopsided knuckle each end. No bosses.
- **Nicks** (was Panel lines, `seam`): two nicks bitten out of one edge of a lance, open to the outside. The interior groove is gone. `wingCut` is no longer used by anything.
- Stepped and serrated edges: positions and depths differ step to step and tooth to tooth (stroke seed).
- **Wing layouts** (`wingMulti`): every feather's place, heading, length and weight is off by a little (`vary`, stroke seed); gaps along a comb are uneven shares; comb feathers are fatter at the root (width factor 1 -> 0.7 along the spar, was a flat 0.72); a fan, stack or crest mixes in a few pointed blades.
- Armour and links now take part in Body and Weld like blades, so parts fuse.

Re-measured: interior holes parts 0 %, wings 0.02 %, mech assembly 1.3 % (9 enclosed gaps between parts; was 4.0 %, 286). Comb of 8: headings 40-49 deg, gaps 0.42-0.90, lengths 1.9-3.4. Looked at the parts sheet and the mirrored assembly. Overlay regression: cross 86.2, pair 82.3 (unchanged).
Test trap: another session added a lettering mode and the app now opens in it; the rigs call `typegen.setMode('font')` first. Not checked: any of this in lettering mode; by a real hand; the Wing blade panel's new pictures by eye.

## Round: Wing blade - Cut (negative strokes) — 2026-11-18
User: "add negative strokes".
- **Cut** (`ui.neg`, stroke flag `neg`; pinned switch on the strip, checkbox in the old panel): the piece in hand - any of them, a whole Wing included - is taken out of everything drawn before it; strokes drawn later go on top. Auto, Mirror and the look still apply. Saved with the stroke.
- Uses the existing carve path with `crisp` (straight-segment outline, up to 110 px per cell), and only the outlines whose boxes the cut reaches are redrawn; the rest keep their exact corners. Cut strokes stay out of `wingLayout` (no hub, bridge or weld) and out of Auto's reading of the surroundings.
- Body no longer bridges two roots when the bridge would be a sliver (area under 0.35 x gap x widths): three stacked parallel blades on the test sheet had been joined by a hairline.
App check (`wingTest('cuts')`): thorn bite, spike slit, hub-shaped hole, a lance slash, three bites in an armour slab, then a spike drawn across a cut and left whole. Looked at it. 4-8.5 ms per pointer event while a cut is being drawn, 105 ms full rebuild with 7 cuts. Undo / redo 11 -> 10 -> 11, `neg` survives serialize. Overlay regression cross 86.2, pair 82.3.
Not checked: by hand; in lettering mode; a Cut over nothing leaves an invisible stroke in the glyph; export.
Note: the other session rebuilt the brush strip into chips (`barControls`); Cut sits there as a pinned switch beside Mirror.

## Round: Wing blade - armour seeds from the detailed reference; Cut that fits the blade — 2026-11-18
User sent the detailed artwork the two silhouettes come from ("create new panel seeds with this inspiration ... closer to our original reference"), then: "make sure the negative strokes dont make weird slashes or cuts that dont match our design language".
CORRECTION of the rework round: the references are blurred silhouettes of a design that DOES carry interior detail, so "no interior detail" was too strict. The rule is which detail: slits that run with a blade's edge (never across it), small groups of slanted vent slots near the broad end, plates laid over each other with a thin gap. (Read off the picture by eye; the image was pasted into the chat and is not in `_test/`, so none of this is measured.)

- **Five armour seeds** (`panel` now has ten cuts): Vane (slit running out from the shoulder step, three vents at the root), Pauldron (long lower plate + shorter shoulder plate laid over it), Greave (knee, forked end, vents, two slits), Crest (centre piece, a V of slits), Fin (short stepped blade, two vents). Same silhouette rules as before: broad root, slanted or pointed end, lopsided, seed-varied. Slits and slots are cut with `wingCut` (own piece only). `detail` (switch Detail, 0 = bare silhouettes).
- **Cut fits the blade** (`BR.wingCutFit`, on release, for cuts made with a blade piece): drawn along a blade inside it -> a slit holding the same share of the width, thinning to the end; a short stroke at an edge -> a notch, a thorn standing on that edge and leaning the way the blade runs; a short dab in the middle -> **Vents** (new piece `vents`: a row of slanted slots); drawn right across -> a plate gap, thin and leaning 35 deg off the blade's line. Over nothing, or drawn as armour / hub / wing, it still cuts as drawn.
App check: `wingTest('seeds')` (each seed twice) and `wingTest('cuts')` (sloppy cuts came out as notch, slit, hub, gap, notch, notch, vents, gap). Looked at both. Undo fine; overlay regression cross 86.2, pair 82.3.
Not checked: by hand; lettering mode; the seeds' pairs differ only slightly (seed variation is small on them); a cut that fits to the wrong blade where two overlap; export of cut outlines.

## Round: Wing blade - Soft, no star cuts, four seeds from the black silhouette — 2026-11-18
User (with the full poster, saved as `_test/wing-ref-poster.webp`): "the new panels are too sharp and there is a cut that looks like a star which is weird ... keep the vents and slits but follow the original stylization". Then a second picture (black mecha silhouette, pasted, not saved): "study shape language and add to your seeds".
- **Soft** (`soft` 1, switch; `wingSoft`): every corner of every wing piece's outline is rounded and needle points become blunt soft ends (a corner gives up at most 0.4 of either edge beside it, so slits and vents keep their shape and turn pill-ended). Bridges and webs are left as they are. Armour slits are a third heavier (`gb` 0.075 -> 0.1) so they survive the softening. First try at 0.6 with a 1.5 r cap still read as sharp; 1 with a 2.2 r cap is shipped.
- **No star cuts**: a Hub or Link drawn as a Cut is read as a plain dab and fitted like any other cut (on the sheet it became vents).
- **Four more armour seeds** (14 cuts now), read off the black silhouette by eye: Pod (chunky block over a shorter jaw, three vents), Slats (three loose slivers, each shorter and starting later), Chevrons (a spine of V shapes shrinking down the stroke), Block (heavy faceted plate with a bite and one slit).
Looked at `wingTest('seeds')`, `('seeds2')`, `('cuts')`. Overlay with Soft 0 / 0.6 / 1 / 1.5: cross 86.2 / 86.1 / 86.1 / 86.1, pair 82.3 / 82.2 / 82.1 / 82.1 - no measurable change either way, so Soft is a look, not an accuracy gain.
Not checked: by hand; lettering mode; the new seeds against either new picture by overlay (judged by eye only); Chevrons and Slats are several loose pieces by design, which the earlier "one fused mass" finding would count against.

## Round: Wing blade - vent clusters that differ — 2026-11-18
User: "the vent hole clusters need different size seeds".
Every vent cluster (the `slots` in the armour cuts and the `vents` piece a fitted Cut becomes) now takes from the stroke's seed: how many slots (the cut's usual number +/- 1, 2 to 5), each slot's width (uneven shares of the cluster), each slot's height (graded down along the cluster by 40 %, three times in four from the root end, else the other way, plus +/- 15 %; never under half). Armour slots stand on one line and shorten upward; cut vents stay centred on the blade. `vary` scales all of it (0 = the old equal rows).
First version (grade 50 %, minimum 0.35, slot 0.3 of its share) left some slots as dots once softened; shipped 40 % / 0.5 / 0.36.
Looked at `wingTest('seeds')` and `('cuts')`: nine armour clusters came out with 2 or 3 slots of visibly different heights, the two cut clusters grade in opposite directions. Not checked: by hand; clusters of 4 or 5 (none came up on the sheet).

## Round: Wing blade - one size per vent cluster, Alt + draw = Cut, onion skin — 2026-11-18
User: "if its the same cluster every hole needs to be same size but only should change if its kept on redrawn in different seeds. cut outs / negative strokes can be done through alt+click which also shows onion skinning / prediction of next cut (do this prediction preview / onion skinning for every action)".
- CORRECTION of the previous round: inside one vent cluster every slot is now the same size. Count (usual +/- 1, 2 to 5), slot width and slot height (0.5 to 1 of full) are the cluster's own, from the stroke's seed, so they only change when the stroke is drawn again. Applies to armour `slots` and the `vents` piece.
- **Alt + draw = Cut** with a wing blade brush (the Cut switch still works). Alt + left-drag used to set the brush size for every brush; with a wing blade brush that is now Alt + RIGHT-drag (Alt + scroll and [ ] unchanged). Other brushes are unchanged. Tooltip on the size slider updated.
- **Onion skin** (`wingGhost`, drawn in `draw()`): blue = ink to be added, red = ink to be taken away.
  - while a stroke is being drawn: the pieces it becomes on release - Auto's choice, a Wing's spar and feathers, Mirror twins, a Cut fitted to the blade under it. The stroke in hand is left out of the glyph meanwhile (`buildContours`), so no raw line and no live carving.
  - while hovering: what a click would make, for the actions a click does - a Hub, or a Cut dab (Alt held or Cut on), which shows the vents or notch it will become.
  - Preview and result come from one function (`wingResolve`, which `wingFinish` now also uses) and one seed (`wingSeed`, rolled ahead and handed to the next stroke), so what is shown is what lands. A Cut click (a single point) is read as a dab.
- Mirror twins are now placed right after their originals instead of at the end of the glyph (matters for the order cuts apply in).
App check (synthetic pointer events with altKey, looked at each): Alt-drag along a blade showed a red slit mid-drag and left `-spike` on release; Alt-hover showed three equal red slots and "Cut · Auto" at the cursor, the click left `-vents` with three equal slots; a Wing drag with Mirror showed both wings in blue before release and the same 12 pieces after. One undo removed the mirrored wing (15 -> 3). `wingTest('cuts')` gives the same pieces as before. Overlay cross 86.1, pair 82.1.
Not checked: by a real hand and a real Alt key (Windows may still focus the menu bar on Alt; keydown is prevented while the brush is in hand); the line tool (no preview there); lettering mode; hover preview for pieces a click does not make (lances and armour show nothing until the drag starts).

## Round: Wing blade - onion skin fixed for strokes that add ink — 2026-11-18
User: "the preview doesnt work properly for addtitive strokes fix it".
Cause: the app opens in Lettering mode (the other session's), which paints through `drawLettering()`. The onion skin was only painted in `draw()` (Font mode), while `buildContours` hides the stroke in hand in both. So in Lettering a stroke that adds ink showed nothing at all until release. I had only ever tested the preview in Font mode (said so last round under "not checked").
- `paintWingGhost(z)` is called from both `draw()` and `drawLettering()`; in a lettering piece it is painted through the active letter's own placement (`LT.matrix(active)`).
- The skin is laid out with what is already there (`BR.wingLayout` over the existing pieces plus the ones to come): a lance drawn onto a hub that has an owner shows no fins of its own, and the Body bridges and webs it will make to its neighbours are in the skin. Before, every lance in the skin grew its own fins and no bridge showed, so it did not match the result.
- Ink to come is painted at 0.78 (was 0.5) so it reads as the stroke itself; cuts stay red with an outline.
App check in Lettering mode (synthetic pointer events, looked at each): a Wing drag over a letter showed the fan mid-drag and left the same 6 pieces; an Auto lance drawn from that fan's root showed as one blade with no fins and landed the same. Undo removed both. Font mode: `wingTest('cuts')` same pieces, overlay cross 86.1, pair 82.1.
Not checked: by a real hand; Mirror in Lettering mode does nothing (a letter has no centre line: `g.adv` is undefined there) - not changed; the hover skin in Lettering; the line tool has no skin.

## Change: Wing blade - onion skin for cuts only — 2026-11-18
User: "make the preview only on negative strokes".
- A stroke that adds ink is drawn as it goes again (real ink, no skin); what Auto picks, a Wing's feathers and Mirror twins appear on release as before the preview existed.
- The skin stays for cuts: while a Cut is drawn (fitted to the blade under it), and on hover with Alt held or Cut on. The Hub hover skin is gone (it adds ink).
App check, Font mode (synthetic events): mid-drag pixel on an additive lance is ink black, same as after release; mid-drag pixel on an Alt cut is the skin's red and the screenshot shows the red slit; release leaves `-spike`. Not re-checked in Lettering mode after this change (same two conditions apply there); not by hand.

## Round: drawing over an existing stroke — 2026-11-18
User: drawing over an existing stroke makes it "extremely thin and then bloated"; and (mid-turn) carve stops you drawing in the carved-out area.
Rig: `_test/overdraw.js` (`overdrawTest()` in the app): the same line again, slightly to one side, over the middle only, three passes, drifting away, crossing twice.

Reproduced: a retraced stroke was 12% of its width along the whole overlap with full-width blobs at both ends.
Cause: the structure pass treated the second stroke as a separate member: (a) Room squeezed both to the minimum because a "neighbour" was 0 away; (b) both ends counted as joined to the first stroke, so they lost their taper and, with two joints, closed a loop that lifted the load there.
Fixes (brushes.js):
- `over` in `linkStrokes`: a stroke with 60% or more of its length within a quarter of the two widths of another stroke is the same ink. The pair does not join, does not meet or close loops in `measureStructure`, and does not squeeze each other. Each is drawn as it would be alone.
- Room: the squeeze now fades out as two lines come closer than their widths (edges touching = full squeeze, lying on each other = none). Half a width apart used to be 12%; now 94%.
| case | thinnest before | after | (alone = 0.47) |
|---|---|---|---|
| same line again | 0.12 | 0.47 | |
| a little to one side | 0.12 | 0.47 | |
| half a width to one side | 0.12 | 0.94 | |
| three passes | 0.12 | 0.47 | |
| crosses it twice | 0.12 | 0.51 | |
| a full width to one side (a real neighbour) | 0.47 | 0.47 | unchanged |

Carve report: same cause. A stroke drawn on top of the carved body was a "neighbour at distance 0" of that body and was squeezed to a hair, so it looked as if nothing could be drawn there. (Order was already right from the previous round.) Checked: blade and body strokes drawn inside a slit are inked; a second slit drawn after cuts them.
Fuzz 104/104.

## Round: Wing blade - armour cuts and vent types where they can be found — 2026-11-18
User: "i dont see the new panels types or vent types when creating stuff."
Cause: the other session moved the wing controls from the Wing blade panel onto the brush strip (`barControls`; the panel no longer opens). There the fourteen armour cuts only appeared after Armour was in hand, and Armour itself was folded into the "..." menu on a normal-width strip (pieces fold from the end of the list). Vent types did not exist as a choice at all: vents only came from armour and from a Cut dab.
- **Armour** chip, always on the strip: the fourteen cuts with pictures; picking one puts Armour in hand.
- **Vents** chip, always on the strip, and a **Vents** piece: a cluster of slots along the drag, always cut out (red skin while drawing). Four shapes (`vent`): Slanted, Upright, Chevron, Dashes (two or three long slits, each shorter). The shape also applies to armour vents and to vents a Cut dab becomes. It travels with the stroke (`sty`: `cut|vent` for armour, the vent for a Vents cut), so changing it changes what is drawn next.
- Piece order on the strip: Auto, Lance, Armour, Vents, Wing, Spike, Shard, Plate, Link, Hub - the ones looked for first fold away last.
App check (clicked the real chips, Font mode): strip reads Auto | Lance | ... | Cut | Mirror | Armour | Vents | Style | Adjust | Switches; the Armour sheet shows all 14; picking Vane then dragging drew a Vane; each of the four vent shapes picked and dragged over a blade cut its own cluster (looked at the result). No console errors.
Not checked: in Lettering mode; by hand; Chevron vents come out as soft crescents with Soft on, and Dashes are thin at small sizes.

## Round: Wing blade - a quieter strip, hold-a-key switcher, icons, animated tooltips — 2026-11-18
User: "remove the brush strip clutter by making interaction designs like hold down tab and scroll to switch between different types of something. vents ... make it a flyout panel when alt+tab is held down ... change naming tools like 'mirror' and use icons to depict them and have animated tooltip for everything."
- **Strip** (wing brush only; `barControls` returns `fold: true`): brush name, the one piece in hand, "..." (all pieces), Cut and Mirror as icons, the type of the piece in hand when it has one (armour cut / wing layout / vent shape), and Style / Adjust / Switches as icons. The always-on Armour and Vents chips of the last round are gone again.
- **Switcher** (`wingHud`): hold **Tab** and scroll = the piece; hold **Shift + Tab** and scroll = that piece's type (armour cut, wing layout, vent shape; a look for blades). A card above the strip shows the row of choices, the one in hand lit, its animation playing; scrolling applies at once, clicking works too, letting go closes it. Tab no longer opens the glyph picker while the wing brush is in hand (it still does with every other tool and brush).
- **Vent flyout**: hold **Alt + `** (the key above Tab) and scroll. NOT Alt + Tab as asked: Windows takes Alt + Tab for its window switcher and the app never receives it. Alt + scroll still sets the size when the flyout is not open.
- **Animated tooltips** (`wingScene` / `wingScenePaint` / `showWingTip`): every wing control - pieces, the fourteen armour cuts, wing layouts, vent shapes, looks, blade ends and edges, Cut, Mirror, each switch (plays off / on), each slider (sweeps its range), the three chips - shows a looping picture drawn by the real brush with the current settings, plus its name and a line of text.
App check (real key / wheel / mouseenter events, Font mode): strip reads `Auto | ... | Cut | Mirror | Style | Adjust | Switches`; Tab opened the Piece card without opening the glyph picker, two scrolls gave Armour; Shift + Tab gave "Armour cut" and a scroll changed the cut; Alt + ` gave "Vent shape", two scrolls changed it and left the brush size alone; hovering every strip button and every item in the three sheets produced its tip (names listed, no console errors); looked at the Piece card, the vent card and the Mirror tip. Overlay cross 86.9, pair 82.6.
Found on the way: `hideWingTip` and the icon table are reached by the strip's first draw while the file is still loading, so they are `var` / defined early (a `let` there would have stopped the app starting with a wing brush in hand).
Not checked: with a real keyboard and wheel (Tab focus, and Alt + ` on non-US layouts, where that key may be a dead key); Lettering mode; at the pane's real size the cards were only seen scaled down; other brushes got no icons or animated tips; the help sheet does not list the new keys. `wingTest('cuts')`: its last cut sits on the slab's edge and now reads as a notch instead of a plate gap - a borderline test stroke, not a rule change.

## Round: Wing blade - tooltips that wait, switcher at the pointer — 2026-11-18
User: "the animated tooltips are blocking the flyout panels make a proper trigger condition for the tooltips which feels natural and doesnt hinder other UI elements, holding down tab spawns panel near cursor within a vertical list of the things".
- **Tooltip trigger** (`wingTipOn` / `showWingTip`): shows only after the pointer has rested on a control for 0.55 s; once one has shown, the next control answers in 0.06 s (reading along a row), and that quickness lapses 0.45 s after the last one closed. Never with a mouse button down, never while the switcher is open, never on the strip while a sheet is open above it. Any press, scroll or key removes it.
- **Tooltip place**: for a control inside a sheet, beside the sheet (right, or left when there is no room), level with the control; for the strip, above the strip. It no longer lies over the sheet or the strip. CORRECTION of the last round, where it appeared at once and above whatever was hovered.
- **Switcher** (`wingHudDraw`): opens beside the pointer (18 px to its right, or to its left near the window edge), placed once and kept there while scrolling; the choices are a vertical list (icon + name, scrolls when long, the one in hand kept in view), with the animation, name, text and keys in a column to its right. CORRECTION of the last round's wide card above the strip.
App check with the real pointer (hover tool) at 1000 x 660: no tip straight after landing on Mirror, tip present 1 s later with its bottom (546) above the strip's top (557); clicking Style opened the sheet with no tip over it; resting on Heavy in the sheet put the tip at x 645-861 against the sheet's 363-635 (no overlap); Tab with the pointer at 284, 355 opened the list at x 302, ten rows stacked in one column, a scroll moved to Lance and the tip stayed hidden. Looked at both screenshots. No console errors.
Not checked: real keyboard and wheel; Lettering mode; the list with fourteen armour cuts on a short window (it scrolls; only seen with ten rows).

## Round: Wing blade - smart joints and plate gaps for every element — 2026-11-18
User: "our armor plates needs 5x smarter blend in / joining mechanism because currently the armor plates dont match when placed with our other elements, do passes to make smart joints and smart blend in for every element that we have".
What was wrong (seen on the new sheet with the mechanisms off): armour laid on a blade simply merged into it - only its slit showed, and its vents were invisible because their cut-outs only cut the armour itself and the blade's ink showed through; pieces begun a little short of their host floated; a fat thorn on a thin blade stuck out of the blade's far side.

Five passes (`join` 1, switch "Smart joints"; `gap` 1, switch "Plate gaps"):
1. **Seat, on release** (`BR.wingSeat`, called from `wingResolve` for every piece that adds ink): a root begun within about the piece's own width of another piece, and growing away from it, is run back until it is well inside; an end that stops short of a piece it is heading for is carried on into it. The piece's line is never moved sideways, only lengthened. Roots that sit beside another root are left to Body.
2. **Butt and neck, every rebuild** (`plan.seat` from `wingWelds`, used in `wingLance` / `wingPanel`): a piece rooted in another keeps its butt inside the host (no poking out of the far side); a piece whose host is under 0.6 of its own width necks down to the host's width where it leaves it and opens over two widths.
3. **Gussets, every rebuild**: a small web each side of a piece where it leaves its host (the Weld mechanism at 0.3, for rooted joints only). Weld itself is unchanged and still off.
4. **Cladding, on release**: armour drawn along a blade it starts on (within about 25 deg) takes the blade's direction and a width 1.2 x the blade's there.
5. **Plate gap, every rebuild** (`buildContours`): everything drawn before an armour plate is cleared from under it and for a thin margin round it (carve path, crisp, only the outlines it reaches), then the plate is drawn. Its vents and slits now show the page, and its edge reads against the blade beneath. Armour with a gap gets no gussets: it stays a plate of its own.

Sheet `wingTest('joints', { set: { join, gap } })`, off against on (looked at both): thorn root 4.59,-10.79 -> 4.36,-10.35 and necked into the thin blade; armour 2.58,-5.51 -> 8.59,-6.52 turned to end at 8.65,-6.01 with width 0.8 -> 0.92, gap and vents visible; arm armour root 10.42,-5.31 -> 9.64,-6.08 (was floating); a lance ending 0.4 short of another carried on 7.02,-0.86 -> 6.03,-1.40; link and plate run into their hosts. The mirrored mech assembly still reads as one piece.
Overlay, clean look: join off cross 85.3 / pair 81.4; on 85.2 / 81.1. First version cost the cross 2.1 points (necked every rooted blade and seated roots Body already bridges); fixed by necking only under 0.6 and leaving root-beside-root to Body. First reach (0.7 widths for a root, 0.5 for an end) left two pieces floating; now 0.9 of the piece's real width and 0.8.
Cost: joints sheet 2 ms -> 66 ms per rebuild and 0.6 -> 15 ms per pointer event with two armour plates (each plate gap is a carve); mech assembly 102 ms per rebuild.
Test mistake: a regression run straight after `wingTest('mech')` read 81-84 because that sheet leaves the Heavy look on the brush; scores above are with the look reset.
Not checked: by hand; Lettering mode; many armour plates on one glyph (cost grows with each); armour over armour; a seated root when the host is later erased (the root stays where it was run back to).

## Round: Wing blade - joints reworked after "i dont think they look good" — 2026-11-18
User asked why the smart joints looked wrong; six reasons found on the joints sheet, then "Yes, rework them".
Reasons (sheet measured at 56 px per cell; how the references join is from looking, not measured): the plate gap was an even closed hairline round the armour (7 % of its width; enclosed holes 0.13 % -> 0.61 %); armour sat inside the blade's outline like a decal; necking gave fat roots a stem; gussets rounded the crotches (webs 2 -> 7); carried-on ends made blades end inside other blades; joins were symmetric.

CORRECTION of the previous round - three of its five passes are gone or replaced:
- **Necking: removed.** A root keeps its full width. (Butt trim stays: the butt is still kept inside the host.)
- **Gussets: removed.** Webs only with Weld on, as before that round. Crotches stay sharp.
- **Carried-on ends: removed.** `wingSeat` no longer touches a far end.
- **Plate gap: one slit, not a ring.** The clearing under an armour plate is the plate itself with its root shifted sideways by 0.16 of its half-width (`buildContours`), so what shows is a single slit along one edge, widest at the root and closing to nothing at the end. The plate's vents and slits still show the page.
- **Cladding: overhang.** Armour laid along a blade still takes the blade's direction, but is no longer resized. If its root would not reach past 1.3 of the blade's half-width it is pushed out to the side it already leans to; its slit edge is turned to face the blade's middle (`fl`).
Kept unchanged: root seating (a root begun just short of its host is run back into it).

Joints sheet after (looked at it enlarged): fat thorn sits on the thin blade at full width with sharp corners; armour on the blade shows one tapered slit along its inner edge and three vents open to the page; the short lance is left short of the blade it points at (ends are free again). Webs 7 -> 3 (Body bridges only), six pieces seated.
Enclosed holes on the sheet are now 1.85 % (15 holes): higher than with the ring, because the armour's vents and slit are now real openings. That is detail the detailed reference has, not outline; the silhouette-only figure (0.1-0.3 %) does not apply to armour with Detail on.
Overlay: cross 85.3 and pair 81.4 with smart joints off and on alike. Rebuild of the sheet 51 ms.
Not checked: by hand; Lettering mode; armour over armour; the slit's side on armour that is not laid along a blade (it is whichever way the plate was drawn).

## Round: flat armour, plates that join, hold-B brush picker — 2026-11-18
User: "make the armor plates flat without vents, vents need to be added manually. holding down B shows all the brush types with use cases thumbnail image"; mid-round: "two or more armor plates overlap in a weird way fix it and make it behave like our original plate mechanism".
- **Flat armour**: the automatic vent clusters are gone from all six cuts that had them (the `slots` helper is deleted). `detail` now defaults to 0, so plates are bare silhouettes; switching Detail on brings back only the edge slits. Vents come from the Vents piece or an Alt dab. Pictures and hints of the cuts updated. (A saved brush that has Detail stored as on keeps its slits.)
- **Plates join** (`buildContours`): an armour plate's gap no longer cuts other armour. Armour outlines are tagged `plate`, and a carve made only of plate gaps leaves tagged outlines alone, so two or more overlapping plates merge into one shape, as plain Plate pieces do. The gap still parts armour from blades and other ink. (My reading of "our original plate mechanism": plates simply union. Not confirmed with the user.)
- **Hold B** (`brushHudOpen`, 0.26 s hold; a tap is still just the brush tool): a card at the pointer with the three nibs and every brush of the project, each with a thumbnail drawn live by that brush on a small sample (`brushThumb`: wing blades through `wingScene`, ironwork through `ironFinish` / `ironLayout`, circuit lines as routed traces with their drilled holes, everything else as three linked strokes with melt and metaballs) and a line on what it is for (`BRUSH_USES`). Scroll steps through them and switches brush as it goes; clicking picks; letting B go closes.
App check (Font mode): Detail default reads 0; a blade with three overlapping plates and a group of three plates with no blade under them were drawn and looked at - flat, no vents, plates merged, the slit only where a plate meets the blade. Hold B: nothing straight away, card open after 0.5 s with 11 cards, none of the thumbnails blank, a scroll moved Wing blade -> Dot matrix, release closed it, a tap did not open it. No console errors.
Not checked: with a real keyboard (B's key repeat while held); Lettering mode; the card on a small window (it scrolls); thumbnails for brushes made in the node editor (they take the generic three-stroke sample).

## Round: plate join - review, two bugs fixed, then a review of the fix — 2026-11-18
User: "review, criticise the plate join mechanism", "Yes, fix those", then "review, criticise and fix after its done".
Review findings, each tested in the app or read in the code:
1. BUG: a cut made by hand on a plate removed its `plate` mark (the carve hands back new outlines), so the next plate's gap cut it. Two overlapping plates with a vent cut between them lost 721 px beyond the vent.
2. BUG: Body bridged armour. Its reach is 2.5 x the two half-widths, and armour's half-width is the plate's (0.72 for a 0.8 brush), so two plates 2.34 cells apart that never touched got a web: +14 % ink.
3. Drawing order decides: plate drawn before the blade = no slit at all (pixel-identical to Plate gaps off).
4. Plate on blade is parted, plate on plate is not (after the previous round).
5. The slit's side is arbitrary unless the plate was laid along a blade.
6. The slit thins to nothing, so most of it is under 5 px; a notch is left at the root corner.
7. Cost: one plate on a blade 1 -> 10 ms and 84 -> 130 outline points; five plates 2 -> 54 ms.
8. Joins are judged on straight wedges (`wingGeom`), not the pieces' real outlines. 9. Seating is baked. 10. Cladding can move a stroke sideways.
Fixed (1, 2): `buildContours` now carves armour apart from other ink (`carveSome`) and re-marks the result, so a plate stays a plate through any cut; cut outlines carry `plateGap` and gaps are only ever applied to non-armour ink, whatever else is waiting in the same batch. Body skips armour, links and thorns (`bridges`), and `wingSeat` no longer leaves an armour root to Body.
Review of that fix found two more, fixed too:
- A cut that swallowed a whole small piece left it untouched: `carveInk` hands the ink back when nothing is left, and carving only the outlines a cut reaches made that case common. `carveInk(..., mayEmpty)` now returns nothing. Small plate 3451 px -> 0 under a covering cut.
- An old-style soft carve (Cyber sigil's) in the same glyph went through the unsplit path and stripped the marks. All carves now go through `carveSome`.
Tests after: plates apart 0 webs (was 1); four blades in a ring still 6 webs; vent then second plate loses -117 px beyond the vent (noise; was 721); old carve still cuts (2353 px) and leaves plates alone; `wingTest('cuts')` unchanged; five plates on a blade 48 ms; overlay cross 86.4, pair 82.3; no console errors.
NOT fixed: 3 to 10 above. My recommendation to the user: drop the automatic slit and let armour overlap everything, with slits cut by hand like vents - that removes 3 to 7 at once. Awaiting their call.
Not checked: by hand; Lettering mode. Links no longer bridge with blades (they did under Body before) - a side effect of "Body is for blades".

## Change: Wing blade - automatic armour slit removed — 2026-11-18
User (after the plate-join review): "Yes, remove it".
- Armour now simply lies over whatever it touches, like every other piece. The plate-gap carve in `buildContours`, the `gap` setting, the "Plate gaps" switch and its tooltip scene, the `plate` / `plateGap` marks and the split carve (`carveSome`), and the slit-side flip in `wingSeat` are all gone. `cutNow` is one group again; it keeps `mayEmpty` (a cut that swallows a whole piece removes it).
- A slit between a plate and a blade is cut by hand: Alt + draw along the plate's edge (it is fitted as a slit by `wingCutFit`, which treats armour as a host like any blade).
- Still there: root seating and the hidden butt (Smart joints), cladding (direction and overhang), Detail (a plate's own edge slits, off by default), Body for blades only.
This settles review items 3 to 7 (order dependence, plate-on-plate against plate-on-blade, the slit's side, its thinning, its cost). Items 8 to 10 (joins judged on straight wedges, seating baked at release, cladding moving a stroke sideways) are unchanged.
App check: a plate on a blade is 84 outline points and under 1 ms to rebuild (was 130 and 10 ms), and the same pixels whichever of the two is drawn first; five plates on a blade 1 ms (was 48-54); joints sheet 1 ms (was 51); Alt-drag along a plate left `-spike`; the Switches sheet no longer lists Plate gaps; `wingTest('cuts')` unchanged; overlay cross 85.3, pair 81.4; no console errors.
Not checked: the hand-cut slit by eye this round (same mechanism as the cuts sheet); by hand; Lettering mode.

## Round: Wing blade - wing layouts rebuilt; jet fins, never needles — 2026-11-18
User (poster again, plus a photo of a mecha wing, saved as `_test/wing-ref-freedom.jpg`): "overhaul wing designs to match our aesthetic"; mid-round: "make sure there arent any overly sharp wings, make them always look like jet plane fins / wings" and "make sure to match our design language from this reference image" (the poster).
CORRECTION of the earlier wing layouts (`wingMulti`): thin pointed spikes hung off a spar (Comb, Two tiers) and even fans of lances are gone. Six layouts, built only from pieces the references have:
- **Fan**: jet fins opened from one hinge over `spread`, each shorter (`falloff`), a broad plate over the hinge. **Sweep**: a broad spar with jet fins leaving its first half one after another, all trailing nearly the same way. **Two tiers**: long fins from the hinge and a shorter row under them. **Feathers**: fat blunt blades side by side, each a step out, 7 deg round and shorter (the first reference's upper left).
- **Cross** and **Lances** (new id `pair`): the two poster figures, laid out from their own measurements (headings, lengths and root distances as shares of the drag; widths in brush sizes). Cross: the drag is the long upper blade from the middle; six blades and four thorns, roots apart so Body closes the mass. Lances: the drag is the outer lance; the inner one 37 deg round at 0.83 of the length, a fat spike thrown back, three thorns at the hub, three more a sixth of the way down. Use Mirror for the whole second figure.
- New armour cut **Jet fin** (`jet`, also pickable by hand): straight leading edge, a step in the trailing edge, a clipped end about a third of the root wide. Wing feathers are this cut whatever cut is in hand (`m.sty`), turned so the step faces the trailing side (`m.flip`).
- **No needles in a wing**: every blade a layout makes carries its own look (`blunt`): cut end, no side feathers, end width at least 4 % of its length, whatever look is in hand. Checked with the look set to Point + 2 side feathers: 41 pieces, 0 pointed ends, kinds panel / plate / lance / shard only. Hub thorns stay (the poster has them) and are softened by Soft.
Feather width went 1.3 -> 1.9 brush sizes after the first render read as thin sprigs.
One drag against the poster (overlap): Lances with Mirror 32 % with my first guess at the angles -> 49-58 % from the measurements (varies with the seed's jitter); Cross 30 % -> 42 %. For comparison the same figures placed stroke by stroke are 81.4 % and 85.3 % (unchanged this round). So the one-drag layouts are a likeness to start from, not a copy.
Looked at: the wings sheet before and after (fan, sweep, two tiers, feathers), and the cross and lances once before the blunt rule. Up to 1 ms per pointer event.
Not checked: by hand; the Cross and Lances by eye after the blunt rule; the wing photo is only a likeness for the Fan (no overlay); Lettering mode; saved projects keep working ids (fan, comb, tier, stack, crest) but those now draw the new layouts.

## In progress: joints of thorns and branches — 2026-11-18
User showed a thorn whose round root pokes out of the blade it grows from; asked to see options before anything is changed.
Built as switches in `BR.TUNE`, ALL OFF (nothing changes in the app yet): `jointTuck` (root starts on the host's centre line and grows from nothing), `jointPeel` (root leaves along the host and curves out), `jointFill` (ink flowed into the narrow angle). Comparison: `joint-options.png`, layout in `_test/joints-layout.js` (harness layout, not an app script).
Waiting for the user's choice. Seen in the comparison: with peel, the blade gets a slight waist next to the lower thorn's joint - check before turning it on.

## Joints: the rounded bump — 2026-11-18
User looked at the options: likes the current joint ("Now" in `joint-options.png`), not peel or fill. But in the app their branches show a ROUNDED bump under the joint, which the "Now" render did not.
Cause: the difference was where the root started. In my render the root was well inside the blade, so its round end was hidden. A hand starts a branch at the blade's EDGE; a stroke that starts inside another one was joined but left exactly where it was, so half of its round end stuck out below the joint. (An end that stops SHORT of a stroke was already carried on to its centre line; an end already inside it was not.)
Fix: `TUNE.jointTuck` = 1 (on): a joined end that is inside its host but off its middle is carried to the middle, the same as ends that stop short. Round end now always covered. Before/after: `joint-before-after.png`.
Off, kept as switches for later: `jointPoint` (root comes to a straight-sided point; made no visible difference once the root is centred), `jointPeel`, `jointFill`.
Fuzz unchanged (the 8 "drew nothing" lines are the wingblade / dotmatrix presets from other work, on degenerate strokes). Freehand 72.4 / 73.0, traced 93.3: unchanged.

## Example only: joint sharpness — 2026-11-18
User asked to see an angular joint and a "5% sharper" one. Added `TUNE.jointSharp` (0 = as now, 1 = no ink flows at joints, the outlines simply cross), OFF by default. Render: `joint-sharpness.png` (now / 5% / 30% / 60% / fully angular). 5% is not visibly different from now; the visible steps are 30% and up. Waiting for the user to pick a value; nothing changed in the app.

## Joints: I misread "angular" — 2026-11-18
CORRECTION. The user LIKES the shoulder a branch leaves on the blade below its joint; they want that shoulder to have a crisp corner instead of a round end. They did not want it removed, and did not ask for a sharper inside of the joint.
- `jointTuck` back to 0 (it removed the shoulder). All joint switches are off again: the app's joints are as they were before this work.
- The `jointSharp` render and the pointed-root render were both the wrong thing. The pointed root (`jointPoint`) does not give a crisp shoulder either: the result is still a rounded lump, and at 1.0 it tears the joint.
- User then asked for an example only, no implementation. Drew a mock-up by hand: `joint-shoulder-mockup.png` (round bump / flat-cut root with a 90 degree corner / corner 5% and 20% more acute). Not brush output.
If the user picks one: the root needs a FLAT-CUT end where it is joined (the stroke renderer only makes round ends today), with the cut angle as the sharpness setting.

## Joints: arched shoulder, built — 2026-11-19
User approved the mock-up panel "Arched, like your sketch": the branch's outer edge ends in a sharp corner where the hand started, and from there the underside arches in and comes down running along the stem's own edge.
Built (`TUNE.jointHeel` = 1, `heelLength` 1.9 branch half-widths, `heelPull` 0.4):
- `linkStrokes` notes, for a blade or thorn rooted on another stroke, where the hand started and the host's centre line there (`link.heel`).
- `prepareHeels` (called from buildContours) reads the host's real half-width there and its drawn line. Hosts taper, so brush size alone put the arch's landing point off the edge (first build had a visible ledge).
- Round node, `heelShape`: takes the root's buried end off the line, draws the branch back to a square cut at the corner, the arched shoulder solid with the host, and the wedge between them (first build left that wedge white). Melt lays no soft ink where the root was cut.
- A root whose round end shows but whose corner is inside the host (the small thorn in the test) gets the square cut only, no arch.
- A root wholly inside the host is left alone, as before.
Render: `joint-arched-shoulder.png` (before / built / shorter / longer). App check with pointer-drawn strokes: branch and thorn both get a heel, outline valid, 2 ms.
Scores: freehand 72.0 / 72.8 (were 72.4 / 73.0: within noise of the test's edge-started roots), traced 93.3. Fuzz unchanged.
All other joint switches (tuck, point, peel, fill, sharp) stay off.

## New: Shape Forge (standalone tool for blade / tribal silhouettes) — 2026-11-18
User sent four references (pointed oval with round and egg cutouts, a bat crest, a four-point star, a tribal swoosh with claws) and asked for "a tool that will make it easy to create shapes like these", tested on each at more than 92 %.
Built as its own page, `shapes.html` + `shapes-core.js` (not wired into Typegen yet). Model: layers that ADD or CUT, each one a ring of sharp tips (each edge is a cubic stored relative to its two tips: bend, S-twist, lean, fullness) or an ellipse. Document symmetry: mirror and/or N turns; tips on the mirror line lock to it; any tip can get a round end (`cap`).
Tools: Blade (drag one curved line, get a crescent with a sharp tip at each end), Tips (click points in a ring, drag right after a click to bend), Ellipse (Shift = circle, Alt = cut), Edit (drag tips, handles, or the curve itself; double-click to add a tip). Reference image with a live overlap score and difference view; SVG / PNG / JSON out.
Harness: `node _test/shapes/fit.js [n] --fresh`. Tips placed by eye from landmarks; each edge's handles get a first guess from the outline between its two tips (not for the star: its petals share one outline); then a pattern search (tips also move diagonally) nudges the parameters.
Overlap, scored in the tool itself: 1 = 98.73 (3 layers, 4 tips), 2 = 96.32 (1 layer, 5 tips, mirrored), 3 = 99.42 (1 layer, 4 tips, 4 turns), 4 = 94.60 (1 layer, 8 tips). Harness agrees within 0.04. SVG export against canvas: 98.8-99.5 (anti-aliasing on hairlines). Sheet: `shape-forge-results.png`.
Not checked: by hand with a mouse (pointer events were dispatched by script); the handle drawing by eye (the Browser pane was hidden, screenshots were stale).

## Change: Shape forge moved into Typegen as the Shape tool (K) — 2026-11-18
User: "it should have been a brush in typegen", then "maybe move it to other types of drawing tool similar to how we have freehand, pen tool etc" and "find the easiest way to make the designs naturally".
Built as a drawing tool beside Pen in the vector slot (`shape`, key K), not a brush: these designs are filled silhouettes with bites, which vector paths hold exactly; strokes would have needed a whole layout system.
- Draw a LOOP: it becomes a shape. Sharp turns of the hand become tips (hard corners); each stretch between two tips is fitted with as few cubic curves as hold it (wobble ironed out, tips kept where the hand put them). A loop with no sharp turn is a smooth form (circle, egg).
- Draw an OPEN LINE: a blade along it, sharp at both ends (Blade width in the flyout). An end that starts or stops on ink is rooted: full width, sunk in, flat end (a thorn / claw).
- Alt (or Cut in the flyout): the shape bites away everything drawn before it (`path.cut`, carved in `vectorContours` with `BR.carveInk`; later paths go on top).
- Mirror (shared `ui.mirror`): copies across the glyph's middle unless the shape is already even across it. Turns: copies round the glyph's centre (adv/2, -cap/2). Tips within 10 screen px of the line / centre snap onto it, other points within a third of that.
- Output is ordinary paths, so Edit points (A) reshapes them; `cut` survives save/load and flips (`cleanPaths`, `mapPath`).
Geometry in `shapetool.js` (no DOM; also run by Node). Test: `node _test/shapes/gestures.js` writes the gestures (going round each outline once, Alt-circling the holes, made from the picture with a hand's wobble), `node _test/shapes/tool-fit.js` scores in Node, `_test/shapes/toolfit-browser.js` -> `await shapeFit(n)` replays them as pointer events in the app.
In the app at zoom 34.5: 1 = 96.3 (3 gestures, Mirror), 2 = 96.5 (1 gesture, Mirror), 3 = 97.5 (1 gesture, Turns 4), 4 = 94.5 (1 gesture). Same within 0.5 from other start points. A blade and a rooted thorn checked; undo checked; flyout lists the tool and its options.
Known: a press right on a guide line (cap, x-height...) drags the guide instead of drawing - existing behaviour for every tool; one test start landed there (72 %).
Not checked: by hand; by eye in the app (pane hidden; shapes viewed from the same geometry rendered in Node); Lettering mode. The standalone `shapes.html` page was deleted (user asked); `shapes-core.js` stays, the test scripts use its rasterizer.

## Change: Shape tool no longer follows a shaky hand — 2026-11-18
User (screenshot of their own shapes: a flat stub at a tip, bumps along edges, a lumpy inner curve): "its hard to draw shapes for me, can u make it smart and intelligent shape tool so that it doesnt give me wobbly weird stuff".
Cause: each stretch between tips was fitted with a tight tolerance, so every tremble got its own curve; where the loop closed, the overshoot made a stub.
Now (`shapetool.js`):
- Simplest curve: each stretch between two tips is ONE cubic (ends fixed, handles free, least squares with reparameterisation); it splits only if that cuts the misfit to 85 % or less, never into pieces shorter than 30 screen px, and not if the split adds a second change of bend (tribal edges are a C or an S). A split that removes 70 %+ of the misfit (a corner the hand rounded) is always kept. Two pieces meeting at a real angle stay a sharp tip.
- The tolerance is measured per line: the median distance of the hand's points from the same line smoothed over 8 screen px. A careful line keeps its detail, a shaky one is ironed flat.
- Tips: judged over at least 8 screen px after the shake is smoothed out; tips closer than two of those stretches merge; the few px round a tip are left out of the fit so each side comes in clean.
- Loops close where the end comes nearest the start (no overshoot stub). Loops with no tip (circles, eggs) start from four quarters (one cubic closed on itself made teardrops).
- Blades: the drawn line is first replaced by its simplest curve (one C or S), then the body is laid along it.
- Fixed on the way: Mirror skipped the twin when a half-shape's POINTS all sat on the mirror line; it now looks at the handles too. App passes `px: 1 / view.z`.
Test: shaky-hand gestures (`SHAKY=1 node _test/shapes/gestures.js`, slow waves of a few px plus jitter plus an overshooting close) and a bend-flip count in `tool-fit.js`.
Shaky hand, Node: points 92/50/61/57 -> 16/7/5/16, bend flips 70/52/64/54 -> 4/8/8/10.
In the app (pointer events, zoom 34.5): clean 94.8 / 96.6 / 97.2 / 93.4; shaky 91.8 / 87.8 / 91.3 / 79.1, against the shaky line filled exactly as drawn 92.0 / 88.2 / 90.2 / 80.7 - the cleanup loses next to nothing; what is missing is in the hand's line.
Not checked: by hand with a real mouse; by eye in the app (pane hidden; looked at Node renders of the same geometry).

## Change: Shape tool for relaxed freehand; live preview; Smoothness and Blade fatness — 2026-11-18
User: "it needs much much more stabilization and easier mechanism to get me the type of shapes i want", then "this only works if we make quick clean strokes and not if i draw without effort or free hand".
New test hand, RELAXED (`RELAXED=1 node _test/shapes/gestures.js`): dense slow points, jitter, a slow wander of up to ~10 picture px, hesitations every 80-220 px (backs up a few px, sometimes a tiny loop), loops left open or run on. Before this round it gave 10 tips on the oval (2 real) and 8 on the crest.
- Hesitations out (`despike`): where the line comes back within 3 screen px of itself within 30 px of travel AND then carries on the way it was going, the excursion is cut. A spike tip (the line turns back) is kept - the first version without that check clipped the crest's needle (94.8 -> 90.9).
- One Smoothness setting (flyout, default 70 %) sets pieces per edge, shortest sweep, wobble forgiven, how sharp a corner must be and how much shake is ironed out before tips are looked for.
- Live preview: while drawing, the finished shape is shown (recomputed at most every 40 ms), the hand's line faint under it.
- Blades are sized from their length (Blade fatness, default 14 %); scroll while drawing to change it, seen in the preview.
- TRIED AND DROPPED: a lazy-mouse rope stabiliser (with tips put back where the hand went). Measured worse in every case: rope 6 px took the shaky crest 91.9 -> 84.0 and gave more bend flips; it cuts into notches and inner corners as well as tips, and the cleanup already removes the shake.
In the app (pointer events): clean 95.5 / 94.8 / 97.0 / 90.7 (the swoosh drops below 92 at the new default smoothness; lower Smoothness keeps more detail); relaxed 89.0 / 79.9 / 84.6 / 63.4, against the relaxed line filled exactly as drawn 86.7 / 80.3 / 83.8 / 69.9. Relaxed results now have the right tips (3/4/4/8) and smooth edges; what they lose is the hand's own wander.
Finding: thin designs should be drawn by their MIDDLE LINE (blades), not their outline. Outlining a 20 px stroke with a wandering hand wrecks its width (swoosh: clean 90 -> relaxed 65); as blades (`_test/shapes/blade-fit.js`, two long blades + two rooted claws, rough middle lines) a relaxed hand costs only 61.8 -> 55.9. That blade layout is not tuned to the reference (61.8 clean), so it shows robustness, not a match.
Not checked: by hand; by eye in the app (pane hidden) - the preview drawing itself has not been seen.

## New: Sweep & fill tool (J) — 2026-11-18
User: "can u figure out why its hard..." (answer: blade taper was fixed and grew with length; outlining needs both edges by hand) then "invent a new way to get the reference".
Idea: in these designs every edge is one long sweep and every tip is where two sweeps cross. So you draw only quick single lines (construction lines that may overshoot) and CLICK inside a pocket they close off; the fill is built from the exact pieces of the lines between their crossings - tips as sharp as the crossing, tails as long and thin as the lines are close. Holes are pockets left empty. Like Illustrator's Live Paint.
`sweepfill.js` (pure, Node-tested): a stroke -> one clean curve (C or S; a loop -> a smooth closed curve, never tips), ends carried on 14 screen px in a straight line; ends near another line's free end meet it at one point, ends near another line's body snap onto it - for new lines AND loose ends already there that a new line comes near (else drawing the outer line before the circle left it unjoined). Fill: flood the pocket on a grid of 0.7 screen px, trace it, label each boundary point with the curve it lies on, take each run's exact sub-curve between Newton-solved crossings.
App: tool `sweep` in the vector slot, key J. Lines are glyph paths with `guide` (never ink, not in the glyph's width; kept by cleanPaths with `ext`); fills are paths with `fill` (click again to remove; Alt/Cut bites). Mirror / Turns copy lines and clicks. Hovering shows the pocket a click would fill. Flyout: Clear sweep lines. Shape and Sweep now draw even when pressed on a guide line or the advance edge (a relaxed line starting on the ascent line was being taken as a guide drag).
Test: `node _test/shapes/sweep-fit.js` (lines = the edges of the earlier fitted designs, drawn by the test hands; one click; SHAKY / RELAXED / ZOOM env), `_test/shapes/sweepfit-browser.js` -> `await sweepFit(n, { relaxed })` in the app.
In the app: clean 91.7 / 93.4 / 97.6 / 88.9 with 3 / 4 / 4 / 8 lines and one click each; relaxed hand 83.8 / 80.2 / 82.5 / 81.3. Compared with outlining (Shape tool) the relaxed swoosh goes 65 -> 81; clean oval and swoosh are a little lower (95 -> 92, 90 -> 89).
Found on the way: the browser kept an old shapetool.js after edits (python http.server, no cache headers) - index.html now loads shapetool.js / sweepfill.js / app.js with ?v=.
Not checked: by hand; by eye (pane hidden): the line drawing, hover pocket and fills have not been looked at.

## Change: Sweep & fill becomes a live, editable design — 2026-11-18
User: "make it 10x better". Biggest gap: everything was final - to change a curve you cleared the lines and redrew.
- Linked fills: a fill keeps the spot that was clicked (`seed`, kept by cleanPaths and moved with the glyph by mapPath). `refreshFills` (start of vectorContours) works every fill out again whenever the lines change (signature of the guide nodes); on a coarse grid (px 0.05) while a line is being bent, finely (0.012) after. A spot that no longer sits in a closed pocket keeps its last outline.
- Bend handles: a dot at the middle of every piece of every line; drag it and that piece bends through the pointer (`SweepFill.bendSweep`: least movement of its two handles, neighbouring pieces turned to stay smooth). Mirror / Turns copies bend the matching way. Fills follow live.
- Shift-drag paints: every pocket the drag crosses is filled (Alt / Cut: bitten out); filled ones are skipped.
- Alt-click on a line deletes it with its Mirror / Turns copies.
In the app (pointer events): bending one crest line moved it and its mirror twin (mirror error 0.0000) and reshaped the fill it borders; Ctrl+Z put the lines back; saving keeps `seed`; one Shift-drag round the star filled all 4 petals; Alt-click removed one line. Reference scores unchanged: clean 91.7 / 93.4 / 97.6 / 88.9, relaxed 83.8 / 80.2 / 82.5 / 81.3. No console errors. index.html script versions bumped (?v=20261118t).
Not checked: by hand; by eye (pane hidden) - the handles and live update have not been seen on screen; speed of live update with many fills.

## New: Sweep & fill how-to HUD — 2026-11-18
User: "give a head ups tutorial (small HUD) animation on how to create the reference image i gave you".
`sweephud.js`: a small corner panel (bottom left) that loops, step by step, how each of the four references is made with Sweep & fill: Mirror / Turns switched on (guides fade in), each line drawn by a moving pointer as the hand's line, then snapping to its clean curve, its Mirror / Turns copies appearing, the pointer gliding to the pocket, a click ring, the pocket lighting up and filling. The finished design shows faintly from the start as the goal. Captions per step; buttons for the four designs; Pause / Play; close (remembered in localStorage).
Every frame is computed by SweepFill / ShapeTool from the recorded strokes in `_test/shapes/sweep-gestures.json` (thinned to 40 points a line, embedded) - the same strokes that scored 91.7 / 93.4 / 97.6 / 88.9 in the app. Loops: 10.6 / 12.3 / 12.3 / 15.9 s.
App: shown when the Sweep tool is picked (unless closed before), hidden on other tools; Pen-button menu "Sweep & fill: show how-to" reopens it. `SweepHUD.at(ms)` draws a still frame (used for the check). index.html scripts at ?v=20261118v.
Checked: all four recipes build and fill in Node; in the app the panel appears on J with the right caption; a 4 x 6 frame sheet rendered in the page (`sweep-hud-frames.png`) looks right for every design.
Not checked: the panel's place on screen against the rest of the UI (pane hidden); the live animation speed (frames were drawn as stills).

## New: Paint & sharpen tool (U) — 2026-11-18
User: "this requires me to have extremely steady and perfect strokes ... make it so that anyway i draw can enable me to do those shapes".
Every earlier mechanism made the hand's stroke an EDGE of the shape, so the edge carried the hand. New mechanism: the hand only says roughly where the limbs go.
`paintshape.js` (pure, Node-tested): each brush stroke's path is replaced by its simplest clean curve; BLADE brush (default): each stroke swells to the brush size in its middle and comes to a point at both ends, except an end inside ink of another stroke, which stays full width (claws root into blades); strokes melt (each stroke its own distance field, then a soft union between strokes); outline traced (every pixel edge kept, sharpest turn where outlines touch diagonally - the first tracer kept one edge per corner and dropped or chorded whole halves); only stroke ENDS become sharp tips (taper capped at 40 % of the stroke); other sharp turns (carves) stay crisp corners; outline fitted as few clean sweeps; holes become cut paths. Alt paints a carve. Round brush (blade off): sharpens ends of strokes at least 2 widths long.
Bugs found on the way: soft union applied between consecutive segments of the SAME stroke bloated every stroke; turn measured between chords never reaches 180 deg on a round end (now total turning).
App: tool `paint` in the vector slot, key U; strokes kept on the shape (`paint`, `paintGroup`, by cleanPaths and mapPath), so a new stroke that touches a painted shape (or a carve) reworks it from all its strokes. Mirror / Turns copy strokes. Live preview of the crisp result while painting; scroll (or Shift-scroll) = brush size; flyout: Brush size, blade on/off. Shape / Sweep / Paint draw even on guide lines.
Test: `node _test/shapes/paint-fit.js` (one stroke along the middle of each limb, tip to tip, roughly that limb's width; SHAKY / RELAXED), `_test/shapes/paintfit-browser.js` -> `await paintFit(n, { relaxed })`. Examples: `paint-sharpen-examples.png`.
In the app: clean 67.7 / 58.4 / 64.6 / 60.8, relaxed 67.3 / 56.4 / 65.8 / 59.5 - THE HAND NO LONGER MATTERS (clean vs relaxed within 2 points; outline drawing lost up to 25 points). Lower match to the references than Sweep & fill (92-98): one blade profile per stroke only approximates each limb, and my scripted strokes were not tuned. Merge, carve (splits into two paths of one shape), undo and save checked by pointer events.
Not checked: by hand; by eye in the app (pane hidden; Node renders of the same code looked right).

## Change: how-to HUD also teaches Paint & sharpen; paint fixes — 2026-11-18
User: "Yes, add it" (show how to paint the references in the HUD).
- `sweephud.js` has a Paint mode: picked with the Paint tool (U) (Sweep tool keeps the Sweep mode); Pen menu has "Paint & sharpen: show how-to". Each design: Mirror / Turns, then each stroke painted by a deliberately loose hand (the RELAXED recipes, thinned to 60 points) as a translucent brush with its copies, then the crisp result fading in; captions per step ("Start ON the ink and paint outward" for claws). Every frame is PaintShape's real output.
- Paint fixes found while making it: final outline fit allowed only 2 curves between tips (star came out as a pinwheel) -> up to 8, tighter (the outline is already clean there); a blade's point thinner than the grid broke off into specks -> radius never under 0.75 cells, crumbs under 1.5 % of the largest piece dropped; "grows out of ink" only when an end lies on another stroke's BODY, not near its ends (petals meeting at a centre all count as rooted otherwise); soft join 0.35 -> 0.15 brush widths, blade swell sin^0.6 -> sin^0.9.
Paint scores now (Node, clean): 67.9 / 58.3 / 71.5 / 62.9 (relaxed within ~3).
Honest limit: the painted star is a plump four-pointed cross, not the slim reference star (petals painted from the centre overlap there). Stills: `paint-hud-frames.png`.
Not checked: live playback on screen (pane hidden; stills rendered in the page).

## Change: Paint & sharpen reaches 94 %+ on all four references (width follows the hand) — 2026-11-19
User: "keep fixing untill you get above 94%" (after Paint scored 58-72).
The fixed blade shape per stroke was the ceiling. Now a stroke's width can change along it: pen PRESSURE (0.5 = the set size, 1 = twice), or the set size with a mouse (scroll mid-stroke). Stored per point (`ws`), smoothed lightly (ends keep their own width), carried onto the cleaned path by arc length. Strokes whose width really varies are taken as drawn; constant-width strokes are blades as before.
Paint fixes found while climbing (each measured): soft join between strokes swelled width-following strokes (0 for those, 0.3 r per blade stroke; oval 84 -> 90); melting grid and outline smoothing were sized from the WIDEST brush (cells up to 12 px) - now from the narrow strokes; stroke paths cleaned with a tolerance from each stroke's measured shake (careful strokes keep their path, shaky ones are ironed); final outline fit 4x tighter (the outline is already clean there; swoosh 89.5 -> 92.5); thin tails split off and were dropped as crumbs (crumbs now < 0.2 % of the largest piece, hairlines kept >= 1.1 cells); rooting by drawing order (a stroke grows out of ink painted EARLIER; Mirror / Turns copies share a group and don't root on each other) - fixes both the star (petals pointed at the centre) and the Y (arms join); blade ends no longer re-sharpened (that folded the points into little flags); dabs / rings stay round; live preview on a coarse grid with an adaptive throttle (the fine one took hundreds of ms per mouse move).
Test painter (`_test/shapes/medial.py`): long strokes along each design's middle lines (crossing-number skeleton, twigs pruned, strokes joined only where the line carries straight on), width = the ink's width there; then one TOUCH-UP pass (`touchup.py`): a short stroke into each gap still missing, as a painter would. 10-18 strokes per design. `stage-check.js` scores the melted body and the final outline separately.
In the app (pen pointer events with pressure): oval 95.39, crest 95.56, star 96.55, swoosh 94.05 (Node: 95.64 / 95.62 / 96.57 / 94.70). The same strokes by a relaxed, wandering hand: 89.0 / 83.0 / 83.9 / 70.9 (Node) - on thin limbs a 7-10 px wander is the limb's width. Mouse blade painting unchanged (star 66.5, swoosh 61.1 relaxed).
Not checked: with a real pen by hand; on screen (pane hidden).

## Change: Shape, Sweep & fill and Paint & sharpen are ONE tool (Shape, K) — 2026-11-19
User: "right now we have like three different tools to achieve one single effect....can u condense all three into one tool".
One tool, the gesture decides:
- drag = paint (Paint & sharpen: clean blades, points at the ends, width from pen pressure or scrolling mid-stroke); Alt-drag carves.
- click in a closed gap = fill it (and its Mirror / Turns copies); a gap can be closed by construction lines AND by ink already drawn (painted shapes, their holes, pen outlines: `isWall` / `wallSweeps`) - so painting a ring and clicking its middle fills it, or a painted C closed by a line. Click on a fill = remove it; click on ink = nothing (Alt: a round bite); click on empty space with no gap = a dot of paint (`shapeClick`).
- Shift-drag = construction line (Sweep & fill); drag a line's dot = bend it (and its copies); Alt-click a line = delete it.
Fills stay linked: they rebuild when the lines OR the ink around them change (signature now covers every wall).
Toolbar: vector slot is Pen / Shape / Edit points. Keys J and U also pick Shape; setTool maps 'sweep' / 'paint' to 'shape'. One menu (brush size, blade strokes, how-to, clear construction lines, mirror, carve, turns, smoothness; old "Blade fatness" gone). How-to panel: "How to: Shape" with Paint / Lines walkthroughs (captions say K and Shift-drag). The old Shape loop / blade gestures are covered: a blade is a painted stroke, an outline is a Shift loop + click.
In the app (zoom pinned at 34.5 in the harnesses - a small browser pane had zoomed to 4 and made every press land on a bend dot): lines 91.75 / 93.39 / 97.7 / 88.96 (same as Sweep & fill before); pen-pressure painting 95.62 / 95.8 / 96.39 / 94.76; loose mouse blade painting unchanged (swoosh 61.4); ring + click fills; click on ink does nothing; C + line + click fills the gap between them; Alt-click removes a line; empty click paints a dot. No console errors. `window.typegen.drag` added for tests.
Not checked: by hand; on screen (pane hidden).

## Change: the Shape tool is a BRUSH STYLE ("Tribal shapes") — 2026-11-19
User: "the tool switches to brush when i try to change stroke thickness n stuff....maybe move this tool to a brush style?"
Cause: Shape was its own tool with its own width (ui.paintW); thickness lives on the Brush (ui.brushW), and Alt+scroll / the Brush menu's Thickness switched to the plain Brush. Also [ ] stepped to another glyph instead of resizing, and the size keys did nothing.
Now: Tribal shapes is listed with the brush styles in the Brush menu (after Calligraphy nib; key K). Internally the tool id stays 'shape' (in the Brush slot: the slot button shows it and its tooltip, it is left out of the slot's tool list so it appears once, as a style). Its width IS the brush Thickness (ui.paintW removed): the Thickness slider, Alt+scroll, [ ], the size keys and scrolling mid-stroke all change it and none of them switch tools. Its own options (blade strokes, mirror, carve, turns, smoothness, clear construction lines, how-to) moved from the Pen menu into the Brush menu, shown while it is the style in hand. Pen menu is back to Pen / Edit points. How-to captions say "Brush menu".
In the app: K -> shape; Brush menu lists it checked with its options; slider 2.5, Alt+scroll 2.6, ] 2.7 - tool still 'shape' each time. Pressure-painted swoosh 94.76, lines star 97.7, loose mouse star 67.67 (unchanged). No console errors.
Not checked: by hand; on screen.

## New: Ribcage brush (Rib sweep node + Outline) — 2026-11-18
User: two outline-only references (a looping ribcage / centipede body, and a slanted band of Z-bars), "do a proper study and then start".
Study: docs/superpowers/specs/2026-11-18-ribcage-brush-study.md (pieces: ribs, claws, spine lattice, knobbly inner edge, spray, comb tail, streak end, self-crossing).
Built: node `ribs` (Rib sweep, path in / shape out) measures every point in the stroke's own frame (s along, u across) and adds up one ink field: slanted bowed ribs (one per `spacing` of the LOCAL width, so a narrowing tail becomes a comb), claws past the edge on the outside of each bend (read from the stroke's curvature) that drape toward the bottom of the page and hook, a Voronoi wall network for the spine (scaled to the local width, dying out in the tail) with some solid lumps, ribs breaking inside the spine, rounded stubs on the inner edge, spray dots. The field is traced with isoLoops and handed to Outline (so crossing passes melt into one lattice). Preset "Ribcage" (brushVersion 38). Outline gained `dust` (hole size closed over, default 8 = as before; Ribcage uses 1.5).
While drawing, the stroke in hand is worked out on a coarse grid (BR.setQuick from buildContours): ~21 ms per move (was ~300), ~0.3 s fine pass on pen up.
Bugs met: claws ran along the body (bow/hook offsets far too strong past the edge, fixed by draping); stray fragments away from the stroke (signed distance used the segment's infinite line past its corner).
Rig: _test/ribcage.js (ribDirect, loop / band pieces), renders saved through _test/savesrv.py (launch config typegen-rib) into _test/rib-out; compare-*.png are reference left / render right.
Not yet: the band reference's own look (Z-shaped bars, streaky start, almost no claws); the tail's two long end hooks; ribs reading through the spine as long arcs; finer variety in cell sizes; claws stopping at other strokes. Not checked by hand on screen.

## Round: Ribcage - 10 differences vs the loop reference — 2026-11-18
Differences found (crops of bottom right, tail, top): 1 ribs kinked into chevrons at the edge; 2 ribs swallowed by the spine; 3 no loose islands in cells; 4 smooth even cell walls; 5 claws all one length; 6 black slivers where a claw is too thin for the pen; 7 tail one-sided, no end hooks; 8 inner edge a regular row of stubs; 9 cells all one size; 10 pen line too heavy.
Fixes in the Rib sweep node: 1 the drape toward the page bottom starts gently (bq = b^2/(b+0.35)), so rib and claw are one arc; 2 ribs break in the spine less (mesh x0.3); 3 islands floating in cells (lumps), solid cells rarer; 4 wall thickness varies, high-frequency knobs (nD) and spurs; 5 one claw in five is long, the rest 0.2-0.8, some come loose as a separate dash; 6 a claw / bar is never thinner than about 0.024 body widths and ends round; 7 a comb (short even bars both sides) where the body narrows, bar period never below 0.07 body widths, the comb stops where the tail gets thinner than 0.3 of the body, and two explicit tapered hooks grow from there past the stroke's end, bending as the stroke was; 8 inner rib stubs rarer (20%) and blobby lumps on the inner edge; 9 cells squeezed toward the edges (wy = u(1+1.1u^2)); 10 pen 0.0065. Also spacing 0.2, claws 0.72, drape stronger. brushVersion 39.
Speed: the coarse while-drawing grid was made coarser (B/20, at most 6e4 cells): ~34 ms per move, ~0.9 s on pen up (about 0.6 s of that is Outline's fine trace).
Still different: the left side's outer ribs read as long parallel stripes (fingerprint) where the reference has shorter overlapping hooks; ribs still mostly read as cell walls inside the spine; the band reference's look is not started.
Images: _test/rib-out/compare-loop*.png (reference left).

## Round: Ribcage - the loop reference chopped into seeds — 2026-11-18
User: "chop the original reference image and do a close up structure study and build loop. find differences and make sure that every structure is accurately copied with variable seeds".
Chopping (_test/ribseeds): fill.py fills the outline drawing back into ink at 3x (the anti-aliased pen line closes thin claws at 1x). Ink / paper by alternation failed (touching pieces share one line); the rule that works: a region touching the outside paper is ink, inside the body long thin regions and specks are ink, other compact regions are holes (the spine's walls are mostly one shared line). extract.py classifies every region: claws = every free branch of an ink piece's centre line (crossing-number ends / junctions, spurs pruned, zigzag traces dropped), cells = compact closed loops in the body, dots = specks. Out: rib-seeds.js (65 claws, 64 cells, 144 dots), sheet.png (what was taken where), seeds-sheet.png (the library).
Study numbers (body widths): claw length median 0.35, long 0.59; claw width median 0.05; claw sag about 0.1 of its length; cells radius median 0.034, big 0.16; dots 0.025.
Brush: claws past the edge are now the reference's own (one per rib plus a shorter one between ribs about half the time), rooted inside the body so rib and claw are one arc, pointing the rib's way, turned down (drape) and curled down, never thinner than the pen; spine holes take a reference cell outline inside each network cell; islands and spray are reference dots. Each piece is picked, sized, stretched and turned per stroke seed, so seeds vary (compare-two-seeds.png).
Speed: ~45 ms per move (quick pass checks fewer claws and skips cell outlines), ~0.9 s on pen up.
Still different: the reference is denser (ribs crossing the spine as long arcs in several layers; mine reads as a holed band with claws); my claws are straighter than the reference's curved hooks; the upper-left hook mass of the reference (claws curling back over the body) has no counterpart.

## Round: Ribcage - curved claws, a second rib layer — 2026-11-18
Bug found from last round: the quick-pass claw loop ran `j <= -j`, so only claws on one side of each rib were looked at (the ~45 ms per move reported last round was measured with that bug). Fixed.
Curved claws: each reference claw gets an extra bend (hook x 0.32, varied per rib) toward the side AWAY from the body. Curling "toward the bottom of the page" tucked the left side's hanging claws back under the body and hid them.
Second rib layer (Rib sweep `layer`, 0.65): a sparser set of long ribs at a steeper slant and stronger bow, laid over the spine, each with a pen-wide gap cut round it so its outline shows across the cells (Outline joins all ink, so a bar lying inside spine ink would otherwise vanish).
Speed: ~68 ms per move while drawing, ~1.3 s on pen up.
Still different: the reference's over-lying ribs are long continuous arcs across the whole body; mine are shorter slits. The reference's bottom claws are longer and more crowded. The upper-left hook mass (claws curling back over the body) is still missing.

## Round: Ribcage - look gaps (long over-lying ribs, crowded claws, big hooks, crest) — 2026-11-18
Over-lying ribs: wider bars (at least 0.026 body widths) with a steadier phase, so they hold together as long arcs across the body instead of breaking into slits.
Claws: 2.1x the reference claw length (was 1.7), in-between claws more often where the bend is strong; now and then (14% of ribs, where the bend is strong) a big claw 1.9x longer that curls right round back toward the body.
Crest: a claw is never draped back into the body (it keeps at least 0.45 of its direction outward), so the top of a loop bristles like the reference instead of being bare. Claws curl toward the page bottom unless that tucks them under the body.
Speed: ~69 ms per move, ~1.4 s on pen up.
Still different: the crest claws stand nearly upright where the reference's bow over; big hooks crossing other claws join into star-shaped junctions; the reference's over-lying ribs are still longer and more numerous; the inner side of the loop is cleaner than the reference's.

## Change: Ribcage has three styles - claws, spines, bands — 2026-11-18
User: "i think the two reference images have different claws or style differences....can u make the same brush have two styles?", then (with a crop of the loop's bottom) "check the spiny sharp curves on this...its sharper and cleaner arcs....so make sure to add it to the style options".
One brush, one node (Rib sweep `style`): 'claws' (as before: reference claws, holed spine), 'spines' (the sharp claws: clean procedural arcs, every rib plus most half-ribs, 0.05 body widths at the root tapering evenly to a needle, all bowing back toward where the stroke came from so the row reads combed), 'bands' (the band reference: one even-width lumpy body; the band's own 50 stripes chopped by _test/ribseeds/extract_band.py, three across at slots 0.75 of a rib period apart, leaning at the reference's tilt x `lean` (-0.8), each kept apart from the next and from the edge by a wall of ink; the start frays into streak lanes over `fray` body widths; no tail taper or hooks).
The style is per stroke: Brush menu (while a Rib sweep brush is in hand) lists "Ribcage style: claws / spines / bands"; ui.ribStyle goes on each new stroke as st.sty (saved with the project); the node reads CUR.sty.
Re-chopping: run extract.py first, then extract_band.py (extract.py rewrites rib-seeds.js without the stripes).
Speed (short test arcs): 31-38 ms per move for all three, 0.6-1.0 s on pen up. Bands memoise each stripe once per stroke, and draw ovals instead of the reference outlines while the pen is down.
Not right yet: bands - the reference's stripes are clear Z / hook bars about a stripe apart; mine are smaller, busier blobs, and the lean still needs matching. Spines - the reference's sickles are a little longer and curve more (longer ones overlapped and merged, so they were pulled back).

## Round: Ribcage bands + spines accuracy — 2026-11-18
Bands: isolated stripes showed two faults - many library pieces are specks / slivers (len 0.08..), and the lean was too shallow (the extractor's band direction is pulled toward the stripes, so its tilts read low). Now: only bar-sized stripes (len 0.3-1.2, wid 0.12-0.42), one lean for the whole band from |tilt| x lean (-0.9 matched the reference's steep bars by eye), slots one rib period apart, two across plus a sparse third, ink walls 0.028 body widths between stripes and at the edge. Upper half reads as the reference's long steep bars; the lower half still breaks into blobs; edges are cleaner than the reference's notched ones; the frayed start is unchanged.
Spines (user: "spine variation needs more accuracy training"): measured 29 reference spines round the bottom of the loop (the crop's area) from the seed library: length 0.18 / 0.48 / 0.71 body widths (p10/p50/p90), bow 0.03 / 0.05 / 0.12 of length, even arc deepest mid-way, width constant to the last tenth, roots ~0.17 apart. Two measurement biases corrected by eye against the image: width is the inside only (pen lines added back: ~0.038), and the chopper dropped curved ones and measured from the junction (bow used 0.06-0.16, length x1.35). Spines now take a length per rib from that distribution, an even arc, constant width and a needle point over the last 12%; a spine on every rib and on 80% of half-ribs.
Speed on a longer test arc (1.2 pi): spines ~80 ms per move, bands ~104 ms, 1.4-1.7 s on pen up. Needs a speed pass.

## Round: Ribcage bands - 10 differences; hold-Tab style picker — 2026-11-18
Differences vs the band reference: 1 its start is a long tapering wedge to a point (mine frayed into 4 lanes then blobs); 2 the wedge's stripes stretch into long streaks along the stroke; 3 blobs in the lower middle instead of hook / Z bars; 4 the far end is a rounded cap; 5 the right edge is long and clean, only the left ragged; 6 flakes and dots off the ragged edge; 7 long stripes along the clean edge; 8 stripes slimmer (0.06-0.08 body widths); 9 more stripe, less solid ink; 10 ragged-side stripes notch through the edge.
Fixed in the band rules: the band narrows to a point over `fray` x 1.4 body widths and rounds off at the end; in the wedge stripes keep their length as it narrows, stretch (x2.6) and turn to lie along the stroke, and long thin streak gaps run in lanes through it, splitting off at the point; ragged left of the drawing direction, clean right; reference dots as flakes off the ragged edge; stripes 1.3x slimmer; more stripe places; 40% of stripes on the ragged side break out through the edge. Lean -0.9.
Still different: the wedge reads as a solid point with some streaks, not the reference's wide fan of separate strands; the top of the band has no fan of curved bars round its cap; long stripes along the clean edge (7) not done.
Hold Tab with a Rib sweep brush in hand: the wing switcher card lists Claws / Spines / Bands with icons and a sample drawn by the brush itself (cached per style); scroll to switch, let Tab go to draw. Same keys as the wing blade's piece switcher; Tab no longer opens the glyph peek while Ribcage is in hand.
index.html: brushes.js and rib-seeds.js now carry ?v= (app.js bumped to 20261120a) so a browser does not keep a stale copy.

## Change: Ribcage bands drawn from the band reference itself (unrolled strip) — 2026-11-18
User: "do band work....contruct identical new seeds from band reference to be able to get it accurately".
_test/ribseeds/band_strip.py: the band's silhouette is the pen line closed over small gaps and filled (its outline had a gap: the outside leaked into the body, which is why every fill so far came out inverted / solid); its centre line is the silhouette blurred and thinned, then a degree-5 curve through it (a hand-smoothed line had kinks that showed as seams); the band is unrolled along it into a strip 80 px per band width, 13 band widths long, +-1.75 across. Filling the drawing into ink cannot keep every line (touching pieces share one), so the strip stores the reference's own pen line: distance to the thinned line, x4, uint8, base64 (bandStrip in rib-seeds.js, ~390 KB; the file is now ~500 KB). head 1.71 / tail 0.29 band widths = where the band is fully formed. Also writes band-strip.png, band-reroll.png and band-centre.json (the centre line and width, for the rig).
Brush (style 'bands'): when the strip is there the band is the reference's line laid along the stroke: its start at the stroke's start, its end at the stroke's end, its middle repeated from a per-stroke offset (`phase`, -1 = from the seed); across scaled to the stroke's width (u x 0.5, so pressure widens it). Ink is the line itself, half-width 0.009 body widths, which the Outline node draws as one pen line; the band style uses a field grid about twice as fine (B/170) so the lines survive. Joins (start to middle, middle starting over, middle to end, each 0.8 band widths) keep both stretches at full strength, each fading past the middle, so neither turns dashed.
Check: drawn along the reference's own centre line at its width (smoothing off, phase 0), the render overlays the reference almost line for line (band-overlay.png: black = both, cyan = reference only, red = render only). Missing: two far streaks at the very start. Other strokes keep the look (band-other-strokes.png).
Speed: ~85 ms per move, ~1.9 s on pen up for bands (the finer grid). Needs a speed pass.

## Change: Ribcage bands rebuilt as the reference's own ink (vector), bands lie over one another, seeds vary — 2026-11-18
User (with the band reference again): "fix the structures it makes to be identically accurate to reference image, make sure overlapping strokes work properly and have variable seeds."
What was wrong: the band was stored as loose pen lines (bandStrip, a distance map). Outline then outlined those lines a second time (thick, doubled, blobby), two bands crossing piled both sets of lines on top of each other, and every stroke replayed the same strip from a different offset.
Now: the reference is closed loops that never touch, so ink and paper alternate across every line. _test/ribseeds/band_mass.py finds the regions between lines (line = grey < 200 at 4x; at 165 the outer outline has a gap and the fill comes out inverted), counts lines crossed from the outside (odd = ink), and writes the ink's contours as vectors in strip units (x along, u across, band widths): 72 loops, 3259 points, 13.02 band widths long, `bandMass` in rib-seeds.js (replaces bandStrip; the file went from ~500 KB to ~170 KB). It also lists seams: slanted cuts (lean -0.5) scored by how many outlines they cross; only cuts through one solid body are used.
Brush (bandLay / bandPlan in brushes.js): the loops are mapped straight through the stroke's frame, no grid (about 2 ms a stroke, was ~1.9 s). Each stroke = the reference's start + stretches of its middle cut at seams + its end; the seed picks the stretches (never the same one twice running, never borrowing the frayed start or the cap), matches seams by where the body's edges are, and draws both sides in so the edges meet. Only the body outline is cut at a seam (ink meets ink: no line); a stripe reaching past a seam is drawn in short of it, keeping its shape; loose streaks go whole. A smooth pull (0.055 x `organic`) makes no two strokes alike. Short strokes draw the start shorter and fling its streaks less far. On the inside of a tight bend the band is drawn toward the centre line so it does not fold. `phase` >= 0 lays the reference as drawn (no shuffle, no pull).
Crossing (Outline / rimContours): band ink is marked (.band, body outlines .outer); Outline hands it on as an `over` rim with its `cover` (body, stripes filled). Over rims are kept out of the joined ink; after the rest is drawn, in drawing order, each band wipes what it covers and puts down its own pen line. So a later band lies over an earlier one (and over claws / spines strokes).
Check (_test/ribband.js, ribBandCheck): along the reference's own centre line, phase 0: 96 % of the drawn line is within 3 px of the reference's line, 87 % of the reference's within 3 px of the drawn one (rib-out/band-ref-side.png); three seeds (band-seeds.png); crossings and short strokes (band-cross-short.png).
Still different: the pen is thinner than the reference's (Outline `line` 0.0065); strokes much shorter than ~4 band widths are squeezed and read crowded; a band on a wavy stroke tighter than its own width distorts; a band always lies over claws / spines strokes, whatever the drawing order. Not drawn by hand on screen (rig only).

## Round: Ribcage bands - crossings that read as designed (tuck, gap, grown-out ends) — 2026-11-18
User: "make the overlaps more synergistic and smart adaptive design so it looks like a proper finished design rather than random".
Before: a later band wiped the lines of an earlier one, which just stopped at its edge; every stroke carried the full frayed start and cap, even one starting inside another band.
Now (rimContours, bandPlan):
- Tuck with a gap: bands are worked from the top one down. Each band's INK (not its lines) is cut back to a clear gap from every band above it (the upper band's body, stripes filled, grown by 0.05 stroke widths, at least 2.4 pens), and only then outlined. A lower band's outline therefore closes along the gap, echoing the upper band's edge, instead of its lines stopping dead. The rest of the letter's outline stops at the same gap.
- Who is on top: a band with an end inside another stroke (the app's join test, CUR.join) is tucked under; among the rest a later band lies over an earlier one.
- Grown-out ends: a band's end that sits inside another stroke gets no frayed start / no cap of its own - the band begins (or stops) as body there, cut where the other stroke hides it (Rib sweep passes `jn` to bandPlan).
Check: _test/ribband.js now also renders band-design.png (a trunk, two branches starting inside it, one band crossing): the branches come out from under the trunk as body, the crossing band lies over it with a gap all round (rib-out/band-design-cross.png).
Still different: a band crossing another is over it for its whole length (no weaving over then under); a branch tucks under whatever it starts in, even if drawn later on purpose; which end counts as joined depends on the centre line being inside the other stroke's width. Rig only, not drawn by hand.

## Round: Ribcage bands weave — 2026-11-18
User: "Yes, add weaving" (a band crossing several others goes over one and under the next).
rimContours no longer stacks whole bands. Every place two bands' bodies overlap is a crossing with its own answer: overlap patches of the same pair lying within 1.6 stroke widths of each other are one crossing (a ragged edge and thrown streaks split one crossing into ~10 patches, which at first alternated among themselves); a patch smaller than (0.2 stroke widths)^2 is no crossing, the later band just lies over it. Answers: the crossing at a joined end goes under (the stroke it grows out of); then bands are walked along their centre line (bandLay hands it on as `spine`), each right after a band it crosses, alternating over / under from the first crossing already answered - with none answered the later-drawn band starts on top. At a crossing the lower band's ink is cut back to the gap (the crossing patch grown by 0.05 stroke widths) and then outlined, as before.
Check (_test/ribband.js, band-weave.png: three uprights, two bars): the six crossings come out as a checkerboard - bar 1 over / under / over, bar 2 under / over / under (read from window.RIB_DEBUG.crossings, which the rig can set). The trunk-and-branches design still tucks its branches under the trunk.
Still different: three bands on one spot are answered pair by pair, so they can each be cut by another and leave a bare patch; a band crossing itself is one shape and melts into itself; two bands running side by side on top of each other are one long crossing with one answer. Rig only, not drawn by hand.

## Round: Ribcage bands - every stroke its own character (`vary`) — 2026-11-18
User: "can you make more variable designs from the same band design language so that strokes create more randomised seeds".
Before: a seed only chose which stretches of the reference a band was made of, plus a slight pull. Now each stroke also draws a character from its seed (bandLay `V`, bandPlan), all made from the reference's own pieces: which side is the ragged one (mirrored across, half the strokes); an overall lean of the bars (+-0.3) and a lean that changes along the band (up to 0.45); bars bent into chevrons (55 % of strokes, up to 0.2 band widths); the band swelling and pinching along its length (10-30 %); stretches left solid, stripes not cut (0-30 %, more in some places than others); every stripe its own size (down to 55-85 %, only ever smaller: two stripes grown into each other would fill in); how restless the line is (0.6-1.7 x the pull); each middle stretch drawn out or pushed together along the stroke (0.72-1.45); the frayed start long with its thrown streaks or short and blunt (down to 0.4). All of it is a smooth change of the whole band, applied after the seams are joined, so no seam shows.
Rib sweep has a new setting `vary` (default 1, 0-2): 0 = stretches shuffled only, as before. `phase` >= 0 still lays the reference exactly (unchanged: 96 % / 87 % within 3 px).
Check: rib-out/band-vary.png (twelve strokes on the same path, two seed sets), band-seeds.png; crossings, weave and the trunk-and-branches design still come out right (band-weave-design.png).
Still different: both ends are always the reference's own start and cap (a cap is never used as a start); the reference's far streak fan is the most recognisable repeat when a start is drawn long. Rig only, not drawn by hand.

## Round: Ribcage spines rebuilt from the loop reference's own lines — 2026-11-18
User (with the loop reference): "polish the spine style... more like the reference image matching the spinal cord structures... use closeups to match the sharp arcs and how the ends vary, match the vertebrae / columns... create many variations for the columns for randomised seeds."
Before: 'spines' was the claws style's made-up body (ribs + a Voronoi lattice) with procedural needle arcs.
Study: the loop reference cannot be filled into ink the way the band was - its spines are drawn across one another, so regions do not alternate ink / paper (a parity fill comes out mostly solid, 115 regions unreached). What it does have is its pen line. _test/ribseeds/spine_mass.py takes the stretch where the body lies alone (left side, round the bottom, up the right arm to the comb tail; centre line by eye in spine-sections.json, body width 120 px, reach 235 px on the spine side, 95 px on the other so the other pass is not caught) and writes the line itself as thin ink (the outline of the line, grey < 170 at 4x): 570 loops, 14.7 k points, 9.96 body widths, plus what the body covers. `spineMass` in rib-seeds.js (file now ~400 KB).
Brush (spineLay in brushes.js; ribInk uses it for style 'spines' when the seed is there): the lines are mapped through the stroke's frame, no grid. The seed picks the stretch of the reference, its pace along the stroke (0.78-1.3), where vertebrae sit closer or wider (drift), a lean of the ribs, where the body swells, how long the spines are from place to place (and overall, x `claws` / 0.72) and which way they sweep, how restless the line is; a stretch not ending in the tail may be laid the other way round. Spines grow on the outside of the stroke's bend (its total turn; a straight stroke hangs them down; `side` overrides). A free end comes to a point (spines shortening faster than the body narrows) or, two strokes in three, the stroke's end runs out into the reference's comb tail; an end inside another stroke grows out of it. A long stroke is, about half the time, two stretches meeting at a waist, both cut where the spines are short (the strip knows its spine reach per tenth of a body width); a non-tail end is cut there too. Edges left along a cut get points at fixed places across, so they still cancel once the cut is bent (no slivers). `phase` >= 0 lays the reference as drawn.
Outline / rimContours: ink marked .pen is the line itself - it is put down as it is (fattened only where it would be under a cell and a half wide), not outlined; its cover rides on the first contour. Spines weave and tuck like bands; where one is tucked under, the cut is closed with a line of its own along the gap.
Check (_test/ribspine.js, ribSpineCheck): along the stretch's own centre line, phase 0: 99.7 % of the drawn line lies within 3 px of the reference's line (spine-ref-side.png; closeups spine-closeup.png = the bottom fan, spine-closeup-tail.png = the comb tail). Six seeds on that path (spine-seeds.png), strokes of other shapes and a crossing (spine-sheets.png). Bands and claws re-run unchanged.
Tried and dropped: shortening each spine point by the most pinched place its root could be (points of one spine got different amounts and it crumpled into scribble).
Still different: only one stretch of the reference is used (the upper arc, where the two passes lie on each other, is not), so column variety is that stretch reshaped; the line is a little heavier than the reference's and very small closed loops fill in; at small sizes the detail is dense; a spine crossing itself draws both passes' lines (no melting, no tuck); the old procedural spines remain only as the fallback when the seed is missing. Rig only, not drawn by hand. Note: another session was editing app.js / index.html in this folder during this round (its reloads interrupted renders); the Tab picker text for Spines in app.js was left alone.

## Round: Ribcage spines - a second stretch, and a stress test — 2026-11-18
User: "Yes, add it" (a second stretch from the reference's upper arc), then "also stress test the spine brush and fix every issues".
Second stretch: the upper arc of the loop (left shoulder over the top), 4.11 body widths, 224 loops, 5.8 k points. Its spines point into the loop and run into the other pass, so only 135 px of them are taken (at 200 px the unrolling went past the centre of the arc and drew straight stray lines). spine-sections.json now lists both; rib-seeds.js ~490 KB. A stroke draws from any strip it is not too long for (1.35 x its length), else the longest; `phase` >= 0 uses the first strip.
Stress test: _test/ribstress.js (ribStress): 41 cases - a dot, one point, strokes of 0.5 / 1 / 2 body widths, straight in four directions, 43 widths long, 12 px and 3 px wide, 220 px wide, circles both ways, a curl tighter than the body, a 3-turn spiral, a figure eight, a zigzag, a hairpin, an S, repeated points, pressure swelling and dropping to zero, joined ends, and every Rib sweep setting at both ends of its range - each on several seeds. Per case: time, contours, points, any coordinate not a number, and how far the farthest ink lies from the stroke's line. Plus a 12-stroke letter of all three styles, outlined fine and as while dragging. `{ save: true }` renders sheets (rib-out/stress-*.png).
Found and fixed:
1. Thin strokes were enormously heavy: a 3 px stroke 600 px long is 200 body widths, 330 k points, 770 ms to lay and far longer to outline. Now detail no one can see is not laid: below 0.25 em body width (and on very long strokes) loops too small to show are left out and the rest drawn with fewer points. Worst case 19 ms, 55 k points.
2. A thin stroke closed up into a black saw-toothed bar (its lines are under half a grid cell wide and were being fattened). Where the line would be under half a cell, the spine is drawn as the outline of what it covers - body and fringe as one shape.
3. Sharp corners folded the body over itself. The line a spine is laid along is now rounded over about a third of a body width (ends stay put), and the tightness of a bend is taken at its tightest nearby, not its average.
4. The inside of a tight bend piled up into black knots (everything was pushed against one limit). That side is now drawn in by one factor, so lines keep their order and spacing; spines caught on the inside of a bend come out short.
5. A stroke longer than the reference repeated the same stretch from the same place every time. It is now a chain of stretches of their own lengths (3.5-6 widths) from any part of either strip, the seed's best-cut offer taken for each.
The test's own measure was also wrong at first (distance to sparse path points, not to the line): fixed.
Result: all 41 cases run, none with a bad number or an error; farthest ink 2.4 widths (a spine's reach; 2.8 with `claws` at 1.5); laying <= 19 ms. The 12-stroke letter: 1.07 s to lay (the old claws style is the slow one), 1.45 s to outline fine, 0.10 s while dragging. Reference match unchanged in kind (99.3 % within 3 px). Bands re-run with identical contour counts.
Not fixed: a spine stroke that crosses or doubles back on itself (figure eight, hairpin) draws both passes' lines over each other - tucking a stroke under itself needs the stroke split into pieces, not done; a zigzag much tighter than the body still knots a little at its inner turns; a dot or a stroke under 0.05 widths long draws nothing; the second strip's spines end where they were cut (135 px). Rig only, not drawn by hand.

## Round: Ribcage - one brush that tucks under itself, weaves, and blends — 2026-11-18
User: "i want to be able to tuck itself, cross over other strokes and also blend strokes together to create cooler patterns. find a way we can achieve this in the same brush".
The way: no mode and no new tool - how the strokes meet decides (bands and spines alike):
- They cross (more than about 35 degrees apart where they overlap): weave, as before - over / under alternating along each band, a gap round the upper one.
- They run alongside each other where they overlap (within about 35 degrees): blend. Neither is cut; their patterns run into one another. For bands each one's own outer edge is dropped where it lies inside the other's body (kept where the two edges meet), so two overlapping bands read as one wider shape carrying both sets of stripes. Spines (line ink) simply keep both sets of lines, as the loop reference's own passes do.
- A stroke crosses itself (its own line intersects, the two passes more than 2.2 body widths apart along it): it tucks under itself. Over / under alternates along the stroke, the later pass over at the first crossing. A stroke doubling back alongside itself (a hairpin) does not intersect, so it blends with itself.
- An end inside another stroke still grows out from under it.
How self-tuck is done: selfCrossings() finds the intersections on the stroke's own line. For each, the lay (bandLay / spineLay) hands on a `bridge`: the upper pass's own ink and cover and the lower pass's cover, each cut out of the same layout for a window of up to 1.8 body widths either side of the crossing. In rimContours, round the place the two covers overlap (within 1.2 body widths of the crossing point, grown by the gap) the stroke's ink is replaced by the upper pass's ink alone, then outlined as usual. Nothing is split, so no seam shows where the window ends.
Blend is decided per crossing from the two centre lines' directions at the crossing (dirAt); such crossings take no part in the over / under alternation.
Check: _test/ribtuck.js (ribTuckCheck('bands' | 'spines')): a figure eight, a loop with its tail across, a double loop (tuck-*-self.png); a square crossing, two strokes alongside, a hairpin (tuck-*-mix.png). The rig can set window.RIB_DEBUG.noSelf to compare (tuck-dbg.png: off / on / spines). Decisions read back: square crossing -> weave, alongside -> blend. Bands, weave grid (still a checkerboard) and the 41-case stress test re-run clean.
Still different: the blend / weave choice is one angle threshold, not something the user can override for a single crossing; spines blending just overlay their lines and get dense; a tucked spine's lower pass stops at the gap with no closing line (between two strokes it gets one); a stroke crossing itself at a very shallow angle, or twice within a body width, can be read as one crossing; at a self-crossing that falls on a band's frayed start the upper pass is that plain start. Rig only, not drawn by hand.

## Change: Ribcage crossings - automatic, or switched per stroke (auto / weave / blend) — 2026-11-18
User: "make it automatic but have it toggleable between each modes".
Brush menu (with a Rib sweep brush in hand), under the three styles: "Ribcage crossings: automatic / always weave / always blend" (ui.ribMeet, default 'auto'). It applies to the strokes drawn next and stays with each stroke: a stroke not on automatic carries its choice after a bar in its style (st.sty 'bands|blend', 'spines|weave'), which the project loader already accepts, so nothing new is saved. Rib sweep reads the part before the bar; Outline hands the part after it on as the rim's `meet`.
In rimContours: at a crossing of two strokes the later-drawn one's choice is used, else the earlier one's, else the angle rule (automatic). 'blend' also stops a stroke tucking under itself; 'weave' weaves even strokes that run alongside each other.
Check (_test/ribtuck.js with 'bands', 'bands|weave', 'bands|blend'; rib-out/tuck-modes.png): decisions read back as automatic = square crossing weaves, alongside blends; weave = both weave; blend = both blend. The three menu entries and the stroke line are in app.js as served; the menu itself was not clicked through.
Note: app.js was being edited by another session at the same time; these are three small edits (ui default, the line that stamps st.sty, three menu items).

# Cyber sigil styles (2026-11-19)

Styles on Cyber sigil, picked on the Switcher (hold Tab) with variations on the Variant Switcher (Shift + Tab).
References are in `_test/sigil-refs/`. Rig: `_test/sigil-styles.js`. Unit tests: `node --test _test/*.test.js`.

| Round | What changed | Result | Kept? |
|---|---|---|---|
| 0 | First build: Thorn (spike, hook, cross), Scroll (hook, spiral, pair), Web (lobes, cells, membrane) | All nine draw; scroll already reads like the vine reference | baseline |
| 1 | Web: reach 10..6 widths cut to 7.5..5; a bridge may not land on the end of a stroke | Long slanted bridges across diverging strokes gone; ring and sword gestures bridge cleanly | yes |
| 1 | Web: a hair past the neighbour is dropped if it would run into ink | No more hairs crossing the inside of the sword's web | yes |
| 1 | Thick ink (size above about 1.0) is pierced with a small slit at every joint | Holes show in the thick thorn mass, none at thin sizes | yes |

Not done yet: the rounds of ten differences against each reference. Known gaps from the first look:
- an end curl forks off 3 widths before the tip instead of the tip itself curling (vine);
- the hair that carries a thick thorn stroke's tip on reads as a separate segment;
- lobes are evenly spaced bars, not yet the uneven, fat-jointed cells of the sword;
- no fine hair shading, no hollow outline look (out of scope).
Plain Blade and Precise strokes render identically to before (outline strings compared against the backed-up app).

## Crescent rounds (Thorn / Spike against `_test/sigil-refs/crescent.png`)

Gesture: one stroke along the spine, size 1.1. Reviewed by eye, render beside the reference (`await sigilCompare(['crescent'])`).

| Round | Differences found | Fix | Result | Kept? |
|---|---|---|---|---|
| 1 | Spikes evenly spaced and single; hair-thin; one length; spine even; holes only at joints; spikes lean; no nubs; tip hair reads as a separate piece | Spike is now built from knots: a long spike square off the outside, a shorter one opposite, two small ones aslant, a swelling on the spine, a hole (thick ink). Spikes have a flared foot (thickness 2.6x at the root, falling off fast). One nub between knots. Tip hair only on fine strokes | Reads as the reference's star-burst knots from one stroke; too few knots, nubs barely show, one hole | yes |
| 1b | Too few knots; nubs faint; one hole per stroke; diagonals short; tip hair still detached on fine strokes | Knot spacing 5.5..4.2 widths cut to 4.4..3.0; two nubs between knots, one each side; a smaller hole either side of each knot's hole; diagonals 0.5 of the long spike; tip hair starts back inside the stroke | Chain of holes and knots along the spine, close to the reference's middle | yes |

Still different after round 1:
- the last third of the stroke (toward its tip) has no knots: the spine runs out as a bare needle, where the reference ends in a burst at both ends;
- the reference's spine keeps one width and is pointed at BOTH ends; a plain blade is fat where it starts (draw it as a Spindle, key D, to get that);
- the reference's holes are bigger and uneven, some leaf-shaped between two strands (needs a second drawn strand);
- the reference's long spikes are longer on the left and curve slightly; ours are straight;
- no rough, bitten edge.
| 2 | Tip end bare; one strand where the reference has two enclosing leaf-shaped gaps; holes all alike; long spikes dead straight; a blade spine is fat at its start | A free tip (both tips of a Spindle) ends in a burst, and spikes keep at least 0.6 of their size where the stroke has thinned. Thick ink grows a second strand from each knot to the next, alternating sides. Holes vary in length and width. The long spike of a knot is bowed 14 to 24 degrees. Growth reads a Spindle stroke as thinning to both ends | Bursts at both ends, leaf-shaped gaps down the spine; drawn as a Spindle (key D) the silhouette is close to the reference | yes |
| 2b | A hole bit a notch out of the stroke's pointed start | No holes within 2.2 widths of either end | fixed | yes |

Still different after round 2:
- our spikes are heavier and the knots more regular than the reference's (it has two or three sizes of burst);
- the reference's left-hand spikes are much longer than its right-hand ones along the whole spine; ours follow the bend;
- where a strand rejoins near the tail it leaves a round lump;
- no rough, bitten edge; no tiny barbs on the spikes themselves.
| 3 | (user) spike shape, types of spike, shape of the notches, grainy / lightly sparse lines. Seen: one cone shape for every spike; no horns or teeth; crotches are plain Vs; edges and lines perfectly clean | Spikes are now drawn with their own thickness, root to tip, in three types: **needle** (a wide scooped foot pinched into a long thin tail), **claw** (a fat curving horn), **barb** (a short tooth). A burst mixes them, in two or three sizes. A long needle may carry small barbs, fork near the tip, or break and carry on after a gap. Thick ink gets wedge notches bitten in from the edge between knots, flecks of ink beside the long spikes, and pinholes at the knots | First try: every spike came out hair-thin, because the wide foot lay buried inside the spine. Fixed by starting each shape where the piece leaves the ink. After that: scooped feet with round-bottomed notches between neighbours, horns and teeth mixed with needles, broken needle tails | yes |
| 3b | Notches were blunt square bites; few needles broke; sizes under about 1.0 had no holes | Notch is a wedge (wide at the edge, a point inside); a long needle breaks more often and sometimes twice; ink is pierced from about size 0.85 up | as intended in the close-up | yes |

Still different after round 3:
- edges are still clean: the grain is flecks, pinholes and broken tails, not a rough, eaten outline;
- our spine is heavier than the reference's and the middle gets crowded at size 1.0;
- holes are smaller and more regular than the reference's;
- hook and cross variants still use the old plain spike shape.
| 4 | Looked at the reference's knots enlarged. Its long spikes are sturdy wedges (ours pinched to a hair); spikes and horns have knuckles; prongs stand in parallel pairs with a slot between; horns are big, fat, strongly curved, with a round bay against the spine and a bean of white in the base; notches are slots with parallel sides and a round bottom (ours were wedges); the spine is a ladder of round-cornered holes (ours had a few pointed ones) | Needle is a scooped foot then a steady wedge to the point. Long needles and horns get 2 or 3 knuckles. A knot may throw a pair of parallel prongs where it had one opposite spike. The lead spike is a horn almost half the time: full length, foot nearly as wide as a needle's, swept 70 to 110 degrees, with a bean-shaped hole in its base in thick ink. Cut-outs are even-width strokes, so holes are round-ended slots and notches have round bottoms. Holes run down the middle of thick ink, rung after rung | Horns with bean holes read like the reference's middle knot; wedge spikes and slot notches as intended | yes |
| 4b | The row of holes looked like a dashed road line, and one sat in the thinning end | Holes shorter (a round-cornered square to a short slot), spacing uneven, one in five skipped, none where the stroke has thinned below 0.7 | better; now a little sparse | yes |

Still different after round 4:
- holes are fewer and smaller than the reference's, which are big enough to leave two thin rails;
- knuckles are faint at normal size;
- prong pairs appear in about a third of knots, so a short stroke may have none;
- edges are still clean (no rough, eaten outline);
- hook and cross variants still use the old plain spike.

## Thorn / Spike rebuilt from scratch (2026-11-19)

(user) "stop using the original sigilism base to get these shapes... make the shapes from scratch".
Until now a Spike stroke was the plain Cyber sigil blade with pieces attached and holes cut out of it. Now `sigilShape`
in `brushes.js` makes the whole outline directly from the drawn line; the brush's nodes are not used for it at all.

| Round | What | Result | Kept? |
|---|---|---|---|
| 5 | New generator: the spine is one outline (pointed at free ends, swelling at knots, edge notched and rough); round-cornered holes down the middle leave two rails and rungs; needles, horns, barbs and prong pairs are whole outlines standing on the rails; grain is edge roughness, flecks and broken needles. The Spike branch of the grown-pieces code is gone | Ladder spine with rough, uneven holes and a rough edge, which the blade-based version never had. Spikes first came out short | yes |
| 5b | Spikes short and sparse next to the reference's; a hole sat in the thinning tail; a knuckle could make a needle wider than its own foot | Spike length 4.6..3.8 widths raised to 5.6..4.6, feet wider; no holes where the spine is under 0.36 of full; knuckles start a third of the way out | closer; long horns now dominate some knots | yes |

Still different:
- the shape does not yet give way to neighbouring strokes (a spike can run over another stroke's ink);
- the reference's holes are more varied (some bean-shaped, some split by a thin bridge);
- its knots are denser, with more small teeth packed round the big spikes;
- Hook, Cross, Scroll and Web still sit on the plain blade.
| 6 | Against the reference's knots: spikes stood apart with plain gaps (its spikes are joined low down by a skin of ink, leaving round-bottomed bays); knots were sparse (it packs small teeth round the big spikes); holes all of a kind (it has thin bridges, beans, specks of white); spikes ran over other strokes | Neighbouring spikes on a rail are webbed together with a hollow-edged skin, and the outermost run down onto the rail the same way. Two to four small teeth crowd each knot. One hole in four is followed by only a thin bridge; holes are more bean-shaped on one side; some rungs carry a pinhole. A spike is shortened where it would touch another stroke's ink (prongs go as a pair or not at all) | Knots read as solid star-shaped masses with bays between the spikes; spikes stop short of neighbouring blades | yes |

Still different after round 6:
- big horns can look like crab claws where two curl toward each other at one knot;
- the reference's long spikes all favour one side of the spine; ours follow the outside of the bend, so an S-shaped stroke swaps sides;
- a Spike stroke's own body still overlaps other strokes plainly (only its spikes give way);
- Hook, Cross, Scroll and Web still sit on the plain blade.
| 7 | Side by side at one zoom: our spine was an even row of like holes (vertebrae) where the reference is a braid; our horns were fat, lumpy crab claws where its are slender scythes; we put medium spikes on both sides where it has long ones outside and small teeth inside | Gaps along the spine now vary widely (small holes, medium, long leaf-shaped slits, two slits abreast, off-centre); horns are smooth, slim, longer, swept 45 to 85 degrees, a bean hole only now and then; the inside of a knot carries only small pieces | spine reads as a braid; horns as scythes | yes |

## Recreating the crescent reference (2026-11-19)

(user) "try recreating the exact reference image using the one we created". Script: `_test/sigil-recreate.js`.
Score = overlap of our ink and the reference's ink (intersection / union) at a third of the picture's size.

| Step | What | Score |
|---|---|---|
| a | One Spike stroke along the spine; best of 4,050 tries over seed, size, amount, sideways shift | 0.33 |
| b | New in the brush: a short Spike stroke drawn off a spine is a spike placed by hand (drawn along the line; the spine knots there and throws no long spike of its own). 14 strokes: the spine and 13 spikes, points picked by eye | 0.41 |
| c | The same 14 strokes nudged by hill climbing for 44 s (10,263 tries, 147 kept) | 0.54 |

Where the 0.54 falls short (seen in the overlay, `sigilRecreateShow()`):
- ours is too solid: the reference's body is mostly white gaps between thin strands; ours has few holes there, because the fit bent the spine into kinks and the webs fill the bays;
- the brush still adds teeth and small spikes on the inside where the reference has almost none, and there is no way to switch chance growth off for one stretch;
- the big spikes are in the right places and directions; their feet are heavier than the reference's.
The score rewards filling the silhouette, so the fit made the stroke fatter (size 1.2 to 1.14 stayed, but webs and feet grew); it is a check, not the goal.

## Bramble: thorn, scroll and web merged (2026-11-19)

(user) merge the three into one and edit there onwards; Cyber sigil keeps three styles: the original, Precise, and the
merged one. "It depends on what I draw, but the things that manifest should match our design language of the reference
images, and stroke thickness and textures should be normalized."

Cyber sigil's Switcher now offers Blade, Precise, **Bramble**. Bramble has no variations. It is drawn whole by
`sigilShape` (roles from `sigilRoles`); none of it sits on the plain blade. What is drawn decides what appears:

| What you draw | What appears | Reference |
|---|---|---|
| A thick stroke (size 0.62 and up) | A thorned spine: braided body, bursts of needles, horns and teeth | crescent |
| A thin stroke (0.32 and under) | A vine: no holes, scroll curls where a spine would throw spikes | vine |
| In between | Some of each | |
| A short stroke off a longer one | A spike placed by hand (straight: needle, curved: horn); if it curls right round, a scroll | crescent, vine |
| Two strokes running side by side | Bridges between them, waisted so the gaps are lobes; fine strokes get thin bridges with a finial past each | sword, ring |

One thickness rule and one edge texture run through all of it (every part is cut with the same roughness and the
same width ratios from the stroke's size), which is what keeps the mix reading as one design.

| Round | What | Result | Kept? |
|---|---|---|---|
| B1 | First build | All four test drawings (thick, vine, sword, mixed) read as one family. Curls too big and loose; mid-size strokes (0.5 to 0.6) grew large curls where the sword reference has none | yes |
| B1b | Vine range moved from 0.38..0.78 to 0.32..0.62; curls shorter (5 to 9 widths of line, was 7 to 12) | not yet looked at again in a render | yes |

Not done / known gaps:
- B1b has not been compared in a render yet;
- the web is bridges only: no radiating needles past the outer stroke, no membrane look, and it does not use the
  ring reference's arched cell tops;
- strokes saved with the earlier separate styles (thorn, scroll, web) still draw the old way; they are no longer
  offered on the Switcher;
- the old-copy-of-the-app comparison hung in the preview this round, so Blade and Precise were checked by running the
  same strokes through the old and the new engine instead: identical at sizes 0.5 and 1.3.
| B2 | (user) use reference close-ups for more structure samples; shape, tapering and arcs should be 1:1. New tool `_test/sigil-measure.js`: finds every point in a reference, follows it from tip to root, records width along it and the turning of its line. Traced 32 spikes on the crescent and 151 on the sword | **Needle** (81 traced): foot one body-width, 0.66 of that at 1/16 of its length, 0.47 at 1/8, then a steady line down to the tip; typical length 1.7 to 3.4 body-widths, longest 4 (crescent) to 10 (sword). **Horn** (58 traced): the same flared foot, a fuller band (0.46 to 0.35 of the foot from 1/4 to 1/2), turns 45 to 68 degrees at an even curve. So last round's slim, footless horns were wrong. The two pictures agree closely. Both tables are now in `SIGIL_MEASURED` and every needle, horn, tooth and hand-placed spike is cut from them | Horns have the reference's flared foot and band; needles keep their wedge | yes |
| B2b | The vine could not be traced (its lines are broken outlines; filling them first found no tips). From its close-up by eye: curls are comma-shaped hooks, not spirals. They sweep about half a turn on an even arc, hook in only at the tip, are fattest a third of the way along, are 3 to 5 line-widths in radius, and often carry a smaller hook nested inside | Curl is now that hook (was a tightening spiral of 240 to 410 degrees); half of them carry a nested one. First try was far too small (1.7 to 2.8 widths in radius) | hooks read like the vine's; ours are solid, the reference's are hollow outlines | yes |

Still not 1:1 after B2:
- measured: the taper of needles and horns, the horns' turn, spike lengths. Not measured: the vine's hooks (by eye),
  the web, the ring's cells, the needle piece's hairlines;
- the web is the furthest from its reference: ours is a ladder of bridges between two strokes; the sword's is a net of
  lobed cells with needles radiating past it;
- the tracer missed the crescent's four longest spikes (their tips are blunt), so the long-spike lengths lean on the
  sword;
- placement is still chance: where bursts fall along a stroke is not taken from any reference.
| B3 | The web, measured on the sword: enclosed white regions give the cells; lines between neighbouring cells give the strands. In body-widths (the sword's thickest ink): cells 4.7 to 7.9 across, taller than wide (0.57 to 0.88), centres 7.2 to 8.8 apart, 1 to 3 cusps in a cell, strands 0.74 to 1.2 at the waist, needles up to 10 long | Our web had a bridge every 2 widths with a thin waist and no needles: a ladder. Now: one strand per cell (centres 14 widths apart, jittered), feet flaring to about four times the waist where they stand on a rim, 1 to 3 small hooked cusps per cell, needles radiating from the strands' feet out past both rims. Both strokes keep quiet along the web (no chance bursts there) | first render had no outward needles (they gave way to the very rim they stood on; fixed: a piece that starts in a stroke's ink does not give way to it) and everything a size too small | yes |
| B3b | I had read the measurements in the wrong unit: "body" was the sword's blade, but a web is drawn at the size of its own lines, which are about 0.55 of that | Spacing, reach, strand width, needle and cusp lengths rescaled to the rims' width (centres 13 to 16 apart, strands about as thick as a rim, needles 9 to 16); feet widened; a second cusp in most cells | Shaft with a web beside it now reads like the sword: heavy junctions, radiating needles, one cell per strand | yes |

Still different after B3:
- the reference's cells are cloud-shaped (several lobes each, the rims bulge between cusps); ours are four-sided with a
  cusp or two;
- its junctions are heavier and streaked with fine hair lines; ours are plain flares;
- its needles converge on the hilt on the inner side; ours leave square off the rim;
- the web needs two strokes drawn at a small size (about 0.16 against 0.62 for the shaft) to get cells in proportion.

### Small portions (one piece of structure per round, close-up beside close-up: `await sigilCloseup(...)` in `_test/sigil-styles.js`)

| Portion | Seen in the close-up | Change | Result | Kept? |
|---|---|---|---|---|
| P1 web cell edge | A cell's edge is scooped arcs meeting at short points of ink; ours had straight rims and a thin hook or two | Cusps are wide-footed points cut from the measured needle taper, two on one rim and one on the other, standing on the real rims (they were placed on the chord between strands, which on a curved rim floats off it) | points on the rims, but tiny, and the cell still four-sided | yes |
| P2 web rim | The reference's rims are not smooth arcs: each bows out round its cell and is pulled in where a strand stands. Our cells were also too big for their line (14 line-widths; the close-up shows 9 to 10) | A rim between two strands swings away from the cell by up to 1.8 widths and returns at the strand; one strand every 10 widths | cells are rounded loops in a chain, as in the reference | yes |
| P3 web cusps | Cusps sized by the line were specks inside a cell | A cusp is sized by its cell (0.22 to 0.37 of the way across, foot about a third of its length) and hooks over 35 to 95 degrees | visible hooked points in each cell | yes |

Still different in the web: junctions lack the reference's fine hair streaks; its needles converge toward the hilt on the
inner side; its cusps often curl into a small spiral; cells in the reference are taller than wide.
| P4 web junction | Where a strand meets a rim, the reference's corner is not solid: it is a bundle of fine fibres stretched from a little way up the strand down onto the rim, slivers of white between, round a smaller solid core. Ours was one solid flare | Each corner of each strand foot gets a fan of three to five hair-thin fibres (they follow the rim where it has bowed out); the solid flare is cut from 4.2 to 3.3 times the waist | corners are streaked like the reference's; a rebuild of the five-stroke sword test now takes about 106 ms (was about 20) | yes |

Still different at the junctions: the reference's fibres are denser and fuse into the core; its strands are uneven in
thickness along their length; the needle leaving a junction starts from a longer, drawn-out point.
| P5 melt at joints | (user) how spikes, strands and thorns meet others: "they need to melt and blend seamlessly". Bramble's pieces were crisp shapes laid over each other: a hard angle in every inside corner, and at a crossing the two strokes' rails left slivers of white | Bramble now lays soft ink round every meeting point and hands it to the same melt the original brush uses (paint on a grid, blur, re-cut the outline, so inside corners fill): a spike's foot and the rail it stands on; a hand-placed spike and its rail; each end of a web strand, its rail and the near edge of the other rim; both rails, and the full width right at the joint, where two strokes cross or one runs into another. Kept in a grid of its own (level 0.501) so the original brush's melt is re-cut exactly as before even in a mixed glyph | before / after close-up of a crossing with a hand-placed spike: the slivers are gone and the corners are rounded pools | yes |
| P5b | Soft ink filled holes: a spike's wide foot was laid as a fat disc on the rail; a horn's own foot covered the bean in its base | At its root a spike's soft ink is no fatter than the rail and widens only as the spike leaves it; a horn's stops below its bean | no hole filled (test) | yes |

Not done in P5: a Bramble stroke meeting a plain Blade stroke melts on its own side only (the two melts are kept apart
to protect the original); cusps and needles on a web's far rim get soft feet but that rim's own rail is only
approximated; the amount of melt is fixed (0.17 of the size at a spike's foot, 0.45 where strokes meet) with no slider.

## The Hand: one style for every Bramble stroke in a drawing (2026-11-19)

(user) "invent a mechanism where each of the bramble elements look like from a similar style (stroke style, stroke
roughness, stroke arch radius, softness, tapers). Make it so that whatever line thickness I draw, it blends perfectly
with any bramble stroke I've made."

Until now every Bramble stroke styled itself from its own size, so a thin stroke beside a thick one had finer grain,
a weaker melt, tinier hooks and thinner hairlines: two hands in one drawing.

**The Hand** is a key size for the whole drawing, set by its first Bramble stroke (`sigilRoles` hands `{ key }` to every
Bramble stroke). Each stroke's own thickness still sets its body, and whether it is a thorned spine or a vine.
Everything that makes strokes look like one hand drew them comes from the Hand:

| Aspect | Before | Now |
|---|---|---|
| Roughness | grain sized by each stroke | one grain size for the drawing (never more than a third of the ink it sits on) |
| Softness | each stroke its own melt, so different sizes never pooled together | one melt for the drawing: strokes of any thickness flow into each other |
| Arcs and ornament scale | spikes, horns, hooks and the gaps between knots sized by each stroke | sized between the stroke's own size and the key (own^0.4 x key^0.6) |
| Tapers | one measured set already | unchanged: the same measured tapers everywhere |
| Hairlines | fibres and flecks sized by each stroke | one weight |
| Thickness at a joint | a step where a thin stroke met a thick one | the thin stroke swells into the thick one with a scooped foot; a thick one narrows into a thin one |

Found on the way: a web between a heavy stroke and a fine one threw strands as fat as the heavy stroke (3.6 wide, a
blob at every joint). A web is now sized by the thinner of its two strokes.

Not done / limits:
- the key is the FIRST Bramble stroke's size; erase that stroke and the drawing re-keys to the next one;
- the Hand is per glyph, not per font or per word;
- a plain Blade stroke takes no part in it;
- whether a stroke is a vine or a thorned spine still follows its own thickness, not the key.
See it: `await sigilHandCompare()` in `_test/sigil-styles.js` (left: each stroke by its own size; right: one Hand).

### Vine hooks: arcs and clutter (user screenshot against the vine reference, 2026-11-19)

(user) "please fix the arcs and fix the hyper cluttered formations and make them more harmonious."

| Seen | Change | Result | Kept? |
|---|---|---|---|
| Clusters: each knot of a thin stroke threw a hook, a nested hook and two more small hooks beside it. The reference has one hook at a place, the next further along on the other side | A vine throws one hook at a place (a smaller one nested inside the bigger ones, 4 in 10) and nothing beside it; knots 1.7 times further apart; strictly side to side; teeth and nubs dropped on a full vine | no clusters | yes |
| Arcs: hooks jutted out 40 to 65 degrees from the stem and curled tightly all the way. The reference's peel off along the stem, sweep a long open arc, and curl in only at the tip | A hook leaves within 16 to 30 degrees of the stem's own direction (forward 4 times in 5), swings out and away, and puts most of its turning in its last half; radius 4.6 to 7 units of the ornament size (was 3.2 to 5); sizes run big, small, middling down the stem | long open arcs with curled tips | yes |
| Line: hooks bulged in the middle (comma shape). The reference's are an even ribbon about the stem's weight, thinning to the tip | The curl taper is an even ribbon (0.72 at the root, full by a quarter, 0.5 at seven eighths) | even line | yes |
| Stray webs: strokes that only passed near each other, or a branch beside its own stem, got a strand or two with fibres and needles across the gap | A branch is never webbed to the stroke it joins; a web needs three strands' worth of side-by-side run or it is not made | webs only where two strokes really run together | yes |

First try overshot: knots 2.3 times further apart left a vine nearly bare, and two size factors multiplied made some
hooks a quarter of the size of others. Pulled back to 1.7 and one size sequence.

Still different from the vine reference: its hooks are hollow outlines (ours solid); it has many more of them, in
flowing S-pairs (one hook running into the next); its stems themselves end in a curl.

### Stroke style: thin Bramble strokes as a light, grainy outline (2026-11-19)

(user) "can you change the stroke style similar to the reference? it's more like grainy lightly drawn outlines instead
of solid."

| Seen | Change | Result | Kept? |
|---|---|---|---|
| The vine reference is hollow: shapes drawn with a light pen line that thins, thickens and breaks. Ours were filled black at every size | Ink follows thickness: a fine Bramble stroke (size under about 0.47, the vine half of the range) is no longer filled. Its shapes, and the soft ink at its joints, are handed to the app's existing Outline step, which joins all outlined ink in the glyph and draws only its edge. The pen is 0.2 of the stroke's size. A heavy stroke stays solid, as in the crescent and sword | hollow vines; narrow points fill solid, as they do when a pen outlines one | yes |
| A clean, even pen line | New `sketch` setting on the Outline pen, set only by Bramble: the line is thinner all along, thinner still in slow stretches and in fine grain, and where both fall together it lifts off the page | a line of varying weight with breaks; three steps of strength tried (first two barely broke) | yes |

Checked: the Outline sketch and Ribcage brushes, which use the same pen, give identical output from the old engine
and the new one (their `sketch` is 0).

Costs and limits:
- an outlined drawing is re-cut on a fine grid when you let go of a stroke: about half a second for a four-stroke
  vine here (a solid Bramble drawing takes about 20 ms). While you draw, a coarse pass is used, as for the other
  outlined brushes;
- solid or outline is decided per stroke by its size, with a hard switch at about 0.47: there is no setting for it;
- the reference's line is heavier on one side of each shape (like a shadow); ours varies at random;
- flecks are dropped on outlined strokes (each would be drawn as a tiny ring).

### Outline everything, and make the line look like ink (2026-11-19)

(user) "Outline everything", then "make the outlines look more like ink similar to reference".

| Seen | Change | Result | Kept? |
|---|---|---|---|
| Thick strokes were still solid | Every Bramble stroke is outlined, thick or thin. The pen is a fifth of a fine stroke's size and never more than 0.085, so a heavy stroke is a big hollow shape, not a fat line. Its holes come out as outlined windows; flecks are dropped | first render of a thick stroke was unreadable: the "lightly held" pen broke the line almost everywhere | yes, after the next row |
| The broken line read as scratches, not ink. The reference's line is mostly whole: it swells and thins, pools at tips and joints, is heavier on one side of every shape, and skips only rarely | The pen is reworked as an ink line: weight swells and eases along the way (slow noise, up to 0.8 of a pen width either way at full strength), lies heavier on edges that face down and to the right (0.5 of a pen width), carries a fine grain, and stays a hairline on its light side | vine, thorned spine and sword-with-web all read as ink drawings; narrow points fill solid | yes |

Tried on the way: one-sided weight at 0.75 with no floor made the upper-left edges of a thick spine vanish; cut to
0.5 with a small floor.

Costs and limits:
- every Bramble drawing is now re-cut on a fine grid when a stroke is let go: 0.3 to 0.5 s for the test drawings here;
- the heavier side is fixed (down and to the right); the reference's varies from curl to curl;
- the pen's weight, its unevenness and the heavy side are not adjustable from the app.
See it: `await sigilQuick('vine', [230, 60, 250, 380], [SIGIL_QUICK.vine, SIGIL_QUICK.spine, SIGIL_QUICK.sword])`.

## Bramble: thorned spine or vine comes from the seed, not the size (2026-11-19)

User: "make it so that the thick stroke version is also called upon during thinner strokes so it behaves like seed
instead of coming up when thickness is set to certain threshold".

| Was | Now | Checked | Kept |
|---|---|---|---|
| A stroke was a vine at size 0.32 and under, a thorned spine from 0.62 up, a mix between | Each stroke has a character from its seed (`BR.sigilCharacter(seed)`, 0 spine to 1 vine): about one stroke in six is all spine, one in six all vine, the rest a mix. Size no longer decides | character sheet: fine strokes come out thorned, heavy ones as vines | yes |
| On a fine thorned spine the small holes drew as black blots (too narrow for the pen) | A hole is only cut where it is at least 3.5 pen widths across | same sheet | yes |
| Two strokes side by side could web over a very short run | A web needs 3 strands over more than 2.2 steps | tests | yes |

Limits: a stroke's character is fixed when it is drawn and cannot yet be chosen or re-rolled from the app
(`sigilShape` takes `opts.character` for that). A few small filled dots remain on heavy strokes.
Tests 74/74. Blade, Precise, Outline sketch and Ribcage identical old vs new.
See it: `await sigilCharacterSheet()`.

## Bramble: thorned version removed; the vine brought closer to its reference (2026-11-19)

User (with the vine reference): "remove the thorny version...focus on getting this reference accurately".
This replaces the round above: a stroke's character no longer comes from its seed. Every Bramble stroke is a vine.

| Difference from the reference | Change | Checked | Kept |
|---|---|---|---|
| Some strokes came out as thorned spines | Removed. `sigilCharacter` is gone; Bramble is always a vine | test over 40 seeds x 4 sizes | yes |
| Thick stems had windows and pinholes; the reference stem is two fine lines with nothing between | No holes or pins on a Bramble stem | close-up | yes |
| Hooks were even ribbons, fattest near the root | Claw profile: a stalk a third of the full width, fattest two thirds round, full through the curl, then a quick point. A little wider than the stem at its fullest | close-up | yes |
| Hooks were short and curled evenly, like commas | Longer (arc length x1.37), sweep 200 to 280 degrees, most of the turning kept for the tip | close-up | yes |
| The outside of every curl in the reference is a heavy black arc, the inside a hairline | A sliver of solid ink just inside each hook's outer edge (part role `shade`, returned as `solid`, filled by the app) | close-up | yes |
| Some reference hooks fork | Now and then (0.3) a small sprig forks off the back of a big hook and curls the other way | close-up | yes, sparingly |

Still different: the reference line is broken into dashes far more than ours; its hooks often stand in fans of two or
three (ours stay one to a place, from the earlier "cluttered" round); stems in the reference end by curling over into a
hook; on heavy strokes our hooks are big enough to cross each other; the central cross ornament is not attempted.
Web strand weights still follow stroke size (`fineWeb`), as before the seed round.
Tests 74/74. Blade, Precise, Outline sketch and Ribcage identical old vs new. Rebuild about 0.35 to 0.5 s.
See it: `await sigilQuick('vine', [215, 20, 300, 440], [SIGIL_VINE_LONG])`.

## Bramble: the line is broken into dashes (2026-11-19)

User: "Broken dashed line" (the first of the gaps listed in the round above).

| Difference from the reference | Change | Checked | Kept |
|---|---|---|---|
| Our line was mostly whole; the reference's is a run of dashes | In `rimContours` (only when `sketch` is set, so only Bramble): a fifth noise field (`n5`, 4 per grain unit) lifts the pen off the page wherever it passes 0.56; less often on the heavy side of a shape | side by side with a reference crop, fine and heavy strokes | yes |

Tried on the way: threshold 0.3 at 3.2 per unit broke nearly half the line and the shapes stopped reading; 0.5 at 4
still lost whole stretches of stem.
Limits: both lines of a stem tend to break at the same place; how broken the line is cannot be set from the app; this
step runs only in a browser, so it has no unit test (checked by eye). Rebuild measured between 0.2 and 1.0 s here.
Tests 74/74. Blade, Precise, Outline sketch and Ribcage identical old vs new.

## Bramble: temper by seed - curled branches and sharp arcs (2026-11-19)

User: "work on variable seeds for curled branches and sharp arcs". Read as: every stroke stays a vine, but its seed
should decide how its branches come out - curled hooks, or the long sharp crescents that stand beside them in the
reference - so no two strokes are alike.

| Was | Now | Checked | Kept |
|---|---|---|---|
| Every branch was a curled hook, all wound about the same | `BR.sigilTemper(seed)` gives each stroke `curl` (0.2 to 1: the share of its branches that curl; the rest are sharp arcs) and `tight` (0 to 1: how far round the curls wind, about 165 to 305 degrees) | temper sheet, 5 seeds; test over 80 seeds | yes |
| No sharp arcs | New branch (role and type `arc`): a long open crescent, bent evenly through 55 to 110 degrees, fullest a third of the way along, running out to a needle point; heavy outer edge like the hooks | temper sheet | yes |
| Small ticks on the stem turned up in clumps on some seeds | Rarer (skip 0.97, was 0.92) | tests | yes |

Limits: the temper cannot be chosen or re-rolled from the app (`sigilShape` takes `opts.temper`); with the dashed line
a small hook can look detached from its stem. Tests 75/75 (curl tests now use all-curl seeds; melt-corner bound 0.4 to
0.3, hook sweep bound 300 to 330). Blade, Precise, Outline sketch and Ribcage identical old vs new.
See it: `await sigilTemperSheet()`.

## Bramble: ten structures, none repeated close by (2026-11-19)

User: "make sure the same seed doesnt repeat in close proximity. use reference image to create more seeds. work on
getting all the different structures". Read "seed" here as a kind of structure (my reading).

| Was | Now | Checked | Kept |
|---|---|---|---|
| Two kinds of branch (hook, sharp arc), with nested and forked hooks by chance | `SIGIL_MOTIFS`, ten structures read off close-ups of the vine: hook, nested, forked, fan of three, pair curling apart, S-scroll, tuft (stalk with a curl either side of its tip), sharp arc, spurred arc, whip | sheets beside the reference; test over 80 seeds: every one turns up | yes |
| The same structure could stand at neighbouring places | Whatever stood at the last two places along a stroke is left out of the pick | test: never at the next place or the one after | yes |
| Two strokes with similar seeds, side by side, came out alike | `sigilRoles` hands each Bramble stroke its temper; one close to an earlier stroke's nearby (within about 20 key widths) is moved on | test | yes |

Tried on the way: the tuft at 2.3 key widths filled in solid under the pen; made about twice the size.
Limits: the no-repeat rule runs along each stroke. Across two strokes it works through their tempers and their own
sequences, so two different strokes can still put the same structure side by side now and then. Not attempted: the
symmetric cross ornament in the middle of the reference, and stems that end by curling over.
Tests 77/77. Blade, Precise, Outline sketch and Ribcage identical old vs new.

## Bramble: the blade arc, and a segment-by-segment pass over the reference (2026-11-19)

User (circling the left of the vine): "focus on getting the blade like branches....long tapered blade arcs", then
"chop up the reference image into segments...go over each segment and add more seeds".

The reference is cut into twelve overlapping segments, two columns by six rows (`SIGIL_VINE_SEGMENTS`,
`await sigilSegments([0, 1, 2])` in `_test/sigil-styles.js`). What each showed beyond what was already built:

| Segment | Found | Built as |
|---|---|---|
| 2, 4, 6 (left side) | long tapered blade arcs: 35 to 45 stem-widths long, about one wide, even sweep of 60 to 100 degrees, fullest in the first third, heavy outer edge; often a shorter second one inside | `blade` (21 to 32 key sizes long, twin half the time) |
| 0, 4, 6 | a hook with two or three short teeth beside its foot | `comb` |
| 3, 9 | a hook whose curled tip is a solid drop of ink | `drop` |
| 1 | a slender closed leaf lying along the stem | `bud` |
| 7 | a straight spear with barbs swept back from its point | `finial` |
| 0, 1 | the stem itself ends by curling over, a smaller curl inside | crozier, at every free end of a stroke |
| 5 | the symmetric cross ornament: mirrored scrolls, rows of beads | not built (it is a mirrored drawing, not a branch) |
| 9, 11 | stems running in pairs; long tails crossing | left to what is drawn |
| 8, 10 | nearly empty | - |

That makes fifteen structures in `SIGIL_MOTIFS`, plus the crozier.
Bug found on the way: a heavy-edge sliver could get one broken point (a rounding error), which made the whole letter
vanish. Fixed, with a test over 60 seeds at two sizes.
Still different: the reference's ink is heavier than ours at small sizes; a blade is shorter here than in the
reference (it would outgrow a letter); blades give way to other strokes, so in a crowded drawing they come out short.
Tests 79/79. Blade, Precise, Outline sketch and Ribcage identical old vs new.

## Bramble: heavier ink (2026-11-19)

User: "Heavier ink" (the reference's ink was heavier than ours at small sizes).

| Was | Now | Checked | Kept |
|---|---|---|---|
| Pen a fifth of the stroke's size (0.014 to 0.085) | Nearly a quarter (0.24, from 0.03 to 0.09) | beside a reference crop at matching scale | yes |
| The line's resting weight sat a tenth of a pen above the hairline | Four tenths | same | yes |
| A hook's heavy outer edge took up to 0.62 of its half-width | 0.78 | same | yes |

Limits: the weight cannot be set from the app. Tests 79/79. Blade, Precise, Outline sketch and Ribcage identical old vs new.

## Bramble: close-up pass, seven more structures, and branches that vanished (2026-11-19)

User: "chop the references im smaller close up samples and create the structures". The vine reference was cut into
29 small tiles (`_test/sigil-refs/samples/sheet*.png`) and then into one tight crop per structure
(`close*.png`; `SIGIL_CLOSEUPS` and `await sigilCloseupSheet()` in `_test/sigil-styles.js` put each crop beside
Bramble's version).

| Close-up | Found | Built as |
|---|---|---|
| spiral (230, 940) | a curl wound past a full turn, round and even, a hairline under its outside | `spiral`: 390 to 450 degrees, tightening as its length runs out; hairline |
| echo (440, 110), topleft | hooks with a fine hairline following the back of the curve | `echo`: a hook plus a filled, tapered hairline |
| tallC (140, 380) | a tall stalk, nearly straight, curling over only at the top | `crook`: even-width stalk (its own profile), all the turning at the tip |
| pendant (330, 660), cross | a straight spear with mirrored curls turned out at its root and halfway | `pendant` |
| bracket (330, 900) | a short fat C of solid ink, a bead under it | `bracket`: the curl filled, the foot open |
| fleur (420, 200) | a short stalk ending in two curls turned out, a bead between them | `fleur`, with a small point carrying on |
| beads (330, 320) | ink dots sitting in curls | `beaded` |

Twenty-two structures in `SIGIL_MOTIFS` now. Hairlines and beads are filled, not outlined.

Bug found on the way (it was there before): the ink line's dust cleanup drops a tiny white opening together with the
whole ring of ink round it when that ring is under eight "dots" in area. A narrow branch whose white middle closes up
under the heavy line is such a ring, so whole branches vanished; the comb hook did, and the crook did. Now, for
Bramble's ink line only, the ring goes only when it is itself a speck (under ten pen widths across).
Limits: in a crowded drawing a crook or bracket gets cut short by the room left; the pendant leans with the stem
rather than hanging straight. Tests 80/80. Blade, Thorn, Scroll and Web shapes identical old vs new (300 cases);
Outline sketch and Ribcage untouched (the outline change only runs with Bramble's `sketch`).

### Tuning the seven (2026-11-19)

User: "Tune these seven". Each measured against its close-up in stem widths (`await sigilCloseupSheet()`).

| Structure | Was | Now |
|---|---|---|
| echo | a hook that wound into a loop over its own stalk, one hairline | a tall open arc (150 to 190 degrees, tip just turning in), two hairlines on its back |
| crook | about 7 stems tall, leaning out so far it was cut short for room | 14 to 18 key sizes, leaning 30 to 40 degrees off the stem |
| bracket | a stub | a thick C (1.45 times a hook's foot), curl filled, bead further out |
| pendant | flat, eyebrow-like curls | curls wound 265 to 290 degrees, sized off the spear; a longer spear |
| fleur | curls splayed like wings | ram's horns: they rise (28 degrees off the stalk) and wind 275 to 300 degrees |
| beaded | a lumpy blob that sat on the ink and vanished | a round bead in the curl's eye (centre of the circle through its last stretch) |
| spiral | blunt inner end | the inner end flicks open |

Limits: in a crowded stroke the echo and pendant are still cut short by the room left beside their neighbours.
Tests 80/80; other styles identical old vs new (300 cases).

## Spire: a fourth Cyber sigil style, from the second reference (2026-11-19)

User: "can you use this image for new samples. make sure to preserve the outline styles....implement new style non
destructively", then "use the same outline style from brambles so we can match brambles style to the new seeds".
Reference saved as `_test/sigil-refs/spire.png`; close-ups in `_test/sigil-refs/samples/spire-close*.png`;
`await sigilCloseupSheet(Object.keys(SPIRE_CLOSEUPS), 0.3, 'spire')` puts each beside Spire's version.

Spire is a new entry on the Switcher (Blade, Precise, Bramble, Spire). It stands on Bramble's stem, ink-line pen and
Hand, so the two mix in one drawing; it has its own structures (`SPIRE_MOTIFS`) and ends in barbed needles instead of
curled-over ends. Everything new is outlined in Bramble's line; only hairline dashes and the smallest dots are filled,
as Bramble's hairlines and beads are.

| Close-up | Built as |
|---|---|
| spire (370, 10) | `spire`: a needle rising toward the top of the page, a comb of bold hooked barbs down one side |
| sparkle (370, 780) | `sparkle`: a four-pointed star standing free, arms on the page's axes, one long |
| beadchain (315, 480) | `chain`: a dashed line beside the stem with oval beads and dots |
| eye (250, 380) | `eye`: a ringed oval on a stalk, a horn sweeping up from each side |
| crescent (140, 890) | `crescent`: mirrored claws cupping the stem |
| knot (190, 1050) | `knot`: a slotted lozenge over the stem, a spike off its side ending in a dot |
| knot / drips | `drip`: a broken hairline hanging straight down, dots at its end |
| swag (370, 1480) | `swag`: dashed chains sagging between two places on the stem, strung with stars |
| harpoon (30, 620) | `harpoon`: a long thin crescent with ticks across it |
| arch (310, 170) | `arch`: a tall round-topped arch off the stem, an oval bead inside |
| melt (180, 690) | `melt`: a holed lump of ink against the stem |

Measured against the stem, Spire's pieces run two to four times a Bramble branch, and its places stand a quarter
further apart. Not built: the filled dark eye and solid melted masses of the reference (asked for outline instead),
the "letters" in the clasp, the mirrored cross pendants at full size.
Bramble untouched: Bramble, Thorn, Scroll, Web and Blade shapes identical old vs new (350 cases). Tests 81/81.
Note (Bramble's own rule, unchanged): a stroke shorter than 0.6 of the one it grows from becomes a placed spike.

### Spire: close-up matching passes (2026-11-19)

User: "do close up reference matching passes". Each structure rendered large beside its crop
(`SHEET_COLS = 2; SHEET_CELL = 420; await sigilCloseupSheet([...], 0.3, 'spire')`).

Pass 1
| Structure | Was | Now |
|---|---|---|
| spire | barbs spread out, no twin | four to six barbs close together, nearly square to the needle and hooked toward its point; a shorter twin needle half the time; a swelling at the foot |
| sparkle | a fat four-cusped body | sides pinched right in ((1-v)^3 / v^3 between arms, a small lens at the centre): hairline arms |
| chain | mostly dashes, one bead | a tight run: upright oval bead, dot, bead, short threads between, close to the stem |
| eye | pale rings, big crossing arcs | solid core with a fleck of white inside an outlined rim; horns from the upper sides sweeping out and up; a small curl and dot at each side of its foot |
| crescent | thin open Cs | claws three stems wide at their fullest, meeting at a holed lozenge on the stem |
| knot | spike straight off the lozenge | a web of ink where the dot-spike leaves |
| swag | stars big and overlapping | a longer, deeper sag; small stars well apart |
| harpoon | thin, solid ticks | twice as full at the base; dotted ticks |
| arch | short legs, one bead | longer legs; a short chain (thread, bead, dot, bead) hangs from the apex |
| melt | a jagged rock | smooth, sagging down the page, stretched holes |
| drip | even | heavier near the stem |

Pass 2
| Structure | Was | Now |
|---|---|---|
| melt | one pear-shaped lump | a run of two to four lobes flowing out and down, each smaller, each with its own hole (kept well inside: a hole outside the ink prints as ink) |
| crescent | 140 to 165 degrees | 165 to 190: the tips turn in |
| spire | bare shaft | two dots strung on the shaft near its foot |

Tried and dropped: a loop in the sparkle's long arm (it would lie outside the star's ink and print solid).
Still different: the reference's eye and melts are solid ink (Spire outlines them, as asked); its sparkle arms are
longer still; its stems are heavier in the top half. Tests 81/81. Bramble and the other styles identical old vs new (350 cases).

### Spire: full-drawing pass, and no repeats close by (2026-11-19)

User: "Yes, full-drawing pass", then during it "make sure the seeds dont become repetitive near proximity".
The whole reference laid out as a hand would draw it (`await sigilSpireFull()`: three columns and two crossbars in
Spire, the vine in Bramble), beside the reference.

| # | Difference | Done |
|---|---|---|
| 1 | Spire's parallel columns were webbed into a ladder of cells (Bramble's side-by-side web) | Spire strokes are not webbed; Bramble keeps its web |
| 2 | the reference's middle column is a bead chain | a Spire stroke well finer than the drawing's key size (under 0.62) is drawn as a bead chain: beads, dots, threads, no stem |
| 3 | sparkles small and rare | long arm 5 to 8, middling 2.5 to 3.5; picked more often |
| 4 | column tops short needles | an end rising up the page is a tall barbed spire |
| 5 | heavier ink in the reference's top half | not changed: one pen per drawing, so a heavier Spire pen would change Bramble's line where they mix |
| 7 | crossbar ends | long hairline points |
| 8 | arches lay sideways off upright stems | they stand upright (up the page, over, down), legs parallel to the stem |
| - | same structure side by side across neighbouring strokes | proximity rule (below) |
| 6, 9 | dark masses at junctions; the eye at a junction | not done |
| 10 | the vine is sparser than the reference's | it is Bramble; left alone |

No repeats close by: a Spire structure is not placed within ten Spire units (24 U) of another of its kind, on its own
stroke or on any stroke drawn before it in the letter. Strokes are shaped in drawing order; each is handed
`opts.avoid` (what the strokes before placed) and returns `placed`. If every structure is near already, the rule gives
way. Test: three Spire strokes side by side over 60 seeds, at most 2% of same-kind pairs close (it is 0 in practice).
Bramble neither takes nor returns the list. Tests 82/82; Bramble and the other styles identical old vs new (350 cases).

### Spire: blades and arcs from the vine area, and beads hung by gravity (2026-11-19)

User (with a crop of the bottom of the second reference): "add more seeds related to the blades and arcs using this
area of the close ups...make sure the beads reactive to gravity", then "make sure to not override any existing seeds".
Close-ups: `_test/sigil-refs/samples/spire-blades.png`; `SPIRE_CLOSEUPS` now has them too.

Eight structures appended to `SPIRE_MOTIFS`; the eleven already there are kept, first and in order, with their shapes
unchanged (the one exception below). Adding entries does change which structure a given stroke picks.

| Close-up | Built as |
|---|---|
| steeple (580, 1120) | `steeple`: a needle with two knots, ram's-horn curls turned out and down near its foot, two legs splaying back to the stem |
| nest (740, 1470) | `nest`: two or three blades side by side, curving together, the outer longest, each flicking at its tip |
| claw (290, 1280) | `eyelet`: a blade with a long closed loop lying in its curve near the root |
| cross (620, 1680) | `crossarc`: two blades from one place swinging opposite ways and crossing |
| thornarc (340, 1220) | `thornarc`: a blade curling in at its tip, one or two thorns on its back |
| loop (470, 1370) | `pendcurl`: hung by gravity - a short stalk straight down from the underside, a curl turned out either side |
| swag area | `tassel`: hung by gravity - thread straight down the page, an upright bead, a dot, a small star point-down |
| swag area | `garland`: hung by gravity - beads on a true catenary between two places on the stem's underside, a star hanging from its lowest point |

Gravity: all three find the side of the stem that faces down the page and hang from it, whatever the stroke's angle.
The one change to an existing structure is a bug fix: the arch's little bead chain now hangs down the page (it pointed
at the stem when the arch hung under a stroke). Proximity rule applies to the new ones.
Tests 83/83; Bramble and the other styles identical old vs new (350 cases).

### Spire: the swag and the side-chain hang by gravity (2026-11-19)

User: "Yes, gravity for them".

| Structure | Was | Now |
|---|---|---|
| swag | a bowed curve between two places on the stem, its bow always down the page | a true catenary from the side of the stem that faces down; a deeper strand is given more slack (1.26 and 1.49 times the gap); on a slanted stroke the low point shifts toward the lower end |
| chain | ran beside the stem at a fixed offset, whatever its angle | hung from two places a little off the stem and sagging between them (slack 1.1 to 1.2); where those two are nearly one above the other it hangs straight down from the upper one, beside the stem |

The gravity helpers (`under`, `catenary`) now sit ahead of every structure in `spireMotif`. Nothing else about the
swag or chain changed: same beads, stars, dash rhythm. Test: swag and chain on strokes at 0, 29, 57 and 86 degrees
over 200 seeds each - every strand sags below its ends, and beside an upright stem the chain hangs straight.
Tests 84/84; Bramble and the other styles identical old vs new (350 cases).

### Spire: the blade and arc forms missed before (2026-11-19)

User: "find the blade and arc variants you missed within the reference and add them as seeeds". The whole reference
gone over in 29 tiles (`_test/sigil-refs/samples/spire-tiles*.png`, 260 px, 200 px apart). Seven forms not yet built,
appended to `SPIRE_MOTIFS` (the nineteen before them kept, first and in order):

| Tile | Found | Built as |
|---|---|---|
| (230, 400) | a short bar across the stem above the eye, its ends sweeping up into horns | `yoke` (on a lying stem both horns turn forward alike) |
| (440, 400), (650, 1600) | a long pointed teardrop loop, open inside | `lancet`: a bowed lens outline with its hole |
| (230, 600) | a blade kinked at the root, then long and nearly straight to a hairline | `flick`: an even kink turning it out to about 45 degrees, then a long blade bowing a little further out |
| (650, 1000) | two needles side by side at different heights, a knot at each foot | `pickets`: two or three, standing up the page |
| (230, 1000) | a big arc rising off the stem and arching over to hook down, a smaller hook under it | `canopy` |
| (230, 1400) | a heavy crescent bowl under the stem opening up, a thinner one inside | `cradle`: hung on a stalk long enough that its rims stay clear below the stem |
| (650, 1800) | a long heavy blade bending evenly into a wide open J | `sickle` |

Already covered and not added again: the spire's comb of barbs, the harpoon, crescents, nested blades, crossing blades,
thorned and eyed blades, the steeple. Twenty-six Spire structures now. Proximity rule applies to the new ones.
Tests 84/84; Bramble and the other styles identical old vs new (350 cases).

## Bramble and Spire: brush size no longer blows the ornaments up (2026-11-19)

User: "brush size is fragile, slightly large brush size is creating extremely large strokes".

Cause: every ornament length is sized by the unit U (= w^0.4 * K^0.6, the Hand), so it grew in step with the brush.
Everything was tuned at w = 0.3, but the app's default brush is 1.2. Measured on one 9-unit stroke, how far the
ornaments reach from the stem:

| brush | 0.3 | 0.5 | 0.8 | 1.2 | 2 |
|---|---|---|---|---|---|
| Spire before | 11.7 | 18.1 | 28.5 | 44.7 | 70.9 |
| Spire now | 11.7 | 13.8 | 14.3 | 16.1 | 23.5 |
| Bramble before | 9.4 | 12.4 | 17.8 | 24.8 | 43.3 |
| Bramble now | 9.4 | 9.5 | 10.5 | 10.0 | 15.4 |

Fix: for Bramble and Spire the ornament unit is U up to 0.3 (unchanged) and 0.3 * (U / 0.3)^0.35 above it - roughly
the cube root of the brush. Branch feet use the same unit, so pieces get bolder, not giant. The stem itself still
takes the brush's full width.
Checked: Bramble and Spire identical at brush 0.15 and 0.3 (only 0.9 and 1.2 change); Thorn / Spike, Thorn hook,
Scroll, Web, Blade and plain strokes identical at every size (100 cases each). New test: at 1.2 a 30-unit stroke's
ornaments reach under 1.8x as far as at 0.3 (was about 3.8x), and still grow from 1.2 to 2. Tests 85/85.
Still: at brush 1.2 and up the wide hollow stem picks up dark blotches of ink inside its outline.

### Bramble and Spire: no ink blotches inside thick stems (2026-11-19)

User: "Yes, fix the blotches" (at brush 1.2 and up the wide hollow stem picked up dark blotches inside its outline).

Cause: Bramble's ink line (`rimContours`, `sketch`) swells its pen band inward by a noise amount wherever it is
evaluated, and nothing stopped that deep inside a shape. A stem a few pens across has no "deep inside", so it never
showed; a wide stem's open middle got inked wherever the noise ran high.
Fix: a second, wider blur (sigma 1.3 pens) marks what lies more than about three pen widths in from every edge; there
the swelling fades to nothing. Only runs with `sketch`, so Outline sketch and Ribcage are untouched.
Measured, ink before vs now on one stroke (pixels at 28 px per unit): Bramble 0.3 - 2 of 8035 differ (rounding);
Spire 0.3 - 31 of 6957 (0.4%, inside its own wide lumps); Bramble 1.2 - 1855 of 11739 removed (16%, the blotches).
Tests 85/85.

### Bramble and Spire: no fat lumpy stem at large brushes (2026-11-19)

User (circling the swollen stems at brush 2): "does these lumps exist on the live ?", then "can u fix it".
Checked in the live app with real pointer strokes: yes - at brush 2 the stem was a 2-unit-wide hollow body whose
wobble and knot swellings scale with it, carrying ornaments that had been capped on their own.

Fix: one drawn width for Bramble and Spire strokes, `sigilVineW` - the brush up to 0.3, then 0.3 * (brush / 0.3)^0.4
(1.2 -> 0.52, 2 -> 0.64). `sigilShape` draws at it; the Hand's key, a host's width at a joint, the room left round
other vine strokes, and `sigilRoles` (webs, placed spikes) all use it too, so the whole vine is the tuned vine scaled
up. The ornament-only cap from before (`ornU`) is gone - this replaces it. A fine Spire stroke is still a bead chain
by the brushes as set (under 0.62 of the key).
Checked: single strokes - Bramble and Spire identical at brush 0.15 and 0.3, every other style identical at every
size; three-stroke Bramble and Spire drawings at brush 0.15 to 0.3 identical (120 cases). Six tests that describe the
vine at drawn widths 0.4 to 1.2 now set the brush that draws that width (`W(d)` in the test file); what they check
is unchanged. Tests 85/85.

## Cyber sigil: Marble, a fifth style from the marbled-paper reference (2026-11-19)

User: "create new brush style using this reference" (marbled paper, black ink web on blue; saved as
`_test/sigil-refs/marble.webp`). Built as **Marble** (my name) on the Switcher, after Spire. Code: `marbleInk` in
`brushes.js` (tuning in `MARBLE`), drawn by the app for every Marble stroke in the letter at once.

How it works: the stroke is a river of ink. Cells are scattered round it (no two overlapping), small on the line and
growing outward, stretched 1.4x along the river. Walls between cells are a power diagram (big cells keep their size),
heavy on the line and hairline at the edge; corners are filleted so cells stay rounded pebbles and ink pools where cells
meet. A ring of hidden cells past the reach closes the web with rounded hairlines. 30% of the larger cells carry a veil
(a hairline arc inside). Marble strokes near each other share one web. The stroke in hand is drawn plain; the web grows
when the hand lifts (about 1 s for a long stroke).

Rounds: (1) straight hairline tails past the reach; (2) closing every outer cell with its own round made loose bubbles,
and solid-filled cells made black polygons - both dropped; (3) exponential pooling thickened every wall of the big
cells - replaced by corner-only fillets; (4) outer corners grew ink wedges - closing walls now follow the fillet as a
hairline. Compare sheet: `_test/rib-out/marble-compare.png`.
Still different from the reference: its cells are larger and longer relative to the dark rivers; no ink mottling or
paper speckle; a few small white slivers can remain in the river pools.

## Bramble and Spire: stress test (2026-11-19)

User: "stress test the brushes and keep conditioning it, then apply fixes if necessary".
Harness: `node _test/sigil-stress.js [seeds]` - 13 awkward gestures (line, tiny, a dot, repeated points, zigzag,
hairpin, spiral, closed loop, figure 8, upright, jittery, an 80-unit stroke, a sharp corner) at brushes 0.03 to 4, in
both styles, plus crowds of 3 to 12 mixed strokes, parallel bundles and fans. It flags crashes, broken points, empty
strokes, slow strokes (>150 ms) and ornaments reaching more than 1.6x the stroke's length.

| Found | Fix | Checked |
|---|---|---|
| No crashes, broken points or empty strokes in 1128 cases | - | - |
| Spire swag on an upright stroke at the finest brush: the hanging-chain maths ran away, 860 units off the page | steeper than 1 in 4 the chain is drawn as a plain sag | gone |
| A short stroke with a big brush threw blades and spires about 3x its own length | Bramble's unit is never more than a twelfth of the stroke; Spire's pieces never more than an eighth | worst now about 2x (Bramble's long blades, by design) |
| An 80-unit stroke at the finest brush got about 800 places and took 0.4 s | at most about 120 places a stroke | about 0.15 s |
| Live app: the blotch fix's second blur cost up to 60% more outline time on wide strokes | "deep inside" read off the blur already made; deep cells skipped | outline time as before today or faster; no blotches |

Identity: Bramble identical at every earlier comparison case (single strokes 0.15 to 1.2; three-stroke drawings
0.15 to 0.3). Spire changes only at brush 1.2 and on Spire strokes under about 6 units at brush 0.3 (their spires
used to stand three times the stroke's length). Thin drawings' outlines identical to before today.
Not changed: the fine outline pass itself takes 0.3 to 0.6 s on a crowded letter (it was so before; the app draws a
coarser pass while the pen is down). New test for the three stress cases. Tests 86/86.

### Marble: close-up matching and seeds for every structure (2026-11-19)

User: "chop up the reference image into sections and do close up matching / add seeds for every structure and
behaviour, junctions, cells, endings, randomization, arcs, line weight / thickness differences, deformation / stretchings".
Reference cut into six 600 px tiles (`_test/rib-out/mref-*.png`). Close-up rig: `_test/marble-closeup.js`
(`await marbleCloseup({ gestures, crops })` puts crops of a large render beside reference tiles).

| Group | Read off the tiles | Built as |
|---|---|---|
| cells | pebbles; almond cells in rows; giants; split cells; nested veils; kidney cells | `MARBLE_SEEDS`: pebble, veil, nest, chord, dent (per cell, never the same one close by); lens zones; `giant` |
| junctions | small Y between hairlines; heavy pools where small cells crowd; pores in heavy ink | corner fillet per cell (`pools`), pool ink only near the river; `pores` |
| endings | hairlines that break and run out to points; open cells at the web's edge | `breaks`, `open` |
| arcs | long gentle hairlines; parallel arcs | `bend` (slow deformation of the whole web), chord arcs, nests |
| weight | walls flare into junctions; walls along the flow heavier than across | `taper`, `along`, per-wall weight; heavy zone by distance (`heavy`) |
| stretching | cells longer along the flow, much longer in lens zones | each cell carries its own stretch (`stretch`, `lens`, `lensZone`) |

Fixed on the way: per-sample stretch from a coarse grid kinked walls into steps (now per cell); per-junction pool size
jumped between samples and bit notches (now per cell); a short branch's narrow end made a hole in a wider web (a point
belongs to the line it lies deepest within); river cells were 7x smaller than outer ones (reference: 2-3x).
Still different: the middle zone's walls are heavier than the reference's hairlines; breaks read dotted at high zoom;
pores rarely show; the reference has more tiny-cell clusters at its pools. Full render: about 1 s per long stroke,
about 2 s for three crossing strokes.

### Marble: middle zone and pool clusters (2026-11-19)

User: "Yes, next round". Ten differences listed (middle walls ~3x too heavy; pools without hole clusters; too few
veils; cell sizes too even; river walls all one weight; walls too smooth; broken hairlines dotted; round pores; pores
evenly spread; river pools uniform). Changed in `MARBLE` / `marbleInk`: `heavy` 1.0, `wall` 0.075, `vary` 0.45, `warp` 0.1,
veil and nest weights up, per-wall weight skewed (some river walls are hairlines), breaks end instead of fading,
pores clustered (low-frequency noise), stretched with their cell, only where the ink holds them with a rim.

Measured instead of eyeballed: the share of a 600 px crop that is ink. Found the middle/sparse excess came from corner
rounding sized to the cell (big cells filled their corners), not from wall weight; that is now `round` (0.35, was a
fixed 0.5).

| crop | reference | before | now |
|---|---|---|---|
| heavy river | 16% | 20% | 17% |
| middle | 12% | 22% | 14% |
| sparse | 5% | 10% | 7% |

Still: the river reads lighter at full view than in the reference; cells are a little more polygonal with less corner
rounding; pores are still rare at brush 0.5.

### Marble: stretching and distortion (2026-11-19)

User: "focus on the stretchings, distorts". New measure, `_test/marble-stretch.js` (`await marbleStretch()`): every
closed cell's aspect (long / short axis from its moments), bend (share of it outside its own best-fit ellipse), and
flow (how its long axis agrees with its 4 nearest neighbours', 1 = parallel); for the reference and for glyph E.

Seen in the tiles: lens rows of long almonds; direction swirling away from the river; banana cells; teardrops pointed
into a junction; squashed cells. Built in `MARBLE` / `marbleInk`:
- `lens` 1.4 (was 0.9), `lensZone` 0.4: longer almond rows
- `stretchVary` 0.25: each cell's own stretch
- `swirl` 1.3 rad: a cell's direction turns off the river's, more further out (noise at ~3u)
- `egg` 0.3: one end of a cell fuller than the other (the offset ahead of the seed counts more), eggs and teardrops
- `bend` 0.45 at a shorter wavelength: more banana cells and swaying rows
- hairlines no thinner than 0.8 of the sample step (they broke into dashes); open edge cells carry no veil or chord

| | aspect 25/50/75/90% | over 2:1 | flow |
|---|---|---|---|
| reference | 1.8 / 2.24 / 3.08 / 4.11 | 66% | 0.63 |
| before | 1.41 / 1.9 / 2.36 / 2.9 | 46% | 0.72 |
| first try (lens 1.8, swirl 0.7) | 1.83 / 2.57 / 3.59 / 4.4 | 69% | 0.84 |
| now, one river | 1.64 / 2.22 / 3.0 / 3.75 | 58% | 0.70 |
| now, three rivers | 1.56 / 2.1 / 2.71 / 3.42 | 53% | 0.55 |

Bend measures the same as the reference (median 0.06) before and after. Still: outer cells keep some straight,
polygonal sides; long walls are straighter than the reference's.

### Marble: a new seed category, strands (2026-11-19)

User: "create new seed category, find new structures on the reference image using close ups". Eight 2x close-ups
(300 px of the reference shown at 600, `_test/rib-out/mclose-a.png`, `mclose-b.png`). What they hold that Marble did not
build lives on walls, junctions and the open paper rather than inside a cell, so it became its own category,
`MARBLE_STRANDS` in `brushes.js` (cell structures stay in `MARBLE_SEEDS`):

| Strand | Close-up | On | Built as |
|---|---|---|---|
| slit | 2, 4, 6 | wall (6%) | a sliver of paper along the wall's middle, closed at both ends: twin hairlines |
| beads | 4, 5 | heavy wall (7%) | a row of small almond holes along the wall |
| spur | 3, 8 | cell | a hairline from one side of the wall into the cell, flaring where it leaves the wall, ending in a point |
| hook | 7 | cell | a spur whose end curls over |
| fan | 3, 6 | cell (big) | two or three threads spraying from one point of the wall across the cell |
| drift | 1 | open edge cell (30%) | a free wavy hairline out in the open paper past the web, with one sharp V tick |

`strands` (0.35) = share of plain cells that grow a spur, hook or fan; same no-repeat-nearby rule as the cell seeds.
Rig: `await marbleStrands()` in `_test/marble-closeup.js` puts each strand beside its close-up
(`_test/rib-out/mstrand-a.png`, `mstrand-b.png`); `marbleInk` returns `.marks` (where the strands are) for it.
First pass: spurs and hooks came out as short fat thorns (now thin and longer), slits and beads as dashes (now at
least two sample steps wide, and both sides of a wall cut with the same numbers), drift lines too short (now 2.4 to 4
cells long). At 14% and 16% of walls slits and beads made the whole web look dotted; now 6% and 7%.
Still: beads read as scattered specks more than tidy rows; drift lines can be cut where the picture's edge is.

### Marble strands, second round (2026-11-19)

User: "Yes, next round" (on tidying bead rows and long drift lines). Ten differences against the 2x close-ups, fixed:
- pores were scattered specks; now chains of 4 to 7 almond holes along the flow, small at the ends and fuller in the
  middle, clustered in some pools (the reference's bead rows)
- wall beads came out as rows of tiny dots; now only on walls heavy enough (over 4 sample steps) for holes that read
- drift lines were short and cut at the picture's edge: drift is now worked out before the picture (edge cells found
  from the cells themselves), the picture's bounds take them in, and samples past every cell draw them; 3 to 5 cells
  long, sweeping in a curve, 40% curling at the end
- a drift line zigzagged across cells inside the web; now only outside its cell, in open paper
- slits broke into dashes at their tapered ends; a slit narrower than 1.3 sample steps is not cut
- wall strands on edge cells made ragged doubled borders; none on the web's edge now
- hooks were short ticks; now 0.8 to 1.2 cells long with a stronger curl; spurs bend a little
- fan threads were straight; now they bend, all one way
- dents read as black commas at full view; smaller (0.2 to 0.34 of the cell) and rarer
Still: bead chains change direction where they cross from one cell's ink to the next (each follows its own cell's flow).

### Marble: holes, a third seed category - 18 types (2026-11-19)

User: "make close up match of different pores, holes etc. add minimum 15 new types". The 12 darkest 200 px windows
of the reference (most ink) plus 6 more, at 2x (`_test/rib-out/mholes-a.png`, `mholes-b.png`). Built as
`MARBLE_HOLES` in `brushes.js` (replacing the old pores): after the ink is worked out, a hole goes at each deep point of a
pool or wall (a local maximum of ink depth on a coarse grid; `holes` = 0.75 of them), sized to the ink there with a
rim kept to the paper, never next to another of its kind; every part of a several-part hole is checked for room.

pinhole, speckle, bead (in a medium wall), grain, tear, sliver, split (grain with a hairline bridge), kidney, crescent,
wedge (three-cornered, at junctions), satellite (just off a cell), bud (joined to a cell by a neck), twin, stack
(parallel slivers), froth, scallop (along a cell's edge), chain (graded row), cascade (row growing away from the pool).
Depth limits are in hairline widths. Pools near the river were made bigger (`pool` 0.16) so the deep types get room.
Rig: `await marbleHoles()` in `_test/marble-closeup.js` -> `_test/rib-out/mhole-1..3.png`, each type beside its spot.
On the three-river test all 18 are placed (pinhole 59, bead 36, grain 28 ... crescent 1).
Read like the reference: pinhole, grain, sliver, tear, split, kidney, wedge, satellite, twin, stack, chain.
Still weak: froth and scallop come out small; a cascade can run into a neighbouring cell; crescents are rare.

Speed: a three-river letter had grown to ~14 s (the stretch round made every cell's reach larger). Now ~5.6 s, one
long stroke ~3.7 s: each cell scans only its own stretched reach, cell insides far from walls are skipped, the
placement grid is coarser, and the sample cap is 0.9 million (was 1.6; hairlines a little heavier). `out.prof` has the
time of each stage. Still slower than the 1-2 s of the first rounds.

### Marble holes: the weak ones (2026-11-19)

User: "Fix weak holes" (froth and scallop small, cascade running into cells, crescents rare).
- Every hole shape now has a dry run: it is cut only if the hole plus a rim of 1.5x the minimum lies in ink as it is
  now (with the holes cut before it), trying 100%, 78%, 60%, 45% of its size. A site counts as placed only if a hole
  was cut. This ended holes breaking into cells and fusing with each other.
- The ellipse distance was the scaled kind, which badly underestimates distance along a long thin ellipse, so the rim
  check failed for long shapes (twin and bud were never placed, slivers rare). Now a near-true distance.
- froth: a packed huddle, each bubble as big as the ink round it allows and not touching the next or any earlier hole.
- scallop: starts from the pool's middle toward the nearest cell, finds where the ink is just deep enough, and steps
  along that depth line both ways, each hole put back onto it.
- cascade: each circle as big as it means to be or as the ink there allows.
- the way to the nearest cell is measured over a wider span (it was flat at a pool's middle).
- crescent: weight 1.1, from 7 hairlines (was 0.6, 8); bud 0.9; split 0.8.
Read like the reference now: pinhole, bead, grain, tear, sliver, split, kidney, crescent, wedge, satellite, twin, stack,
bud. Still small: froth bubbles and scallop rows on shallow pools; chain and cascade need the deepest pools, so a
drawing with few of those shows few of them.

## Bramble: the crest - the centre ornament (2026-11-19)

User: "Centre ornament". In the vine reference (segment 5) a long upright is crossed by a short bar, and a mirrored
ornament grows round the crossing. Built so that drawing decides: **two Bramble strokes that cross squarely** (within
30 degrees of a right angle, each crossing well inside the other) grow it. The longer stroke is the upright and draws
it; the shorter is the bar and stays quiet by the crossing. (`sigilRoles` hands out `crests` and `hush`.)

Made twice from the same numbers, once each side of the upright, so the halves mirror each other:
a pair of hooks behind the bar; a big pair past it on the upright's long side; three beads a side under the bar,
smaller outward; a small pair further on, leaning back; a pair of barbs swept back like an arrowhead.

Tried on the way: rooted a key size or more from the bar, the big pairs gave way to the bar and came out as stubs -
they now leave from inside the bar's own ink. At 24 and 40 degrees off the upright they lay along the bar; now 17 and 21.

Still different from the reference: its ornament is denser - inner nested scrolls, small hearts, a flared foot on the
spear, a second row of beads - and its pairs hug the upright more closely before curling out. Ours is the plain
version of the same idea. A slanting crossing, a stroke that only touches, and Spire strokes get no crest.
Tests 87/87. Blade and Precise identical to the backup; Spire, the older Spike style and Bramble drawings with no
square crossing identical before and after this change.
See it: draw a long straight stroke, then a short one straight across it.

### Marble: deeper pools (2026-11-19)

User: "Deeper pools". New fixed-seed measure `marbleMeasure({ tune })` in `_test/marble-closeup.js` (ink share of three
crops on one river, ink depth at hole sites of a three-river drawing, hole counts, time).
- Found first: ink had drifted to 29/26/11 (reference 16/12/5) since the middle-zone round. Most of it came from the
  stretch round (long cells have more wall per area: without lens/swirl/egg/stretchVary it measures 21/17/7), ~3 points
  from `pool` 0.16. The lower sample cap was not the main cause (1.6e6 samples: 27/24/9).
- Pools were tied to wall weight (1 - f), so lighter walls spread pools to the far cells. Now tied to nearness to the
  river (hv, from the cell's wall weight against hair..wall), squared.
- New balance: `pool` 0.5, `pools` 2.4, `wall` 0.045, `heavy` 0.6, `round` 0.2, `taper` 0.4 - ink concentrates in
  junction pools along the river instead of along every wall.
- A deep pool (over 12 hairlines) offers every block as a hole site, not only its deepest point: it holds several holes.
- Dents off (weight 0): they left loose ink islands. Hole weights moved toward almonds (grain, sliver, twin, chain up;
  froth, cascade down); chain holes larger and longer.
- `samples` (0.9e6) and `hairStep` (0.8) are now settings; hairStep 0.65 brings dashed hairlines back.

| | ink heavy/middle/sparse | hole-site depth 25/50/75/90%/max (hairlines) | holes |
|---|---|---|---|
| reference | 16 / 12 / 5 | - | - |
| before | 29 / 26 / 11 | 5.7 / 7.4 / 9.2 / 11.2 / 17 | ~140 |
| now | 27 / 26 / 9 | 10.3 / 14.4 / 20.8 / 26.8 / 37 | ~150, all 17 kinds |

Pools now read like the reference's heavy junctions (dark bodies holding chains, grains, froth, crescents); the
"middle" crop on the test river overlaps the river itself, so its number is not a fair middle-zone figure. Still:
total ink is above the reference; reference pools are wider blobs where ours run as bands along the river; holes in
our pools are rounder than the reference's almonds.

### Marble: threads and tension points (2026-11-19)

User: "check the threads and tension points, they have different weights and are NOT clean or perfect sharp arcs they
have subtle irregularities like how threads break etc." Nine 4x close-ups of the reference's threads
(`_test/rib-out/mthreads.png`): weight pulses along a thread; short straight runs with small kinks; a slow sway; breaks
that pick up again; tension points that flare into a cusp by a different amount at each end; slightly ragged edges.
Built into every wall in `marbleInk` (settings in `MARBLE`):
- `jitter` 0.7: the wall moves off its clean line by a linear value noise (straight between knots, so small kinks,
  ~0.06 cells apart) plus a slow sway (~0.3 cells); in hairline widths. Both sides of a wall use its own seed and its
  own along-coordinate and the drawing's sizes, so the wall moves as one.
- `pulse` 0.8: weight swells (short scale) and thins (longer scale) along the thread; never under 0.55x.
- `tension` 1.4: a flare where the thread meets heavier ink, each end its own amount (0 to 1.4).
- `gaps` 0.18: share of threads that break for a short way and pick up again (clean ends, away from junctions).
- `rough` 0.15: a little raggedness at every ink edge (0.3 read as lumpy).
Rig: `await marbleThreads({ tune, name })` -> `_test/rib-out/mthread-cmp.png` (reference spot | Marble, nine pairs);
`mthread-before.png` is the same with all five at 0: clean vector arcs of even weight.
Still: our threads are much heavier relative to the cells than the reference's (about 1/30 of a cell against 1/150) -
the render can't draw a line thinner than about one sample step without it breaking into dashes. 2.5 million samples
(`samples`) makes them only a little thinner and takes 15 s instead of 6 s for the three-river test.

## Bramble: the crest rebuilt from an inventory of the reference ornament (2026-11-19)

User: "the ornament pattern structure needs work to be identical...check what all structure the ornament is comprised
of and then try".

Inventory from close-ups (reference x 300 to 480, y 430 to 700; the stem is about 5 px wide), top to bottom, all
mirrored about the upright:

| Part | In the reference | Built |
|---|---|---|
| crown | two small up-curved prongs a side on the spear, 9 widths above the bar | yes |
| gable | long lines from under the crown down and out to the bar (feet 8 widths out), ending in a small upturned curl | yes |
| horn | tall hooks standing on the bar 12 widths out, 14 tall, curling in at the top | yes |
| brow | a short arch a side just under the bar | yes |
| bead, ring | a row of dots and dashes under the bar; a ring on the upright below | yes |
| lyre, inner | a big pair hanging under the bar, out, down and curling back in; a smaller pair nested inside | yes |
| lens | the upright fattens into a long lens lower down | yes, as two leaf lines hugging it |
| chalice, cup | a pair rising from 27 widths down, up and out to 12 widths, tips hooked over; a small curl inside each arm | yes |
| anchor, toe | scrolls at the foot curling out and up with solid drop tips; a tiny pair under them | yes |
| bar ends | each end of the bar carries a tall S-scroll standing across it | no - the bar's ends curl over like any stroke end |
| ticks | short loose dashes under the chalice's tips | no |

It is laid out in a frame at the crossing (distance along the upright, distance out, angle from "down"), each piece
made once per side from the same numbers. Pieces keep their places and do not give way (`free`). With little room
the whole ornament is made smaller (it needs about 35 key sizes down the long side and 9 up the short one).

Tried on the way: at 0.7 of the reference's proportions the parts ran together under the pen; enlarged by 1.35. Horns
first stood inside the gable's feet; moved out to the measured 12 widths.

Still different: the reference is bolder (its ink is heavier for its size) and its lyre is rounder and fuller; ours
reads as the same figure, lighter. This is judged by eye beside the reference, not measured.
Tests 87/87. Blade and Precise identical to the backup; Spire, the older Spike style and Bramble drawings with no
square crossing identical before and after.

### Marble: thread kinds, a fourth seed category (2026-11-19)

User: "make more seeds for the hairlines, thinner, thicker, more variations etc". `MARBLE_THREADS` in `brushes.js`:
each wall is one kind, picked by its own seed (both sides agree). 14 kinds besides plain:
silk (finest, even), cord (1.9x), taut (straight, sharp cusps), slack (wide slow sway, no cusp), kinked (zigzag of
straight runs), wavy (regular wave), stepped (staircase of small sideways jumps), knotted (evenly spaced knots),
frayed (ragged weight, frequent short breaks), stitched (a run of short stitches), tapered (heavy one end, hairline
the other), pinched (heavy ends, thin middle), swelled (thin ends, heavy belly), twin (two hairlines with a sliver
between, widened to 1.2 samples so it does not break into dashes). Weight shapes use the position along the wall
(-1..1 end to end). `pulse` 0.6 (was 0.8) and `rough` 0.1 (was 0.15): together they made threads look like noodles.
Rig: `await marbleThreadKinds({ k })` -> `_test/rib-out/mthread-kinds.png`, two walls of each kind (all 15 found on
the three-river test).
Still: "thinner" is limited by the picture - silk is the floor (0.85 of the finest line the samples hold); threads
everywhere are heavier against the cells than the reference's; a twin on a short wall can still break into dots.

### Marble: threads compared against the reference, and fixed (2026-11-19)

User: "compare the threads against reference and fix the ones that dont match the design style". Rig:
`await marbleThreadMatch()` -> `_test/rib-out/mthread-match.png` (reference threads on top, two walls of every kind
below, at the same scale - a third of a cell per tile). Full view beside the reference: `marble-vs-ref.png`.
- Every kind was 5-8x too heavy: a band thinner than about one sample step falls between samples, so threads had a
  floor and read as noodles. Fix: thin threads are now drawn as their own fine lines (`vector` 1). While the ink is
  worked out, each sample next to a thin wall is put back onto the wall and kept; afterwards each wall's samples are
  sorted along it, averaged per sample step, smoothed and drawn as a ribbon of the weight its kind gives (any weight,
  below a sample too). The traced picture keeps only heavy walls (over 3 samples) and the cusps right at junctions
  (`thinAt` 1.4 samples, within 0.18 of a cell of the junction). Medium walls keep their weight; only the thinnest go
  finer (`threadScale` 0.55). The web's closing edge, veils, nests, chords, spurs, hooks, fan threads and drift lines go
  the same way.
- Kinds that are not in the reference: frayed and stitched (runs of dashes), stepped (sideways jumps) and wavy (a
  regular wave) now weight 0; knotted knots 0.35 of what they were; kinked gentler (2, was 3.2).
- With every thin wall fine the web read too light against the reference: `tension` 2.2 (bigger cusps where threads
  meet), `heavy` 0.8.
Read like the reference now: plain, silk, cord, taut, slack, tapered, pinched, swelled, twin, kinked; knotted is subtle.
Still: a few small detached ink dots along some fine threads; the reference's junctions carry more ink than ours away
from the rivers; a three-river letter now takes ~8 s (was ~5.5 s).

### Marble: curvy and geometric cells in balance (2026-11-19)

User: "needs some balance between curvier holes and geometrical holes". Beside the reference (`_test/rib-out/
mcells-cmp.png`, `marble-vs-ref.png`): the reference's cells are mostly rounded pebbles with bowed walls and softened
corners, a few straighter where packed; ours were rounded near the river but straight-sided polygons wherever the
walls had become fine lines (they follow the cells' straight dividing lines exactly).
- Each cell has a pressure: firm cells (share `curvy` 0.6, small cells firmer) and soft ones. A wall bows into the
  softer of its two cells (`bow` 1.0: up to ~0.2 of the wall's half-length at its middle, its ends fixed); firm cells
  also round their corners a little (`cornerRound` 0.12 - at 0.35 the corner ink spread along every wall). Closing
  cells have no pressure, so the web's outer cells bulge outward. Firm cells come out as convex pebbles, soft ones
  straighter: `curvy` is the balance.
- Found on the way (and older than this round): a wall moved off its dividing line (by bowing, or by the thread
  round's kinks) made each side paint the strip between the two lines as ink - thick, saw-toothed walls. The distance
  to a wall is now unsigned for the ink (past it is the other cell's paper); the signed one places the fine lines.
Rig: `await marbleCells({ tune, name })`.

## Round: Ribcage Mixed against the loop reference, measured — 2026-11-22
User: "get the ribcage reference and start working on getting it more accurate ... research if there is a way to do it other than our primary method (chop reference image and do close up matching and tracing)"; then: the loop reference, Mixed first, Claw and Ribbed after, Bands left alone.
New way of comparing (`_test/measure/rib_profile.py`, rig `_test/rigs/ribmatch.js`): the reference and the render are both unrolled along the same centre line (spine-centre-0.json) into a strip, and compared row by row across the body: line length, lines met per body width, which way the lines run, closed pockets, claw reach. One score (0 = same statistics). The rig draws the user's real locked brush, forks applied.
What the numbers said about Mixed: its ribs sat on the inner half and its outer half was a blank band with a hard edge line (lines running along the stroke, 32 degrees, where the reference's run across, 65); claws were straight cones hung off that edge; too few reached past 1.2 body widths (1.7 lines a body width against 4.0). In the reference the outer half of the body IS the claws: slender sickles that start at about the middle, leaning back along the stroke, and the holed lattice is the inner half only.
Changed (engines/fork-ribcage-mixed-1.js only, every rule behind `style === 'mixed'`): claws rooted between -0.12 and 0.34 half widths (was 0.6), pointing across the body and leaning back 0.16-0.46 with a slight pull to the page bottom; even slender width (0.016-0.024 body widths, blunt tip) instead of the seed's cone; sharp arcs 0.015 wide so the pen outlines them; one claw in a few much longer; each claw has a pen-wide gap where it lies over the lattice; rib bars only in the inner middle; lattice out to its lumpy edge inside and to about half way on the claw side; pores 1.6x; the field reaches 3.8 x claws. Mixed is worked out on the CPU in this fork (the field provider is handed v: 2, which rib-gpu.js declines): the shader still draws the old rules.
Score on the reference stretch, two seeds: 0.265 / 0.217 before, 0.227 / 0.216 after; rows alone 0.26 / 0.25 -> 0.16 / 0.16. Tried and dropped (pass 3): no bars at all, thinner walls, bigger holes - the lattice lost its pockets (8.7 a body width against 21.7).
Still different: pockets - 14 a body width against 21.7, and a quarter of the paper in them (0.045 against 0.14); claws past 1.2 body widths still too few (1.65 lines against 4.0) and too straight at the far end (77 degrees against 57); on the whole loop the body reads thinner than the reference's because the claws are spaced wider than a claw's width; no forked claws; the inner edge has no puzzle-piece lumps. Sheet: passes/ribcage/mixed-loop-ref-before-after.png (reference | before | after). as-locked: only rib-mixed changed.
Other methods looked up: laying the reference's own lines along the stroke with seams cut through paper (image quilting on the unrolled strip; what Ribbed and Bands already do in part) is the one that copies the look by construction; fitting the rules' numbers by search (CMA-ES) against this score is the cheap one for the rule-based modes. Not started.

## Fix: Ribcage Mixed deals all its claw seeds; Seed library counts locked brushes — 2026-11-22
User (with the Seed library showing Ribcage 0 dealt): "why are none of the seeds being used?", then "Yes, fix claw dealing".
Seed library (seedlib.js): it asked the live engine alone what had been dealt; a locked brush is drawn by its frozen engine or fork, each with its own count. Now the live engine's and every locked engine's counts are added up. That showed the real fault: one long Mixed stroke dealt 64 / 64 cells, 142 / 144 dots, 7 / 8 hooks and 4 / 39 claws.
Why 4: each claw asked for a seed "about this long" (0.45-1.25 body widths, by how hard the body bends); the seeds are 0.14-0.87 long, so on a bend nothing fitted and the test fell back to the same longest few. In Mixed the length is the place's own and the seed gives only the curve, so the test did nothing useful.
Changed (engines/fork-ribcage-mixed-1.js, Mixed only): no length test, one card a rib (the slot was 4 x the rib number, which skips three cards in four when the deck's size is a multiple of four); the seed's bend is smoothed (a claw a few pixels long in the reference showed its pixel steps as kinks when drawn a body width long) and every seed bows the same way, 0.04-0.085 of its length deep (seeds bowing the other way or three times as deep crossed their neighbours and the pen joined them into webs).
Dealt now: 29 / 39 on the reference stretch, 38 / 39 on the whole loop, 12 on a short arc (it has about 12 seeded claws). Score on the stretch, two seeds: 0.227 / 0.216 -> 0.210 / 0.180. as-locked: only rib-mixed changed. Sheets: passes/ribcage/mixed-claw-dealing-loop.png (reference | all seeds, uncombed | combed), mixed-claw-dealing-ref-before-after.png.
Still different: unchanged from the round above (thin body, claws too long for it on the whole loop, too few pockets); where two passes of one stroke lie on each other their claws still cross and join. Claw mode keeps its length test (its own fork, not touched).

## Change: Ribcage Mixed is a ribcage in three dimensions, flattened onto the page — 2026-11-22
User, after a feature list of the loop reference: "all the claws arc in a certain direction ... every claw has a pair forming a semi circle because thats how a ribcage like form is made, it has a spinal cord column looking part, the brush drawn has proper perspective and depth"; and: "the tips dont always have to point downward...it can follow how the stroke is drawn. everything else can follow the rules".
What the reference is (six 2.5x regions): a spine of vertebrae with rib pairs hung from it as half hoops; both ribs of a pair curve the same way; where the body runs sideways the spine is at the top edge and the ribs hang in two layers (near over far); where it runs straight up the page the spine is in the middle and the ribs splay both sides as chevrons; the far side is shorter, thinner, broken; the body is fattest where nearest. Flat rules in the stroke's frame (the two rounds above) matched only the stretch they were tuned on.
Mechanism (engines/fork-ribcage-mixed-1.js, clawOf, Mixed only): the stroke is the spine. Rib pair k is a half hoop of radius 0.95-1.25 half widths (one in five 1.4x): point at angle th = spine + R (sig sin th Sd + (1 - cos th) D), swept back along the stroke by 0.45-0.75 R (1 - cos th). D (the way the cage hangs) and Sd (the way it spreads) are turned about the stroke's direction by the roll rho = 0.2 + 1.1 x roll, roll = how hard the stroke bends there (0-1, smoothed): a straight run is seen from the back, a bend from the side, ribs to the outside of the bend. Depth z shifts a point along the stroke (0.32 z) and scales its width; the near rib (integer key) gets a pen-wide gap over the webbing and over the far rib (half key), which is 0.9 the size and 0.8 the width. The spine moves 0.25 x roll half widths to the inside; the webbing is a band round it, lumpy on the inside, ragged toward the ribs. Each rib takes the next claw seed as a small sideways wander. Rib bars and the second rib layer are off in Mixed.
Score on the reference stretch (two seeds): 0.265 / 0.240 - worse than the flat rules fitted to that one stretch (0.210 / 0.180), with the form right everywhere else: sheet passes/ribcage/mixed-hoops-3.png (reference | whole loop | reference stretch). as-locked: only rib-mixed changed. Before this change: backups/fork-ribcage-mixed-1.pre-hoops-2026-11-22.js.
Not done yet: vertebrae (a ladder of big cells face-on, keyhole knobs from the side); far ribs broken into dashes; rib tips with a foot, barbs, forks; the open head end with its big curled claws; the tail's double comb; ribs still too few past 1.2 body widths on a bend (0.2 lines a body width against 4.0) and pockets too small (a half of the reference's paper). Mixed still runs on the CPU.

## Round: Ribcage Mixed - what the first feature list overlooked — 2026-11-22
User: "after rechecking the list, go into the reference and make list of the things we overlooked and execute it".
Overlooked in the reference, and now in Mixed (engines/fork-ribcage-mixed-1.js):
- Rungs: neighbouring ribs are bridged near their roots, so the webbing between ribs is ladder cells, not a sponge. A short bridge from near rib k to k+1 (quarter keys in clawOf: one in two at 0.17-0.37 of the rib, one in five at 0.42-0.62), never longer than 0.45 body widths.
- A smooth length envelope: rib length swells and falls slowly along the body (noise over five ribs, 1.0-1.5 half widths) and runs down toward both ends of the stroke; a neighbour differs by a tenth; one in seven is 1.3x.
- A sickle's profile: slim at the spine (0.7), fullest a third of the way, easing to 0.78, blunt at the tip; six in ten end in a small foot turned the way the stroke runs.
- Breaks: a width below zero is a gap. A far rib is always in three pieces; four near ribs in ten have a loose tip dash; seen from the back half of them float clear of the spine as capsules.
- Vertebrae seen from the side: a keyhole knob (stalk and bulb) off the spine on the side away from the ribs, one a rib pair, leaning back (knobOf), where the roll is over 0.3.
Bug met: a rung between two ribs that had swapped sides drew a straight line across the body (the 0.45 limit).
Score on the reference stretch, two seeds: 0.245 / 0.251 (was 0.265 / 0.240); paper in pockets 0.141 / 0.075 against 0.14. Sheet: passes/ribcage/mixed-details-2.png. as-locked: only rib-mixed changed.
Seen in the reference and NOT done: the vertebrae face-on (a ladder of big rounded cells with a zigzag seam down the middle); bead rows (small ovals in a row beside the far edge); barbs and forked ribs; drippy finger lobes with pinholes on the outer crest; the open head end; the tail's double comb with capsule teeth; near pass over far pass where a stroke crosses itself; ribs past 1.2 body widths on a bend (0.5 lines a body width against 4.0).

## Change: Ribcage Mixed's new rules on the graphics card — 2026-11-22
User: "also make sure our whole brush runs properly on gpu aswell afterwards".
rib-gpu.js takes job.v 2 with job.mix (from Mixed's fork: RM = the roll per station, knobOf, pore, J, inv). For such a job: the station table carries the roll where it carried TY; the claw table holds quarter keys (near ribs, far ribs, rungs; a far flag beside each count) and, after them, the vertebra knobs, one a rib number; the shader (uMix) drops the rib bars and the second layer, sorts hoops into near and far ink, draws the webbing band and the knobs, and lays near ribs over the rest with the pen-wide gap. A job with v 1 (every other style, the Claw fork, the live engine) goes the old way: its numbers did not move.
Found by the comparison: the card cut rib tips short (9.2 % of ink differed). A cell chose its ribs round a rib number worked out along a slanted, draped bar, and the drape read the page-down table the card no longer had. Mixed now takes the rib pair a cell stands beside (round(phi)) on both sides, and nothing in it turns toward the page bottom.
Check (node _test/rigs/ribgpu.js --aslocked, RTX 4060): all 17 strokes on the card, none fell back. rib-mixed: CPU 1726 ms, card 265 ms, 0.019 % of ink differs (rib-claws 0.048 %, as before). as-locked: only rib-mixed changed; run.js: 35 live cases identical; check.js 6 ok.


## Change: Ribcage Mixed, the second missed list (denser sickles) — 2026-11-22
User, after the list of what the brush still missed: "Yes, start". Its fork only (engines/fork-ribcage-mixed-1.js); rib-gpu.js follows the one field change.
- Rib keys run in eighths of a rib period: whole and half keys are near ribs (twice as many; the half-key rib starts outside the webbing), quarter keys far ribs (55 % / 15 %), odd eighths rungs. J 6 (quick 5), eight slots a period.
- A rib is a gentle sickle: 0.4 to 0.56 of the half hoop on a bigger hoop (1.6 to 2.2 half widths), a lean (chev) and its own bend in the page (curl, cubic toward the tip). Lean and bend come from the smooth length envelope, so neighbours lie side by side and do not cross. One in five on a bend is 1.2 to 1.45 times longer.
- Straight runs (roll under 0.3): ribs half as long, at a chevron angle, more loose tip beads; the webbing is narrow and even about the spine (0.4 either side), widening under the ribs with the roll.
- Hand-drawn edge: each rib's width wanders point by point (0.88 to 1.12), a notch or a bump one point in ten.
- Rungs: uneven width, bowed, a swelling in some; fewer (30 % / 10 %), never longer than 0.28 body widths.
- Knobs: a bigger bulb on a thin stalk, in runs (four stretches in ten), so most of the inner edge is bare as in the reference.
Tried and dropped: a straight gentle rib with no bend in the page (the loop read as a sunburst of spikes); far ribs as long as near ones at every quarter key (clutter, 21 lines a body width inside the body against 13).
Measuring tool: rib_profile.py now unrolls a render on the reference's side (it chose a side per picture and flipped once the knobs outweighed the ribs).
Score on the reference stretch, two seeds: 0.251 / 0.219 (was 0.245 / 0.223): level. Better: claws row 7.9 lines a body width against 8.2 (was 5), reach median 1.0 against 0.91, long reach 1.4 against 1.51 (was 1.15), lean 63 against 70 degrees. Worse or still off: paper in pockets 0.069 against 0.14, 20 lines a body width in the outer body against 13 (every rib root shows both its edges; in the reference roots merge into the lattice), long claws 1.5 to 2 against 4.
Card (node _test/rigs/ribgpu.js --aslocked): rib-mixed 0.006 % of ink differs; CPU 4148 ms (was 1726: eight slots a period), card 256 ms. as-locked: only rib-mixed changed; check.js 7 ok. Sheet: passes/ribcage/mixed-dense-8.png.
NOT done from the list: the zigzag seam and bead rows on straight runs, ribs wrapping over the body on the arch, face-on vertebra ladder, barbs and forks, crest lobes, the open head, the tail's double comb, self-overlap.

## Change: Ribcage Mixed, the body (rib roots run into a wider lattice) — 2026-11-22
User: "Yes, the body". Its fork only; rib-gpu.js follows the two field changes.
- Inside the webbing a near rib has no pen-wide gap round it (g = 0.006 B x (1 - sm(bodySd / 0.12 hw))): its root joins the lattice walls and the pockets close round it, where before every root stood as an island and showed both its edges. The gap opens where the webbing ends.
- Webbing: out to 0.45 + 0.95 x roll on the rib side (was 0.45 + 1.0); pore 1.75 x (was 1.6). Rungs back up to 45 % / 16 %, which split the big pockets.
Tried and dropped: a wider band (0.55 + 1.15 x roll) with the in-between ribs starting further out: the body swallowed the fringe (ribs showed as short dashes) and the pockets came out twice the reference's size.
Score on the reference stretch, two seeds: 0.218 / 0.210 (was 0.251 / 0.219). Lines a body width: outer body 11.5 / 12.2 against 13.4 (was 20), mid outer 10.9 / 10.7 against 11.8, claw roots 12.7 / 13.2 against 11.8, claws 7.9 / 8.0 against 8.2. Still off: mid inner 6.1 against 10.3 (too empty between the spine and the rib roots), paper in pockets 0.18 against 0.14 (was 0.07), long claws 1.5 to 2 against 4.
Card (ribgpu.js --aslocked): rib-mixed 0.036 % of ink differs, CPU 3857 ms, card 678 ms in this run (256 ms before; upload and read-back were slow, the shader itself 0). as-locked: only rib-mixed changed; check.js 7 ok. Sheet: passes/ribcage/mixed-body-3.png.

## Change: Ribcage Mixed, straight runs (a herringbone off a thin spine) — 2026-11-22
User: "Yes, straight runs". Against the reference's straight arm (crop: passes/ribcage/ref-straight-arm.png). Its fork only; rib-gpu.js follows the webbing change. All of it scales with flat = 1 - sm(roll / 0.3), so bends are as they were.
- Both sides alike: the hoop is not rolled at all on a straight run (rho = 0.2 x sm(roll / 0.3) + 1.1 x roll), the partner rib is always there, whole and as wide as the near one.
- Ribs: half as many (the in-between rib mostly dropped), 1.55 times fatter, so a rib's width apart; a stronger chevron lean (0.58); half of both sides end in a loose bead.
- Spine: the webbing narrows to a thin cord (0.13 either side) that wanders in a zigzag, one turn a rib pair, with little of the lumpy noise.
Before: long ribs on one side, a few stubs on the other, a blob column for a spine.
Still unlike the reference arm: its ribs are lumpier and one side is a column of rounded cells (the lattice between rib roots), mine has no cells there; my left ribs lie flatter than my right ones (not found why); the tail's capsule comb is not done.
Reference stretch (a bend) unchanged: 0.217 / 0.213. Card: rib-mixed 0 % of ink differs, CPU 3300 ms, card 535 ms. as-locked: only rib-mixed changed; check.js ok bar the map (rewritten by the commit hook). Sheet: passes/ribcage/mixed-straight-2.png.

## Change: Ribcage Mixed, cells on straight runs — 2026-11-22
User: "Yes, the cells". Its fork only, geometry only (no shader change). On a straight run (flat over 0.5) a rung reaches on to the next rib there is (the in-between rib is mostly gone there), there are two rows of rungs on each side (at 0.2 to 0.3 and 0.5 to 0.64 of the rib), nearly always present and 1.4 times fatter: between the rib roots they close two columns of cells either side of the spine, as on the reference's straight arm. Bends unchanged (0.217 / 0.209).
Still unlike: my cells are neat rectangles, the reference's are rounded and lumpy. Card: 0.007 % of ink differs. as-locked: only rib-mixed changed; check.js 7 ok. Sheet: passes/ribcage/mixed-cells-1.png.

## Change: Ribcage Mixed, back to a ribcage: hoops, tip barbs, a seeded spinal column — 2026-11-22
User, during the cells round: "make sure everything is properly integrated with our seeds system"; "it doesnt look like a ribcage yet and looks more like centipede"; "the ribs are missing the smool hooks at the tips from reference" then, with a marked crop, "i meant these hooks"; "spinal cord is missing, spinal columns needs to be implemented properly with seeds". Its fork; rib-gpu.js follows the field changes.
- Hoops again (the gentle sickles of the dense round read as legs): on a bend a main rib is 0.74 to 0.94 of a half hoop of 1.05 to 1.5 half widths, no bend added in the page; it leaves the spine, which now lies further to the inside (v0 = -0.45 x roll), arcs across the body over the lattice with its pen-wide gap (the gap is constant again: the merged roots of the body round hid the hoops) and comes down past the other edge. The rib between two pairs and the far ribs are a layer under the main ribs, joined to the lattice.
- Seeds: a rib's width along it is its dealt claw seed's own width profile (sc.w), its thickness the seed's, its length scaled by the seed's length ((len / 0.3)^0.35, 0.8 to 1.35); the sideways wander was the seed's already. Dealt on the loop: 37 of 39 claws, 64 of 64 cells, 77 of 144 dots, 2 of 8 end hooks.
- Tip barb: nine ribs in ten end in a short barb (0.13 to 0.19 of the hoop, at least 0.06 B) kicked off the tip at 2.4 to 2.65 rad, back up beside the rib on the side the stroke runs toward; the rib keeps its width to the tip. First tried as a curled tip: not what the reference has.
- Spinal column (knobOf): one vertebra to two rib pairs, a short bone along the spine line whose thickness at five places is read off a dealt spine-cell seed (rib.cells), in a channel kept clear of the lattice (0.27 half widths either side), a gap between bones; on a bend it carries the stalk-and-bulb process, in runs. The knob search now runs on every roll.
Score on the reference stretch: 0.246 / 0.214 (was 0.217 / 0.209): slightly worse by number, judged by eye this round. Card: rib-mixed 0 % of ink differs. as-locked: only rib-mixed changed. check.js: the tags check fails on app-design.js, app-text.js, app.js - another session's edits in progress, not this round's. Sheet: passes/ribcage/mixed-cage-6.png, close-up mixed-cage-6-closeup.png.
Not done: the barb is smaller than in the user's crop; vertebrae are plain ovals, small; beads, knobs' bulbs and rungs take nothing from the seed libraries; the Seed library still files these libraries under Ribcage > Claws.

## Change: Ribcage Mixed, the ribs hang down the page — 2026-11-22
User: "rib arc direction is still wrong." Measured on the reference's traced claws (rib-seeds.js `line`, overlay: passes/ribcage/ref-claw-lines.png): all 47 chords point between 44 and 144 degrees (90 = straight down), wherever on the loop. Mine fanned out from the outside of each bend, up the page at the top.
Its fork only (A and RM reach the card through the tables, so no shader change): for Mixed the rib side is the side of the stroke that faces down the page (sign of the tangent's x, smoothed) and the roll is how far the stroke runs sideways (sm((|tx| - 0.15) / 0.55)): level run = seen from the side, spine on top, ribs hanging under it; upright run = seen from the back, ribs both sides. The sweep along the body goes the way that is down the page (sdir), a little back along the stroke on a level run.
Result on the loop: ribs hang under the bottom, sweep down as chevrons on both upright arms, and come down over the body into the loop at the top, as in the reference. Reference stretch 0.226 / 0.236 (was 0.246 / 0.214). Card: 0.006 % of ink differs. as-locked: only rib-mixed changed; check.js 7 ok. Sheet: passes/ribcage/mixed-hang-1.png.
Open: whether this is the direction the user meant; p.side left / right still forces a side.

## Change: Ribcage Mixed, the bow of a rib — 2026-11-22
User, with the same spot marked on our render and on the reference: "see how its curved wrong for us". Ours ran straight out and kicked sideways at the tip; the reference's rib leaves over a shoulder, bulges and comes back under.
Its fork only, geometry only: the sweep that grew toward the tip is all but gone (0.2 of it) and a bow is added along the stroke, toward the end that is up the page: upS x (0.3 - 0.1 x flat) x R x sin(pi x 1.08 tt), nothing where the stroke is level. On the traced claws the bulge switches side at the body's low point (x about 250 to 260 in the reference), which this gives.
Reference stretch 0.205 / 0.234 (was 0.226 / 0.236). Card: 0.051 % of ink differs. as-locked: only rib-mixed changed; check.js 7 ok. Side by side of the marked spot: passes/ribcage/mixed-bow-1.png.

## Change: Ribcage Mixed, a fuller body and the spinal cord — 2026-11-22
User, on their own Mixed drawing (after Mixed was made the default): "Yes, body and spine". Its fork; rib-gpu.js follows.
- Lattice wider: on a bend out to 0.45 + 1.3 x roll on the rib side (was 1.15); on an upright run a band of 0.75 either side of the spine with most of its lumpy edge back (was a thin cord of 0.13), so the arms are a holed body again with the ribs and rung cells in it.
- Spinal cord: a thin line (0.035 half widths) down the middle of the channel, threading the vertebrae, on both sides of the calculation.
- Vertebrae: fatter and shorter (0.22 wide, 0.12 half long, in half widths), channel 0.34 either side.
Reference stretch 0.206 / 0.209 (was 0.205 / 0.234). Card: 0.033 % of ink differs. as-locked: only rib-mixed changed; check.js 7 ok. Sheet: passes/ribcage/mixed-spine-1.png, arm close-up mixed-spine-1-closeup.png.
Seen in the close-up: the cord joins bones, rib roots and lattice into one outline, so the spine reads as a wavy white channel with blocks either side rather than as separate bones on a cord. On upright arms the wider body hides most of the short chevron ribs.

## Change: Ribcage Mixed, ribs under a hump — 2026-11-22
From the user's wave drawn in the app (Mixed): under the top of a hump the ribs ran into one point, a fan, and a few ribs stood far longer than their neighbours. Its fork only, geometry only.
- A rib that hangs to the inside of a bend is kept shorter than the bend's radius (R at most 0.4 / |curvature|, at least 0.3 half widths).
- Over a hump the bow toward the uphill end is mostly let go (it leaned both sides in on each other).
- The stand-out long rib is 1.18 to 1.32 times (was 1.25 to 1.45) and never on a seed that is already long.
Reference stretch 0.224 / 0.199 (was 0.206 / 0.209). Card: 0.039 % of ink differs. as-locked: only rib-mixed changed. Test wave: passes/renders/w3-21.png.

## Change: Ribcage Mixed, close-up match against chopped reference tiles — 2026-11-22
User: "chop the reference image and do close up match fix". Four 230 px tiles cut at the same page coordinates from the reference and from the render drawn along the reference's own centre line (ribmatch 'centre'): A left-bottom (290, 650), B bottom (470, 800), C right arm (600, 540), D tail (630, 250); 3x, side by side: passes/ribcage/t1-tile-*.png before, t3-tile-*.png after.
Seen (tile B, the bottom): the reference's body is a NARROW, mostly solid lumpy band with keyhole lumps standing up from its inner edge; below it the ribs hang free as long separate outlines a rib's width apart, most with the tip barb. Mine was a wide lattice of big rectangular cells with half as many ribs across it. (Tile C, the upright arm): a narrow body with a middle column of small rounded cells and short thin ribs swept down on both sides; mine had cells three times too big and hardly a rib showing. The two rounds that widened the body went the wrong way.
Changed (its fork; rib-gpu.js follows the band and cord):
- Body: on a bend the webbing reaches only 0.45 + 0.35 x roll past the spine (was 1.3), on an upright run 0.5 either side (was 0.75); pore 1.05 x (was 1.75), so the band is mostly solid with small holes. Rungs on bends 14 % / 5 % (were 45 / 16).
- Ribs on a bend: the rib between two pairs is a full rib in the top layer (present 90 %, same hoop as its neighbours, starting just outside the band), so ribs stand a rib's width apart.
- Upright run: ribs 0.62 to 0.82 half widths long (first tried 1.1: twice the reference's), chevron lean 0.8, the in-between rib kept (68 %), hardly fatter than on a bend.
- Spine: on an upright run a small bead to every rib pair (0.15 wide) and no cord; on a bend the lump on the inner edge on nine bones in ten.
Score 0.277 / 0.245 (was 0.224 / 0.199): worse - the score counts lattice lines inside the body, which the reference has less of than the score's rows suggest at this spot; this round was judged on the tiles. Card: 0.022 % of ink differs. as-locked: only rib-mixed changed.
Still unlike on the tiles: B - the reference has about ten ribs across the tile to my eight, thinner, all leaning one way where mine fan; C - my arm is narrower and sparser, its ribs fused with the edge; A - the reference's column of big rounded vertebra cells is not there; D (the tail comb) not looked at.

## Change: Ribcage Mixed, close-up round 2: the tail comb and the big vertebrae — 2026-11-22
User: "Yes, next round". Tiles A (left-bottom) and D (tail) of the chopped reference: passes/ribcage/t4-AD.png (reference left, render right), all four after: t5-tile-*.png, overview: mixed-closeup-round2.png.
Seen: D - the reference's tail is a long double comb (a thin spine line, short capsule teeth both sides, evenly spaced); mine had a bare stretch with a few oversized hoops and then a short comb. A - a column of large rounded vertebra cells near the head; mine had none.
Changed (its fork; rib-gpu.js follows thinB):
- For Mixed the comb takes over where the body is under 0.75 of full width (was 0.55) and the hoops stop at 0.62 (was 0.55), so there is no bare stretch and the comb is long.
- Vertebrae toward the head on upright or slanted runs (first half of the stroke, roll under about 0.5): one to three rib pairs, large (0.3 half widths across).
Result: the tail is a double comb with a spine line and the two end hooks; its teeth are fatter, longer on one side and about half as many as the reference's. The big vertebrae are in but hard to pick out among the rib roots on tile A.
Score 0.286 / 0.244 (was 0.277 / 0.245). Card: 0.028 % of ink differs. as-locked: only rib-mixed changed; check.js 7 ok.

## Change: Ribcage Mixed, from the user's drawing in the app: loose dashes and solid-looking ribs — 2026-11-22
User sent a Mixed wave drawn in the app. Seen: a row of loose dashes along the spine's free edge on slanted and level runs; ribs reading as solid black bars at the size it was drawn and viewed (a rib is about 0.029 body widths across with a pen of 0.0065: little paper left inside once the view is small).
Its fork; rib-gpu.js follows the channel.
- The spine channel is cut on upright runs only (0.34 x flat; none under flat 0.15). On a bend the band is whole: the channel there left a strip 0.06 half widths wide along the inner edge, which broke into the dashes. The reference's band is a solid lumpy mass at those places.
- Rib thickness from its seed is 0.6 of the seed's width, between 0.0145 and 0.028 body widths (was half, 0.012 to 0.024): about a fifth wider, so more paper shows inside the outline.
Card: 0.045 % of ink differs. as-locked: only rib-mixed changed (its baseline entry read 764 contours before this run, not the 597 I last wrote: _test/regress/rig.js was changed by other work in between). check.js ok bar the map. Test wave: passes/renders/z1w-21.png.

## Change: Ribcage Mixed, items 1, 4, 9 and 11 of the remaining list — 2026-11-22
User, picking from the list of partly done features: "do 1 , 4 , 9 and 11". Its fork only, geometry only (roll and side reach the card through the tables).
- 1, slanted runs bare on one side: the roll now grows from a tangent 0.22 sideways to 0.84 (was 0.15 to 0.7) and the hoop turns with roll^2.5, so a slanted run is only part rolled; the far rib is splayed a little further out there (x (1 + 0.3 x 4 roll (1 - roll))), so it shows on the upper side. Steep slants draw as the herringbone.
- 4, the far layer: the far rib is present on 92 % of pairs (was 55 %), a second one between on 40 %, broken in only one in five (was three in five), 0.78 of the near rib's length, under the near ribs.
- 9, longer ribs: a slow swell along the body (one value every nine rib pairs) gives stretches of ribs up to 1.3 to 1.5 times longer, in place of single stand-outs; never past 1.7 times with the seed's own length.
- 11, the tip barb: 0.2 to 0.29 of the hoop long, at least 0.09 B (was 0.13 to 0.19, 0.06 B), kicked at 2.2 to 2.5 rad.
Tried and toned down: a far-rib splay of 0.7 and a roll range of 0.3 to 1.0 - big stray loops where the body turns, and steep slants too thin.
Left: a few stray arcs from far ribs where the body turns from level to upright. Card: 0.072 % of ink differs. as-locked: only rib-mixed changed; check.js 7 ok. Sheet: passes/ribcage/mixed-items-2.png.

## Change: Ribcage Mixed, items 12, 13 and 14 of the remaining list — 2026-11-22
User: "12, 13 and 14". Its fork only, geometry only.
- 12, neighbours parallel: the direction a rib hangs is turned from the stroke's normal toward straight down the page by 0.7 x roll (and the axis along the body is taken square to it), so round a rolled bend all ribs point much the same way; hung square to the stroke they fanned apart on the outside of the bend.
- 13, drawn by hand: the sideways wander taken from the seed is a third larger (0.11); the width wanders more point by point (0.86 to 1.14) with a notch (6 %) or a bump (7 %); a small jitter of the centre line (0.022 of the hoop) at each point.
- 14, breaks: three near ribs in ten have the tip lying loose as a dash (with its barb), one in six a break in the middle; four far ribs in ten are broken (were two).
Bottom close-up, reference beside render: passes/ribcage/mixed-items12-14-bottom.png; overview: mixed-items12-14.png. Seen: under the bottom the ribs now hang side by side with breaks and loose dashes, as the reference's do; mine are a little wider and more ragged than the reference's.
Card: 0.04 % of ink differs. as-locked: only rib-mixed changed; check.js 7 ok.

## Change: Ribcage Mixed, the spine: items 21 to 24 — 2026-11-22
User: "Spine: 21 to 24". Its fork; rib-gpu.js follows the channel, cord and inner edge.
- 21, the cord: there is a thin channel on bends too (0.15 half widths either side of the spine line) with the cord in it (0.03), white either side; the inner strip of the band is wider (to 0.5), so it holds together where the first channel's strip broke into dashes. On a bend the vertebrae are slim swellings of the cord (0.09). Ribs, near and far, start outside the channel (their first 2 points a gap; 4 where the roll is under 0.5), so rib roots no longer cross the cord.
- 22 / 24, upright runs: the cord is drawn there too and follows the zigzag (the seam), with a bead (0.16) at every corner, one a rib pair, wherever the roll is under 0.3 (was 0.15). Zigzag 0.07 either side and channel 0.26 (first tried 0.13 and 0.34: big cells, unlike the reference's small blobs).
- 23, big vertebrae near the head: unchanged in size; clearer only in that rib roots stay out of the channel.
Seen on the tiles (passes/ribcage/mixed-spine2-tiles.png, reference left): under a bend the spine now reads as a line with a row of small cells between the inner strip and the rib roots. On the upright arm there is a wavy seam with long cells beside it - NOT the reference's dense column of small rounded blobs; 22 is still open. 23 not checked on a tile.
Card: 0.027 % of ink differs. as-locked: only rib-mixed changed; check.js 7 ok. Overview: passes/ribcage/mixed-spine2.png.

## Change: Ribcage Mixed, item 22 again: the bead column on upright runs — 2026-11-22
User: "Redo 22: bead column". Its fork; rib-gpu.js follows the channel, zigzag and cord.
The round before drew a zigzag cord threading the beads there: cord and beads ran into one wavy seam with long cells beside it. Now on an upright run (flat over 0.6) there is no cord, the zigzag is slight (0.03), and each rib pair has one round bead (0.175 half widths, hardly longer than wide) standing by itself in a channel of 0.25 either side: a column of separate small blobs down the middle of the arm. The cord and the slim swellings stay on bends.
Arm close-up, reference left: passes/ribcage/mixed-beads-arm.png. Still unlike: the reference's blobs are larger, lumpier and closer together, with a second column of smaller ones beside; ribs on my arm are sparser.
Card: 0.042 % of ink differs. as-locked: only rib-mixed changed; check.js 7 ok. Overview: passes/ribcage/mixed-beads.png.

## Change: Ribcage Mixed, items 18 and 19: rib roots and the webbing between them — 2026-11-22
User: "18 and 19". Its fork; rib-gpu.js follows the gap and the band's edge.
- 18, roots merging: inside the band a rib has no pen-wide gap round it (the gap fades over the band's last 0.1 half widths), so the root grows out of the body's mass and the rib hangs free below. (Tried once before on the WIDE lattice, where it hid the hoops; the band is narrow now.)
- 19, webbing: the band's rib-side edge runs down between the roots in lumps and drips (fine noise, up to 0.24 half widths, with the roll); rungs near the roots on a bend are back to 36 %, set at 0.12 to 0.28 of the rib, fatter and lumpier, and drawn in the layer under the ribs so they join the body with no outline of their own (as a ladder of outlined rectangles they had been cut to 14 %).
Bottom close-up, reference left: passes/ribcage/mixed-roots-bottom.png. Seen: roots now run out of a lumpy mass with drips between them, as in the reference; my band shows more closed cells along the spine channel than the reference's does.
Card: 0.047 % of ink differs. as-locked: only rib-mixed changed; check.js 7 ok. Overview: passes/ribcage/mixed-roots.png.

## Change: Ribcage Mixed, a batch: items 27, 15, 20, 25, 26 — 2026-11-22
User: "do multiple". Its fork; rib-gpu.js follows the comb gate and the free edge.
- 27, the head end: no comb in the first fifth of a stroke (the thin start drew as a tangle of short bars; thinB is gated by s / L, on both sides of the calculation); ribs stand right up to the start (allowed down to 0.3 of full width in the first 0.3 of the stroke) and are not shrunk below 0.72 there.
- 15, barbs: in a rung place left empty on a bend, 13 % of the time a short spur leaves the rib at a slant toward its tip (0.07 to 0.14 B long, to a point). Forked ribs: not done as such.
- 20, lobes on the free edge: the band's free edge grows lobes (fine noise, up to 0.22 half widths, with the roll). No pinholes of their own: only where the band's small pores fall inside a lobe.
- 25, herringbone: upright ribs longer (0.82 to 1.07 half widths, were 0.62 to 0.82), the second far rib present more often (85 %).
- 26, beads at rib ends: on an upright run 65 % of ribs end in a loose bead (the last three points), and few have the barb.
Not done from the list: 30 (near pass over far pass where a stroke crosses itself: needs the strokes of a letter drawn in depth order, outside this fork), 28 (finer tail comb), 23 (big vertebrae not rechecked), 6 (rib count).
Seen (passes/ribcage/mixed-batch.png): the head is a clean tapering end with ribs; the arm has its bead column with ribs both sides. A few stray arcs from far ribs remain where the body turns.
Card: 0.014 % of ink differs. as-locked: only rib-mixed changed; check.js 7 ok.

## Change: Ribcage Mixed, items 6, 28 and 23 — 2026-11-22
User: "Do 28, 23 and 6". Its fork; rib-gpu.js follows the comb, the band and the channel.
- 6, rib count: Mixed's rib phase is 1.2 times denser (PH scaled in Mixed's own setup), so a fifth more ribs along the body, and with them rungs, beads and bones; the rib search reaches 7 periods (was 6).
- 28, the tail comb: teeth 1.15 times closer again than the ribs, 0.7 of the thickness (no thinner than 0.0155 B, so the pen keeps paper inside), on a slim spine (the band shrinks to 0.3 of its width where the comb is). First tried 1.3 times closer and half as thick: the teeth closed into solid bars.
- 23, big vertebrae near the head: the channel is wide there (0.5 half widths, on both sides of the calculation, where the stroke is in its first half and not rolled), the bones 0.36 wide and ribs start outside it (6 points), so each bone stands as a large cell.
Close-ups before / after, reference left (head on top, tail below): passes/ribcage/mixed-headtail-before.png, mixed-headtail-after.png. Seen: the comb has about 11 open teeth a side where it had 9 fat ones; the reference has about 22 thin capsules, and my teeth on one side still run together. The head shows two rounded-rectangle cells in a clear field; the reference stacks three larger rounded ones tightly.
Card: 0.013 % of ink differs. as-locked: only rib-mixed changed; check.js ok bar the map. Overview: passes/ribcage/mixed-comb.png.

## Change: Ribcage Mixed, the three biggest faults in the user's drawing, fixed to the cause — 2026-11-22
User, on their own wave drawn in the app: "make these fixes strictly and perfectly ... do a proper final fix instead of needing further steps. if there is any related fixes needed do that before finalizing". The three: ribs on level stretches short stubs buried in the body; stray loops on diagonals and turns; a cluttered spine with box-like vertebrae (and the head a tangle).
Method: their stroke copied in the rig (15 points, two humps, a valley, diagonals; width 58 where the reference stretch is 120), rendered before (passes/renders/b0s-32.png: all three faults show) and after each change. Its fork; rib-gpu.js follows the field changes.
1. Stubs under humps. Cause: the limit that keeps ribs on the inside of a bend shorter than the bend's radius (so they do not run into one point) dated from when ribs hung square to the stroke; since they hang toward page-down they are near parallel and do not meet, but the limit still cut them. Now the limit is eased by how far the hang is turned (radius / (1 - 0.7 x roll)). Also: the band's rib-side edge and drips halved (0.13 / 0.13, were 0.25 / 0.24), the free edge's lobes 0.1 (were 0.22), the far layer on rolled runs back to one rib in two (it is full only on upright runs, where it is the other side).
2. Loops. Three causes, each removed: (a) a hoop seen partly from the back comes round and heads home: every rib now stops where its distance from the spine stops growing (a little short of it unless the cage is fully rolled); (b) the far rib, half rolled, swung to the far side and back: it is on the far side only where the roll is under 0.25 and joins the near side above that, and its extra splay is gone; (c) the bow along the body bulged a short part-rolled rib into a bubble: the bow grows with the roll.
3. Spine. The band's holes are small (0.4 to 0.65 of a cell, were 0.7 to 0.95), so the band is a lumpy mass and the cord's channel reads as one clear line along bends. Vertebrae: a row of five discs is a capsule and reads as a stamped box; the beads are now five uneven discs set round a middle. The BIG vertebrae near the head are taken out (bigV = false, wide head channel 0): as outlined solids they read as boxes however uneven; the reference's are holes in a mass. Breaks and loose dashes halved (far 0.2, middle 0.07, tip 0.18).
Related, same round: the head. The band died out where the stroke starts thin, leaving the head's ribs loose; the band now holds to the very start (narrow forced to 1 over the first quarter of the stroke, both sides of the calculation).
Seen (passes/ribcage/mixed-final3-whole.png: before, after seed 32, after seed 33; close-ups mixed-final3-closeups.png; against the reference mixed-final3-ref.png): ribs hang long and free under both humps and the valley; no loop on either diagonal on three seeds; one clear spine line on bends, small rounded beads on upright runs, no boxes; the head tapers with its ribs attached.
Gone back on from earlier rounds: item 23 (big vertebrae) removed; the far layer (item 4) and broken ribs (item 14) reduced.
Card: 0.007 % of ink differs, all 17 strokes on the card. as-locked: only rib-mixed changed; run.js 35 live cases identical; check.js ok bar the map.

## Change: Ribcage Mixed, the spine as a column of vertebra seeds from the reference — 2026-11-22
User, with a crop of the reference's spine under the loop: "fix the spinal cord, i need seeds similar to reference image that looks like proper vertebrae columns. keep looping till u get it right".
What the crop shows: no cord line. The spine is a lumpy mass with a row of finger lobes with rounded heads standing along its free edge, about 0.31 body widths apart, small holes in the mass, the ribs growing out of its other edge.
Seeds: training-data/ribseeds/extract_vertebrae.py unrolls the reference along its centre line (4 px a picture px), fills the mass (everything paper flooding in from the free side does not reach) and traces each lobe from its foot up as a skeleton: the middle and half width of the mass in eight rows, in body widths ([a along, o toward the free side from the centre line, r]). Finding lobes automatically took flakes and rib ends and missed real lobes, so the four clear ones are picked by position (strip x 1112 to 1676): three fingers and one slanted lump. Output: training-data/ribseeds/vertebrae.json; overlay passes/ribcage/vert-seeds-look.png. They are VERT_SEEDS in the fork (the locked data copy cannot take a new library), dealt with dealSeed as rib.vertebrae: 4 of 4 dealt on a wave.
Engine (its fork; rib-gpu.js follows the field): knobOf lays a dealt lobe at every second rib place (0.33 body widths), sometimes mirrored, nearly upright, as tall as the cage is rolled, and a low one (0.6) between two tall ones six times in ten. The spine line lies just to the free side of the middle as in the reference (v0 = -0.1 x roll, was -0.45: rib roots, band and beads move with it); on a rolled run the band runs from 0.2 half widths on the free side to 0.45 on the rib side; no cord and no channel there (the channel stays for the beads on upright runs); the mass's holes are smaller and more (pore 0.8).
Loop: pass 1 - lobes too short and fat, no small bumps, holes too big; pass 2 - taller (x 1.15), slimmer (x 0.88), low lobes between, smaller holes; pass 3 - lean cut from 0.25 to 0.1 so they stand upright. The user's crop region, reference above render: passes/ribcage/vert-cmp-3.png; whole strokes (before, two seeds after): vert-whole.png.
Still unlike: the reference's lobes vary more in height and some have a narrower neck under the head; it draws small lobes IN FRONT of the mass with their own outline, mine join it; only four seeds exist (that stretch of the reference has no more clear lobes).
Not done: a rib.vertebrae row in SEED_LIBS, so the Seed library window does not list them (that row lives in brushes.js, whose bytes are lock-hashed).
Card: 0.021 % of ink differs, all 17 strokes on the card. as-locked: only rib-mixed changed; run.js 35 live cases identical; check.js 7 ok.

## Change: Ribcage Mixed's vertebra seeds in the Seed library — 2026-11-22
User: "Yes, add them". brushes.js (after `python autoupdate.py --snapshot`, engine a23fc123fb673fe1 kept): RIB_VERT_SEEDS, the four vertebra lobes in the Seed library's claw form (middle line foot to head, width along it, length, in body widths; same lobes and order as VERT_SEEDS in Mixed's fork), and one SEED_LIBS row: Ribcage > Mixed > Vertebrae, dealt as rib.vertebrae. The live engine's own Mixed does not draw them (its code is the old one); the row is there so the window lists them and counts what the locked fork deals.
Seen in the window (rig page, after one Mixed stroke): Ribcage 3 styles, 10 libraries; Mixed > Vertebrae 4 / 4, each "dealt this session". The thumbnails could not be looked at (the pane was hidden, so nothing painted); their outlines were worked out by hand from the same formula and are sound.
run.js 35 live cases identical; as-locked 35 identical; check.js ok bar the map.

## Change: Ribcage Mixed, better vertebrae: keyholes, uneven heights, small ones in front — 2026-11-22
User: "can you make the vertebrae columns look better ?" Against the same crop of the reference's spine. Its fork; rib-gpu.js follows the new layer.
- Keyhole: along each dealt lobe the radius is narrowed at the middle (a neck, down to 0.7), widened at the top (a head, 1.18) and at the foot (1.25); the whole lobe is slimmer (0.76 of the seed's radius, was 0.88).
- Heights differ: a tall lobe is 0.78 to 1.5 of its seed (was 0.88 to 1.14), mostly near the low end with a tall one now and then.
- In front: the low lobe between two tall ones (0.58 to 0.8, present 85 % of the time) is drawn in a new last layer, frontInk, with a pen-wide gap round it, so it stands in front of the mass with its own outline as the reference's small lobes do. In the knob table a vertebra's `far` flag marks the ones in front (clawFar in the shader).
Loop: pass 1 - keyholes and heights right, lobes too fat; pass 2 - slimmer, but the front ones sat so deep in the mass only an arc of their outline showed; pass 3 - raised so the whole small lobe shows.
The crop, reference above render: passes/ribcage/vert2-cmp-3.png; whole strokes (before, two seeds after): vert2-whole.png.
Still unlike: four seeds only; the reference's mass has creases and small enclosed shapes mine lacks.
Card: 0.021 % of ink differs, all 17 strokes on the card. as-locked: only rib-mixed changed; check.js ok bar the map.

## Change: Ribcage Mixed, the spinal column drawn the reference's way: a zigzag seam, angular blocks in pairs — 2026-11-22
User: "the spinal cord vertebrae columns are missing alot of detail and how it is drawn. the drawing has slightly more geometrical / angular way of drawing instead of curvy, the columns run in pairs".
Studied at 5x (passes/ribcage/refz-arm.png, refz-left.png): down the upright arm there is a fine jagged seam in the middle and, either side of it, a column of angular vertebra pieces, each with a hole and a rib off its outer side - pieces and holes in pairs, left and right; lower down the same thing reads as an ink mass with paired holes. Mine had a sponge of rounded cells and a single row of round beads.
Its fork; rib-gpu.js mirrors it. For Mixed the body is no longer the sponge of cells but vertebra blocks, cut with straight edges:
- seen from the back (flat over 0.5): a seam 0.055 half widths wide down the spine line, jagged (a triangle wave, two teeth a rib period, on a slower sway of 0.07); either side a block one rib period long with a gap of 0.04 to the next; in each block a slanted four-sided hole (present nine times in ten), so holes run in pairs across the seam;
- rolled onto its side: no seam; blocks two periods long, one under each tall lobe, with a pair of holes along each;
- the band's edges step (a square wave) where they waved; the round beads are gone.
The block's three random numbers are the rib table's (rnd(k, 1..3) on the CPU, krRow(k, 0) on the card), so both sides agree.
Loop: pass 1 - seam 0.03 wide closed up under the pen line and eight-sided holes came out round: one blobby column; pass 2 - seam and gaps wider, a fine zigzag, four-sided holes: the paired columns read; pass 3 - holes a little larger and more frequent.
Seen (reference arm beside an upright stroke: passes/ribcage/blocks3-upright.png; the user's stroke shape before / after: blocks3-whole.png): a jagged seam with paired angular blocks and holes, ribs off both sides. Still unlike: the reference's pieces are larger and each ends in its rib; its gaps slant as chevrons (mine are square to the stroke: the card has no page-down direction for Mixed); at small brush sizes my blocks are fine and busy.
Card: 0.018 % of ink differs, all 17 strokes on the card. as-locked: only rib-mixed changed; check.js ok bar the map.

## Change: Ribcage Mixed, vertebrae in pairs with angular outlines; the tail's two ends — 2026-11-22
User, marking the reference: "see how angular the lines are ? and also how it has pairs"; then, marking the tail: "the tail has two ends". Its fork; rib-gpu.js follows the two field changes.
Pairs: the front lobe of a vertebra stands half a rib period on from its tall partner (it stood midway to the next tall one), on a broad foot, a little lower, present nine times in ten.
Angular: the vertebrae's outlines (both layers) are shifted in and out by a faceted pattern - two crossed triangle waves over the page, 0.015 B deep, about 0.05 B across - so an edge runs in short straight pieces with corners and small steps where a chain of round discs gave only curves. Mirrored in the shader.
Tail: (a) where the body narrows to the comb a second, shorter tail leaves it toward the free side: the rest of the stroke's path turned 0.32 rad about that point at 0.8 of its length, a tapering spine with up to 26 teeth on the side facing the main tail, shorter toward the tip. Its pieces go in with the end hooks (plain tapered lines), so the card needed no change for them. (b) Mixed's tail is longer (the taper runs over up to 5 body widths, was 2.5) and (c) its comb's teeth are short (0.62 to 0.82 half widths, were 1.3 to 1.55; mirrored in the shader), so there are two slender combs and not one feather.
Loop on the tail: pass 1 - the tail too short to show two ends; pass 2 - longer, but the main comb a wide feather and the branch's teeth tiny; pass 3 - short main teeth, a narrower fork, longer branch teeth.
Seen: the marked crop region (passes/ribcage/ang1-bottom.png: pairs read, facets mild); the tail, reference / on the reference's path / on the user's stroke (tail2-3.png): two tapering combs, the main one ending in the two hooks.
Still unlike: the reference's second tail carries a row of dots beside its teeth and both its tails are nearly the same length; mine has no dots and the branch is the shorter. At small brush sizes the facets are finer than the pen and hardly show.
Card: 0.033 % of ink differs, all 17 strokes on the card. as-locked: only rib-mixed changed; check.js ok bar the map.

## Change: Ribcage Mixed as a tube: taper, rib pairs as arches, seeded vertebra holes, an open head — 2026-11-22
User, with the reference's outline traced and arcs drawn across its arm: the structure is a tube, rib pairs properly visible, the head bigger tapering to the tail; segment the reference, seed what is missing, sample every vertebra column.
Segmented (crops in passes/ribcage: seg-head-top.png, seg-head-mouth.png, refz-arm.png, refz-left.png): head = the tube's open end, an arch with claws showing inside, and concentric lumpy hoops over the head as the tube turns; body = hoops (a rib pair is one arch over the tube); spine = seam, paired blocks, lobes; tail = two combs.
Done this round (its fork; rib-gpu.js mirrors the field and table changes):
- Taper: the body is 1.22 of the set width at the head and 0.8 where the tail's own taper begins; the head starts at 0.8 of full, not 0.45.
- Arches: seen from the back the far rib leaves the spine at the same place as its near partner and both are drawn on top, level at the spine and curving down either side (the straight chevron lean is 0.15, the curve 0.85), unbroken over the spine column and keeping their outline over it. The upright arm now shows hoop after hoop across the body.
- Vertebra holes from seeds: each block's hole is one of the reference's 64 spine cells (rib.cells), dealt and turned. On the card the per-rib table has a sixth row (which cell, how turned, for the two holes of a block).
- Head: a rim arcs round behind the stroke's start, edge to edge, with six claws hanging into the opening, each the shape of a dealt claw seed; drawn with the end hooks.
NOT done: the concentric hoops over the head (the tube turning toward the eye needs foreshortening along the stroke, which this engine does not have); vertebra lobes from the head's crest (they are lumps with holes there, no clean lobes to trace); near pass over far pass where the tube crosses itself.
Seen (passes/ribcage/tube-1.png: reference, on the reference's path, an upright stroke, the user's stroke shape; tube-1-arch.png): the taper and the arches read; the head's rim is small and reads as a cap more than as a mouth.
Card: 0.039 % of ink differs, all 17 strokes on the card; rib-claws and the default unchanged (0.048 %), so the table change did not touch the old path. as-locked: only rib-mixed changed; run.js 35 live cases identical; check.js ok bar the map.

## Change: Ribcage Mixed, the head: the cap taken off, no taper at the start — 2026-11-22
User, on the tube round: "why is there a thing on its head ?" and "yoou made the head taper too which is wrong".
- The rim with claws added for the tube's open end is removed: it read as a cap stuck on the head.
- The head is at full size right to the start of the stroke: no start ramp on the width (it was 0.8 rising to 1; before that 0.45), the pen's light start is ignored over the first third (the width takes max(pressure, 1 - sm(s / 0.35 L))), ribs at the head are full length (they ramped up from 0.72), and where the head is seen from the back its ribs are up to 1.6 times longer over the first quarter of the stroke. The taper from 1.22 at the head to 0.8 before the tail stays.
Seen (passes/ribcage/tube-2.png): a wide blunt head with full hoops, narrowing toward the tail. Card: 0.014 % of ink differs. as-locked: only rib-mixed changed; check.js 7 ok.

## Change: Ribcage Mixed, how the vertebrae are drawn; clean lines; the arm's middle column — 2026-11-22
User, with three marked pictures: "u still havnt implemented the pairing. check the difference in pattern in the tail and i want the ribs to make almost a full circle with its pair"; then "check how our output vertebrae differs from reference ....the way its drawn"; then "our output is too rugged".
How ours differed from the reference (the crop under the loop, passes/ribcage/pairs-2-bottom.png):
1. shape - the reference's vertebra is a slim finger, its sides near parallel, a small round head hardly wider than the neck; ours was a pawn: a ball on a wide cone;
2. pairs - each tall one has a shorter one DIRECTLY in front of it (A1 / A2); ours stood the short one off to the side, mostly hidden behind the tall one's cone;
3. heights - the reference's differ a good deal; ours were near alike;
4. the mass - a low lumpy band with few small holes; ours a deep slab with large holes;
5. line - the reference's is clean, with straight runs and corners; ours had a faceted wobble on it (my reading of "angular"): rugged.
Changed (its fork; rib-gpu.js follows the field changes):
- vertebra: radius 0.66 of the seed's (was 0.76), the seed's wide foot capped at 1.15 of its middle (no cone), no foot flare on the tall ones; heights 0.72 to 1.52 of the seed; the front lobe 0.6 to 0.76, at its partner's own place (0.28 of a rib period along), on its broad foot;
- clean lines: the faceted wobble is off, the stepped edges 0.02 (were 0.06 / 0.05), drips and lobes 0.03 / 0.02, the ribs' point jitter 0.006 (was 0.022), width notches and bumps 1.5 % each (were 6 / 7 %) in a range of 0.95 to 1.05, the seed's sideways wander 0.07 (was 0.11);
- the arm (seen from the back): one middle column - a clear channel 0.3 either side of the spine line with one cell to two rib periods, each a dealt spine-cell seed - between two unbroken side strips (cut into blocks they drew as a row of boxes); ribs start outside the channel; one rib pair to a period (the in-between rib mostly gone there).
Tried and taken out: the head's rib pair as an almost full circle. Turned on over the head's first sixth it stripped the head of its ribs and left stray arcs; turned on for the first pair alone it drew one long half arc. NOT done.
Seen (passes/ribcage/clean-1-bottom.png, clean-1-whole.png): slim round-headed fingers of different heights with a small one in front of several, clean lines. Still unlike: the mass under them is flatter and more slab-like than the reference's lumpy one; the front lobes read as rings more than as small fingers.
Card: 0 % of ink differs on the test letter, all 17 strokes on the card. as-locked: only rib-mixed changed; check.js ok bar the map.

## Ribcage Mixed: sickle ribs, cells for the box ladder, tail of pills, herringbone arm — 2026-11-22
Source: user's screenshot beside the reference, then "tail looked fucked instead of having a certain type of pattern" and a marked upright arm ("please compare this part with reference"). Fork only (`engines/fork-ribcage-mixed-1.js`), `rib-gpu.js` mirrors the field changes.
- Ribs on rolled runs: slimmer, tapering to a point, lengths differ, fewer between-ribs; on level runs all lean one way along the body (a sign that followed the slope made them meet in a fan).
- Vertebra lobes: even-sided thumbs (stem never thinner than 0.85 of its middle), no ball on a neck.
- Part-rolled body: the straight cuts between blocks are gone (a ladder of boxes); two large dealt cells a block instead.
- Tail: comb teeth are pills (0.8 frequency, full width to a round end), long on the hanging side only; the second tail has detached pills on its first 72 %, then a clean line.
- Upright runs: ribs 1.45 body half-widths long and whole (tip dashes and far-rib gaps mostly off): a herringbone.
- Sheet: `passes/ribcage/sickle-1-whole.png` (reference, before, after). Card vs CPU 0.015 % of ink on rib-mixed.

## Ribcage Mixed: a rib pair is one round arch on upright runs — 2026-11-22
Source: the user's marking of the reference's arm (three red arcs, each over a rib pair): "i want the ribs to make almost a full circle with its pair". This had been read as a ring at the head; it is the pair on the arm. Fork only, no field change (the ribs are table rows, so `rib-gpu.js` is untouched).
- Seen from the back a rib is now a round arc: it leaves the spine square to it and comes round to 0.6-0.68 of a half turn, so its tip heads back in; the far partner is the same length at the same station, no chevron kink, no gap at the root. The two draw as one arch over the column.
- Sheet: `passes/ribcage/arch-1-whole.png` (before, after, an upright stroke). Card vs CPU 0.004 % of ink on rib-mixed.

## Ribcage Mixed: the arches on upright runs, second pass — 2026-11-22
Source: user, "Arches need work"; compared at 3x with the reference's arm (`passes/ribcage/arch-2-close.png`: reference, upright test stroke, the arm of the user's stroke). Fork only, table rows only.
- Differences found: ours were hairline ribs of differing sizes that crossed, tied by rungs into ladder cells, with extra ribs between pairs.
- Now on upright runs: every arch the same size (1.25 half-widths), one pair a period, no rungs, no between-ribs, rib width 1.56x, tips tapered, the arc stops short of upright (0.46 of a half turn; 0.38 on the far side).
- Left open: on a wide upright stroke the far side's tips still read as one continuous edge.

## Ribcage Mixed: the joined edge on one side of an upright run — 2026-11-22
Source: user, "Fix fused side". Fork only, table rows only.
- Cause (measured with a probe of the rib points, since removed): drawn to 0.46 of a half turn, a rib ran about 1.4 units down the body where ribs stand 0.4 apart, so its tail lay beside three neighbours'. On the side the stroke leans away from, the tails ran almost straight down and lay on each other as one edge. Switching each side off in turn showed it was the ribs themselves, not a layer under them.
- Fix: a bigger hoop with less of it drawn (1.45 half-widths, 0.36 of a half turn), the same both sides, so every tip still heads outward. No barb on upright runs (it reached the next rib).
- Sheet: `passes/ribcage/arch-3-close.png` (reference, upright test stroke, the arm of the user's stroke).
