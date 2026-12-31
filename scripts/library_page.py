"""Web-only presentation adapter for a report served by the local library."""
import json
from pathlib import Path
import re
from urllib.parse import quote

ASSETS = Path(__file__).resolve().parents[1] / "assets" / "journey"


def _safe_json(value):
    # JSON is embedded in an inert script element, not in executable JavaScript.
    return (json.dumps(value, ensure_ascii=True, separators=(",", ":"))
            .replace("<", r"\u003c").replace(">", r"\u003e").replace("&", r"\u0026"))


def _explicit_document(page):
    """The portable viewer uses HTML's optional head/body tags.

    Add them at the viewer's stylesheet boundary before inserting the web UI.
    Do not guess for arbitrary incomplete fragments.
    """
    style_end = re.search(r"</style\s*>", page, flags=re.I)
    opening = re.search(r"<html\b[^>]*>", page, flags=re.I)
    if not opening or not style_end or opening.end() > style_end.start():
        return page
    prefix = page[:style_end.end()]
    if re.search(r"<(?:head|body)\b", prefix, flags=re.I):
        return page
    closing = list(re.finditer(r"</html\s*>", page, flags=re.I))
    if not closing:
        return page
    return (page[:opening.end()] + "<head>" + page[opening.end():style_end.end()]
            + "</head><body>" + page[style_end.end():closing[-1].start()]
            + "</body>" + page[closing[-1].start():])


def web_page(html: str, review_id: str, state: dict[str, str], revision: str, token: str, related=None) -> str:
    """Return a served view. The stored/exported HTML is left untouched."""
    html = _explicit_document(html)
    rid = quote(str(review_id), safe="")
    config = {"state": state, "revision": str(revision), "token": token,
              "stateUrl": f"/api/reviews/{rid}/state", "relatedReviews": related or []}
    js = (ASSETS / "web-review.js").read_text(encoding="utf-8")
    css = (ASSETS / "web-review.css").read_text(encoding="utf-8")
    if "</script" in js.lower():
        raise ValueError("Unexpected closing script tag in web assets")

    # The offline renderer already bundles its dependencies. Do not rewrite
    # report content, including code, screenshots or authored CSS strings.
    # Only the report-scoped storage functions use the adapter. Theme
    # preferences remain ordinary browser preferences.
    html = html.replace(
        'function load(k,d){try{var v=localStorage.getItem(KEY+k);return v==null?d:v;}catch(e){return d;}}',
        'function load(k,d){try{var v=window.reviewStore.getItem(KEY+k);return v==null?d:v;}catch(e){return d;}}',
    ).replace(
        'function save(k,v){try{localStorage.setItem(KEY+k,v);}catch(e){}}',
        '''function save(k,v){try{
      if(k==='read' && window.reviewStore.setFileProgress){
        var marks=JSON.parse(v), total=0, reviewed=0, seen=Object.create(null);
        data.prs.forEach(function(p){p.nodes.forEach(function(n){
          (DIFFS[n.id]||[]).forEach(function(f){
            var id=p.key+'\\n'+f.path;if(seen[id])return;seen[id]=true;total++;
            if(marks[p.key]&&Object.prototype.hasOwnProperty.call(marks[p.key],f.path))reviewed++;
          });
        });});
        window.reviewStore.setFileProgress({reviewed:reviewed,total:total,unit:'files'});
      }
      window.reviewStore.setItem(KEY+k,v);
    }catch(e){}}''',
    ).replace(
        "var STORE=(function(){try{var k=KEY+'probe';localStorage.setItem(k,'1');localStorage.removeItem(k);return true;}catch(e){return false;}})();",
        "var STORE=true;",
    )
    head = ('<style>' + css + '</style><script type="application/json" id="web-review-config">'
            + _safe_json(config) + '</script><script>\n' + js + '\n</script>')
    html, count = re.subn(r'(<head\b[^>]*>)', lambda m: m.group(1) + head, html, count=1, flags=re.I)
    if not count:
        raise ValueError("A complete HTML report with a head is required")
    export = f"/reviews/{rid}/export"
    bar = '''<div class="web-review-bar" aria-label="Local review library">
<a href="/" data-web-library><svg aria-hidden="true" viewBox="0 0 24 24"><path d="M20 12H4m7-7-7 7 7 7"/></svg>Library</a>
<a href="''' + export + '''" data-web-export><svg aria-hidden="true" viewBox="0 0 24 24"><path d="M12 3v12m-5-5 5 5 5-5M4 17v4h16v-4"/></svg>Export HTML</a>
<span data-web-save-status role="status" aria-live="polite" data-kind="saved">Saved locally</span>
<button type="button" data-web-retry hidden>Retry</button><button type="button" data-web-reload hidden>Reload</button>
</div><script>document.body.classList.add('web-review');</script>'''
    html, count = re.subn(r'(<body\b[^>]*>)', lambda m: m.group(1) + bar, html, count=1, flags=re.I)
    if not count:
        raise ValueError("A complete HTML report with a body is required")
    return html
