"""Portable source bundles for the local review library. No network or review code is run."""
from __future__ import annotations

import base64
import html
from html.parser import HTMLParser
import json
from pathlib import Path
import re
import sys
import tempfile
from types import SimpleNamespace
from urllib.parse import urlsplit

sys.dont_write_bytecode = True
import assemble  # noqa: E402
import pr_links  # noqa: E402
import pr_context  # noqa: E402
import screens  # noqa: E402

VERSION = 1
TAGS = set("header footer main section article aside nav div span p h1 h2 h3 h4 h5 h6 ul ol li dl dt dd table thead tbody tfoot tr th td pre code strong em b i s small sub sup br hr a button details summary blockquote figure figcaption kbd samp mark time".split())
VOID = {"br", "hr"}
NARRATIVE_CLASSES = set("after alts body brief-decisions brief-risks brief-users changes claims contracts decisions diagram extras gaps kind look mermaid missing none q rec refs risk-fixes sev sev-h sev-m sev-l sub tag tbl verif v-na v-not v-ran who".split())
DATA_ATTRS = {"data-toc", "data-gopen", "data-tour", "data-order", "data-fix", "data-option", "data-chosen", "data-claim"}
SECTION_IDS = {"brief", "arch", "flow", "claims", "intent", "before-merging", "after-merging"}


class NarrativeFilter(HTMLParser):
    """Reject active markup and reconstruct a conservative HTML subset."""
    def __init__(self, pr_keys=()):
        super().__init__(convert_charrefs=True)
        self.parts = []
        self.ids = set()
        self.pr_keys = set(pr_keys)

    def handle_starttag(self, tag, attrs):
        if tag not in TAGS:
            raise ValueError(f"Unsupported narrative tag: {tag}")
        out = []
        for key, value in attrs:
            if key not in {"id", "class", "title", "href", "type", "open", "colspan", "rowspan", "scope", "datetime", "start", "aria-label", "aria-hidden"} and key not in DATA_ATTRS:
                raise ValueError(f"Unsupported narrative attribute: {key}")
            if not re.fullmatch(r"[a-z][a-z0-9_-]*", key):
                raise ValueError("Invalid narrative attribute")
            value = value or ""
            if key == "id":
                section_id = value in SECTION_IDS or (value.startswith("pr-") and value[3:] in self.pr_keys)
                valid = (tag == "section" and section_id) or (tag == "li" and re.fullmatch(r"(?:risk|dec)-[0-9]+", value))
                if not valid or value in self.ids:
                    raise ValueError(f"Unsupported or duplicate narrative id: {value}")
                self.ids.add(value)
            if key == "class":
                for token in value.split():
                    if token not in NARRATIVE_CLASSES and not (token.startswith("c-") and token[2:] in self.pr_keys):
                        raise ValueError(f"Unsupported narrative class: {token}")
            if key in DATA_ATTRS:
                if key == "data-toc" and tag != "section":
                    raise ValueError("data-toc requires a section")
                if key in ("data-gopen", "data-tour", "data-order"):
                    if tag != "button":
                        raise ValueError(f"{key} requires a button")
                    if key == "data-gopen" and value not in self.pr_keys:
                        raise ValueError("data-gopen must name a PR")
                    if key == "data-order" and value not in ("top", "bottom"):
                        raise ValueError("Invalid data-order")
                    if key == "data-tour" and not re.fullmatch(r"[A-Za-z0-9_-]+", value):
                        raise ValueError("Invalid data-tour")
                if key == "data-claim" and (tag != "li" or value not in ("verified", "partly", "missing")):
                    raise ValueError("Invalid data-claim")
                if key in ("data-fix", "data-option", "data-chosen") and tag not in ("li", "p"):
                    raise ValueError(f"{key} requires a list item or paragraph")
            if key == "href":
                url = urlsplit(value)
                if re.search(r"[\x00-\x20\x7f]", value) or not (
                    value.startswith("#") or (url.scheme == "https" and url.hostname and not url.username and not url.password)
                ):
                    raise ValueError("Narrative links must be fragments or HTTPS URLs")
            if key == "type" and (tag != "button" or value != "button"):
                raise ValueError("Only button type=button is allowed")
            out.append(f' {key}="{html.escape(value, quote=True)}"')
        self.parts.append("<" + tag + "".join(out) + ">")

    def handle_startendtag(self, tag, attrs):
        self.handle_starttag(tag, attrs)
        if tag not in VOID:
            self.handle_endtag(tag)

    def handle_endtag(self, tag):
        if tag not in TAGS:
            raise ValueError(f"Unsupported narrative tag: {tag}")
        if tag not in VOID:
            self.parts.append(f"</{tag}>")

    def handle_data(self, data):
        self.parts.append(html.escape(data, quote=False))

    def handle_comment(self, data):
        if data.strip() == "review-map:graph":
            self.parts.append(assemble.MARKER)

    def handle_decl(self, decl):
        raise ValueError("Narrative declarations are not allowed")

    def unknown_decl(self, data):
        raise ValueError("Narrative declarations are not allowed")

    def handle_pi(self, data):
        raise ValueError("Narrative processing instructions are not allowed")


