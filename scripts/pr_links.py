"""Resolve GitHub pull request links without exposing remote credentials."""
import re
from urllib.parse import urlsplit

PART = r"[A-Za-z0-9_][A-Za-z0-9_.-]*"
SLUG = re.compile(rf"({PART})/({PART})")
PULL = re.compile(rf"/({PART})/({PART})/pull/([1-9][0-9]*)/?")
NUMBER = re.compile(r"(?<![\w/])#([1-9][0-9]*)\b")


def pull_url(value):
    """Accept only a canonical HTTPS GitHub pull request URL."""
    if not isinstance(value, str) or not value.startswith("https://github.com/"):
        return ""
    try:
        url = urlsplit(value)
        match = PULL.fullmatch(url.path)
        if url.netloc != "github.com" or url.query or url.fragment or not match:
            return ""
    except ValueError:
        return ""
    if any(part in (".", "..") for part in match.groups()[:2]):
        return ""
    return f"https://github.com/{match[1]}/{match[2]}/pull/{match[3]}"


def github_origin(remote):
    """Return owner/repo only for GitHub HTTPS or SSH remotes."""
    if not isinstance(remote, str):
        return ""
    remote = remote.strip()
    match = re.fullmatch(r"(?:git@)?github\.com:([^?#]+)", remote, re.I)
    if match:
        path = match[1]
    else:
        try:
            url = urlsplit(remote)
            if (url.scheme not in ("https", "ssh") or url.hostname != "github.com"
                    or url.port is not None or url.query or url.fragment):
                return ""
            path = url.path.removeprefix("/")
        except ValueError:
            return ""
    path = path.removesuffix("/").removesuffix(".git")
    return path if SLUG.fullmatch(path) and all(p not in (".", "..") for p in path.split("/")) else ""


def named_number(pr):
    # Only a single unambiguous explicit PR number in its display name.
    matches = set(NUMBER.findall(str(pr.get("name") or "")))
    return next(iter(matches)) if len(matches) == 1 else ""


def resolve(pr, context=None, peer=None):
    """Resolve explicit URLs first, then a captured GitHub identity."""
    number = named_number(pr)
    for source in (context, peer, pr):
        value = (source or {}).get("url")
        url = pull_url(value)
        if value and not url:
            return ""
        if url and number and url.rsplit("/", 1)[1] != number:
            return ""
        if url:
            return url
    # Old maps stored only the GitHub-style slug and exact #number. Keep this
    # compatibility for old maps. New graphs always record url, including "".
    if "url" not in pr and re.fullmatch(r"#[1-9][0-9]*", str(pr.get("name") or "")):
        repo = str(pr.get("repo") or "")
        if number and SLUG.fullmatch(repo):
            return pull_url(f"https://github.com/{repo}/pull/{number}")
    return ""
