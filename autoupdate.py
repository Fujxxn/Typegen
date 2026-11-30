"""Typegen auto update: watches the app's files and writes version.js whenever one of them changes.

Started (hidden) by Typegen.bat. The open app reloads version.js every couple of seconds; when the number in it
changes it saves your work and reloads itself, so changes to the app show up without closing the window.

When this file itself changes (a new endpoint, a fix) the running copy starts the new one and stops: one copy runs at a
time, so starting Typegen again would never replace it (respawn: only once the new file compiles).
Only one copy runs at a time (a named mutex on Windows, a lock file elsewhere). It stops by itself after 12 hours, or when this
folder's index.html is gone.

Brush locks (locks.js) also use this watcher as a disk mirror, so a locked brush's engine survives a cleared browser:
  * Whenever brushes.js / helpers.js change (and at start) the watcher writes engines/<id>.js, the frozen engine. <id> is
    Locks.hash(TGBrush source + TGHelpers source), reproduced here exactly (UTF-16 code units; the source text is sliced
    from each file like Function.prototype.toString does: from `function` to the closing `}`).
  * A small HTTP endpoint on 127.0.0.1:47321 (daemon thread) lets the app mirror its lock table and its engines/data:
        GET  /ping    -> "ok"                       GET /have -> {"engines": [ids], "data": [ids]} already on disk
        GET  /fonts, /fontfile                      -> the installed fonts and their bytes (see "installed fonts" below)
        GET  /icc, /iccfile?id=<n>                  -> the installed colour profiles (Adobe's, the system's) and their bytes
        GET  /clipboard                             -> {"svg": text | null}: the vector copy on the system clipboard
        POST /locks   {locks, forksApplied}       -> engines/locks.json (the cleaned lock table, as the app draws it: no
                                                       forks applied) and engines/forks-applied.json (forksApplied, if sent)
        POST /engine  {id, src, helpersSrc, dataId, json} -> engines/<id>.js and/or engines/<dataId>.data.js, only if missing
    CORS: Access-Control-Allow-Origin: * and Access-Control-Allow-Private-Network: true (OPTIONS preflight answered).
    Every route but OPTIONS and /ping needs the per-run token (X-Typegen-Token, from engines/token.js) - a web page cannot read
    it, even one sending Origin null; POST /engine takes only 16-hex ids (the lock table may name a fork). Origins other than null / file:// / localhost and
    foreign Host headers are refused too.
  * `python autoupdate.py --snapshot` writes the current engine file and prints its id; `--print-id` prints it only.

Disk files (all under engines/):
  <id>.js        window.TGEngines = window.TGEngines || {};
                 window.TGEngines['<id>'] = { src: "<TGBrush source>", helpersSrc: "<TGHelpers source>" };
                 Both are JSON string literals (ASCII only), so the exact text, and so its hash, survives a <script> load.
                 (The app also accepts src as a function expression, which String() turns back into its exact text.)
  token.js       window.TG_TOKEN = '<hex>';  a new random token each run; the app sends it as X-Typegen-Token (not stamped).
  <dataId>.data.js   window.TGEngineData['<dataId>'] = <the data snapshot JSON, ASCII only>;     (written only by POST /engine)
  locks.json     the lock table.
  forks-applied.json  { '<lockKey>': 'fork-<name>' }: the fork each key has already had in the app (it moves a key onto a
                 fork once; a key locked or unlocked on purpose counts as having had it). --fork reads it to tell whether a
                 key locked to a fork's `from` will still move onto that fork, and the regression rig's --as-locked reads it.
  forks.js       window.TG_FORKS = { '<lockKey>': { from: '<id>', to: 'fork-<name>' } };  written by --fork (below).
  fork-<name>.js a fork: a locked brush / style's engine as REAL code, for Claude (or you) to edit by hand:
                 window.TGEngines['fork-<name>'] = { id: 'fork-<name>', engine: function (h) {...}, helpers: function () {...} };
                 The app puts the key's lock on the fork where it is locked to `from`, once per fork (see forks-applied.json);
                 the fork loads by name (no hash).
Forks (Claude's default way to change one brush or style without unlocking it):
  python autoupdate.py --fork <lockKey>   makes engines/fork-<key>-<n>.js from the key's locked engine (engines/locks.json says
                 which: the app mirrors its lock table there; open Typegen once with this watcher if it is missing), adds the
                 entry to engines/forks.js and prints the file's path. Run again for the same key: prints the existing path,
                 changes nothing. Edit that file; fork-*.js and forks.js are watched (stamp), so the open app saves and reloads.
  python autoupdate.py --diff <lockKey>   unified diff of that key's engine (its fork if any, else the locked snapshot) against
                 the engine in brushes.js / helpers.js now: what unlocking would change.
The watcher's own <id>.js / <dataId>.data.js / token.js writes are left out of stamp(), so they never cause a reload.
"""
import os, sys, time, re, json, struct, threading, tempfile, secrets, hmac
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, 'version.js')
WATCH_EXT = ('.js', '.css', '.html')
SKIP_DIRS = {'_test', 'desktop', 'backups', 'handoff', 'docs', '.claude', '.git', 'node_modules', 'passes', 'references', 'training-data', 'projects', '.superpowers'}
PORT = 47321
IDLE_STOP = 7 * 24 * 3600        # the watcher goes away by itself after a week in which no app file changed
HOST = '127.0.0.1'
MAX_BODY = 8 * 1024 * 1024
# engines/ files written by this program (content-addressed, never edited by hand): not app changes
MIRROR_RE = re.compile(r'^([0-9a-f]{16}(\.data)?|token)\.js$')


def stamp(root=HERE):
    """The newest change time of any app file (version.js itself not counted)."""
    newest = 0.0
    for r, dirs, files in os.walk(root):
        dirs[:] = [d for d in dirs if d not in SKIP_DIRS]
        for f in files:
            if f.endswith(WATCH_EXT) and f != 'version.js' and not MIRROR_RE.match(f):
                try:
                    newest = max(newest, os.path.getmtime(os.path.join(r, f)))
                except OSError:
                    pass
    return newest


