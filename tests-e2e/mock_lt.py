import json, re
from http.server import BaseHTTPRequestHandler, HTTPServer
from urllib.parse import parse_qs
RULES = {'conserteza': ['com certeza'], 'nivel': ['nível'], 'fui na': ['fui à', 'fui a']}
class H(BaseHTTPRequestHandler):
    def _cors(self):
        self.send_header('Access-Control-Allow-Origin', '*')
        self.send_header('Access-Control-Allow-Headers', '*')
    def do_OPTIONS(self):
        self.send_response(204); self._cors(); self.end_headers()
    def do_POST(self):
        n = int(self.headers.get('Content-Length', 0))
        text = parse_qs(self.rfile.read(n).decode())['text'][0]
        ms = []
        for w, reps in RULES.items():
            for m in re.finditer(re.escape(w), text):
                ms.append({'offset': m.start(), 'length': len(w), 'message': 'Possível erro: ' + w,
                           'replacements': [{'value': r} for r in reps],
                           'rule': {'id': 'MOCK', 'issueType': 'misspelling' if w != 'fui na' else 'grammar'}})
        ms.sort(key=lambda x: x['offset'])
        body = json.dumps({'matches': ms}).encode()
        self.send_response(200); self._cors(); self.send_header('Content-Type', 'application/json'); self.end_headers(); self.wfile.write(body)
    def log_message(self, *a): pass
HTTPServer(('127.0.0.1', 8010), H).serve_forever()
