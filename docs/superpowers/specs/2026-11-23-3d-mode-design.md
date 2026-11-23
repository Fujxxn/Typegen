# 3D mode — design

Date: 2026-11-23. Status: draft for approval.

## Intent

Typegen gets a fourth mode, **3D**, next to Design, Font and Lettering in the mode switch (`#modeSeg`). It is a
full-window 3D workspace with a scene of its own, for building models with every tool the 3D frame has today.
It is **not** a 3D frame: frames stay a Design-mode thing, unchanged. The two meet in both directions:

- **3D → Design:** *Place in design* puts the 3D mode's scene into the design as a new 3D frame (a copy).
- **Design → 3D:** *Open in 3D mode* on a frame brings its objects into the 3D mode (a copy).

The user did not say why they want this beyond "3D mode doesn't need a 3D frame; 3D frame only when design". The
reading taken here: building a model shouldn't need a frame on a canvas first, and shouldn't be squeezed into a box.

## Goals

- A 3D mode with its own scene, saved in the project file and in autosave / undo, as the other modes keep their work.
- Inside it, everything a frame has while worked inside: Blender interface (header menus, tool shelf, axis ball),
  camera and navigation, Shift A add (shapes, From layer, Image as Plane, Import model), selection and box select,
  G / R / S with axes, typed numbers and the gizmo, pivot, 3D cursor, Object / Edit Mode, modifiers, object
  operations (join, apply, origin, convert), Properties sections (Object, Light, View and world, Objects, Modifiers),
  undo / redo, export .glb.
- *Place in design* and *Open in 3D mode*, both as copies.
- Frames in Design mode keep working exactly as today (all frame UI scenes stay green).

## Non-goals

- No live link between the 3D mode's scene and frames (a placed frame doesn't follow later changes; see Approaches
  for why). Re-placing is the way to update.
- No several scenes in the 3D mode (one scene per project, as Lettering has one word). Can come later.
- No Photo match in the 3D mode: it needs a picture under a frame on the canvas. It stays frame-only.
- No new 3D tools in this work; only moving the existing ones into a second home.

## Anti-goals (failure even if it works)

- A second copy of the 3D tools for the mode. Every tool must be the same code for frames and the mode, so a fix
  lands once.
- Frame habits showing through in the mode: Esc or a click outside "leaving", the frame outline and label, the
  full-screen icon, the design's toolbar / Layers panel / rulers / artboards, design keys reaching the design.
- Changing how frames behave in Design mode.

## How it works today (what this touches)

- A frame is a design layer `kind: 'frame3d'` with `l.scene` (`f3dClean` in `app-frame3d.js`). Working inside it is
  the state `F3D = { id, el, cam, sel, active, modal, fit, … }`, set up by `f3dEnter(l)` and torn down by
  `f3dLeave()`. The scene is reached everywhere through `f3dLayer()` → `layerById(F3D.id)` (~90 places across the
  13 `app-frame3d*.js` files).
- Frames already have a full-screen view (`F3D.fit`, `f3dFitToggle`, `f3dFullBox`, `f3dFullDraw`): the viewport fills
  the free canvas, Typegen's toolbar steps aside, and `app-frame3d-ui.js` shows Blender's header, shelf and axis ball.
  It works by zooming the design view so the frame sits under the viewport, and marks the frame's shot.
- `f3dLoop` leaves the frame when `!designing()`; Enter-to-enter, `newFrame3d`, Photo match, live link and the
  Properties sections also check `designing()`.
- Modes: `font.mode` ('design' | 'font' | 'lettering'), switched by `setMode` (`app-lettering.js`), saved by
  `serialize` / `deserialize` (`app.js`); `syncMode` sets the chrome per mode; `draw()` / `fit` branch on the mode
  (`app-canvas.js`). Command palette lists modes in `app-commands.js`.

## Approaches

1. **The mode is a frame that fills the window, always entered (chosen).** The 3D mode owns one scene,
   `font.scene3d`, and shows it through the existing frame machinery: the same `F3D` state and plugins, entered with
   the full-screen view on and nothing to leave to. Every existing tool works on day one; the work is making the
   frame code ask "where is the scene?" instead of assuming a design layer, and switching off frame-only behaviour.
   Risk: frame habits leak through and need small fixes one by one.
2. **Pull the 3D tools into a shared core** with two views (frame box, full window). Cleanest long-term, but a large
   rework of 13 files that only just settled, with more risk to frames. Kept as the direction to move in if
   approach 1's special cases pile up.
3. **A separate 3D app inside Typegen.** Rejected: two copies of every tool (anti-goal).

