"""One-off: of locator pages that publish JSON-LD hours, how many does the CURRENT build parser turn into hours?"""
import sys, types, json, time, collections, urllib.request, urllib.parse
sys.modules["duckdb"] = types.ModuleType("duckdb")
sys.path.insert(0, "scripts"); import build_venues as bv
bv.urllib.request.urlopen.__defaults__  # noqa
UA = "WhatsGoodBot/0.1 (+https://github.com/wtsz8ybfz8-sketch/whats-good)"
v = []
for c in ("cape-town", "johannesburg", "durban"): v += json.load(open(f"public/data/{c}.json"))["venues"]
res = collections.defaultdict(lambda: collections.Counter()); shown = set()
per = collections.Counter()
for x in v:
    w = x.get("website") or ""; h = urllib.parse.urlparse(w).netloc
    if not h.startswith(("locations.", "store.", "ourcafes.")) or x.get("hours") or "kfc" in h: continue
    d = ".".join(h.split(".")[-3:])
    if per[d] >= 6: continue
    per[d] += 1; time.sleep(1)
    try:
        req = urllib.request.Request(w.split("?")[0], headers={"User-Agent": UA})
        page = urllib.request.urlopen(req, timeout=10).read(800000).decode("utf-8", "ignore")
    except Exception as e: res[d]["fetch_fail"] += 1; continue
    spec = None
    for b in bv._ld_blocks(page):
        if b.get("openingHoursSpecification") or b.get("openingHours"): spec = b; break
    if not spec: res[d]["no_ld_hours"] += 1; continue
    parsed = bv._hours_from_spec(spec.get("openingHoursSpecification")) if spec.get("openingHoursSpecification") else None
    res[d]["parsed" if parsed else "ld_present_but_unparsed"] += 1
    if not parsed and d not in shown:
        shown.add(d); print("EXAMPLE", d, json.dumps(spec.get("openingHoursSpecification") or spec.get("openingHours"))[:300])
for d, c in res.items(): print(d, dict(c))