def clean_narrative(text, pr_keys=()):
    if not isinstance(text, str) or text.count(assemble.MARKER) != 1:
        raise ValueError("Narrative must contain one review-map:graph marker")
    parser = NarrativeFilter(pr_keys)
    parser.feed(text)
    parser.close()
    result = "".join(parser.parts)
    if result.count(assemble.MARKER) != 1:
        raise ValueError("Invalid narrative marker")
    return result


def read_json(path):
    return json.loads(Path(path).read_text(encoding="utf-8"))


def load_bundle(directory=None, *, graph=None, diffs=None, narrative=None, scenarios=None,
                title=None, lang=None, mode=None, storage_key=None, strings=None,
                screens_path=None, contexts=None, since_review=None, previous=None, spot_check=None):
    """Read trusted source locations once into a portable JSON-serializable bundle.

    A directory supplies graph(s).json, diffs.json, narrative.html and scenarios.json.
    Explicit paths override those defaults. contexts maps PR keys to context files.
    The returned bundle contains data only, including any screenshot bytes.
    """
    folder = Path(directory) if directory is not None else None
    if graph is None and folder is not None:
        graph = folder / ("graphs.json" if (folder / "graphs.json").exists() else "graph.json")
    if folder is not None:
        diffs = diffs or folder / "diffs.json"
        narrative = narrative or folder / "narrative.html"
        if scenarios is None and (folder / "scenarios.json").is_file():
            scenarios = folder / "scenarios.json"
        if strings is None and (folder / "strings.json").is_file():
            strings = folder / "strings.json"
        if screens_path is None and (folder / "screens.json").is_file():
            screens_path = folder / "screens.json"
        if since_review is None and (folder / "since-review.json").is_file():
            since_review = folder / "since-review.json"
        if previous is None and (folder / "previous.json").is_file():
            previous = folder / "previous.json"
        if contexts is None:
            contexts = {p.stem.removeprefix("context-"): p for p in folder.glob("context-*.json")}
    if not all((graph, diffs, narrative)):
        raise ValueError("graph, diffs and narrative paths are required")
    g = read_json(graph)
    scenario_data = read_json(scenarios) if scenarios is not None else None
    if scenario_data is not None and not isinstance(scenario_data, dict):
        raise ValueError("scenarios must be a JSON object")
    author_meta = scenario_data or {}
    narrative_text = Path(narrative).read_text(encoding="utf-8")
    heading = re.search(r"<h1(?:\s[^>]*)?>(.*?)</h1>", narrative_text, re.I | re.S)
    default_title = html.unescape(re.sub(r"<[^>]*>", "", heading[1])).strip() if heading else "Review map"
    bundle = {
        "version": VERSION, "graph": g, "diffs": read_json(diffs),
        "narrative": clean_narrative(narrative_text, [p["key"] for p in [*g.get("prs", []), *g.get("parents", [])]]),
        "scenarios": scenario_data,
        "title": title or author_meta.get("title") or default_title,
        "lang": lang or author_meta.get("lang") or "en",
        "mode": mode or author_meta.get("mode") or ("review" if (author_meta.get("journey") or {}).get("peer") else "self"),
        "storageKey": storage_key or author_meta.get("storageKey"), "spotCheck": assemble.attention.SPOT_DEFAULT if spot_check is None else spot_check,
        "strings": read_json(strings) if strings is not None else None,
        "previous": read_json(previous) if previous is not None else None,
        "sinceReview": read_json(since_review) if since_review is not None else None,
        "contexts": {key: pr_context.load(Path(path)) for key, path in (contexts or {}).items()},
        "screens": None,
    }
    if screens_path is not None:
        entries, _ = screens.embed(Path(screens_path))
        bundle["screens"] = entries
    if not bundle["storageKey"]:
        bundle["storageKey"] = re.sub(r"[^a-z0-9]+", "-", bundle["title"].lower()).strip("-")[:60] or "review"
    render_bundle(bundle)  # fail at import, not when a user opens the report
    return bundle


