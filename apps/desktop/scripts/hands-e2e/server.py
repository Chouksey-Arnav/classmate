# Test page + event log for the real-Mac hands test (.github/workflows/desktop-hands-e2e.yml).
# Serves the page on 127.0.0.1:8765. The page reports what it saw (clicks, typing, drags, scrolls, where its parts are)
# to this server, which appends every event to events.jsonl, so the check reads what the page itself received.
import json, sys, time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlparse, parse_qs

LOG = sys.argv[1] if len(sys.argv) > 1 else 'events.jsonl'
layouts = {}

PAGE = """<!doctype html><html><head><meta charset="utf-8"><title>Classmate hands test</title>
<style>
 body { font: 18px -apple-system, sans-serif; margin: 24px; }
 #button, #next { display: inline-block; width: 320px; height: 70px; line-height: 70px; text-align: center; font-size: 22px; }
 #button { background: #4F7A62; color: white; border: 0; border-radius: 10px; }
 #field { width: 420px; height: 44px; font-size: 20px; margin-top: 18px; display: block; }
 #drag { width: 120px; height: 80px; background: #D85934; color: white; margin-top: 18px; position: relative; user-select: none; line-height: 80px; text-align: center; }
 .tall { height: 2400px; background: linear-gradient(#fff, #eee); }
</style></head><body>
<a id="next" href="/next">Next page</a><br>
<button id="button">Count my clicks</button>
<input id="field" aria-label="Your answer" placeholder="Your answer">
<div id="drag">Drag me</div>
<div class="tall"></div>
<script>
 const B = new URLSearchParams(location.search).get('b') || '?';
 document.getElementById('next').href = '/next?b=' + B;
 const send = (type, data) => fetch('/event', { method: 'POST', body: JSON.stringify({ b: B, type, ...data }) }).catch(() => {});
 const box = (id) => { const r = document.getElementById(id).getBoundingClientRect();
   const top = window.screenY + (window.outerHeight - window.innerHeight), left = window.screenX + (window.outerWidth - window.innerWidth) / 2;
   return { x: Math.round(left + r.left), y: Math.round(top + r.top), w: Math.round(r.width), h: Math.round(r.height) }; };
 const layout = () => fetch('/layout?b=' + B, { method: 'POST', body: JSON.stringify({ next: box('next'), button: box('button'), field: box('field'), drag: box('drag'),
   window: { screenX, screenY, outerWidth, outerHeight, innerWidth, innerHeight, dpr: devicePixelRatio } }) }).catch(() => {});
 addEventListener('load', () => setTimeout(layout, 300));
 document.getElementById('button').addEventListener('click', (e) => send('click', { trusted: e.isTrusted, x: e.screenX, y: e.screenY, detail: e.detail, meta: e.metaKey }));
 document.getElementById('field').addEventListener('input', (e) => send('input', { value: e.target.value, trusted: e.isTrusted }));
 document.getElementById('field').addEventListener('focus', (e) => send('focus', {}));
 addEventListener('keydown', (e) => { if (e.metaKey) send('shortcut', { key: e.key, trusted: e.isTrusted }); if (e.key === 'Tab') send('tab', { meta: e.metaKey, shift: e.shiftKey, alt: e.altKey, ctrl: e.ctrlKey }); });
 addEventListener('click', (e) => { if (e.target.id !== 'button') send('anyclick', { meta: e.metaKey, id: e.target.id || e.target.tagName }); }, true);
 const d = document.getElementById('drag'); let start = null, moves = 0;
 d.addEventListener('mousedown', (e) => { start = { x: e.screenX, y: e.screenY }; moves = 0; send('dragstart', { x: e.screenX, y: e.screenY, trusted: e.isTrusted }); });
 addEventListener('mousemove', (e) => { if (start && e.buttons) { moves++; d.style.left = (e.screenX - start.x) + 'px'; } });
 addEventListener('mouseup', (e) => { if (start) { send('dragend', { dx: e.screenX - start.x, dy: e.screenY - start.y, moves, trusted: e.isTrusted }); start = null; } });
 let st = null; addEventListener('scroll', () => { clearTimeout(st); st = setTimeout(() => send('scroll', { y: Math.round(scrollY) }), 200); });
</script></body></html>"""

NEXT = """<!doctype html><html><head><title>Next page</title></head><body><h1>Next page</h1><p>You got here.</p>
<script>fetch('/event', { method: 'POST', body: JSON.stringify({ b: new URLSearchParams(location.search).get('b') || (document.referrer.match(/b=(\\w+)/) || [])[1] || '?', type: 'nav' }) });</script></body></html>"""

def log(o):
    o['t'] = time.time()
    with open(LOG, 'a') as f: f.write(json.dumps(o) + '\n')

class H(BaseHTTPRequestHandler):
    def log_message(self, *a): pass
    def send(self, code, body, ctype='text/html'):
        b = body.encode() if isinstance(body, str) else body
        self.send_response(code); self.send_header('Content-Type', ctype); self.send_header('Cache-Control', 'no-store')
        self.send_header('Content-Length', str(len(b))); self.end_headers(); self.wfile.write(b)
    def do_GET(self):
        u = urlparse(self.path); q = parse_qs(u.query)
        if u.path == '/': return self.send(200, PAGE)
        if u.path == '/next': return self.send(200, NEXT)
        if u.path == '/layout':
            l = layouts.get((q.get('b') or ['?'])[0])
            return self.send(200 if l else 404, json.dumps(l or {}), 'application/json')
        self.send(404, 'no')
    def do_POST(self):
        u = urlparse(self.path); q = parse_qs(u.query)
        body = self.rfile.read(int(self.headers.get('Content-Length') or 0)).decode() or '{}'
        try: data = json.loads(body)
        except Exception: data = {}
        if u.path == '/layout':
            b = (q.get('b') or ['?'])[0]; layouts[b] = data; log({'b': b, 'type': 'layout', **data})
        elif u.path == '/event': log(data)
        self.send(200, 'ok', 'text/plain')

ThreadingHTTPServer(('127.0.0.1', 8765), H).serve_forever()
