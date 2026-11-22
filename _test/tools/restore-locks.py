# Puts engines/locks.json and engines/forks-applied.json back from the desktop program's own saved font, after a bare rig page or another profile overwrote the mirror. Read-only for the program's storage. Run: python _test/tools/restore-locks.py
import os, re, glob, json
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
d = os.path.join(os.environ['APPDATA'], 'Typegen', 'Local Storage', 'leveldb')
best = None
for f in sorted(glob.glob(d + '/*.log'), key=os.path.getmtime):
    b = open(f, 'rb').read()
    for m in re.finditer(rb'"locks":\{', b):
        i = m.start() + 8; dep = 0
        for j in range(i, len(b)):
            c = b[j:j + 1]
            if c == b'{': dep += 1
            elif c == b'}':
                dep -= 1
                if dep == 0: break
        try: t = json.loads(b[i:j + 1].decode('latin-1'))
        except Exception: continue
        a = re.search(rb'"forksApplied":(\{[^}]*\})', b[m.start() - 4000:m.start() + 20000] if m.start() > 4000 else b)
        best = (t, json.loads(a.group(1).decode('latin-1')) if a else None)
if not best: raise SystemExit('no saved lock table found')
t, ap = best
if ap is None: ap = {k: v['engine'] for k, v in t.items() if v['engine'].startswith('fork-')}
open(os.path.join(ROOT, 'engines', 'locks.json'), 'w', newline='\n').write(json.dumps(t, indent=1, sort_keys=True) + '\n')
open(os.path.join(ROOT, 'engines', 'forks-applied.json'), 'w', newline='\n').write(json.dumps(ap, indent=1, sort_keys=True) + '\n')
by = {}
for k, v in t.items(): by.setdefault(v['engine'], []).append(k)
print(len(t), 'keys;', ', '.join('%s x%d' % (e, len(ks)) for e, ks in by.items()), '; forks applied:', ap)
