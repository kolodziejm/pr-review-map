"""CLI for the local library and its automatically managed loopback server."""
import argparse
import fcntl
import hmac
from http.client import HTTPConnection, HTTPException
import json
import os
from pathlib import Path
import re
import secrets
import sqlite3
import subprocess
import sys
import tempfile
import time
import webbrowser

from library_db import Library, library_home
from library_render import bundle_metadata, load_bundle, render_bundle
from library_server import Server, VERSION, signature


def read_instance(home):
    try:
        info = json.loads((home / "server.json").read_text())
        if (isinstance(info, dict) and type(info.get("port")) is int and 0 < info["port"] < 65536
                and re.fullmatch(r"[a-f0-9]{64}", str(info.get("secret")))):
            return info
    except (OSError, ValueError):
        pass
    return None


def request(info, method, path, headers):
    conn = HTTPConnection("127.0.0.1", info["port"], timeout=1)
    try:
        conn.request(method, path, headers=headers)
        response = conn.getresponse()
        if response.status == 200:
            return json.loads(response.read(4096))
    finally:
        conn.close()


def live_version(info):
    if not info:
        return None
    challenge = secrets.token_hex(16)
    try:
        data = request(info, "GET", "/api/health", {"X-Review-Challenge": challenge})
        if isinstance(data, dict) and hmac.compare_digest(str(data.get("proof")), signature(info["secret"], "live:" + challenge)):
            return data.get("version")
    except (OSError, ValueError, HTTPException, TypeError):
        pass
    return None


def serve(home):
    old = read_instance(home)
    library = Library(home)
    try:
        server = Server(library, old["port"] if old else 0)
    except OSError:
        server = Server(library)
    with server:
        with tempfile.NamedTemporaryFile("w", dir=home, delete=False) as temp:
            json.dump({"port": server.server_port, "secret": server.secret}, temp)
        os.replace(temp.name, home / "server.json")
        server.serve_forever(poll_interval=0.1)


def server_url(home, command):
    # Concurrent harness launches share the same process, database and port.
    with (home / "startup.lock").open("a") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX)
        info = read_instance(home)
        version = live_version(info)
        if command == "status":
            return f"http://127.0.0.1:{info['port']}/" if version else None
        if version and (command == "stop" or version != VERSION):
            request(info, "POST", "/api/shutdown", {"X-Review-Admin": signature(info["secret"], "stop")})
            for _ in range(50):
                if not live_version(info):
                    break
                time.sleep(0.05)
            else:
                raise RuntimeError("The previous server is still running.")
            version = None
        if command == "stop":
            return None
        if not version:
            proc = subprocess.Popen(
                [sys.executable, "-B", str(Path(__file__).resolve()), "_serve"],
                cwd=home, start_new_session=True, stdin=subprocess.DEVNULL,
                stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
            )
            for _ in range(150):
                time.sleep(0.05)
                info = read_instance(home)
                if live_version(info) == VERSION:
                    break
                if proc.poll() is not None:
                    raise RuntimeError("Could not start the local server. Check loopback access and library permissions.")
            else:
                raise RuntimeError("Local server startup timed out.")
        return f"http://127.0.0.1:{info['port']}/"


def source_options(parser):
    parser.add_argument("source", nargs="?", help="Review input directory or existing review ID")
    parser.add_argument("--no-open", action="store_true", help="Print the URL without opening a browser")
    parser.add_argument("--require-verification", action="store_true",
                        help="Require a validated pre-review verification history on import")
    for flag in ("graph", "diffs", "narrative", "scenarios", "title", "lang", "storage-key",
                 "strings", "since-review", "previous"):
        parser.add_argument("--" + flag)
    parser.add_argument("--mode", choices=("self", "review"))
    parser.add_argument("--screens", dest="screens_path")
    parser.add_argument("--spot-check", type=int)
    parser.add_argument("--context", dest="contexts", metavar="KEY=PATH", action="append")


def open_review(home, db, source, no_open, **kwargs):
    require_verification = kwargs.pop("require_verification", False)
    rid = None

    def require_history(bundle):
        journey = ((bundle.get("scenarios") or {}).get("journey") or {}).get("v2") or {}
        if "verificationHistory" not in journey:
            raise ValueError("--require-verification needs journey.v2.verificationHistory")
    if kwargs.get("contexts"):
        contexts = {}
        for pair in kwargs["contexts"]:
            key, _, path = pair.partition("=")
            if not key or not path or key in contexts:
                raise ValueError("Provide one --context KEY=PATH per PR.")
            contexts[key] = path
        kwargs["contexts"] = contexts
    if source and re.fullmatch("[0-9a-f]{32}", source) and not Path(source).is_dir():
        if any(value is not None for value in kwargs.values()):
            raise ValueError("An existing review ID cannot be combined with source options.")
        db.state(source)
        if require_verification:
            require_history(db.get(source))
        rid = source
    elif source or any(value is not None for value in kwargs.values()):
        bundle = load_bundle(source, **kwargs)
        from recheck import TASKS, check_coverage
        # Explicit --scenarios can point outside the source directory.
        locations = []
        if source:
            locations.append(Path(source))
        if kwargs.get("scenarios"):
            locations.append(Path(kwargs["scenarios"]).parent)
        workdirs = list(dict.fromkeys(p.resolve() for p in locations if (p / TASKS).exists()))
        if require_verification or workdirs:
            require_history(bundle)
        for directory in workdirs:
            original_spot_check = check_coverage(directory, bundle, db)
            if kwargs.get("spot_check") is None and original_spot_check is not None:
                bundle["spotCheck"] = original_spot_check
        rid = db.save(bundle, bundle_metadata(bundle))
    elif require_verification:
        raise ValueError("--require-verification needs source inputs or a review ID")
    url = server_url(home, "open") + ("reviews/" + rid if rid else "")
    print(url, flush=True)
    if not no_open:
        webbrowser.open(url)


def main():
    parser = argparse.ArgumentParser(prog="pr-review-map")
    commands = parser.add_subparsers(dest="action", required=True)
    source_options(commands.add_parser("open", help="Open the library or import a review"))
    commands.add_parser("stop")
    commands.add_parser("status")
    commands.add_parser("list").add_argument("--json", action="store_true")
    export = commands.add_parser("export")
    export.add_argument("id")
    export.add_argument("--out", type=Path, required=True)
    if sys.argv[1:] == ["_serve"]:
        serve(library_home())
        return
    opts = vars(parser.parse_args())
    command = opts.pop("action")
    try:
        home = library_home()
        if command in ("stop", "status"):
            url = server_url(home, command)
            print(url or "Stopped")
            return
        db = Library(home)
        if command == "open":
            open_review(home, db, **opts)
        elif command == "list":
            if opts["json"]:
                print(json.dumps({"reviews": db.list()}, ensure_ascii=False))
            else:
                for review in db.list():
                    print(review["id"], review["status"], review["title"], sep="\t")
        elif command == "export":
            html = render_bundle(db.get(opts["id"]))
            with opts["out"].open("x", encoding="utf-8") as file:
                file.write(html)
            print(opts["out"].resolve())
    except KeyError as error:
        parser.error(f"Review or required field not found: {error}")
    except (ValueError, TypeError, RuntimeError, OSError, sqlite3.Error, HTTPException) as error:
        parser.error(str(error))


if __name__ == "__main__":
    main()
