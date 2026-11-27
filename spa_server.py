import http.server
import socketserver
import os

PORT = 8082
DIRECTORY = r"C:\Users\user\.gemini\antigravity\scratch\ai-companion\frontend\dist\ai-companion-frontend\browser"

class SPAHandler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=DIRECTORY, **kwargs)

    def do_GET(self):
        # Resolve path
        path = self.translate_path(self.path)
        if not os.path.exists(path) or os.path.isdir(path) and not os.path.exists(os.path.join(path, "index.html")):
            # Fallback to index.html for Angular SPA routing
            self.path = "/index.html"
        return super().do_GET()

print(f"Starting SPA Preview Server on http://localhost:{PORT}")
with socketserver.TCPServer(("", PORT), SPAHandler) as httpd:
    httpd.serve_forever()
