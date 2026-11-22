# Type features: paragraph text, Dynamic Text, installed fonts

Approved in conversation on 2026-11-22.

## Intent

Text layers on the design canvas should work like a real type tool: proper point and paragraph text, text that sizes
itself to a box or a curve (Photoshop's Dynamic Text), and every font installed on the computer, listed as soon as it
is installed.

## Goals

1. **Point and paragraph text.** A click makes point text, a drag makes a paragraph box of a fixed width and height.
   Paragraph settings, per layer: align left / centre / right, justify with the last line left / centre / right / full,
   left, right and first-line indent, space before and after a paragraph, hyphenation, hanging punctuation, vertical
   alignment in the box, a marker when text does not fit. Convert one kind to the other.
2. **Dynamic Text.** Off, Block, Circle, Arch, Bow. Block is the old "fit to box". The curves place whole letters along
   the path (no distortion) and size the text to fill its length. Word gap, line gap, and above / centre / below the
   path. The box is the path's bounds; dragging its corners reshapes the text.
3. **Installed fonts.** A searchable font menu with every installed family and its real styles, each name in its own
   face. A font installed while Typegen is open appears within a second or two.

## Non-goals

- Mixed fonts, sizes or paragraph settings inside one text layer.
- Text on a path the user drew.
- A hyphenation dictionary: breaks come from a vowel / consonant rule.

## Approaches (fonts)

- `queryLocalFonts()` only: no new server code, but Chromium lists the fonts once per run, so a new font would need a
  restart. Kept as the fallback when the watcher is not running.
- A font list in the desktop shell (`desktop/main.js`): needs a rebuild and reinstall, and does nothing for the browser
  route.
- **Chosen: the watcher (`autoupdate.py`)**, which both routes already start. It reads the font folders, serves the
  list and each font's bytes on its local endpoint, and looks again every second. The page loads a face from bytes
  (`FontFace`), so a font the browser has never heard of still draws.

## How it is stored

A text layer gains optional fields, all absent by default: `style` (an installed font's style name; `family` is then
`sys:<Family>`), `indentL`, `indentR`, `indentFirst`, `spaceBefore`, `spaceAfter`, `hyphenate`, `hang`, `valign`,
`shape` (`circle` / `arch` / `bow`; `fit` stays the flag for Block), `wordGap`, `lineGap`, `pathPos`, and `pv: 1`
(the box has a height of its own; an older box gets its text's height the first time it is laid out, so nothing that
showed before is hidden). `align` gains `justify`, `justify-center`, `justify-right`, `justify-all`.

## Left to the builder

Icons, the exact arc geometry, and where controls sit in Properties > Type.
