"""Brush locks, Task 11: the disk mirror of autoupdate.py (python -m unittest _test/test_autoupdate.py).

Everything runs on a temp copy of the app folder with an in-process server on a free port: the real watcher (its mutex,
port 47321, the real engines/ folder) is never touched.
"""
import http.client, json, struct, os, shutil, subprocess, sys, tempfile, threading, unittest, importlib.util

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
spec = importlib.util.spec_from_file_location('autoupdate', os.path.join(ROOT, 'autoupdate.py'))
au = importlib.util.module_from_spec(spec)
spec.loader.exec_module(au)

EDGE = os.environ.get('EDGE') or (r'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe' if os.name == 'nt'
    else next((p for p in map(shutil.which, ('google-chrome', 'chromium', 'microsoft-edge')) if p), '/opt/pw-browsers/chromium'))


def make_app(files=('brushes.js', 'helpers.js', 'index.html', 'locks.js', 'outline-seeds.js', 'rib-seeds.js', 'sigil-seeds.js', 'snap-brain-data.js')):
    d = tempfile.mkdtemp(prefix='tgau-')
    for f in files:
        shutil.copy(os.path.join(ROOT, f), d)
    return d


class Served:
    """A server on a free port in a thread; .request(method, path, body, headers) -> (status, headers, text)."""
    def __init__(self, root):
        self.root = root
        self.srv = au.make_server(root, '127.0.0.1', 0)
        self.port = self.srv.server_address[1]
        self.t = threading.Thread(target=self.srv.serve_forever, daemon=True)
        self.t.start()

    def request(self, method, path, body=None, headers=None, raw=None, token=True):
        c = http.client.HTTPConnection('127.0.0.1', self.port, timeout=30)
        h = {'Origin': 'null'}
        if token:                       # True: this server's token; a string: that one; False: none
            h['X-Typegen-Token'] = self.srv.token if token is True else token
        h.update(headers or {})
        data = raw if raw is not None else (json.dumps(body) if body is not None else None)
        if data is not None:
            h.setdefault('Content-Type', 'application/json')
        c.request(method, path, body=data, headers=h)
        r = c.getresponse()
        out = (r.status, dict((k.lower(), v) for k, v in r.getheaders()), r.read().decode('utf-8'))
        c.close()
        return out

    def close(self):
        self.srv.shutdown()
        self.srv.server_close()


class Base(unittest.TestCase):
    def setUp(self):
        self.root = make_app()
        self.addCleanup(shutil.rmtree, self.root, True)
        self.s = Served(self.root)
        self.addCleanup(self.s.close)

    def eng(self, name):
        return os.path.join(self.root, 'engines', name)


class Hash(unittest.TestCase):
    def test_pinned_values_match_js(self):
        # the same pinned values as _test/locks.test.js
        self.assertEqual(au.js_hash('abc'), au.js_hash('abc'))
        self.assertRegex(au.js_hash(''), r'^[0-9a-f]{16}$')
        self.assertEqual(au.js_hash(''), au_pinned('empty'))
        self.assertEqual(au.js_hash('h\u00e9llo \u2603 \U0001F600'), au_pinned('uni'))


def au_pinned(name):
    """The pinned hashes in _test/locks.test.js (one source of truth)."""
    import re
    src = open(os.path.join(ROOT, '_test', 'locks.test.js'), encoding='utf-8').read()
    return re.search(name + r"\s*:\s*'([0-9a-f]{16})'", src).group(1)


class Snapshot(unittest.TestCase):
    def test_snapshot_writes_the_engine_file_once(self):
        root = make_app()
        self.addCleanup(shutil.rmtree, root, True)
        eid, src, hsrc = au.current_engine(root)
        self.assertEqual(au.js_hash(src + hsrc), eid)
        self.assertEqual(au.snapshot(root), eid)
        p = os.path.join(root, 'engines', eid + '.js')
        self.assertTrue(os.path.exists(p))
        first = open(p, 'rb').read()
        m = os.path.getmtime(p)
        self.assertEqual(au.snapshot(root), eid)                 # idempotent: same id, the file is left alone
        self.assertEqual(open(p, 'rb').read(), first)
        self.assertEqual(os.path.getmtime(p), m)
        self.assertEqual(sorted(os.listdir(os.path.join(root, 'engines'))), [eid + '.js'])

    def test_cli_snapshot_and_print_id(self):
        root = make_app(files=('brushes.js', 'helpers.js', 'index.html', 'autoupdate.py'))
        self.addCleanup(shutil.rmtree, root, True)
        py = os.path.join(root, 'autoupdate.py')
        shutil.copy(os.path.join(ROOT, 'autoupdate.py'), py)
        def run(flag):
            r = subprocess.run([sys.executable, py, flag], capture_output=True, text=True, timeout=120)
            self.assertEqual(r.returncode, 0, r.stderr)
            return r.stdout.strip()
        pid = run('--print-id')
        self.assertFalse(os.path.exists(os.path.join(root, 'engines')), '--print-id writes nothing')
        a = run('--snapshot')
        self.assertEqual(a, pid)
        self.assertTrue(os.path.exists(os.path.join(root, 'engines', a + '.js')))
        self.assertEqual(run('--snapshot'), a)                    # again: same id, exit 0
        self.assertEqual(os.listdir(os.path.join(root, 'engines')), [a + '.js'])

    def test_engine_file_keeps_the_exact_source(self):
        root = make_app()
        self.addCleanup(shutil.rmtree, root, True)
        eid, src, hsrc = au.current_engine(root)
        au.snapshot(root)
        text = open(os.path.join(root, 'engines', eid + '.js'), encoding='ascii').read()      # ASCII only
        ns = {}
        # evaluate the two JSON string literals the way a script would
        body = text.split('= { src: ', 1)[1].rsplit(' };', 1)[0]
        got_src, got_h = json.JSONDecoder().raw_decode(body)[0], None
        rest = body[json.JSONDecoder().raw_decode(body)[1]:]
        got_h = json.loads(rest.split('helpersSrc: ', 1)[1])
        self.assertEqual(got_src, src)
        self.assertEqual(got_h, hsrc)
        self.assertEqual(au.js_hash(got_src + got_h), eid)

    def test_watcher_writes_do_not_move_the_stamp(self):
        root = make_app()
        self.addCleanup(shutil.rmtree, root, True)
        before = au.stamp(root)
        au.snapshot(root)
        os.utime(os.path.join(root, 'engines', au.current_engine(root)[0] + '.js'), (before + 500, before + 500))
        with open(os.path.join(root, 'engines', '0123456789abcdef.data.js'), 'w') as fh:
            fh.write('x')
        os.utime(os.path.join(root, 'engines', '0123456789abcdef.data.js'), (before + 900, before + 900))
        self.assertEqual(au.stamp(root), before, 'content-addressed engine files never cause a reload')
        with open(os.path.join(root, 'engines', 'forks.js'), 'w') as fh:
            fh.write('window.TG_FORKS = {};')
        os.utime(os.path.join(root, 'engines', 'forks.js'), (before + 1000, before + 1000))
        self.assertEqual(au.stamp(root), before + 1000, 'engines/forks.js (hand edited) does')


