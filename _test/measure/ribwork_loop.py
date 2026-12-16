"""Ribwork's model (working copy ribwork-loop.js) against the loop reference: renders _test/rigs/ribwork-loop.html in
headless Edge (the coil beside the reference, and one stroke on the reference's centre line), scores the stroke with
rib_profile.py and prints the score. Pictures in passes/ribwork/.

    python _test/measure/ribwork_loop.py --tag t1 ['{"rake": 1.6}'] [--w 190] [--orig]
"""
import sys, os, subprocess, json, re
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
OUT = os.path.join(ROOT, 'passes', 'ribwork')
EDGE = r'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe'
args = sys.argv[1:]
def opt(n, d):
    if '--' + n in args:
        i = args.index('--' + n); v = args[i + 1]; del args[i:i + 2]; return v
    return d
tag, w = opt('tag', 'loop'), opt('w', '190')
orig = '--orig' in args
if orig: args.remove('--orig')
loop = args[0] if args else ''
os.makedirs(OUT, exist_ok=True)
rig = 'file:///' + os.path.join(ROOT, '_test', 'rigs', 'ribwork-loop.html').replace('\\', '/')

def shot(view, png):
    q = '?view=' + view + '&w=' + w + ('&model=orig' if orig else '') + ('&loop=' + loop.replace(' ', '') if loop else '')
    subprocess.run([EDGE, '--headless=new', '--edge-skip-compat-layer-relaunch', '--disable-gpu', '--virtual-time-budget=20000', '--allow-file-access-from-files',
                    '--screenshot=' + png, '--window-size=1472,981', rig + q], capture_output=True, timeout=120)

demo = os.path.join(OUT, tag + '-demo.png'); shot('demo', demo)
prof = os.path.join(OUT, tag + '-profile.png'); shot('profile', prof)
Image.open(prof).crop((0, 0, 736, 981)).save(prof)
r = subprocess.run([sys.executable, os.path.join(ROOT, '_test', 'measure', 'rib_profile.py'), prof, '--tag', tag, '--out', OUT], capture_output=True, text=True)
print(r.stdout[-2600:])
