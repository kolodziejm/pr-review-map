"""Private, per-user library. Store immutable review inputs separately from drafts."""
from contextlib import contextmanager
from datetime import datetime, timezone
import hashlib
import json
import os
from pathlib import Path
import sqlite3
import uuid
import zlib
import pr_links


def library_home():
    custom = os.getenv("PR_REVIEW_MAP_HOME")
    base = Path(os.getenv("XDG_DATA_HOME") or Path.home() / ".local" / "share")
    home = Path(custom) if custom else base / "pr-review-map" / "library"
    if not home.is_absolute() or home.is_symlink():
        raise ValueError("Choose an absolute, private library directory.")
    home.mkdir(mode=0o700, parents=True, exist_ok=True)
    info = home.stat()
    if info.st_uid != os.getuid() or info.st_mode & 0o077:
        raise ValueError(f"Only your user should have access to the library directory: {home}")
    return home


def now():
    return datetime.now(timezone.utc).isoformat(timespec="microseconds").replace("+00:00", "Z")


class Conflict(Exception):
    """The client edited an older version of this review."""


class Library:
    def __init__(self, home):
        self.db = home / "library.sqlite3"
        if self.db.is_symlink():
            raise ValueError("Cannot use a symlink as a review database.")
        self.db.touch(mode=0o600, exist_ok=True)
        self.db.chmod(0o600)
        with self.connect() as con:
            version = con.execute("PRAGMA user_version").fetchone()[0]
            if version > 1:
                raise ValueError("This library needs a newer version of pr-review-map.")
            if version == 0:
                con.executescript("""
                    BEGIN IMMEDIATE;
                    CREATE TABLE IF NOT EXISTS reviews (
                        id TEXT PRIMARY KEY, digest TEXT UNIQUE NOT NULL,
                        metadata TEXT NOT NULL, bundle BLOB NOT NULL,
                        created TEXT NOT NULL, updated TEXT NOT NULL,
                        state TEXT NOT NULL DEFAULT '{}', revision INTEGER NOT NULL DEFAULT 0,
                        progress TEXT NOT NULL
                    );
                    PRAGMA user_version=1;
                    COMMIT;
                """)

    @contextmanager
    def connect(self):
        con = sqlite3.connect(self.db, timeout=8)
        try:
            con.row_factory = sqlite3.Row
            with con:
                yield con
        finally:
            con.close()

    def save(self, bundle, metadata):
        data = json.dumps(bundle, ensure_ascii=False, separators=(",", ":"), allow_nan=False).encode()
        digest = hashlib.sha256(data).hexdigest()
        unit = "findings" if metadata["findings"] else "files"
        progress = {"unit": unit, "reviewed": 0, "total": metadata[unit]}
        stamp = now()
        with self.connect() as con:
            con.execute("""
                INSERT INTO reviews(id, digest, metadata, bundle, created, updated, progress)
                VALUES(?,?,?,?,?,?,?) ON CONFLICT(digest) DO UPDATE SET updated=excluded.updated
            """, (uuid.uuid4().hex, digest, json.dumps(metadata), zlib.compress(data), stamp, stamp,
                  json.dumps(progress)))
            return con.execute("SELECT id FROM reviews WHERE digest=?", (digest,)).fetchone()[0]

    def list(self):
        with self.connect() as con:
            rows = con.execute("SELECT id,metadata,created,updated,progress FROM reviews ORDER BY updated DESC").fetchall()
        entries = []
        for row in rows:
            meta = json.loads(row["metadata"])
            if any("url" not in p for p in meta.get("prs", [])):
                # Project links from the immutable source on read. Older metadata
                # alone cannot distinguish a GitHub slug from another host.
                bundle = self.get(row["id"])
                graph_prs = (bundle.get("graph") or {}).get("prs") or []
                contexts = bundle.get("contexts") or {}
                journey = (bundle.get("scenarios") or {}).get("journey") or {}
                peer = journey.get("peer") if len(graph_prs) == 1 else None
                for item, pr in zip(meta.get("prs", []), graph_prs):
                    if "url" not in item:
                        item["url"] = pr_links.resolve(pr, contexts.get(pr["key"]), peer)
            progress = json.loads(row["progress"])
            status = "not-started"
            if progress["reviewed"]:
                status = "complete" if progress["reviewed"] == progress["total"] else "in-progress"
            url = "/reviews/" + row["id"]
            entries.append({
                "id": row["id"], "title": meta["title"], "repository": meta["repository"],
                "prs": meta["prs"], "status": status, "mode": meta["mode"],
                "updatedAt": row["updated"], "createdAt": row["created"], "progress": progress,
                "reviewUrl": url, "resumeUrl": url, "exportUrl": url + "/export",
            })
        return entries

    def related(self, rid):
        """Other immutable snapshots sharing an identified PR, without private draft data."""
        def identities(prs):
            # A canonical URL identifies both the repository and the PR.
            # Unidentified PR numbers must never connect unrelated snapshots.
            return {url.casefold() for pr in prs if (url := pr_links.pull_url(pr.get("url")))}

        entries = self.list()
        current = next((r for r in entries if r["id"] == rid), None)
        if current is None:
            raise KeyError(rid)
        keys = identities(current["prs"])
        return [{k: entry[k] for k in ("id", "title", "reviewUrl", "createdAt", "updatedAt", "prs")}
                for entry in entries if entry["id"] != rid and keys & identities(entry["prs"])]

    def get(self, rid):
        with self.connect() as con:
            row = con.execute("SELECT bundle FROM reviews WHERE id=?", (rid,)).fetchone()
        if row is None:
            raise KeyError(rid)
        return json.loads(zlib.decompress(row["bundle"]))

    def state(self, rid):
        with self.connect() as con:
            row = con.execute("SELECT state,revision FROM reviews WHERE id=?", (rid,)).fetchone()
        if row is None:
            raise KeyError(rid)
        return {"state": json.loads(row["state"]), "revision": str(row["revision"])}

    def put_state(self, rid, payload):
        if not isinstance(payload, dict) or not isinstance(payload.get("revision"), str):
            raise ValueError("Expected a revision.")
        state, progress = payload.get("state"), payload.get("progress")
        if not isinstance(state, dict) or not all(isinstance(k, str) and isinstance(v, str)
                                                for k, v in state.items()):
            raise ValueError("Invalid review state.")
        if progress is not None:
            if (not isinstance(progress, dict) or set(progress) != {"unit", "total", "reviewed"}
                    or progress["unit"] not in ("findings", "files")
                    or any(type(progress[k]) is not int for k in ("reviewed", "total"))
                    or not 0 <= progress["reviewed"] <= progress["total"]):
                raise ValueError("Invalid progress.")
        with self.connect() as con:
            con.execute("BEGIN IMMEDIATE")
            row = con.execute("SELECT revision FROM reviews WHERE id=?", (rid,)).fetchone()
            if row is None:
                raise KeyError(rid)
            if str(row["revision"]) != payload["revision"]:
                raise Conflict
            con.execute("""UPDATE reviews SET state=?,revision=revision+1,updated=?,
                           progress=coalesce(?,progress) WHERE id=?""",
                        (json.dumps(state), now(), json.dumps(progress) if progress else None, rid))
            return {"revision": str(row["revision"] + 1)}