def tiny_font(family, style='Regular', weight=400):
    """A font file with only what the font list reads: a name table and an OS/2 table."""
    recs, strings = [], b''
    for nid, text in ((1, family), (2, style)):
        raw = text.encode('utf-16-be')
        recs.append(struct.pack('>6H', 3, 1, 0x409, nid, len(raw), len(strings)))
        strings += raw
    name = struct.pack('>HHH', 0, len(recs), 6 + 12 * len(recs)) + b''.join(recs) + strings
    os2 = bytearray(96)
    os2[4:6] = struct.pack('>H', weight)
    tables, pos, dirs, body = [(b'OS/2', bytes(os2)), (b'name', name)], 12 + 16 * 2, b'', b''
    for tag, data in tables:
        pad = (-len(data)) % 4
        dirs += struct.pack('>4sIII', tag, 0, pos, len(data))
        body += data + b'\x00' * pad
        pos += len(data) + pad
    return struct.pack('>IHHHH', 0x00010000, 2, 32, 1, 0) + dirs + body


class Fonts(unittest.TestCase):
    def setUp(self):
        self.dir = tempfile.mkdtemp(prefix='tg-fonts-')
        self.addCleanup(shutil.rmtree, self.dir, True)

        def files():
            out = []
            for n in sorted(os.listdir(self.dir)):
                st = os.stat(os.path.join(self.dir, n))
                out.append((os.path.join(self.dir, n), st.st_mtime_ns, st.st_size))
            return out
        self.lib = au.FontLibrary(files=files, cache='')

    def put(self, name, data):
        with open(os.path.join(self.dir, name), 'wb') as fh:
            fh.write(data)

    def test_names_weight_and_a_font_added_later(self):
        self.put('a.ttf', tiny_font('Alpha Sans', 'Bold', 700))
        self.put('junk.ttf', b'not a font at all')
        self.lib.scan()
        rev1 = self.lib.rev
        self.assertEqual([(f['f'], f['s'], f['w'], f['i'], f['v']) for f in self.lib.fonts], [('Alpha Sans', 'Bold', 700, 0, 0)])
        self.lib.scan()
        self.assertEqual(self.lib.rev, rev1, 'nothing changed: the same list, the same number')
        self.put('b.otf', tiny_font('Beta Serif'))
        self.lib.scan()
        self.assertGreater(self.lib.rev, rev1)
        self.assertEqual(sorted(f['f'] for f in self.lib.fonts), ['Alpha Sans', 'Beta Serif'])
        self.assertTrue(all(isinstance(f['p'], str) for f in self.lib.fonts))      # (each face's PostScript name, for Photoshop files)
        at = self.lib.file(self.lib.rev, [f['id'] for f in self.lib.fonts if f['f'] == 'Beta Serif'][0])
        self.assertEqual(au.font_bytes(*at), tiny_font('Beta Serif'))
        self.assertIsNone(self.lib.file(rev1, 0), 'an id from an older list is refused')

    def test_one_face_out_of_a_collection(self):
        one, two = tiny_font('Gamma', 'Light', 300), tiny_font('Gamma', 'Black', 900)
        head = struct.pack('>4sII2I', b'ttcf', 0x00010000, 2, 20, 20 + len(one))
        # (table offsets inside a collection are from the start of the file)
        def moved(font, by):
            out = bytearray(font)
            for j in range(2):
                o = struct.unpack('>I', out[12 + 16 * j + 8:12 + 16 * j + 12])[0]
                out[12 + 16 * j + 8:12 + 16 * j + 12] = struct.pack('>I', o + by)
            return bytes(out)
        self.put('g.ttc', head + moved(one, 20) + moved(two, 20 + len(one)))
        self.lib.scan()
        self.assertEqual(sorted((f['s'], f['w']) for f in self.lib.fonts), [('Black', 900), ('Light', 300)])
        black = [f['id'] for f in self.lib.fonts if f['s'] == 'Black'][0]
        self.assertEqual(au.font_bytes(*self.lib.file(self.lib.rev, black)), two)


