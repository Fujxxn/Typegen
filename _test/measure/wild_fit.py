# Fit TGWild's structural numbers to the reference by score (wild_measure.py), the Ribwork way: render candidates in
# headless Edge (_test/rigs/wildstyle.html, ink palette), score each against the reference's measurement sheet, and walk
# one parameter at a time (coordinate descent). Several words and seeds per candidate, so the fit is to the style, not
# to one picture.  python _test/measure/wild_fit.py [--passes 2] [--start '{"skeleton": {...}}']   → passes/wildstyle/measure/fit.json (+ best renders)
import json, os, subprocess, sys, urllib.parse
sys.path.insert(0, os.path.dirname(__file__))
import wild_measure as M

EDGE = r'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe'
RIG = 'file:///' + os.path.abspath(os.path.join(M.ROOT, '_test', 'rigs', 'wildstyle.html')).replace('\\', '/')
PROFILE = os.path.join(os.environ.get('TEMP', '.'), 'typegen-wildfit-edge')      # (its own profile: never waits on a running Edge)
WORDS, SEEDS = ['NOSAK', 'KRAZE', 'WILD'], [3, 11, 27]      # (9 renders a candidate: fewer let seed noise win)
SPACE = [      # (stage, option, candidates)
    ('skeleton', 'stretch', [1.1, 1.5, 2.0, 2.6]),
    ('skeleton', 'lean', [0.2, 0.42, 0.8]),
    ('skeleton', 'overlap', [0.3, 0.42, 0.55]),
    ('blades', 'width', [0.27, 0.34, 0.42]),
    ('slabs', 'count', [5, 9, 13]),
    ('extrude', 'depth', [0.08, 0.13, 0.18]),
    ('blades', 'pull', [0, 0.4, 0.7]),
    ('flares', 'reach', [[0.5, 1.0], [0.9, 1.6]]),
]


def render(opts, word, seed, name):
    out = os.path.abspath(os.path.join(M.OUT, name + '.png'))
    url = RIG + '?' + urllib.parse.urlencode({'w': word, 'seed': seed, 'pal': 'ink', 'px': 900, 'opts': json.dumps(opts)})
    for _ in range(3):      # (a headless Edge now and then never exits: kill it and try again)
        try:
            subprocess.run([EDGE, '--headless=new', '--disable-gpu', '--allow-file-access-from-files', '--hide-scrollbars', '--no-first-run', '--user-data-dir=' + PROFILE, '--window-size=960,900', '--screenshot=' + out, url],
                           stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, timeout=30)
            break
        except subprocess.TimeoutExpired:
            continue
    return out


def evaluate(opts, ref, tag='cand'):
    totals, parts = [], {}
    for w in WORDS:
        for sd in SEEDS:
            s = M.sheet(M.load_ink_panel(render(opts, w, sd, f'{tag}-{w}-{sd}')))
            sc = M.score(s, ref)
            totals.append(sc['total'])
            for k, v in sc.items():
                parts.setdefault(k, []).append(v)
    return sum(totals) / len(totals), {k: round(sum(v) / len(v), 3) for k, v in parts.items()}


def main():
    passes = int(sys.argv[sys.argv.index('--passes') + 1]) if '--passes' in sys.argv else 2
    os.makedirs(M.OUT, exist_ok=True)
    ref = M.sheet(M.load_ink_panel(M.REF))
    cur = json.loads(sys.argv[sys.argv.index('--start') + 1]) if '--start' in sys.argv else {}      # (resume from a known best)
    best, bparts = evaluate(cur, ref, 'base')
    log = [{'opts': {}, 'score': round(best, 4), 'parts': bparts}]
    print('base', round(best, 4), flush=True)
    for _ in range(passes):
        for st, k, vals in SPACE:
            for v in vals:
                if cur.get(st, {}).get(k) == v:
                    continue
                cand = json.loads(json.dumps(cur)); cand.setdefault(st, {})[k] = v
                sc, parts = evaluate(cand, ref)
                log.append({'opts': cand, 'score': round(sc, 4), 'parts': parts})
                print(st, k, v, round(sc, 4), flush=True)
                if sc < best - 1e-4:
                    best, bparts, cur = sc, parts, cand
            print('  now', json.dumps(cur), round(best, 4), flush=True)
    evaluate(cur, ref, 'best')
    with open(os.path.join(M.OUT, 'fit.json'), 'w') as f:
        json.dump({'best': cur, 'score': round(best, 4), 'parts': bparts, 'log': log}, f, indent=1)
    print('BEST', json.dumps(cur), round(best, 4), bparts)


if __name__ == '__main__':
    main()
