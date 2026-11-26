# The reference and redraws one above the other: python _test/measure/liquid_sheet.py <tag> [<tag> ...] -> passes/liquid/sheet.png
import os, sys
import numpy as np, cv2
sys.path.insert(0, os.path.dirname(__file__))
import liquid_measure as M
rows = [(1 - M.ref_mask()) * 255]
for t in sys.argv[1:]: rows.append((1 - M.render_mask(os.path.join(M.OUT, t + '.png'))) * 255)
sep = np.full((6, rows[0].shape[1]), 128, np.uint8)
img = np.vstack([r for x in rows for r in (x.astype(np.uint8), sep)])
cv2.imwrite(os.path.join(M.OUT, 'sheet.png'), img)
print(os.path.join(M.OUT, 'sheet.png'))
