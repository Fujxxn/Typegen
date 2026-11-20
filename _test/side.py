# side.py <render> <reference> <out> [crop x0 y0 x1 y1]: reference left, render right
import sys
from PIL import Image
a = Image.open(sys.argv[2]).convert('L'); b = Image.open(sys.argv[1]).convert('L')
if len(sys.argv) > 4:
    box = tuple(int(v) for v in sys.argv[4:8]); a = a.crop(box); b = b.crop(box)
    k = 700 / a.height; a = a.resize((int(a.width * k), 700)); b = b.resize((int(b.width * k), 700))
c = Image.new('L', (a.width * 2 + 10, a.height), 200); c.paste(a, (0, 0)); c.paste(b, (a.width + 10, 0)); c.save(sys.argv[3])
