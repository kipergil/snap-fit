#!/usr/bin/env python3
"""Tell IndexNow (Bing, Yandex, Seznam, Naver; shared with ChatGPT search, Copilot and DuckDuckGo via Bing)
which URLs changed. Reads the live sitemap and submits URLs whose <lastmod> is within the last N days.

Usage: python3 scripts/indexnow.py [--days 7] [--all] [--dry-run]
The key is public by design: it is the <key>.txt file at the site root.
"""
import glob, json, os, re, sys, urllib.request, datetime

SITE = "https://www.snapsteal.xyz"
root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
keys = [os.path.basename(p)[:-4] for p in glob.glob(os.path.join(root, "*.txt")) if re.fullmatch(r"[0-9a-f]{32}\.txt", os.path.basename(p))]
if len(keys) != 1:
    sys.exit("expected exactly one IndexNow key file (<32 hex>.txt) at the repo root")
key = keys[0]
days = int(sys.argv[sys.argv.index("--days") + 1]) if "--days" in sys.argv else 7
with urllib.request.urlopen(SITE + "/sitemap.xml", timeout=30) as r:
    xml = r.read().decode()
cut = (datetime.date.today() - datetime.timedelta(days=days)).isoformat()
urls = []
for block in re.findall(r"<url>(.*?)</url>", xml, re.S):
    loc = re.search(r"<loc>([^<]+)</loc>", block).group(1)
    lm = (re.search(r"<lastmod>([^<]+)</lastmod>", block) or [None, None])[1]
    if "--all" in sys.argv or not lm or lm[:10] >= cut:
        urls.append(loc)
print(f"{len(urls)} URL(s) to submit" + ("" if "--all" in sys.argv else f" (changed in the last {days} days)"))
for u in urls:
    print("  ", u)
if not urls or "--dry-run" in sys.argv:
    sys.exit(0)
body = json.dumps({"host": "www.snapsteal.xyz", "key": key, "keyLocation": f"{SITE}/{key}.txt", "urlList": urls}).encode()
req = urllib.request.Request("https://api.indexnow.org/indexnow", data=body, headers={"Content-Type": "application/json; charset=utf-8"})
try:
    with urllib.request.urlopen(req, timeout=30) as r:
        print("IndexNow:", r.status)
except urllib.error.HTTPError as e:
    print("IndexNow:", e.code, e.read().decode()[:200])
    sys.exit(1)