def write(v):
    tmp = OUT + '.tmp'
    with open(tmp, 'w', encoding='utf-8') as fh:
        fh.write('window.TYPEGEN_BUILD = "%d";\n' % int(v * 1000))
    os.replace(tmp, OUT)


# ---------------------------------------------------------------- brush locks: engine snapshot
def js_hash(s):
    """Locks.hash (locks.js): cyrb53's mixing with 64 bits kept, over the UTF-16 code units of s. 16 lowercase hex."""
    h1, h2 = 0xdeadbeef, 0x41c6ce57
    M = 0xffffffff
    data = s.encode('utf-16-le', 'surrogatepass')
    for c in struct.unpack('<%dH' % (len(data) // 2), data):
        h1 = ((h1 ^ c) * 2654435761) & M
        h2 = ((h2 ^ c) * 1597334677) & M
    h1 = ((h1 ^ (h1 >> 16)) * 2246822507) & M
    h1 ^= ((h2 ^ (h2 >> 13)) * 3266489909) & M
    h2 = ((h2 ^ (h2 >> 16)) * 2246822507) & M
    h2 ^= ((h1 ^ (h1 >> 13)) * 3266489909) & M
    return '%08x%08x' % (h2, h1)


def factory_source(path, name):
    """What `window.<name>.toString()` returns for a file holding `window.<name> = function ... };`: the text from
    `function` to the closing brace, byte for byte (the file is read without newline translation)."""
    with open(path, 'rb') as fh:
        text = fh.read().decode('utf-8')
    if text.startswith('﻿'):
        text = text[1:]
    mark = 'window.%s = ' % name
    i = text.index(mark) + len(mark)
    j = text.rindex('}')
    src = text[i:j + 1]
    if not src.startswith('function'):
        raise ValueError('%s: no function found after %s' % (path, mark))
    return src


def current_engine(root=HERE):
    """(id, brush source, helpers source) of the engine in `root`."""
    src = factory_source(os.path.join(root, 'brushes.js'), 'TGBrush')
    hsrc = factory_source(os.path.join(root, 'helpers.js'), 'TGHelpers')
    return js_hash(src + hsrc), src, hsrc


def engine_file_text(eid, src, hsrc):
    return ("window.TGEngines = window.TGEngines || {};\n"
            "window.TGEngines['%s'] = { src: %s, helpersSrc: %s };\n" % (eid, json.dumps(src), json.dumps(hsrc)))


def ascii_json(text):
    """The same JSON with every non-ASCII character written as a backslash-u escape (they only occur inside strings), so a <script>
    load cannot misread the file's encoding; the value is the same and JSON.stringify gives the original text back."""
    def esc(m):
        c = ord(m.group(0))
        if c > 0xFFFF:
            c -= 0x10000
            return '\\u%04x\\u%04x' % (0xD800 + (c >> 10), 0xDC00 + (c & 0x3FF))
        return '\\u%04x' % c
    return re.sub(r'[^\x00-\x7f]', esc, text)


def data_file_text(did, text):
    text = ascii_json(text)
    return "window.TGEngineData = window.TGEngineData || {};\nwindow.TGEngineData['%s'] = %s;\n" % (did, text)


class Conflict(Exception):
    pass


def _read(path):
    with open(path, 'rb') as fh:
        return fh.read()


def _retry(fn, tries=40):
    """Windows refuses to replace / open a file another thread has just opened or replaced: try again shortly."""
    for i in range(tries):
        try:
            return fn()
        except PermissionError:
            if i == tries - 1:
                raise
            time.sleep(0.01 + 0.005 * i)


def write_file(root, name, text, keep=False):
    """Write engines/<name> atomically. keep: refuse to replace a file whose content differs (Conflict); an identical
    file is left alone. Returns True when written. The name must be a plain file name (nothing outside engines/)."""
    if not re.match(r'^[A-Za-z0-9._-]{1,100}$', name) or name.startswith('.'):
        raise ValueError('bad file name')
    d = os.path.join(root, 'engines')
    os.makedirs(d, exist_ok=True)
    path = os.path.join(d, name)
    if os.path.dirname(os.path.realpath(path)) != os.path.realpath(d):
        raise ValueError('outside engines/')
    if os.path.exists(path):
        same = _retry(lambda: _read(path)) == text.encode('utf-8')
        if same:
            return False
        if keep:
            raise Conflict(name)
    fd, tmp = tempfile.mkstemp(dir=d, prefix='.w-', suffix='.tmp')      # unique, so concurrent writes never collide
    try:
        with os.fdopen(fd, 'wb') as fh:
            fh.write(text.encode('utf-8'))
        _retry(lambda: os.replace(tmp, path))
    except BaseException:
        try:
            os.unlink(tmp)
        except OSError:
            pass
        raise
    return True


def snapshot(root=HERE):
    """Write engines/<id>.js for the engine in `root` if it is missing (a differing file under that id is rewritten:
    the sources here are the truth). Idempotent. Returns the id."""
    eid, src, hsrc = current_engine(root)
    write_file(root, eid + '.js', engine_file_text(eid, src, hsrc))
    return eid


# ---------------------------------------------------------------- brush locks: forks (--fork, --diff)
FORKS_NAME = 'forks.js'
APPLIED_NAME = 'forks-applied.json'
HELPERS_MARK = ',\n  /* ===== helpers (TGHelpers) ===== */\n  helpers: '
FORK_ENTRY = re.compile(r"""(['"])((?:(?!\1).)+)\1\s*:\s*\{([^{}]*)\}""", re.S)
FORK_FIELD = re.compile(r"""['"]?(from|to)['"]?\s*:\s*(['"])([^'"]*)\2""")


class ForkError(Exception):
    pass


def key_slug(key):
    """lowercase, | -> -, anything outside a-z 0-9 - dropped (and kept short: the whole id fits fork-[a-z0-9-]{1,59})."""
    s = re.sub(r'[^a-z0-9-]', '', key.lower().replace('|', '-'))
    return (s or 'key')[:48]


def read_forks(root):
    """engines/forks.js -> { key: {'from': id, 'to': id} } (the file may be hand written: single or double quotes)."""
    path = os.path.join(root, 'engines', FORKS_NAME)
    if not os.path.exists(path):
        return {}
    text = _read(path).decode('utf-8')
    text = re.sub(r'/\*.*?\*/', '', text, flags=re.S)
    out = {}
    for m in FORK_ENTRY.finditer(text):
        f = dict((a, c) for a, _, c in FORK_FIELD.findall(m.group(3)))
        if 'from' in f and 'to' in f:
            out[m.group(2)] = {'from': f['from'], 'to': f['to']}
    return out


def forks_file_text(forks):
    body = ',\n'.join(' %s: { from: %s, to: %s }' % (json.dumps(k), json.dumps(v['from']), json.dumps(v['to'])) for k, v in sorted(forks.items()))
    return ("/* Forks of locked brushes (autoupdate.py --fork <lockKey>): where a key is locked to `from`, Typegen locks it to `to`\n"
            "   (engines/<to>.js, real code to edit by hand), once per fork. To go back, unlock or lock the key in Typegen. */\n"
            "window.TG_FORKS = {\n%s\n};\n" % body)


def read_lock_table(root):
    path = os.path.join(root, 'engines', 'locks.json')
    if not os.path.exists(path):
        raise ForkError('engines/locks.json is missing: close Typegen, end any old background watcher (pythonw) from before this feature, then open Typegen with Typegen.bat once (so the lock table syncs), then try again')
    try:
        return json.loads(_read(path).decode('utf-8'))
    except ValueError:
        raise ForkError('engines/locks.json is not valid JSON')


def read_applied(root):
    """engines/forks-applied.json -> { key: fork id } (missing or unreadable: {})."""
    path = os.path.join(root, 'engines', APPLIED_NAME)
    try:
        return clean_applied(json.loads(_read(path).decode('utf-8')))
    except (OSError, ValueError):
        return {}


def parse_snapshot_file(path):
    """(src, helpersSrc) of a 16-hex engine file: window.TGEngines['<id>'] = { src: <json>, helpersSrc: <json> };"""
    text = _read(path).decode('utf-8')
    try:
        body = text.split('= { src: ', 1)[1]
        dec = json.JSONDecoder()
        src, n = dec.raw_decode(body)
        hsrc = dec.raw_decode(body[n:].split('helpersSrc: ', 1)[1])[0]
    except (IndexError, ValueError):
        raise ForkError('%s is not an engine snapshot file' % path)
    return src, hsrc


def parse_fork_file(path):
    """(src, helpersSrc) of a fork file (fork_file_text's layout)."""
    text = _read(path).decode('utf-8')
    i = text.find('\n  engine: ')
    j = text.find(HELPERS_MARK)
    k = text.rfind('\n};')
    if i < 0 or j < i or k < j:
        raise ForkError('%s does not look like a fork file (keep its "engine:" / helpers marker lines)' % path)
    return text[i + len('\n  engine: '):j], text[j + len(HELPERS_MARK):k]


def fork_file_text(fid, key, src, hsrc):
    return ("window.TGEngines = window.TGEngines || {};\n"
            "/* Fork for lock key %s. Edit freely (this file is watched: the open app reloads on save). Keep the layout:\n"
            "   `engine:` and the helpers marker line below are how --diff finds the two sources. */\n"
            "window.TGEngines['%s'] = {\n  id: '%s',\n  engine: %s%s%s\n};\n" % (key, fid, fid, src, HELPERS_MARK, hsrc))


def source_of(root, eid):
    """(src, helpersSrc) of engines/<eid>.js, snapshot or fork."""
    path = os.path.join(root, 'engines', eid + '.js')
    if not os.path.exists(path):
        raise ForkError('engines/%s.js is not on disk (open Typegen with the watcher running so it can be written)' % eid)
    return parse_fork_file(path) if FORK_ID.match(eid) else parse_snapshot_file(path)


def fork(root, key):
    """Make (or find) the fork of `key`. Returns (path, created)."""
    if not isinstance(key, str) or not KEY_RE.match(key):
        raise ForkError('bad lock key %r' % key)
    forks = read_forks(root)
    ent = forks.get(key)
    stale = False
    fork.stale = None
    if ent:
        p = os.path.join(root, 'engines', ent['to'] + '.js')
        if FORK_ID.match(ent['to']) and os.path.exists(p):
            # live only if the lock table still puts the key on the fork, or on its `from` while the app has not applied this
            # fork yet (forks-applied.json: the app moves a key onto a fork once; a key it already moved, or that the user
            # locked / unlocked on purpose, stays where it is). Otherwise editing it would do nothing. (No lock table: cannot tell.)
            try:
                cur = (read_lock_table(root).get(key) or {}).get('engine')
            except (ForkError, AttributeError):
                cur = None
            had = read_applied(root).get(key) == ent['to']
            if cur is None or cur == ent['to'] or (cur == ent['from'] and not had):
                return p, False
            stale = True
    table = read_lock_table(root)
    l = table.get(key) if isinstance(table, dict) else None
    if not isinstance(l, dict) or not isinstance(l.get('engine'), str):
        raise ForkError('engines/locks.json has no lock for %r: open Typegen with the new watcher once so the table syncs (keys look like cybersigil|spire)' % key)
    eid = l['engine']
    if ent and eid == ent['to'] and not stale:    # the table already names the (missing) fork: copy from what it was forked from
        eid = ent['from']
    if not ID16.match(eid):
        raise ForkError('the lock for %r names %r, which has no snapshot file to copy' % (key, eid))
    src, hsrc = source_of(root, eid)
    slug = key_slug(key)
    taken = set(os.listdir(os.path.join(root, 'engines'))) | set(v['to'] + '.js' for v in forks.values())
    n = 1
    while 'fork-%s-%d.js' % (slug, n) in taken:
        n += 1
    fid = 'fork-%s-%d' % (slug, n)
    write_file(root, fid + '.js', fork_file_text(fid, key, src, hsrc))
    forks[key] = {'from': eid, 'to': fid}
    write_file(root, FORKS_NAME, forks_file_text(forks))
    fork.stale = ent['to'] if stale else None
    return os.path.join(root, 'engines', fid + '.js'), True


def diff_text(root, key):
    """Unified diff of key's engine (its fork if any, else the locked snapshot) against the engine in brushes.js now."""
    import difflib
    if not isinstance(key, str) or not KEY_RE.match(key):
        raise ForkError('bad lock key %r' % key)
    ent = read_forks(root).get(key)
    if ent and FORK_ID.match(ent['to']) and os.path.exists(os.path.join(root, 'engines', ent['to'] + '.js')):
        eid = ent['to']
    else:
        l = read_lock_table(root).get(key)
        if not isinstance(l, dict) or not isinstance(l.get('engine'), str):
            raise ForkError('engines/locks.json has no lock for %r' % key)
        eid = l['engine']
    old_src, old_h = source_of(root, eid)
    cid, new_src, new_h = current_engine(root)
    out = []
    for label, a, b in (('engine', old_src, new_src), ('helpers', old_h, new_h)):
        out.extend(difflib.unified_diff(a.splitlines(True), b.splitlines(True), '%s (%s)' % (eid, label), '%s (%s, brushes.js now)' % (cid, label)))
    return ''.join(l if l.endswith('\n') else l + '\n' for l in out)


# ---------------------------------------------------------------- brush locks: HTTP endpoint
ID16 = re.compile(r'^[0-9a-f]{16}\Z')
ENGINE_ID = ID16          # only 16-hex ids: forks are made by the --fork command, never POSTed by the app
FORK_ID = re.compile(r'^fork-[a-z0-9-]{1,59}\Z')      # (the lock table can name one: locks.js applies engines/forks.js)
KEY_RE = re.compile(r'^[\w.|-]{1,80}\Z')
ORIGIN_OK = re.compile(r'^(null|file://|https?://(127\.0\.0\.1|localhost)(:\d+)?)$')


def clean_locks(v):
    out = {}
    if isinstance(v, dict):
        for k, l in v.items():
            if (isinstance(k, str) and KEY_RE.match(k) and isinstance(l, dict)
                    and isinstance(l.get('engine'), str) and (ID16.match(l['engine']) or FORK_ID.match(l['engine']))
                    and isinstance(l.get('data'), str) and ID16.match(l['data'])):
                out[k] = {'engine': l['engine'], 'data': l['data']}
    return out


def clean_applied(v):
    """forksApplied as the app sends it: { lock key: fork id }, anything else dropped."""
    out = {}
    if isinstance(v, dict):
        for k, f in v.items():
            if isinstance(k, str) and KEY_RE.match(k) and isinstance(f, str) and FORK_ID.match(f):
                out[k] = f
    return out


def _no_constant(c):
    raise ValueError('bad JSON constant ' + c)


def store_engine(root, body):
    """POST /engine: returns {wrote: [...], exists: [...]}; ValueError = bad request, Conflict = differing file."""
    wrote, exists = [], []
    eid, did = body.get('id'), body.get('dataId')
    if eid is None and did is None:
        raise ValueError('nothing to store')
    if eid is not None:
        src, hsrc = body.get('src'), body.get('helpersSrc')
        if not isinstance(eid, str) or not ENGINE_ID.match(eid):
            raise ValueError('bad engine id')
        if not isinstance(src, str) or not isinstance(hsrc, str) or not src.startswith('function') or not src.rstrip().endswith('}'):
            raise ValueError('bad engine source')
        if js_hash(src + hsrc) != eid:
            raise ValueError('engine source does not match its id')
        (wrote if write_file(root, eid + '.js', engine_file_text(eid, src, hsrc), keep=True) else exists).append(eid + '.js')
    if did is not None:
        text = body.get('json')
        if not isinstance(did, str) or not ID16.match(did):
            raise ValueError('bad data id')
        if not isinstance(text, str):
            raise ValueError('bad data')
        if js_hash(text) != did:
            raise ValueError('data does not match its id')
        if not isinstance(json.loads(text, parse_constant=_no_constant), dict):
            raise ValueError('data is not an object')
        (wrote if write_file(root, did + '.data.js', data_file_text(did, text), keep=True) else exists).append(did + '.data.js')
    return {'ok': True, 'wrote': wrote, 'exists': exists}


# ---------------- installed fonts: the list and the bytes, for the app's font menu ----------------
# GET /fonts?rev=<n>           -> {"rev": n} when nothing changed, else {"rev": n, "fonts": [{f, s, w, i, v, z, id, p}]}
#                                 (family, style, weight, italic, variable, file size, id for /fontfile, PostScript name)
# GET /fontfile?rev=<n>&id=<i> -> that font's bytes (one face of a .ttc comes out as a font file of its own)
# The font folders are looked at again every second while the app keeps asking, so a font installed while Typegen is
# open is in its menu a moment later. Names come from each file's own name table (no third-party library).
def font_dirs():
    if os.name == 'nt':
        return [os.path.join(os.environ.get('WINDIR', r'C:\Windows'), 'Fonts'),
                os.path.join(os.environ.get('LOCALAPPDATA', ''), 'Microsoft', 'Windows', 'Fonts')]
    home = os.path.expanduser('~')
    return ['/Library/Fonts', '/System/Library/Fonts', os.path.join(home, 'Library', 'Fonts'),
            '/usr/share/fonts', '/usr/local/share/fonts', os.path.join(home, '.fonts'), os.path.join(home, '.local', 'share', 'fonts')]


def font_files():
    out = []
    for d in font_dirs():
        try:
            for base, _dirs, names in os.walk(d):
                for n in names:
                    if n.lower().endswith(('.ttf', '.otf', '.ttc', '.otc')):
                        p = os.path.join(base, n)
                        try:
                            st = os.stat(p)
                            out.append((p, st.st_mtime_ns, st.st_size))
                        except OSError:
                            pass
        except OSError:
            pass
    return sorted(out)


def _font_names(nm):
    """nameID -> text for the family / style names of one name table: Windows English first, then any Windows, then Mac."""
    best = {}
    try:
        _fmt, count, str_off = struct.unpack('>HHH', nm[:6])
        for j in range(count):
            pid, eid, lid, nid, ln, off = struct.unpack('>6H', nm[6 + 12 * j:18 + 12 * j])
            if nid not in (1, 2, 6, 16, 17):
                continue
            raw = nm[str_off + off:str_off + off + ln]
            if pid == 3 or pid == 0:
                score, text = (3 if lid == 0x409 else 2), raw.decode('utf-16-be', 'ignore')
            elif pid == 1 and eid == 0:
                score, text = 1, raw.decode('mac_roman', 'ignore')
            else:
                continue
            text = text.replace('\x00', '').strip()
            if text and score > best.get(nid, (0, ''))[0]:
                best[nid] = (score, text)
    except struct.error:
        pass
    return {k: v[1] for k, v in best.items()}


def font_faces(path):
    """Every face in one font file: [{f, s, w, i, v, k}] (k: its number inside a collection, -1 for a plain font file)."""
    out = []
    try:
        with open(path, 'rb') as fh:
            tag = fh.read(4)
            if tag == b'ttcf':
                fh.read(4)
                n = struct.unpack('>I', fh.read(4))[0]
                offs = struct.unpack('>%dI' % n, fh.read(4 * n)) if 0 < n <= 64 else ()
            elif tag in (b'\x00\x01\x00\x00', b'OTTO', b'true'):
                offs = (0,)
            else:
                return out
            for k, off in enumerate(offs):
                fh.seek(off + 4)
                nt = struct.unpack('>H', fh.read(2))[0]
                fh.seek(off + 12)
                recs, tabs = fh.read(16 * nt), {}
                for j in range(nt):
                    t, _c, o, ln = struct.unpack('>4sIII', recs[16 * j:16 * j + 16])
                    tabs[t] = (o, ln)
                if b'name' not in tabs:
                    continue
                fh.seek(tabs[b'name'][0])
                names = _font_names(fh.read(min(tabs[b'name'][1], 1 << 20)))
                fam, sty = names.get(16) or names.get(1), names.get(17) or names.get(2) or 'Regular'
                if not fam or fam.startswith('.'):
                    continue
                w, it = 400, 0
                if b'OS/2' in tabs:
                    fh.seek(tabs[b'OS/2'][0])
                    os2 = fh.read(64)
                    if len(os2) >= 64:
                        w = min(1000, max(1, struct.unpack('>H', os2[4:6])[0]))
                        it = struct.unpack('>H', os2[62:64])[0] & 1
                out.append({'f': fam[:100], 's': sty[:60], 'w': w, 'i': it, 'v': 1 if b'fvar' in tabs else 0, 'k': k if tag == b'ttcf' else -1, 'p': (names.get(6) or '')[:100]})
    except (OSError, struct.error, ValueError):
        pass
    return out


def font_bytes(path, k):
    """The file's bytes; for face k of a collection, a font file made of that face's tables alone."""
    with open(path, 'rb') as fh:
        data = fh.read()
    if k < 0:
        return data
    off = struct.unpack('>I', data[12 + 4 * k:16 + 4 * k])[0]
    nt = struct.unpack('>H', data[off + 4:off + 6])[0]
    pos, dirs, body = 12 + 16 * nt, [], []
    for j in range(nt):
        t, c, o, ln = struct.unpack('>4sIII', data[off + 12 + 16 * j:off + 28 + 16 * j])
        pad = (-ln) % 4
        dirs.append(struct.pack('>4sIII', t, c, pos, ln))
        body.append(data[o:o + ln] + b'\x00' * pad)
        pos += ln + pad
    return data[off:off + 12] + b''.join(dirs) + b''.join(body)


class FontLibrary:
    """The installed fonts, read again whenever the font folders change. Scans only while someone keeps asking."""

    def __init__(self, files=font_files, cache=None):
        self.files, self.lock = files, threading.Lock()
        self.sig, self.rev, self.fonts, self.where = None, 0, [], []
        self.parsed, self.asked, self.thread = {}, 0, None
        # what each file held, kept between runs: reading 2,000 name tables takes many seconds the first time
        self.cache = os.path.join(tempfile.gettempdir(), 'typegen-fonts.json') if cache is None else cache

    def _load(self):
        try:
            with open(self.cache, encoding='utf-8') as fh:
                for path, mt, size, faces in json.load(fh):
                    if isinstance(faces, list) and all(isinstance(f, dict) and isinstance(f.get('f'), str) and isinstance(f.get('s'), str) and 'p' in f for f in faces):
                        self.parsed[(path, mt, size)] = faces
        except (OSError, ValueError, TypeError):
            pass

    def _save(self):
        try:
            tmp = self.cache + '.tmp'
            with open(tmp, 'w', encoding='utf-8') as fh:
                json.dump([[k[0], k[1], k[2], v] for k, v in self.parsed.items()], fh)
            os.replace(tmp, self.cache)
        except OSError:
            pass

    def scan(self):
        sig = self.files()
        if sig == self.sig:
            return
        if self.sig is None and self.cache:
            self._load()
        fonts, where, seen, parsed, fresh = [], [], set(), {}, False
        for ent in sig:
            faces = self.parsed.get(ent)
            if faces is None:
                faces, fresh = font_faces(ent[0]), True
            parsed[ent] = faces
            for f in faces:
                key = (f['f'].lower(), f['s'].lower())
                if key in seen:
                    continue
                seen.add(key)
                fonts.append({'f': f['f'], 's': f['s'], 'w': f['w'], 'i': f['i'], 'v': f['v'], 'z': ent[2], 'id': len(where), 'p': f.get('p', '')})
                where.append((ent[0], f['k']))
        with self.lock:
            self.sig, self.parsed, self.fonts, self.where = sig, parsed, fonts, where
            self.rev = max(self.rev + 1, int(time.time() * 1000))
        if fresh and self.cache:
            self._save()

    def _loop(self):
        while time.time() - self.asked < 30:
            try:
                self.scan()
            except Exception:
                pass
            time.sleep(1.0)
        with self.lock:
            self.thread = None

    def get(self):
        """(rev, fonts). rev 0 with no fonts while the first read is still going: ask again in a moment."""
        self.asked = time.time()
        with self.lock:
            if self.thread is None:
                self.thread = threading.Thread(target=self._loop, daemon=True)
                self.thread.start()
            return self.rev, self.fonts

    def file(self, rev, i):
        with self.lock:
            if rev != self.rev or not 0 <= i < len(self.where):
                return None
            return self.where[i]


FONTS = FontLibrary()


def have(root):
    e, d = [], []
    try:
        for f in os.listdir(os.path.join(root, 'engines')):
            m = re.match(r'^([0-9a-f]{16})(\.data)?\.js$', f)
            if m:
                (d if m.group(2) else e).append(m.group(1))
    except OSError:
        pass
    return {'engines': sorted(e), 'data': sorted(d)}


# ---------------- colour profiles: the installed ICC profiles, for print (Edit > Colour Settings, icc.js) ----------------
# GET /icc -> {"profiles": [{id, name, file, space, cls}]}; GET /iccfile?id=<n> -> its bytes. Read again on every /icc.
def icc_dirs():
    if os.name == 'nt':
        pf86, pf, win = os.environ.get('PROGRAMFILES(X86)', r'C:\Program Files (x86)'), os.environ.get('PROGRAMFILES', r'C:\Program Files'), os.environ.get('WINDIR', r'C:\Windows')
        return [os.path.join(pf86, 'Common Files', 'Adobe', 'Color', 'Profiles', 'Recommended'), os.path.join(pf86, 'Common Files', 'Adobe', 'Color', 'Profiles'),
                os.path.join(pf, 'Common Files', 'Adobe', 'Color', 'Profiles', 'Recommended'), os.path.join(pf, 'Common Files', 'Adobe', 'Color', 'Profiles'),
                os.path.join(win, 'System32', 'spool', 'drivers', 'color')]
    home = os.path.expanduser('~')
    return ['/Library/Application Support/Adobe/Color/Profiles/Recommended', '/Library/Application Support/Adobe/Color/Profiles',
            '/Library/ColorSync/Profiles', os.path.join(home, 'Library', 'ColorSync', 'Profiles'), '/System/Library/ColorSync/Profiles',
            '/usr/share/color/icc', os.path.join(home, '.local', 'share', 'icc'), os.path.join(home, '.color', 'icc')]


def icc_head(path):
    """(name, space, cls) of an ICC profile, or None. Reads the header and the description tag only."""
    try:
        with open(path, 'rb') as f:
            b = f.read(132)
            if len(b) < 132 or b[36:40] != b'acsp':
                return None
            cls, space = b[12:16].decode('latin1').strip(), b[16:20].decode('latin1').strip()
            n = struct.unpack('>I', b[128:132])[0]
            tags = f.read(12 * min(n, 200))
            name = ''
            for i in range(0, len(tags) - 11, 12):
                sig, off, size = struct.unpack('>4sII', tags[i:i + 12])
                if sig == b'desc' and size < 4096:
                    f.seek(off); d = f.read(size)
                    if d[:4] == b'desc':
                        name = d[12:12 + max(0, struct.unpack('>I', d[8:12])[0] - 1)].decode('latin1', 'replace')
                    elif d[:4] == b'mluc' and len(d) >= 28:
                        ln, at = struct.unpack('>II', d[20:28]); name = d[at:at + ln].decode('utf-16-be', 'replace')
                    break
            return name.strip('\x00 ') or os.path.splitext(os.path.basename(path))[0], space, cls
    except (OSError, struct.error, ValueError):
        return None


def icc_list():
    out, seen = [], set()
    for d in icc_dirs():
        try:
            names = sorted(os.listdir(d))
        except OSError:
            continue
        for fn in names:
            p = os.path.join(d, fn)
            if not fn.lower().endswith(('.icc', '.icm')) or not os.path.isfile(p) or fn.lower() in seen:
                continue
            h = icc_head(p)
            if h:
                seen.add(fn.lower())
                out.append({'id': len(out), 'name': h[0], 'file': fn, 'space': h[1], 'cls': h[2], 'path': p})
    return out


ICC = {'list': []}


# ---------------- the clipboard's vector copy: what Illustrator, Inkscape and others put there beside a bitmap ----------------
# Browsers hand a page only text and pictures from the clipboard, so a copy from Illustrator pastes as its bitmap. The
# SVG it also leaves (Windows clipboard format "Scalable Vector Graphics"; others write "image/svg+xml") is read here.
# Windows only (elsewhere: None). Read-only: the clipboard is opened, read and closed.
CLIP_SVG = ('image/svg+xml', 'Scalable Vector Graphics', 'image/x-inkscape-svg')
CLIP_MAX = 32 * 1024 * 1024


def clipboard_svg():
    if os.name != 'nt':
        return None
    import ctypes
    from ctypes import wintypes
    u, k = ctypes.windll.user32, ctypes.windll.kernel32
    u.OpenClipboard.argtypes = [wintypes.HWND]
    u.RegisterClipboardFormatW.argtypes = [wintypes.LPCWSTR]; u.RegisterClipboardFormatW.restype = wintypes.UINT
    u.IsClipboardFormatAvailable.argtypes = [wintypes.UINT]
    u.GetClipboardData.argtypes = [wintypes.UINT]; u.GetClipboardData.restype = ctypes.c_void_p
    k.GlobalLock.argtypes = [ctypes.c_void_p]; k.GlobalLock.restype = ctypes.c_void_p
    k.GlobalUnlock.argtypes = [ctypes.c_void_p]; k.GlobalSize.argtypes = [ctypes.c_void_p]; k.GlobalSize.restype = ctypes.c_size_t
    fmts = [u.RegisterClipboardFormatW(n) for n in CLIP_SVG]
    if not any(f and u.IsClipboardFormatAvailable(f) for f in fmts):
        return None
    for _ in range(20):                 # (another program may hold it a moment)
        if u.OpenClipboard(None):
            break
        time.sleep(0.02)
    else:
        return None
    try:
        for f in fmts:
            h = f and u.GetClipboardData(f)
            if not h:
                continue
            size = k.GlobalSize(h)
            if not size or size > CLIP_MAX:
                continue
            p = k.GlobalLock(h)
            if not p:
                continue
            try:
                data = ctypes.string_at(p, size)
            finally:
                k.GlobalUnlock(h)
            text = data.split(b'\x00', 1)[0].decode('utf-8', 'replace').strip()
            if '<svg' in text[:4096]:
                return text
        return None
    finally:
        u.CloseClipboard()


def make_handler(root, port_of, token):
    class Handler(BaseHTTPRequestHandler):
        server_version = 'TypegenDisk'
        timeout = 30                        # a stalled client cannot hold a thread forever

        def log_message(self, *a):          # pythonw has no stderr
            pass

        def _send(self, code, body=b'', ctype='text/plain; charset=utf-8'):
            if isinstance(body, str):
                body = body.encode('utf-8')
            self.send_response(code)
            self.send_header('Access-Control-Allow-Origin', '*')
            self.send_header('Access-Control-Allow-Private-Network', 'true')
            self.send_header('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')
            self.send_header('Access-Control-Allow-Headers', 'Content-Type, X-Typegen-Token')
            self.send_header('Access-Control-Max-Age', '600')
            self.send_header('Content-Type', ctype)
            self.send_header('Content-Length', str(len(body)))
            self.end_headers()
            self.wfile.write(body)

        def _json(self, code, obj):
            self._send(code, json.dumps(obj), 'application/json')

        def _allowed(self):
            # not a web page (a file:// page sends Origin null or file://) and not a DNS-rebound name
            if not ORIGIN_OK.match(self.headers.get('Origin') or 'null'):
                self._json(403, {'ok': False, 'error': 'origin not allowed'})
                return False
            if (self.headers.get('Host') or '') not in ('127.0.0.1:%d' % port_of(), 'localhost:%d' % port_of()):
                self._json(403, {'ok': False, 'error': 'host not allowed'})
                return False
            return True

        def _query(self):
            q = {}
            for part in self.path.partition('?')[2].split('&'):
                k, _eq, v = part.partition('=')
                if k:
                    q[k] = v
            return q

        def _authed(self):
            # every route but OPTIONS and /ping needs this run's token (engines/token.js, which only a page opened from this
            # folder can read): a web page, even one sending Origin null, does not have it
            if hmac.compare_digest((self.headers.get('X-Typegen-Token') or '').encode('utf-8'), token.encode('utf-8')):
                return True
            self._json(403, {'ok': False, 'error': 'bad token'})
            return False

        def do_OPTIONS(self):
            if self._allowed():
                self._send(204)

        def do_GET(self):
            if not self._allowed():
                return
            path = self.path.split('?')[0]
            if path == '/ping':
                self._send(200, 'ok')
            elif path == '/have':
                if self._authed():
                    self._json(200, have(root))
            elif path == '/fonts':
                if self._authed():
                    rev, fonts = FONTS.get()
                    self._json(200, {'rev': rev} if self._query().get('rev') == str(rev) else {'rev': rev, 'fonts': fonts})
            elif path == '/clipboard':
                if self._authed():
                    try:
                        self._json(200, {'svg': clipboard_svg()})
                    except OSError:
                        self._json(200, {'svg': None})
            elif path == '/icc':
                if self._authed():
                    ICC['list'] = icc_list()
                    self._json(200, {'profiles': [{k: v for k, v in p.items() if k != 'path'} for p in ICC['list']]})
            elif path == '/iccfile':
                if self._authed():
                    try:
                        p = ICC['list'][int(self._query().get('id', ''))]
                        with open(p['path'], 'rb') as f:
                            self._send(200, f.read(), 'application/vnd.iccprofile')
                    except (ValueError, IndexError, OSError):
                        self._json(404, {'ok': False, 'error': 'no such profile: ask for /icc again'})
            elif path == '/fontfile':
                if self._authed():
                    q = self._query()
                    try:
                        at = FONTS.file(int(q.get('rev', '')), int(q.get('id', '')))
                        if at is None:
                            return self._json(409, {'ok': False, 'error': 'the font list changed: ask for /fonts again'})
                        self._send(200, font_bytes(at[0], at[1]), 'font/sfnt')
                    except (ValueError, OSError, struct.error):
                        self._json(404, {'ok': False, 'error': 'no such font'})
            else:
                self._json(404, {'ok': False, 'error': 'not found'})

        def _drain(self):
            # read (and drop) what the client is still sending, up to a limit, so an early error reply is not a reset
            try:
                left = min(int(self.headers.get('Content-Length') or 0), 64 * MAX_BODY)
            except ValueError:
                left = 0
            while left > 0:
                chunk = self.rfile.read(min(left, 1 << 20))
                if not chunk:
                    break
                left -= len(chunk)

        def do_POST(self):
            if not self._allowed() or not self._authed():
                return self._drain()
            path = self.path.split('?')[0]
            if path not in ('/locks', '/engine'):
                self._drain()
                return self._json(404, {'ok': False, 'error': 'not found'})
            try:
                n = int(self.headers.get('Content-Length') or '')
            except ValueError:
                return self._json(411, {'ok': False, 'error': 'length required'})
            if n < 0 or n > MAX_BODY:
                self._drain()
                return self._json(413, {'ok': False, 'error': 'body too large'})
            try:
                body = json.loads(self.rfile.read(n).decode('utf-8'), parse_constant=_no_constant)
                if not isinstance(body, dict):
                    raise ValueError('body is not an object')
                if path == '/locks':
                    if not isinstance(body.get('locks'), dict):
                        raise ValueError('no lock table')
                    if 'forksApplied' in body and not isinstance(body['forksApplied'], dict):
                        raise ValueError('bad forksApplied')
                    write_file(root, 'locks.json', json.dumps(clean_locks(body['locks']), indent=1, sort_keys=True) + '\n')
                    if 'forksApplied' in body:          # (an app from before forksApplied sends none: the file is left as it is)
                        write_file(root, APPLIED_NAME, json.dumps(clean_applied(body['forksApplied']), indent=1, sort_keys=True) + '\n')
                    res = {'ok': True}
                else:
                    res = store_engine(root, body)
            except Conflict as e:
                return self._json(409, {'ok': False, 'error': 'a different file is already there: %s' % e})
            except (ValueError, UnicodeDecodeError) as e:       # (json.JSONDecodeError is a ValueError)
                return self._json(400, {'ok': False, 'error': str(e)})
            except OSError as e:
                return self._json(500, {'ok': False, 'error': 'could not write: %s' % e})
            self._json(200, res)
    return Handler


def make_server(root=HERE, host=HOST, port=PORT):
    """The endpoint's server (not started). Only 127.0.0.1 is ever bound; port 0 picks a free one (tests). A fresh random
    token is made and written to engines/token.js (window.TG_TOKEN = '<hex>';); requests must send it as X-Typegen-Token."""
    if host != HOST:
        raise ValueError('the disk endpoint binds to %s only' % HOST)
    holder = []
    token = secrets.token_hex(16)
    srv = ThreadingHTTPServer((host, port), make_handler(root, lambda: holder[0].server_address[1], token))
    srv.token = token
    write_file(root, 'token.js', "window.TG_TOKEN = '%s';\n" % token)
    holder.append(srv)
    srv.daemon_threads = True
    return srv


def start_endpoint(root=HERE):
    """Serve in a daemon thread; None when the port is taken (the app then shows 'not synced to disk')."""
    try:
        srv = make_server(root)
    except OSError:
        return None
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv


def _mtime(path):
    try:
        return os.path.getmtime(path)
    except OSError:
        return None


def respawn(srv):
    """This file changed: free the port and the lock, start the new copy (same interpreter, same arguments), and stop.
    False (and nothing changed) while the file does not compile yet, as in the middle of an edit."""
    me = os.path.abspath(__file__)
    try:
        with open(me, encoding='utf-8') as f:
            compile(f.read(), me, 'exec')
    except (SyntaxError, ValueError, OSError):
        return False
    import subprocess
    if srv is not None:
        srv.shutdown()
        srv.server_close()
    if os.name == 'nt':
        import ctypes
        ctypes.windll.kernel32.CloseHandle(_mutex)
        flags = 0x00000008 | 0x00000200                  # DETACHED_PROCESS | CREATE_NEW_PROCESS_GROUP: no window, outlives this one
    else:
        _lock.close()
        flags = 0
    subprocess.Popen([sys.executable, me] + sys.argv[1:], cwd=HERE, close_fds=True, creationflags=flags,
                     stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    return True


def main():
    if os.name == 'nt':                                  # one copy at a time: a named Windows mutex
        import ctypes
        k32 = ctypes.windll.kernel32
        global _mutex
        _mutex = k32.CreateMutexW(None, False, r'Local\TypegenAutoUpdate')
        if k32.GetLastError() == 183:                    # ERROR_ALREADY_EXISTS: another copy is already watching
            return
    else:
        import fcntl
        global _lock
        _lock = open(os.path.join(HERE, '.autoupdate.lock'), 'a+')
        try:
            fcntl.flock(_lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except OSError:
            return
    srv = start_endpoint()
    me = os.path.abspath(__file__)
    mine = _mtime(me)
    # Runs for as long as the app is being worked on: it stops only after IDLE_STOP with no change to any app file
    # (it used to stop 12 hours after it started, whatever was going on, and the open app then never updated again).
    last, quiet_since = None, time.time()
    while time.time() - quiet_since < IDLE_STOP and os.path.exists(os.path.join(HERE, 'index.html')):
        if _mtime(me) != mine:                          # this file changed: the new version takes over
            time.sleep(0.6)
            mine = _mtime(me)
            if respawn(srv):
                return
        v = stamp()
        if v != last:
            quiet_since = time.time()
            # wait for a burst of saves to settle before telling the app
            time.sleep(0.6)
            v = stamp()
            try:
                snapshot()                  # the engine of brushes.js / helpers.js as it is now (a no-op if unchanged),
            except Exception:               # written before the app is told to reload
                pass
            write(v)
            last = v
        time.sleep(1.0)


if __name__ == '__main__':
    if '--print-id' in sys.argv:
        print(current_engine()[0])
    elif '--snapshot' in sys.argv:
        print(snapshot())
    elif '--fork' in sys.argv or '--diff' in sys.argv:
        flag = '--fork' if '--fork' in sys.argv else '--diff'
        i = sys.argv.index(flag)
        try:
            if i + 1 >= len(sys.argv):
                raise ForkError('usage: python autoupdate.py %s <lockKey>   (e.g. cybersigil|spire)' % flag)
            if flag == '--fork':
                fork.stale = None
                path = fork(HERE, sys.argv[i + 1])[0]
                if fork.stale:
                    sys.stderr.write('autoupdate: note: the old fork %s was stale (the key is locked to another engine now); made a new one.\n' % fork.stale)
                print(path)
            else:
                text = diff_text(HERE, sys.argv[i + 1])
                sys.stdout.write(text if text else "(no differences: the engine in brushes.js is the key's engine)\n")
        except ForkError as e:
            sys.stderr.write('autoupdate: %s\n' % e)
            sys.exit(1)
    elif '--once' in sys.argv:
        write(stamp())
    else:
        main()