class Endpoint(Base):
    def test_fonts_need_the_token(self):
        self.assertEqual(self.s.request('GET', '/fonts', token=False)[0], 403)
        self.assertEqual(self.s.request('GET', '/fontfile?rev=1&id=0', token=False)[0], 403)
        st, _h, body = self.s.request('GET', '/fonts')
        self.assertEqual(st, 200)
        self.assertIn('rev', json.loads(body))
        self.assertIn(self.s.request('GET', '/fontfile?rev=1&id=0')[0], (404, 409))

    def test_ping_and_cors_and_preflight(self):
        st, h, body = self.s.request('GET', '/ping')
        self.assertEqual((st, body), (200, 'ok'))
        self.assertEqual(h['access-control-allow-origin'], '*')
        self.assertEqual(h['access-control-allow-private-network'], 'true')
        st, h, body = self.s.request('OPTIONS', '/locks', headers={
            'Access-Control-Request-Method': 'POST', 'Access-Control-Request-Private-Network': 'true', 'Access-Control-Request-Headers': 'content-type'})
        self.assertEqual(st, 204)
        self.assertEqual(h['access-control-allow-origin'], '*')
        self.assertEqual(h['access-control-allow-private-network'], 'true')
        self.assertIn('POST', h['access-control-allow-methods'])
        self.assertIn('content-type', h['access-control-allow-headers'].lower())

    def test_refuses_non_localhost_binds(self):
        for host in ('0.0.0.0', '', '::', '192.168.1.5', 'localhost', 'example.com'):
            with self.assertRaises(ValueError, msg=host):
                au.make_server(self.root, host, 0)

    def test_post_locks_writes_the_cleaned_table(self):
        good = {'engine': '0123456789abcdef', 'data': 'fedcba9876543210'}
        table = {'pencil': good, 'cybersigil|blade': good, 'bad key!': good, 'x': {'engine': 'nope', 'data': good['data']}, 'y': 5}
        st, h, body = self.s.request('POST', '/locks', {'locks': table})
        self.assertEqual(st, 200, body)
        self.assertEqual(json.load(open(self.eng('locks.json'))), {'pencil': good, 'cybersigil|blade': good})
        st, _, _ = self.s.request('POST', '/locks', {'locks': {}})
        self.assertEqual(json.load(open(self.eng('locks.json'))), {})
        self.assertEqual(self.s.request('POST', '/locks', {'nope': 1})[0], 400)
        self.assertEqual(self.s.request('POST', '/locks', raw='not json')[0], 400)
        self.assertEqual(self.s.request('POST', '/locks', raw='[1]')[0], 400)
        self.assertEqual(self.s.request('POST', '/locks', raw='{"locks": NaN}')[0], 400)

    def test_post_engine_verifies_the_hash_and_never_overwrites(self):
        eid, src, hsrc = au.current_engine(self.root)
        st, _, body = self.s.request('POST', '/engine', {'id': eid, 'src': src, 'helpersSrc': hsrc})
        self.assertEqual(st, 200, body)
        self.assertEqual(json.loads(body)['wrote'], [eid + '.js'])
        self.assertEqual(open(self.eng(eid + '.js'), encoding='ascii').read(), au.engine_file_text(eid, src, hsrc))
        st, _, body = self.s.request('POST', '/engine', {'id': eid, 'src': src, 'helpersSrc': hsrc})
        self.assertEqual((st, json.loads(body)['exists']), (200, [eid + '.js']))     # again: nothing to do
        # source that does not hash to the id: refused, nothing written
        bad = src.replace('function', 'function ', 1)
        st, _, body = self.s.request('POST', '/engine', {'id': eid, 'src': bad, 'helpersSrc': hsrc})
        self.assertEqual(st, 400, body)
        # a different file already there under a (valid) id: 409, the file is untouched
        other = 'function (h) { return 1; }'
        oid = au.js_hash(other + hsrc)
        with open(os.path.join(self.root, 'engines', oid + '.js'), 'w') as fh:
            fh.write('window.TGEngines = {};\n')
        st, _, body = self.s.request('POST', '/engine', {'id': oid, 'src': other, 'helpersSrc': hsrc})
        self.assertEqual(st, 409, body)
        self.assertEqual(open(self.eng(oid + '.js')).read(), 'window.TGEngines = {};\n')

    def test_post_engine_data(self):
        text = json.dumps({'OUTLINE_SEEDS': [1, 2, 0.5], 'RIB_SEEDS': None, 'n': 'h\u00e9llo \u2603 \U0001F600'}, separators=(',', ':'), ensure_ascii=False)
        did = au.js_hash(text)
        st, _, body = self.s.request('POST', '/engine', {'dataId': did, 'json': text})
        self.assertEqual(st, 200, body)
        with open(self.eng(did + '.data.js'), 'rb') as fh:
            raw = fh.read().decode('ascii')                  # ASCII only: no encoding to get wrong in a <script> load
        self.assertEqual(json.loads(raw.split("'] = ", 1)[1].rsplit(';', 1)[0]), json.loads(text))
        node = shutil.which('node')
        if node:                                             # the script's value stringifies back to the text that was hashed
            r = subprocess.run([node, '-e', 'global.window={};eval(require("fs").readFileSync(process.argv[1],"utf8"));process.stdout.write(Buffer.from(JSON.stringify(window.TGEngineData[process.argv[2]]),"utf8"))',
                                self.eng(did + '.data.js'), did], capture_output=True, timeout=60)
            self.assertEqual(r.stdout.decode('utf-8'), text)
        self.assertEqual(self.s.request('POST', '/engine', {'dataId': did, 'json': text + ' '})[0], 400)       # not its hash
        evil = '{"a":1};alert(1);//'
        self.assertEqual(self.s.request('POST', '/engine', {'dataId': au.js_hash(evil), 'json': evil})[0], 400)
        self.assertEqual(self.s.request('POST', '/engine', {'dataId': au.js_hash('[1]'), 'json': '[1]'})[0], 400)
        have = json.loads(self.s.request('GET', '/have')[2])
        self.assertEqual(have, {'engines': [], 'data': [did]})

    def test_validation_keeps_writes_inside_engines(self):
        eid, src, hsrc = au.current_engine(self.root)
        for bad in ('../x', '..\\x', 'locks', 'forks', 'ABCDEF0123456789', '0123456789abcde', 'fork-', 'fork-../x', 'a' * 65, '', None, 5):
            st, _, body = self.s.request('POST', '/engine', {'id': bad, 'src': src, 'helpersSrc': hsrc})
            self.assertEqual(st, 400, '%r: %s' % (bad, body))
        self.assertEqual(os.listdir(os.path.join(self.root, 'engines')), ['token.js'])
        self.assertFalse(os.path.exists(os.path.join(self.root, '..', 'x.js')))
        for badsrc in (5, '', 'alert(1)', 'function (h) { return 1; } ; evil()'):
            st, _, body = self.s.request('POST', '/engine', {'id': au.js_hash(str(badsrc) + hsrc), 'src': badsrc, 'helpersSrc': hsrc})
            self.assertEqual(st, 400, '%r: %s' % (badsrc, body))
        self.assertEqual(self.s.request('POST', '/engine', {})[0], 400)
        self.assertEqual(self.s.request('POST', '/nope', {})[0], 404)
        self.assertEqual(self.s.request('GET', '/nope')[0], 404)

    def test_fork_ids_are_rejected(self):
        src = 'function (h) { return {}; }'
        st, _, body = self.s.request('POST', '/engine', {'id': 'fork-liquid-1', 'src': src, 'helpersSrc': 'function () { return {}; }'})
        self.assertEqual(st, 400, body)
        self.assertFalse(os.path.exists(self.eng('fork-liquid-1.js')))

    def test_token_is_required_everywhere_but_ping_and_options(self):
        eid, src, hsrc = au.current_engine(self.root)
        calls = [('GET', '/have', None), ('POST', '/locks', {'locks': {}}), ('POST', '/engine', {'id': eid, 'src': src, 'helpersSrc': hsrc}), ('POST', '/nope', {})]
        for tok, name in ((False, 'no token'), ('0' * 32, 'wrong token'), ('', 'empty token'), (self.s.srv.token[:-1], 'short token')):
            for m, p, b in calls:
                st, _, body = self.s.request(m, p, b, token=tok)
                self.assertEqual(st, 403, '%s %s %s: %s' % (name, m, p, body))
        self.assertEqual(self.s.request('GET', '/ping', token=False)[0:3:2], (200, 'ok'))
        self.assertEqual(self.s.request('OPTIONS', '/locks', token=False)[0], 204)
        _, h, _ = self.s.request('OPTIONS', '/locks', token=False, headers={'Access-Control-Request-Headers': 'content-type,x-typegen-token'})
        self.assertIn('x-typegen-token', h['access-control-allow-headers'].lower())
        self.assertEqual(sorted(os.listdir(os.path.join(self.root, 'engines'))), ['token.js'], 'nothing was written')
        self.assertEqual(self.s.request('GET', '/have')[0], 200)
        self.assertEqual(self.s.request('POST', '/locks', {'locks': {}})[0], 200)

    def test_token_js_is_written_fresh_and_not_stamped(self):
        text = open(self.eng('token.js'), encoding='ascii').read()
        self.assertEqual(text, "window.TG_TOKEN = '%s';\n" % self.s.srv.token)
        self.assertRegex(self.s.srv.token, r'^[0-9a-f]{32}$')
        other = Served(self.root)
        self.addCleanup(other.close)
        self.assertNotEqual(other.srv.token, self.s.srv.token, 'a new token each run')
        before = au.stamp(self.root)
        os.utime(self.eng('token.js'), (before + 700, before + 700))
        self.assertEqual(au.stamp(self.root), before, 'token.js never causes a reload')

    def test_concurrent_writes_do_not_collide(self):
        errs = []
        def w(i):
            try:
                for _ in range(15):
                    au.write_file(self.root, 'same.js', 'x%d' % i)
                    au.write_file(self.root, 'locks.json', '{}')
            except Exception as e:
                errs.append(e)
        ts = [threading.Thread(target=w, args=(i,)) for i in range(8)]
        [t.start() for t in ts]
        [t.join() for t in ts]
        self.assertEqual(errs, [])
        self.assertEqual([f for f in os.listdir(os.path.join(self.root, 'engines')) if f.endswith('.tmp')], [], 'no temp files left')
        eid, src, hsrc = au.current_engine(self.root)
        out = []
        def post():
            out.append(self.s.request('POST', '/engine', {'id': eid, 'src': src, 'helpersSrc': hsrc})[0])
        ts = [threading.Thread(target=post) for _ in range(6)]
        [t.start() for t in ts]
        [t.join() for t in ts]
        self.assertEqual(out, [200] * 6)

    def test_handler_has_a_socket_timeout(self):
        self.assertEqual(self.s.srv.RequestHandlerClass.timeout, 30)

    def test_body_size_cap(self):
        st, _, body = self.s.request('POST', '/locks', raw=' ' * (au.MAX_BODY + 1))
        self.assertEqual(st, 413)
        c = http.client.HTTPConnection('127.0.0.1', self.s.port, timeout=30)       # no Content-Length at all
        c.putrequest('POST', '/locks')
        c.putheader('Origin', 'null')
        c.putheader('X-Typegen-Token', self.s.srv.token)
        c.endheaders()
        self.assertEqual(c.getresponse().status, 411)

    def test_web_pages_and_foreign_hosts_are_refused(self):
        self.assertEqual(self.s.request('GET', '/ping', headers={'Origin': 'https://evil.example'})[0], 403)
        self.assertEqual(self.s.request('POST', '/locks', {'locks': {}}, headers={'Origin': 'https://evil.example'})[0], 403)
        self.assertEqual(self.s.request('GET', '/ping', headers={'Host': 'evil.example:%d' % self.s.port})[0], 403)
        self.assertEqual(self.s.request('GET', '/ping', headers={'Origin': 'http://localhost:5000'})[0], 200)
        self.assertFalse(os.path.exists(self.eng('locks.json')))


