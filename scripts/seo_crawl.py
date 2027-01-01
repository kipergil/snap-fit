#!/usr/bin/env python3
"""SEO crawl: reads a sitemap and checks every URL in it. Standard library only.

Usage: python3 scripts/seo_crawl.py [BASE_URL] [--json]
  BASE_URL defaults to https://www.snapsteal.xyz (use http://localhost:3000 for a local run).
Exits 1 when it finds an error (non-200, noindex in sitemap, bad JSON-LD, missing/multiple H1, broken link).
"""
import json, re, sys, urllib.request, urllib.parse, urllib.error
from html.parser import HTMLParser

TITLE_MAX, DESC_MAX, BIG_HTML = 60, 155, 250_000
UA = "SnapStealSEOCrawl/1.0"


def fetch(url, method="GET"):
    req = urllib.request.Request(url, method=method, headers={"User-Agent": UA})
    try:
        with urllib.request.urlopen(req, timeout=30) as r:
            return r.status, dict(r.headers), r.read().decode("utf-8", "replace") if method == "GET" else ""
    except urllib.error.HTTPError as e:
        return e.code, dict(e.headers or {}), ""
    except Exception as e:  # network error
        return 0, {}, str(e)


class Page(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.title, self.desc, self.canonical, self.robots, self.lang = "", None, None, "", None
        self.h1, self.ld, self.links, self.text = 0, [], set(), []
        self._in = None
        self._skip = 0
        self._buf = []

    def handle_starttag(self, tag, a):
        a = dict(a)
        if tag == "html":
            self.lang = a.get("lang")
        elif tag == "title":
            self._in, self._buf = "title", []
        elif tag == "meta":
            n = (a.get("name") or "").lower()
            if n == "description":
                self.desc = a.get("content") or ""
            elif n == "robots":
                self.robots = (a.get("content") or "").lower()
        elif tag == "link" and (a.get("rel") or "").lower() == "canonical":
            self.canonical = a.get("href")
        elif tag == "h1":
            self.h1 += 1
        elif tag == "script" and (a.get("type") or "").lower() == "application/ld+json":
            self._in, self._buf = "ld", []
        elif tag == "a" and a.get("href"):
            self.links.add(a["href"])
        if tag in ("script", "style", "template") and self._in != "ld":
            self._skip += 1

    def handle_endtag(self, tag):
        if tag == "title" and self._in == "title":
            self.title, self._in = "".join(self._buf).strip(), None
        elif tag == "script" and self._in == "ld":
            self.ld.append("".join(self._buf))
            self._in = None
        elif tag in ("script", "style", "template") and self._skip:
            self._skip -= 1

    def handle_data(self, d):
        if self._in:
            self._buf.append(d)
        elif not self._skip:
            self.text.append(d)


def ld_types(raw):
    def walk(o, out):
        if isinstance(o, dict):
            t = o.get("@type")
            if t:
                out += t if isinstance(t, list) else [t]
            for v in o.values():
                walk(v, out)
        elif isinstance(o, list):
            for v in o:
                walk(v, out)
        return out
    try:
        return walk(json.loads(raw), []), None
    except Exception as e:
        return [], str(e)


def sitemap_urls(base):
    st, _, body = fetch(base.rstrip("/") + "/sitemap.xml")
    if st != 200:
        sys.exit(f"sitemap.xml returned {st}")
    return re.findall(r"<loc>([^<]+)</loc>", body)


def main():
    args = [a for a in sys.argv[1:] if not a.startswith("--")]
    base = (args[0] if args else "https://www.snapsteal.xyz").rstrip("/")
    urls = sitemap_urls(base)
    # The sitemap carries the live domain; map it onto the base being crawled.
    live = re.match(r"https?://[^/]+", urls[0]).group(0) if urls else base
    rows, errors, warns, seen_links = [], [], [], {}
    for loc in urls:
        url = base + loc[len(live):] if loc.startswith(live) else loc
        st, hdr, html = fetch(url)
        p = Page()
        p.feed(html)
        words = len(re.findall(r"\w+", " ".join(p.text)))
        types, bad = [], []
        for raw in p.ld:
            t, err = ld_types(raw)
            types += t
            if err:
                bad.append(err)
        xrobots = (hdr.get("X-Robots-Tag") or hdr.get("x-robots-tag") or "").lower()
        row = dict(url=loc, status=st, title=p.title, title_len=len(p.title), desc_len=len(p.desc or ""),
                   desc=p.desc, h1=p.h1, canonical=p.canonical, robots=p.robots or xrobots, lang=p.lang,
                   jsonld=sorted(set(types)), jsonld_errors=bad, html_kb=round(len(html.encode()) / 1024, 1), words=words)
        rows.append(row)
        for h in p.links:
            u = urllib.parse.urljoin(url, h)
            if u.startswith(base) and "#" not in h[:1]:
                seen_links.setdefault(u.split("#")[0], loc)
        if st != 200: errors.append(f"{loc}: status {st}")
        if "noindex" in row["robots"]: errors.append(f"{loc}: noindex but listed in the sitemap")
        if p.h1 != 1: errors.append(f"{loc}: {p.h1} H1 elements")
        if bad: errors.append(f"{loc}: JSON-LD does not parse ({bad[0][:60]})")
        if not p.title: errors.append(f"{loc}: no title")
        elif len(p.title) > TITLE_MAX: warns.append(f"{loc}: title {len(p.title)} chars")
        if not p.desc: errors.append(f"{loc}: no meta description")
        elif len(p.desc) > DESC_MAX: warns.append(f"{loc}: description {len(p.desc)} chars")
        if not p.canonical: warns.append(f"{loc}: no canonical")
        elif p.canonical != loc: warns.append(f"{loc}: canonical points to {p.canonical}")
        if len(html.encode()) > BIG_HTML: warns.append(f"{loc}: HTML {row['html_kb']} KB")
    for field in ("title", "desc"):
        by = {}
        for r in rows:
            if r[field]: by.setdefault(r[field], []).append(r["url"])
        for v, us in by.items():
            if len(us) > 1: errors.append(f"duplicate {field}: {', '.join(us)}")
    for u, src in sorted(seen_links.items()):
        if any(u.startswith(base + x) for x in ("/api/", "/share-target")):
            continue
        st, _, _ = fetch(u, "HEAD")
        if st == 405:
            st, _, _ = fetch(u)
        if st >= 400 or st == 0: errors.append(f"broken link {u} (from {src}): {st}")
    if "--json" in sys.argv:
        print(json.dumps(dict(rows=rows, errors=errors, warnings=warns), indent=2, ensure_ascii=False))
    else:
        print(f"{len(rows)} URLs in sitemap, {len(seen_links)} internal links checked\n")
        for r in rows:
            print(f"{r['status']} {r['url']}\n    title ({r['title_len']}): {r['title']}\n    desc {r['desc_len']} · H1 {r['h1']} · lang {r['lang']} · canonical {r['canonical']} · robots {r['robots'] or '-'}\n    JSON-LD {', '.join(r['jsonld']) or '-'} · {r['html_kb']} KB · {r['words']} words")
        print("\nErrors:" if errors else "\nErrors: none")
        for e in errors: print("  ✗", e)
        print("Warnings:" if warns else "Warnings: none")
        for w in warns: print("  !", w)
    sys.exit(1 if errors else 0)


if __name__ == "__main__":
    main()
