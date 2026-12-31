"""Loopback HTTP interface to a local review library. Imports are CLI-only."""
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import hmac
import json
from pathlib import Path
import re
import secrets
from urllib.parse import urlsplit

from library_db import Conflict
from library_page import web_page
from library_render import render_bundle


ROOT = Path(__file__).resolve().parents[1]
ASSETS = ROOT / "assets" / "library"
VERSION = (ROOT / "VERSION").read_text().strip()
TYPES = {"/": ("index.html", "text/html"),
         "/assets/library/library.js": ("library.js", "text/javascript"),
         "/assets/library/library.css": ("library.css", "text/css")}
MAX_STATE = 8 * 1024 * 1024
POLICY = ("default-src 'none'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; "
          "img-src 'self' data: blob:; font-src 'self' data:; frame-src 'self' about: blob:; "
          "frame-ancestors 'self'; connect-src 'self'; base-uri about:; form-action 'none'")


def signature(secret, text):
    return hmac.digest(secret.encode(), text.encode(), "sha256").hex()


class Server(ThreadingHTTPServer):
    daemon_threads = True

    def __init__(self, library, port=0):
        self.library = library
        self.secret = secrets.token_hex(32)
        super().__init__(("127.0.0.1", port), Handler)
        self.host = f"127.0.0.1:{self.server_port}"


class Handler(BaseHTTPRequestHandler):
    def setup(self):
        super().setup()
        self.connection.settimeout(15)

    def log_message(self, *args):
        # Do not log request paths, tokens or review content.
        pass

    def reply(self, status, content, mime="application/json", attachment=None):
        if mime == "application/json":
            content = json.dumps(content).encode()
        elif isinstance(content, str):
            content = content.encode()
        self.send_response(status)
        self.send_header("Content-Type", mime + "; charset=utf-8")
        self.send_header("Content-Length", str(len(content)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("Referrer-Policy", "no-referrer")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Cross-Origin-Resource-Policy", "same-origin")
        self.send_header("Content-Security-Policy", POLICY)
        if attachment:
            self.send_header("Content-Disposition", f'attachment; filename="{attachment}"')
        self.end_headers()
        self.wfile.write(content)

    def allowed(self):
        origin = "http://" + self.server.host
        if self.headers.get_all("Host") != [self.server.host]:
            return False
        if self.headers.get("Origin", origin) != origin:
            return False
        if self.headers.get("Sec-Fetch-Site") in ("cross-site", "same-site"):
            return (self.command == "GET" and self.headers.get("Sec-Fetch-Mode") == "navigate"
                    and self.headers.get("Sec-Fetch-Dest") == "document")
        return True

    def dispatch(self):
        try:
            if not self.allowed():
                return self.reply(403, {"error": "Local requests only."})
            return self.route(urlsplit(self.path).path)
        except (ConnectionError, TimeoutError):
            return
        except KeyError:
            self.reply(404, {"error": "Review not found."})
        except Conflict:
            self.reply(409, {"error": "A newer draft exists. Reload before editing."})
        except (ValueError, RecursionError):
            self.reply(400, {"error": "Invalid review data."})
        except (SystemExit, Exception):
            self.reply(500, {"error": "Unable to process this review."})

    do_GET = do_PUT = do_POST = dispatch

    def route(self, path):
        db, secret = self.server.library, self.server.secret
        if self.command == "GET":
            if path in TYPES:
                name, mime = TYPES[path]
                return self.reply(200, (ASSETS / name).read_bytes(), mime)
            if path == "/api/health":
                challenge = self.headers.get("X-Review-Challenge", "")
                if not re.fullmatch(r"[a-f0-9]{32}", challenge):
                    return self.reply(403, {"error": "Missing challenge."})
                return self.reply(200, {"version": VERSION, "proof": signature(secret, "live:" + challenge)})
            if path == "/api/reviews":
                return self.reply(200, {"reviews": db.list()})
            if match := re.fullmatch(r"/reviews/([0-9a-f]{32})(/export)?", path):
                rid = match[1]
                page = render_bundle(db.get(rid))
                if match[2]:
                    return self.reply(200, page, "text/html", f"review-{rid[:10]}.html")
                token = signature(secret, "edit:" + rid)
                return self.reply(200, web_page(page, rid, token=token, related=db.related(rid), **db.state(rid)), "text/html")
        if self.command == "POST" and path == "/api/shutdown":
            if not secrets.compare_digest(self.headers.get("X-Review-Admin", ""), signature(secret, "stop")):
                return self.reply(403, {"error": "Requires local administrator token."})
            self.reply(200, {"stopping": True})
            self.server.shutdown()
            return
        if match := re.fullmatch(r"/api/reviews/([0-9a-f]{32})/state", path):
            rid = match[1]
            if self.command == "GET":
                return self.reply(200, db.state(rid))
            if self.command == "PUT":
                if not secrets.compare_digest(self.headers.get("X-Review-Token", ""), signature(secret, "edit:" + rid)):
                    return self.reply(403, {"error": "Reopen the review to save changes."})
                if self.headers.get_content_type() != "application/json":
                    return self.reply(415, {"error": "JSON required."})
                size = int(self.headers.get("Content-Length", "-1"))
                if not 0 < size <= MAX_STATE:
                    return self.reply(413, {"error": "Invalid review size."})
                body = json.loads(self.rfile.read(size).decode())
                return self.reply(200, db.put_state(rid, body))
        self.reply(404, {"error": "Not found."})