class Icc(unittest.TestCase):
    def test_reads_a_profile_header_and_name(self):
        import tempfile
        d = tempfile.mkdtemp()
        # a minimal CMYK output profile: 128-byte header, one 'desc' tag
        desc = b'desc' + b'\x00' * 4 + struct.pack('>I', 6) + b'Card\x00\x00'
        head = bytearray(128)
        head[12:16], head[16:20], head[36:40] = b'prtr', b'CMYK', b'acsp'
        body = bytes(head) + struct.pack('>I', 1) + struct.pack('>4sII', b'desc', 144, len(desc)) + desc
        p = os.path.join(d, 'card.icc')
        open(p, 'wb').write(body)
        self.assertEqual(au.icc_head(p), ('Card', 'CMYK', 'prtr'))
        open(os.path.join(d, 'bad.icc'), 'wb').write(b'nope')
        self.assertIsNone(au.icc_head(os.path.join(d, 'bad.icc')))
        old = au.icc_dirs
        try:
            au.icc_dirs = lambda: [d, os.path.join(d, 'missing')]
            got = au.icc_list()
        finally:
            au.icc_dirs = old
        self.assertEqual([(x['file'], x['space']) for x in got], [('card.icc', 'CMYK')])


class Clipboard(unittest.TestCase):
    def test_reads_without_error_and_only_svg(self):
        # (read-only: whatever is on the clipboard now; an SVG or None, never other content)
        got = au.clipboard_svg()
        self.assertTrue(got is None or '<svg' in got[:4096])


