"""One-off: how many chain-outlet venues get opening hours from the chain's own store-locator page?
robots.txt checked per host, WhatsGoodBot user-agent, 1 request/second. Prints per-chain before/after.
Only schema.org hours or a full labelled weekly table (>=5 weekdays, each with a time range or Closed) count."""
import json, re, sys, time, html, collections, urllib.request, urllib.parse, urllib.robotparser, urllib.error
UA = "WhatsGoodBot/0.1 (+https://github.com/wtsz8ybfz8-sketch/whats-good)"
allv = []
for c in ("cape-town", "johannesburg", "durban"):
    allv += json.load(open(f"public/data/{c}.json"))["venues"]
def dom(h):
    p = h.split(".")
    return ".".join(p[-3:]) if len(p) > 2 and p[-2] in ("co", "org", "com") else ".".join(p[-2:])
host = lambda x: urllib.parse.urlparse(x["website"]).netloc.replace("www.", "")
withsite = [x for x in allv if x.get("website") and len(host(x).split(".")) > 1]
bydom = collections.Counter(dom(host(x)) for x in withsite)
chain_doms = {d for d, n in bydom.items() if n >= 8 and not re.search(r"dineplan|linktr|instagram|facebook|dining-out", d)}
chain_venues = [x for x in withsite if dom(host(x)) in chain_doms]
print("CEILING total=%d with_website=%d chain_outlets(domain>=8 venues)=%d across %d chains; chain outlets already with hours=%d; all venues with hours=%d" % (
    len(allv), len(withsite), len(chain_venues), len(chain_doms), sum(1 for x in chain_venues if x.get("hours")), sum(1 for x in allv if x.get("hours"))))
LOC = re.compile(r"^(locations?|stores?|ourcafes|storelocator)\.", re.I)
targets = [x for x in chain_venues if LOC.match(host(x))]
print("locator-page venues:", len(targets))
rob = {}
def allowed(url):
    p = urllib.parse.urlparse(url)
    if p.netloc not in rob:
        rp = urllib.robotparser.RobotFileParser()
        try:
            with urllib.request.urlopen(urllib.request.Request(f"{p.scheme}://{p.netloc}/robots.txt", headers={"User-Agent": UA}), timeout=8) as r:
                rp.parse(r.read(200000).decode("utf-8", "ignore").splitlines()); rob[p.netloc] = rp
        except urllib.error.HTTPError as e: rob[p.netloc] = "open" if e.code in (404, 410) else "closed"
        except Exception: rob[p.netloc] = "closed"
    r = rob[p.netloc]
    return r == "open" or (r != "closed" and r.can_fetch(UA, url))
DAYS = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"]
AB = dict(zip(DAYS, ["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"]))
def t24(s):
    m = re.match(r"(\d{1,2})(?::(\d{2}))?\s*(am|pm)?", s.strip(), re.I)
    h, mi, ap = int(m.group(1)), int(m.group(2) or 0), (m.group(3) or "").lower()
    if ap == "pm" and h < 12: h += 12
    if ap == "am" and h == 12: h = 0
    return "%02d:%02d" % (h, mi)
T = r"\d{1,2}(?::\d{2})?\s*(?:am|pm)?"
def hours_of(page):
    for raw in re.findall(r'<script[^>]+application/ld\+json[^>]*>(.*?)</script>', page, re.S | re.I):
        try: d = json.loads(html.unescape(raw.strip()))
        except Exception: continue
        s = json.dumps(d)
        if "openingHoursSpecification" in s or '"openingHours"' in s: return "json-ld"
    txt = re.sub(r"<(script|style)[^>]*>.*?</\1>", " ", page, flags=re.S | re.I)
    txt = html.unescape(re.sub(r"\s+", " ", re.sub(r"<[^>]+>", " ", txt)))
    got = {}
    for d in DAYS:
        m = re.search(d + r"\b[^0-9A-Za-z]{0,30}(?:Public Holiday\W{0,10})?(" + T + r"\s*[-–]\s*" + T + r"|Closed|Open 24 hours)", txt, re.I)
        if m: got[d] = m.group(1)
    return "table" if len(got) >= 5 else None
stat = collections.defaultdict(lambda: collections.Counter())
t0 = time.time(); fails = collections.Counter()
for i, x in enumerate(targets):
    d = dom(host(x)); stat[d]["n"] += 1; stat[d]["before"] += bool(x.get("hours"))
    url = x["website"].split("?")[0]
    if not allowed(url): stat[d]["robots_blocked"] += 1; continue
    time.sleep(1)
    try:
        with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": UA}), timeout=10) as r:
            page = r.read(800000).decode("utf-8", "ignore")
    except Exception as e: stat[d]["fetch_fail"] += 1; fails[str(e)[:30]] += 1; continue
    h = hours_of(page)
    if h: stat[d]["after_" + h] += 1
    if i % 100 == 0: print("progress", i, int(time.time() - t0), "s", flush=True)
tot = collections.Counter()
for d, c in sorted(stat.items(), key=lambda kv: -kv[1]["n"]):
    print(d, dict(c)); tot.update(c)
print("TOTAL", dict(tot)); print("fail reasons", dict(fails))
