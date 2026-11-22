# Static server for the Typegen folder that also accepts POST /save/<name>.png (a data URL body) into passes/renders (snap-brain*/snap-tune* data into training-data/snap-brain).
import http.server, base64, os, sys
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, 'passes', 'renders')
BRAIN = os.path.join(ROOT, 'training-data', 'snap-brain')  # Snap brain weights / logs / tune sets go here, not with renders
class H(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *a, **k): super().__init__(*a, directory=ROOT, **k)
    def do_POST(self):
        name = os.path.basename(self.path)
        body = self.rfile.read(int(self.headers['Content-Length'])).decode()
        open(os.path.join(BRAIN if name.startswith(('snap-brain', 'snap-tune')) and not name.endswith('.png') else OUT, name), 'wb').write(base64.b64decode(body.split(',', 1)[1]))
        self.send_response(200); self.end_headers(); self.wfile.write(b'ok')
    def do_GET(self):
        # A bare app page (no ?regress) posts a fresh lock table to the running watcher and overwrites engines/locks.json.
        # The Browser pane opens the bare address by itself, so the bare address is sent on to the safe one.
        if self.path in ('/', '/index.html'):
            self.send_response(302); self.send_header('Location', '/?regress=1'); self.end_headers(); return
        super().do_GET()
    def end_headers(self):
        self.send_header('Cache-Control', 'no-store'); super().end_headers()
http.server.ThreadingHTTPServer(('127.0.0.1', int(sys.argv[1]) if len(sys.argv) > 1 else 5211), H).serve_forever()