class Forks(unittest.TestCase):
    """Task 12: `autoupdate.py --fork <lockKey>` / `--diff <lockKey>`, run as the real CLI on a temp copy of the app."""
    KEY = 'cybersigil|spire'

    def setUp(self):
        self.root = make_app(files=('brushes.js', 'helpers.js', 'index.html', 'autoupdate.py'))
        self.addCleanup(shutil.rmtree, self.root, True)
        self.py = os.path.join(self.root, 'autoupdate.py')
        shutil.copy(os.path.join(ROOT, 'autoupdate.py'), self.py)
        self.eid = self.cli('--snapshot')[1].strip()
        self.lock({self.KEY: self.eid, 'cybersigil|bramble': self.eid})

    def cli(self, *args):
        r = subprocess.run([sys.executable, self.py] + list(args), capture_output=True, text=True, timeout=120, encoding='utf-8')
        return r.returncode, r.stdout, r.stderr

    def lock(self, table):
        with open(os.path.join(self.root, 'engines', 'locks.json'), 'w') as fh:
            json.dump({k: {'engine': e, 'data': '0123456789abcdef'} for k, e in table.items()}, fh)

    def eng(self, name):
        return os.path.join(self.root, 'engines', name)

    def test_fork_copies_the_engine_registers_it_and_prints_the_path(self):
        code, out, err = self.cli('--fork', self.KEY)
        self.assertEqual(code, 0, err)
        path = out.strip()
        self.assertEqual(os.path.normcase(path), os.path.normcase(self.eng('fork-cybersigil-spire-1.js')))
        self.assertTrue(os.path.exists(path))
        text = open(path, encoding='utf-8').read()
        self.assertIn("window.TGEngines['fork-cybersigil-spire-1'] = {", text)
        self.assertIn("id: 'fork-cybersigil-spire-1'", text)
        self.assertNotIn(self.eid, text, 'the id inside the file is the fork id')
        # the same engine source, as real code (not JSON strings)
        _, src, hsrc = au.current_engine(self.root)
        self.assertEqual(au.parse_fork_file(path), (src, hsrc))
        self.assertEqual(au.read_forks(self.root), {self.KEY: {'from': self.eid, 'to': 'fork-cybersigil-spire-1'}})
        forks = open(self.eng('forks.js'), encoding='utf-8').read()
        self.assertIn('window.TG_FORKS = {', forks)
        self.assertTrue(os.path.exists(self.eng(self.eid + '.js')), 'the snapshot is left alone')

    def test_fork_again_prints_the_same_path_and_changes_nothing(self):
        p1 = self.cli('--fork', self.KEY)[1].strip()
        os.utime(p1, (1_000_000_000, 1_000_000_000))
        forks_before = open(self.eng('forks.js'), 'rb').read()
        before = sorted(os.listdir(os.path.join(self.root, 'engines')))
        code, out, err = self.cli('--fork', self.KEY)
        self.assertEqual(code, 0, err)
        self.assertEqual(out.strip(), p1)
        self.assertEqual(sorted(os.listdir(os.path.join(self.root, 'engines'))), before, 'no new copy')
        self.assertEqual(open(self.eng('forks.js'), 'rb').read(), forks_before)
        self.assertEqual(int(os.path.getmtime(p1)), 1_000_000_000, 'the fork file was not rewritten')
        # a hand edit of the fork survives another --fork
        with open(p1, 'a', encoding='utf-8') as fh:
            fh.write('// edited\n')
        self.assertEqual(self.cli('--fork', self.KEY)[1].strip(), p1)
        self.assertTrue(open(p1, encoding='utf-8').read().endswith('// edited\n'))
        # the lock table the app mirrors names the fork once the app applied it: still the same fork
        self.lock({self.KEY: 'fork-cybersigil-spire-1'})
        self.assertEqual(self.cli('--fork', self.KEY)[1].strip(), p1)

    def test_another_key_gets_its_own_fork_and_numbers_are_the_next_free(self):
        self.cli('--fork', self.KEY)
        p2 = self.cli('--fork', 'cybersigil|bramble')[1].strip()
        self.assertTrue(p2.endswith('fork-cybersigil-bramble-1.js'))
        self.assertEqual(sorted(au.read_forks(self.root)), ['cybersigil|bramble', 'cybersigil|spire'])
        # forks.js gone but the file still there: the next fork of the key takes number 2, never overwrites
        os.unlink(self.eng('forks.js'))
        p3 = self.cli('--fork', self.KEY)[1].strip()
        self.assertTrue(p3.endswith('fork-cybersigil-spire-2.js'), p3)
        self.assertTrue(os.path.exists(self.eng('fork-cybersigil-spire-1.js')))
        self.assertEqual(au.read_forks(self.root)[self.KEY]['to'], 'fork-cybersigil-spire-2')

    def test_slug_rules(self):
        self.assertEqual(au.key_slug('cybersigil|spire'), 'cybersigil-spire')
        self.assertEqual(au.key_slug('Ribcage|Claws'), 'ribcage-claws')
        self.assertEqual(au.key_slug('my_brush.v2'), 'mybrushv2')
        self.assertRegex('fork-' + au.key_slug('x' * 80) + '-12', r'^fork-[a-z0-9-]{1,59}$')

    def test_errors_exit_1_with_a_clear_message(self):
        os.unlink(self.eng('locks.json'))
        code, out, err = self.cli('--fork', self.KEY)
        self.assertEqual(code, 1)
        self.assertIn('locks.json', err)
        self.assertIn('open Typegen', err)
        self.assertEqual(out.strip(), '')
        self.lock({'liquid': self.eid})
        code, out, err = self.cli('--fork', self.KEY)
        self.assertEqual(code, 1)
        self.assertIn('no lock for', err)
        self.assertFalse(os.path.exists(self.eng('forks.js')), 'nothing was made')
        self.assertEqual(self.cli('--fork')[0], 1, 'no key given')
        self.assertEqual(self.cli('--fork', '../evil')[0], 1)
        self.lock({self.KEY: 'abcdef0123456789'})            # the snapshot file is not on disk
        code, _, err = self.cli('--fork', self.KEY)
        self.assertEqual(code, 1)
        self.assertIn('abcdef0123456789', err)

    def test_a_fork_whose_file_is_gone_is_made_again_from_its_from(self):
        p1 = self.cli('--fork', self.KEY)[1].strip()
        os.unlink(p1)
        self.lock({self.KEY: 'fork-cybersigil-spire-1'})      # the app mirrored the fork id
        code, out, err = self.cli('--fork', self.KEY)
        self.assertEqual(code, 0, err)
        self.assertTrue(out.strip().endswith('fork-cybersigil-spire-2.js'), out)      # (forks.js reserved number 1)
        self.assertEqual(au.read_forks(self.root)[self.KEY], {'from': self.eid, 'to': 'fork-cybersigil-spire-2'})

    def test_hand_written_forks_js_is_read(self):
        with open(self.eng('forks.js'), 'w') as fh:
            fh.write("window.TG_FORKS = { 'cybersigil|bramble': { from: 'aaaaaaaaaaaaaaaa', to: 'fork-x-1' }, \"liquid\": { \"from\": \"bbbbbbbbbbbbbbbb\", \"to\": \"fork-liquid-3\" } };\n")
        self.assertEqual(au.read_forks(self.root), {'cybersigil|bramble': {'from': 'aaaaaaaaaaaaaaaa', 'to': 'fork-x-1'}, 'liquid': {'from': 'bbbbbbbbbbbbbbbb', 'to': 'fork-liquid-3'}})
        self.cli('--fork', self.KEY)           # keeps the other entries
        self.assertEqual(sorted(au.read_forks(self.root)), ['cybersigil|bramble', 'cybersigil|spire', 'liquid'])

    def test_diff_unedited_fork_edited_fork_and_snapshot_against_the_current_engine(self):
        code, out, err = self.cli('--diff', self.KEY)               # no fork yet: the locked snapshot is the current engine
        self.assertEqual(code, 0, err)
        self.assertIn('no differences', out)
        p = self.cli('--fork', self.KEY)[1].strip()
        self.assertIn('no differences', self.cli('--diff', self.KEY)[1])
        # an edit of the fork shows as a diff, fork (old side) against brushes.js now (new side)
        text = open(p, encoding='utf-8', newline='').read()
        self.assertEqual(text.count('(spire ? 0.72 : 1)'), 1)
        open(p, 'w', encoding='utf-8', newline='').write(text.replace('(spire ? 0.72 : 1)', '(spire ? 0.6 : 1)', 1))
        out = self.cli('--diff', self.KEY)[1]
        self.assertIn('--- fork-cybersigil-spire-1 (engine)', out)
        self.assertIn('+++ %s (engine, brushes.js now)' % self.eid, out)
        self.assertIn('(spire ? 0.6 : 1)', out)
        self.assertIn('(spire ? 0.72 : 1)', out)
        # and with no fork: what an unlock would change - brushes.js moved on since the lock
        os.unlink(self.eng('forks.js'))
        os.unlink(p)
        bj = open(os.path.join(self.root, 'brushes.js'), encoding='utf-8', newline='').read()
        open(os.path.join(self.root, 'brushes.js'), 'w', encoding='utf-8', newline='').write(bj.replace('(spire ? 0.72 : 1)', '(spire ? 0.5 : 1)', 1))
        out = self.cli('--diff', self.KEY)[1]
        self.assertIn('--- %s (engine)' % self.eid, out)
        self.assertIn('(spire ? 0.5 : 1)', out)
        self.assertEqual(self.cli('--diff', 'liquid')[0], 1, 'no lock for that key')

    def test_stale_entry_makes_a_new_fork_and_replaces_the_entry(self):
        p1 = self.cli('--fork', self.KEY)[1].strip()
        newer = 'abcdef0123456789'                      # the key was re-locked to a newer engine: applyForks skips the fork
        shutil.copy(self.eng(self.eid + '.js'), self.eng(newer + '.js'))
        text = open(self.eng(newer + '.js'), encoding='utf-8').read().replace(self.eid, newer)
        open(self.eng(newer + '.js'), 'w', encoding='utf-8').write(text)
        self.lock({self.KEY: newer})
        code, out, err = self.cli('--fork', self.KEY)
        self.assertEqual(code, 0, err)
        self.assertTrue(out.strip().endswith('fork-cybersigil-spire-2.js'), out)
        self.assertIn('stale', err)
        self.assertEqual(len(err.strip().splitlines()), 1)
        self.assertEqual(au.read_forks(self.root)[self.KEY], {'from': newer, 'to': 'fork-cybersigil-spire-2'})
        self.assertTrue(os.path.exists(p1), 'the old fork file is left alone')
        self.assertEqual(self.cli('--fork', self.KEY)[1].strip(), out.strip(), 'and now the new one is live')

    def test_live_entries_return_the_same_path(self):
        p1 = self.cli('--fork', self.KEY)[1].strip()
        self.lock({self.KEY: 'fork-cybersigil-spire-1'})          # the app applied the fork and mirrored it
        code, out, err = self.cli('--fork', self.KEY)
        self.assertEqual((code, out.strip(), err), (0, p1, ''))
        self.lock({self.KEY: self.eid})                           # still on `from`, file present: applyForks will move it
        code, out, err = self.cli('--fork', self.KEY)
        self.assertEqual((code, out.strip(), err), (0, p1, ''))
        self.assertEqual(sorted(au.read_forks(self.root)), [self.KEY])

    def test_ids_with_a_trailing_newline_are_rejected(self):
        self.assertIsNone(au.FORK_ID.match('fork-a\n'))
        self.assertIsNotNone(au.FORK_ID.match('fork-a'))
        self.assertIsNone(au.ID16.match('0123456789abcdef\n'))
        self.assertIsNone(au.KEY_RE.match('liquid\n'))
        self.assertEqual(au.clean_locks({'a': {'engine': 'fork-a\n', 'data': '0123456789abcdef'}, 'b': {'engine': '0123456789abcdef', 'data': '0123456789abcdef\n'}}), {})

    def test_a_fork_edit_moves_the_stamp_but_snapshot_writes_do_not(self):
        p = self.cli('--fork', self.KEY)[1].strip()
        base = au.stamp(self.root)
        old = base - 5000
        for f in (p, self.eng('forks.js')):
            os.utime(f, (old, old))
        base = au.stamp(self.root)                           # (the other files' newest time)
        self.assertLess(old, base)
        au.snapshot(self.root)
        os.utime(self.eng(self.eid + '.js'), (base + 700, base + 700))
        self.assertEqual(au.stamp(self.root), base, 'a snapshot (16-hex) write never reloads the app')
        os.utime(p, (base + 900, base + 900))
        self.assertEqual(au.stamp(self.root), base + 900, 'editing the fork does: the open app saves and reloads')
        os.utime(self.eng('forks.js'), (base + 950, base + 950))
        self.assertEqual(au.stamp(self.root), base + 950, 'so does forks.js')
        self.assertNotIn('engines', au.SKIP_DIRS, 'autoupdate.py watches engines/')