def materialize_inputs(bundle, root):
    """Write only stored inputs into a private, empty directory."""
    if not isinstance(bundle, dict) or bundle.get("version") != VERSION:
        raise ValueError("Unsupported review bundle")
    if bundle.get("mode") not in ("self", "review"):
        raise ValueError("Invalid review mode")

    def put(name, data, raw=False):
        path = root / name
        path.write_text(data if raw else json.dumps(data, ensure_ascii=False), encoding="utf-8")
        return path

    graph = put("graphs.json", bundle["graph"])
    diffs = put("diffs.json", bundle["diffs"])
    keys = [p["key"] for p in [*bundle["graph"].get("prs", []), *bundle["graph"].get("parents", [])]]
    narrative = put("narrative.html", clean_narrative(bundle["narrative"], keys), True)

    def optional(key, filename):
        return put(filename, bundle[key]) if bundle.get(key) is not None else None

    context_pairs = []
    for key, value in bundle.get("contexts", {}).items():
        if not assemble.manifest.KEY.fullmatch(key):
            raise ValueError("Invalid context key")
        context_pairs.append(f"{key}={put(f'context-{key}.json', value)}")

    screen_path = None
    if bundle.get("screens") is not None:
        rows = []
        for i, entry in enumerate(bundle["screens"]):
            row = {k: v for k, v in entry.items() if k not in ("before", "after", "stale", "prName")}
            for side in ("before", "after"):
                uri = entry.get(side)
                if uri is None:
                    row[side] = None
                    continue
                match = re.fullmatch(r"data:image/(png|jpeg|webp);base64,([A-Za-z0-9+/=]+)", uri)
                if not match:
                    raise ValueError("Invalid screenshot data")
                data = base64.b64decode(match[2], validate=True)
                name = f"screen-{i}-{side}.{match[1]}"
                (root / name).write_bytes(data)
                row[side] = name
            rows.append(row)
        screen_path = put("screens.json", {"screens": rows})
    args = SimpleNamespace(
        graph=graph, diffs=diffs, narrative=narrative, title=bundle["title"],
        lang=bundle.get("lang", "en"), mode=bundle["mode"], storage_key=bundle.get("storageKey"),
        target="local", template=assemble.DEFAULT_TEMPLATE, out=root / "unused.html", no_manifest=True, offline=True,
        strings=optional("strings", "strings.json"), previous=optional("previous", "previous.json"),
        since_review=optional("sinceReview", "since-review.json"), scenarios=optional("scenarios", "scenarios.json"),
        screens=screen_path, context=context_pairs, spot_check=bundle.get("spotCheck", assemble.attention.SPOT_DEFAULT),
    )
    return args


def render_bundle(bundle):
    """Return a full standalone HTML page. Only temporary source files are materialized."""
    with tempfile.TemporaryDirectory(prefix="review-render-") as tmp:
        args = materialize_inputs(bundle, Path(tmp))
        try:
            page, _, _, _ = assemble.render(args)
        except SystemExit as error:
            raise ValueError(str(error)) from error
        return page


def bundle_metadata(bundle):
    """Small projection for a library listing. No narrative, diffs or local paths."""
    graph = bundle["graph"]
    scenarios = bundle.get("scenarios") or {}
    contexts = bundle.get("contexts") or {}
    journey = scenarios.get("journey") or {}
    peer = journey.get("peer") if len(graph["prs"]) == 1 else None
    prs = []
    for pr in graph["prs"]:
        context = contexts.get(pr["key"]) or {}
        repo = pr.get("repo") or ""
        if not re.fullmatch(r"[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+", str(repo)):
            owner, name = context.get("owner"), context.get("repo")
            repo = f"{owner}/{name}" if isinstance(owner, str) and isinstance(name, str) else ""
        if not re.fullmatch(r"[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+", str(repo)):
            repo = ""
        number = context.get("number")
        if type(number) is not int:
            match = re.search(r"#(\d+)\b", str(pr.get("name") or "") + " " + str(pr.get("title") or ""))
            number = int(match[1]) if match else None
        prs.append({"number": number, "url": pr_links.resolve(pr, context, peer), "title": pr.get("title") or pr.get("name") or pr["key"],
                    "repo": repo, "head": pr.get("tip") or ""})
    repos = {pr["repo"] for pr in prs if pr["repo"]}
    return {
        "title": bundle["title"], "storageKey": bundle["storageKey"], "mode": bundle["mode"],
        "repository": next(iter(repos)) if len(repos) == 1 else "",
        "prs": prs, "findings": len(scenarios.get("review", [])),
        "files": sum(len(files) for files in bundle["diffs"].values() if isinstance(files, list)),
    }