How the two connect: the user asked for both directions; **copies** both ways is Claude's call, open to the user's
correction. A live link was
considered (frames show the mode's scene and update) but makes ownership of edits made inside a frame unclear and
complicates saving; nothing in the request needs it.

## The design

### Data

- `font.scene3d`: a scene in the frame's format (objects, camera, light, background, pivot, cursor …), cleaned by
  `f3dClean`, saved by `serialize` as `o.scene3d` and read back in `deserialize` (missing → an empty scene with the
  default cube? — builder's call; Blender starts with a cube, an empty scene is fine too). Plugins' `clean` hooks
  apply to it as to any frame scene.
- `font.mode` gains `'3d'`. Old projects without it are unaffected.

### The scene host

`F3D` gets a host: either a design layer (frames, as now) or the 3D mode. Concretely, `f3dLayer()` keeps its name and
returns an object shaped like a frame layer for the mode (`{ id: '3d', kind: 'frame3d', name: '3D', scene:
font.scene3d, visible: true, … }`), or the plugins move to an `f3dScene()` getter — builder's call, whichever touches
less and reads plainer. What matters: one code path for both.

Frame-only behaviour is switched off when the host is the mode (a flag such as `F3D.mode3d`):

- no leaving: Esc / click outside / `onLeave` do nothing; `f3dLoop` stays while `font.mode === '3d'`.
- always full window, no shot: the viewport is the whole free canvas (`f3dFullBox`, with no rulers), no passepartout,
  no design-view zoom tricks (`f3dFitApply` / `f3dZoomSync` / `f3dShot` don't apply), no full-screen icon, no frame
  outline or label (or a label "3D" in the header — builder's call).
- the camera / view state lives in `font.scene3d.camera` as a frame's does.
- Photo match's hooks do nothing (its menu rows hidden).
- Live link and From layer / Image as Plane read the design's layers, which still exist while in the 3D mode; they work
  as in a frame.

### The mode

- `#modeSeg` gets a fourth button, **3D** (icon: a cube), title "3D: build models in a full-window 3D view". The
  command palette lists it.
- `setMode('3d')`: leave any frame being worked inside, hide the design's chrome that doesn't apply (Layers panel,
  rulers, artboards, design toolbar; Properties shows the 3D sections from `app-frame3d-props.js`), then enter the
  mode's scene. `setMode(other)` from '3d' tears it down (`f3dLeave`) and saves.
- `draw()` in the 3D mode draws nothing of the design under the viewport (the viewport covers the canvas).
- Undo / redo: the 3D tools' undo already goes through `checkpoint` / project history; the mode's scene is part of
  `serialize`, so it rides along.
- Without WebGL 2 the 3D button shows the same message frames give and the mode isn't entered.

### The camera (Claude's call)

The mode keeps Blender's camera as a frame has it: `scene.camera` (the shot), `scene.view` (the free view), `inCam`,
`camLock`, Numpad 0, View through camera. What it drops is only the frame's *box*: no design-view zoom, no shot rectangle
fitted to a frame. The mode's scene starts in the free view (`inCam` off, `camLock` off), as Blender does. Looking
through the camera in the mode, the passepartout marks the camera's frame at the camera's aspect (the render size,
default the viewport's aspect at the moment the camera was set; builder's call where that size lives, e.g.
`scene.shot = { w, h }`).

### App-wide controls in the mode (Claude's call)

Every `designing()` / `lettering()` branch gets a decision; the mode must never fall into font mode's branches.

- **Export** (button, Ctrl E, File › Export): a menu with **PNG** (the view through the camera at the shot size, or the
  current view if there is no camera view yet) and **.glb** (the existing Export .glb). SVG / JPEG / font export
  hidden.
- **Ctrl Space** ("Design keys") and its header / key-chip entries: removed in the mode (nothing to hand keys to).
- **Menus:** File keeps New / Open / Save / Save as / Import model / Export / snapshots; Edit keeps Undo / Redo /
  History / Preferences; design-only rows (Scale design, New 3D frame, New wildstyle piece, guides, layout grid,
  artboards, rulers) are hidden. View keeps Full screen. The 3D header menus (View, Select, Add, Object / Mesh) are the
  main menus there.
- **Keys:** only the 3D view's keys, plus the app-wide ones above (Ctrl S / O / Z / Y, Ctrl P palette, F11, mode keys).

### 3D → Design: Place in design

- In the 3D mode: Object menu (header) and right-click on empty space › **Place in design**.
- Switches to Design mode and adds a new frame layer whose scene is a deep copy of `font.scene3d` (new object ids),
  centred in the current design view at a default size with the viewport's aspect (builder's call on size), selected,
  one undo step. The frame's box takes the shot's aspect. Camera, view, light and background go across; the frame
  looks through the camera (`inCam` on, as a new frame does). If the mode never set a camera, the current free view
  becomes the camera first, so the frame shows what was on screen.
- Objects made From layer keep their link (`o.src.layer`) in the copy; Image as Plane objects keep their picture id
  (one media store for the project).

### Design → 3D: Open in 3D mode

- In Design mode: right-click a frame (and its Layers row menu) › **Open in 3D mode**; also inside a frame's
  right-click menu.
- If the mode's scene is empty, the frame's objects become it; otherwise ask: **Replace** the scene or **Add to it**
  (objects added keep their places; ids made fresh; on Replace the frame's camera, light and background come too).
  Then switch to the 3D mode. The frame is left as it was. One undo step.
- Objects with Photo match data or a frame-specific floor: `scene.match` / `scene.ground` stay with the frame and are
  not copied.

## Checks

- New UI scene `mode3d` (`_test/regress/ui.js` + `rig.js`): switch to 3D, add a cube, move it, Edit Mode extrude,
  modifier, save / reload keeps the scene, Esc doesn't leave, Place in design makes a frame with the same objects,
  Open in 3D mode (replace and add) from a frame.
- Existing frame scenes unchanged: `frame3d`, `frame3d-tools`, `frame3d-mesh`, `frame3d-match`, plus `menubar`,
  `a11y`. `node _test/check.js` green.

## Left to the builder

- `f3dLayer()` stand-in vs. a new `f3dScene()` getter.
- Empty first scene or a default cube.
- The placed frame's size, and whether a label shows in the mode.
- Exactly which design chrome hides in the mode (guided by the anti-goals: nothing of the design shows or reacts).
- File split: mode glue in a new `app-mode3d.js` (between the frame files and `app-boot.js`) is the expected home.