class ForkEndpoint(Base):
    def test_lock_table_may_name_a_fork_but_engines_are_still_16_hex(self):
        d = '0123456789abcdef'
        st, _, body = self.s.request('POST', '/locks', {'locks': {'cybersigil|spire': {'engine': 'fork-cybersigil-spire-1', 'data': d},
                                                                   'a': {'engine': 'fork-Bad', 'data': d}, 'b': {'engine': 'fork-' + 'a' * 60, 'data': d},
                                                                   'c': {'engine': 'fork-ok', 'data': 'fork-ok'}}})
        self.assertEqual(st, 200, body)
        self.assertEqual(json.load(open(self.eng('locks.json'))), {'cybersigil|spire': {'engine': 'fork-cybersigil-spire-1', 'data': d}})
        src = 'function (h) { return {}; }'
        st, _, body = self.s.request('POST', '/engine', {'id': 'fork-cybersigil-spire-1', 'src': src, 'helpersSrc': 'function () { return {}; }'})
        self.assertEqual(st, 400, body)

    def test_post_locks_writes_forks_applied_cleaned(self):
        # final fix 1: the app sends the forks each key already had; the server keeps them in engines/forks-applied.json
        d = '0123456789abcdef'
        table = {'cybersigil|spire': {'engine': d, 'data': d}}
        applied = {'cybersigil|spire': 'fork-cybersigil-spire-1', 'liquid': 'fork-liquid-2', 'bad key!': 'fork-x', 'pencil': 'Fork_1', 'x': 5}
        st, _, body = self.s.request('POST', '/locks', {'locks': table, 'forksApplied': applied})
        self.assertEqual(st, 200, body)
        self.assertEqual(json.load(open(self.eng('forks-applied.json'))), {'cybersigil|spire': 'fork-cybersigil-spire-1', 'liquid': 'fork-liquid-2'})
        self.assertEqual(au.read_applied(self.root), {'cybersigil|spire': 'fork-cybersigil-spire-1', 'liquid': 'fork-liquid-2'})
        # an app from before forksApplied sends none: the file is left alone; a bad value is refused
        st, _, _ = self.s.request('POST', '/locks', {'locks': table})
        self.assertEqual(st, 200)
        self.assertEqual(json.load(open(self.eng('forks-applied.json')))['liquid'], 'fork-liquid-2')
        self.assertEqual(self.s.request('POST', '/locks', {'locks': table, 'forksApplied': [1]})[0], 400)
        st, _, _ = self.s.request('POST', '/locks', {'locks': table, 'forksApplied': {}})
        self.assertEqual(json.load(open(self.eng('forks-applied.json'))), {})
        # .json: not stamped, so it never reloads the app
        self.assertFalse(au.APPLIED_NAME.endswith(au.WATCH_EXT))


