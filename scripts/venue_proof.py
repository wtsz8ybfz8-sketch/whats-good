"""One-off test: does reading a venue's sub-pages and chain-locator page (robots.txt respected,
honest user-agent) fill more fields than the homepage-only build? Prints before/after for 10
venues. Writes nothing to public/data."""
import json, re, sys, time, random, html, urllib.request, urllib.parse, urllib.robotparser, urllib.error
UA = "WhatsGoodBot/0.1 (+https://github.com/wtsz8ybfz8-sketch/whats-good)"
SKIP = re.compile(r"dineplan|eatout|dining-out|tripadvisor|facebook|instagram|google|yelp|zomato", re.I)
v = json.load(open("public/data/cape-town.json"))["venues"]
pool = [x for x in v if x.get("website") and not SKIP.search(x["website"]) and not x.get("hours") and not x.get("menu")]
random.seed(7); random.shuffle(pool)
pick, seen = [], set()
for x in pool:
    h = urllib.parse.urlparse(x["website"]).netloc.replace("www.", "")
    if h in seen: continue
    seen.add(h); pick.append(x)
    if len(pick) == 10: break

_rob = {}
def robots(url):
    p = urllib.parse.urlparse(url); k = p.netloc
    if k not in _rob:
        rp = urllib.robotparser.RobotFileParser()
        try:
            req = urllib.request.Request(f"{p.scheme}://{k}/robots.txt", headers={"User-Agent": UA})
            with urllib.request.urlopen(req, timeout=8) as r: rp.parse(r.read(200000).decode("utf-8", "ignore").splitlines())
            _rob[k] = rp
        except urllib.error.HTTPError as e:
            _rob[k] = "open" if e.code in (404, 410) else "closed"
        except Exception: _rob[k] = "closed"
    r = _rob[k]
    return r == "open" or (r != "closed" and r.can_fetch(UA, url))
def get(url):
    time.sleep(1)
    req = urllib.request.Request(url, headers={"User-Agent": UA})
    with urllib.request.urlopen(req, timeout=10) as r:
        if "html" not in (r.headers.get("Content-Type") or ""): return None, url
        return r.read(600000).decode("utf-8", "ignore"), r.geturl()
def ld(page):
    out = []
    for raw in re.findall(r'<script[^>]+application/ld\+json[^>]*>(.*?)</script>', page, re.S | re.I):
        try: d = json.loads(html.unescape(raw.strip()))
        except Exception: continue
        st = d if isinstance(d, list) else [d]
        while st:
            o = st.pop()
            if isinstance(o, dict):
                if "@graph" in o: st.extend(o["@graph"])
                out.append(o)
            elif isinstance(o, list): st.extend(o)
    return out
TIME = r"\d{1,2}(?::\d{2})?\s*(?:AM|PM|am|pm)?"
def facts(page, final):
    f = {}
    for d in ld(page):
        t = str(d.get("@type"))
        if not re.search(r"Restaurant|FoodEstablishment|Cafe|Bar|Bakery|LocalBusiness|IceCream|FastFood", t): continue
        if d.get("openingHoursSpecification") or d.get("openingHours"): f.setdefault("hours", "json-ld")
        if d.get("priceRange"): f.setdefault("price", d["priceRange"])
        m = d.get("hasMenu") or d.get("menu")
        if isinstance(m, dict): m = m.get("url")
        if isinstance(m, str): f.setdefault("menu", m)
        if d.get("telephone"): f.setdefault("phone", d["telephone"])
    txt = re.sub(r"<(script|style)[^>]*>.*?</\1>", " ", page, flags=re.S | re.I)
    txt = re.sub(r"<[^>]+>", " ", txt); txt = html.unescape(re.sub(r"\s+", " ", txt))
    if "hours" not in f:
        m = re.search(r"(?:Mon|Tue|Wed|Thu|Fri|Sat|Sun)[a-z]*\W{0,40}" + TIME + r"\s*[-–to]+\s*" + TIME, txt)
        if m: f["hours"] = "visible text (unverified): " + m.group(0)[:70]
    og = re.search(r'property=["\']og:image["\'][^>]*content=["\']([^"\']+)', page, re.I)
    if og and not re.search(r"logo|icon|banner|default", og.group(1), re.I): f.setdefault("photo", og.group(1)[:90])
    links = [urllib.parse.urljoin(final, h) for h in re.findall(r'href=["\']([^"\']+)["\']', page, re.I)]
    for l in links:
        if "menu" not in f and re.search(r"/menu|menu.*\.pdf", l, re.I) and urllib.parse.urlparse(l).netloc.split(".",1)[-1] in urllib.parse.urlparse(final).netloc + "." + urllib.parse.urlparse(final).netloc.split(".",1)[-1]:
            f["menu"] = l[:90]
        if "booking" not in f and re.search(r"opentable|resy\.com|quicket|nowbookit|sevenrooms|tablein|bookatable", l, re.I): f["booking"] = l[:90]
    return f, links
rows = []
for x in pick:
    url = x["website"].split("?")[0]; row = {"name": x["name"], "url": url, "before": [k for k in ("hours","menu","price","photo") if x.get(k)]}
    if not robots(url): row["status"] = "robots.txt disallows or unreadable: skipped"; rows.append(row); continue
    try:
        page, final = get(url)
    except Exception as e:
        row["status"] = "fetch failed: " + str(e)[:50]; rows.append(row); continue
    if not page: row["status"] = "not html"; rows.append(row); continue
    f, links = facts(page, final); home = dict(f)
    host = urllib.parse.urlparse(final).netloc
    cand = []
    for l in links:
        p = urllib.parse.urlparse(l); l = l.split("#")[0]
        if p.netloc == host and re.search(r"menu|hours|opening|contact|find-us|location|about", p.path, re.I) and not re.search(r"\.(jpg|png|css|js|pdf)$", p.path, re.I) and l not in cand and l != final: cand.append(l)
    for l in cand[:3]:
        if not robots(l): continue
        try: pg, fin = get(l)
        except Exception: continue
        if pg:
            f1, _ = facts(pg, fin)
            for k, val in f1.items(): f.setdefault(k, val)
    row["status"] = "ok"; row["home_only"] = sorted(home); row["with_subpages"] = f; rows.append(row)
for r in rows: print(json.dumps(r, ensure_ascii=False))
fill = lambda key: sum(1 for r in rows if key in (r.get("with_subpages") or {}))
print("SUMMARY venues=%d fetched=%d | before(hours/menu/price/photo)=%s | after: hours=%d menu=%d price=%d photo=%d phone=%d booking=%d | homepage-only hours=%d menu=%d" % (
    len(rows), sum(r["status"]=="ok" for r in rows),
    [sum(1 for r in rows if k in r["before"]) for k in ("hours","menu","price","photo")],
    fill("hours"), fill("menu"), fill("price"), fill("photo"), fill("phone"), fill("booking"),
    sum(1 for r in rows if "hours" in r.get("home_only", [])), sum(1 for r in rows if "menu" in r.get("home_only", []))))