class ForksApplied(unittest.TestCase):
    """final fix 1: --fork reads engines/forks-applied.json (the app applies a fork to a key once). Forks' set-up, not its tests."""
    KEY, setUp, cli, lock, eng = Forks.KEY, Forks.setUp, Forks.cli, Forks.lock, Forks.eng

    def applied(self, v):
        with open(self.eng('forks-applied.json'), 'w') as fh:
            json.dump(v, fh)

    def test_a_key_relocked_off_its_fork_onto_from_is_stale(self):
        p1 = self.cli('--fork', self.KEY)[1].strip()
        self.applied({self.KEY: 'fork-cybersigil-spire-1'})        # the app applied it, then the user locked the key again
        self.lock({self.KEY: self.eid})                             # ... onto the current engine, which is the fork's `from`
        code, out, err = self.cli('--fork', self.KEY)
        self.assertEqual(code, 0, err)
        self.assertTrue(out.strip().endswith('fork-cybersigil-spire-2.js'), out)
        self.assertIn('stale', err)
        self.assertEqual(au.read_forks(self.root)[self.KEY], {'from': self.eid, 'to': 'fork-cybersigil-spire-2'})
        self.assertTrue(os.path.exists(p1))
        # the new fork has not been applied yet: it is live, the same path again
        self.assertEqual(self.cli('--fork', self.KEY)[1].strip(), out.strip())

    def test_not_yet_applied_or_applied_and_on_the_fork_is_live(self):
        p1 = self.cli('--fork', self.KEY)[1].strip()
        self.applied({'liquid': 'fork-liquid-1'})                  # another key's record: this key not applied yet
        self.assertEqual(self.cli('--fork', self.KEY), (0, p1 + '\n', ''))
        self.applied({self.KEY: 'fork-cybersigil-spire-1'})
        self.lock({self.KEY: 'fork-cybersigil-spire-1'})
        self.assertEqual(self.cli('--fork', self.KEY), (0, p1 + '\n', ''))
        self.applied({self.KEY: 'fork-cybersigil-spire-0'})        # an older fork recorded: this one still applies once
        self.lock({self.KEY: self.eid})
        self.assertEqual(self.cli('--fork', self.KEY), (0, p1 + '\n', ''))

    def test_forks_js_header_says_how_to_go_back(self):
        self.cli('--fork', self.KEY)
        text = open(self.eng('forks.js'), encoding='utf-8').read()
        self.assertIn('To go back, unlock or lock the key in Typegen.', text)
        self.assertNotIn('Delete an entry', text)

    def test_missing_lock_table_message_names_the_old_watcher(self):
        os.unlink(self.eng('locks.json'))
        code, _, err = self.cli('--fork', self.KEY)
        self.assertEqual(code, 1)
        self.assertIn('close Typegen, end any old background watcher (pythonw) from before this feature, then open Typegen with Typegen.bat once', err)


@unittest.skipUnless(os.path.exists(EDGE), 'Edge not found')
class EdgeFromFile(Base):
    """The real thing: a page loaded from file:// (Origin null) with locks.js, locking a brush, mirrors to the endpoint."""
    PAGE = """<!doctype html><meta charset="utf-8"><pre id="out">wait</pre>
%s
<script>
(async () => {
  const out = [];
  try {
    const font = { brushes: [{ id: 'pencil', nodes: [] }, { id: 'liquid', nodes: [] }], locks: Object.create(null) };
    Locks.attach(() => font);
    Locks.setDisk(%r);
    Locks.lock('pencil'); Locks.lock('liquid');
    out.push('status0=' + Locks.diskStatus);
    const ok = await Locks.syncToDisk();
    out.push('ok=' + ok, 'status=' + Locks.diskStatus, 'id=' + Locks.current().engine.id);
    Locks.setDisk('http://127.0.0.1:1');
    out.push('dead=' + await Locks.syncToDisk(), 'deadStatus=' + Locks.diskStatus);
  } catch (e) { out.push('ERROR ' + e); }
  document.getElementById('out').textContent = out.join('\\n');
})();
</script>"""

    def test_file_page_can_reach_the_endpoint(self):
        scripts = '\n'.join('<script src="%s"></script>' % f for f in ('engines/token.js', 'outline-seeds.js', 'rib-seeds.js', 'sigil-seeds.js', 'snap-brain-data.js', 'helpers.js', 'brushes.js', 'locks.js'))
        page = os.path.join(self.root, 'disk.html')
        open(page, 'w', encoding='utf-8').write(self.PAGE % (scripts, 'http://127.0.0.1:%d' % self.s.port))
        prof = tempfile.mkdtemp(prefix='tgau-edge-')
        self.addCleanup(shutil.rmtree, prof, True)
        r = subprocess.run([EDGE, '--headless=new', '--edge-skip-compat-layer-relaunch', '--disable-gpu', '--allow-file-access-from-files', '--no-first-run', '--user-data-dir=' + prof,
                            '--virtual-time-budget=60000', '--dump-dom', 'file:///' + page.replace('\\', '/')],
                           capture_output=True, text=True, timeout=200, encoding='utf-8')
        import re, html
        m = re.search(r'<pre id="out">([\s\S]*?)</pre>', r.stdout)
        self.assertTrue(m, r.stdout[:500] + r.stderr[:500])
        out = html.unescape(m.group(1))
        eid = au.current_engine(self.root)[0]
        self.assertIn('status0=not synced to disk', out)
        self.assertIn('ok=true', out, out)
        self.assertIn('status=synced', out)
        self.assertIn('id=' + eid, out)
        self.assertIn('dead=false', out)
        self.assertIn('deadStatus=not synced to disk', out)
        locks = json.load(open(self.eng('locks.json')))
        self.assertEqual(sorted(locks), ['liquid', 'pencil'])
        self.assertEqual(locks['pencil']['engine'], eid)
        self.assertTrue(os.path.exists(self.eng(eid + '.js')))
        self.assertTrue(os.path.exists(self.eng(locks['pencil']['data'] + '.data.js')))


if __name__ == '__main__':
    unittest.main()
