"""Build public/data/recipes.json: a few hundred recipes from cooks and publishers worldwide.

Runs in GitHub Actions. No key, no account, no bill. Each publisher already describes every
recipe in schema.org Recipe markup for search engines (title, photo, ingredients, method,
times, cuisine). This reads each publisher's own sitemap, samples recipe pages where its
robots.txt allows, keeps the recipes that carry a photo, ingredients and a method, and sorts
them into the Stay in occasions by their own published time, yield, category and words.

Photos are hotlinked from the publisher, never copied, and every recipe links back to its
page. Publishers are spread across regions so the page is not one American blog.
"""
import concurrent.futures as cf, hashlib, html, json, os, re, sys, time, urllib.error, urllib.parse, urllib.request
import urllib.robotparser

UA = "Mozilla/5.0 (compatible; WhatsGoodBot/0.1; +https://github.com/wtsz8ybfz8-sketch/whats-good)"
PER_SITE = int(os.environ.get("PER_SITE", "24"))

# (site, name, region). Region is where the cooking comes from, shown nowhere yet but kept
# so a later filter can use it.
SITES = [
    ("recipetineats.com", "RecipeTin Eats", "Australia"),
    ("budgetbytes.com", "Budget Bytes", "United States"),
    ("seriouseats.com", "Serious Eats", "United States"),
    ("simplyrecipes.com", "Simply Recipes", "United States"),
    ("bbcgoodfood.com", "BBC Good Food", "United Kingdom"),
    ("olivemagazine.com", "olive", "United Kingdom"),
    ("justonecookbook.com", "Just One Cookbook", "Japan"),
    ("maangchi.com", "Maangchi", "Korea"),
    ("thewoksoflife.com", "The Woks of Life", "China"),
    ("hot-thai-kitchen.com", "Hot Thai Kitchen", "Thailand"),
    ("rasamalaysia.com", "Rasa Malaysia", "Malaysia"),
    ("indianhealthyrecipes.com", "Swasthi's Recipes", "India"),
    ("vegrecipesofindia.com", "Dassana's Veg Recipes", "India"),
    ("themediterraneandish.com", "The Mediterranean Dish", "Mediterranean"),
    ("mexicoinmykitchen.com", "Mexico in My Kitchen", "Mexico"),
    ("isabeleats.com", "Isabel Eats", "Mexico"),
    ("africanbites.com", "Immaculate Bites", "West Africa and the Caribbean"),
    ("preciouscore.com", "Precious Core", "Nigeria"),
    ("cheflolaskitchen.com", "Chef Lola's Kitchen", "Nigeria"),
    ("caribbeanpot.com", "Caribbean Pot", "Caribbean"),
    ("recipesfromeurope.com", "Recipes From Europe", "Europe"),
    ("cookieandkate.com", "Cookie and Kate", "United States"),
    ("loveandlemons.com", "Love and Lemons", "United States"),
    ("sallysbakingaddiction.com", "Sally's Baking Addiction", "United States"),
    ("kingarthurbaking.com", "King Arthur Baking", "United States"),
    ("food24.com", "Food24", "South Africa"),
    ("taste.co.za", "Woolworths TASTE", "South Africa"),
]

_robots: dict = {}


def allowed(url: str) -> bool:
    u = urllib.parse.urlsplit(url)
    base = f"{u.scheme}://{u.netloc}"
    if base not in _robots:
        rp = urllib.robotparser.RobotFileParser()
        try:
            with urllib.request.urlopen(urllib.request.Request(base + "/robots.txt", headers={"User-Agent": UA}), timeout=10) as r:
                rp.parse(r.read(400_000).decode("utf-8", "ignore").splitlines())
            _robots[base] = rp
        except urllib.error.HTTPError as e:
            _robots[base] = "open" if e.code in (404, 410) else "closed"
        except Exception:
            _robots[base] = "closed"
    rp = _robots[base]
    return rp == "open" or (rp != "closed" and rp.can_fetch("WhatsGoodBot", url))


def get(url: str, limit=3_000_000):
    if not allowed(url):
        return None
    try:
        with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": UA, "Accept-Encoding": "identity"}), timeout=15) as r:
            body = r.read(limit)
            if body[:2] == b"\x1f\x8b":
                import gzip
                body = gzip.decompress(body)
            return body.decode("utf-8", "ignore"), r.geturl()
    except Exception:
        return None


def sitemaps(site: str) -> list[str]:
    found = []
    robots = get(f"https://www.{site}/robots.txt") or get(f"https://{site}/robots.txt")
    if robots:
        found += re.findall(r"(?im)^sitemap:\s*(\S+)", robots[0])
    for path in ("/sitemap_index.xml", "/sitemap.xml", "/wp-sitemap.xml", "/recipe-sitemap.xml"):
        found.append(f"https://www.{site}{path}")
    return list(dict.fromkeys(found))


NOT_RECIPE = re.compile(r"/(category|categories|tag|tags|page|author|about|contact|privacy|shop|collections?|"
                        r"cookbook|courses?|videos?|guides?|how-to|wp-content|feed)/|\.(jpe?g|png|webp|pdf)$", re.I)


def recipe_urls(site: str) -> list[str]:
    urls: list[str] = []
    seen: set = set()
    queue = sitemaps(site)
    while queue and len(seen) < 12:
        sm = queue.pop(0)
        if sm in seen:
            continue
        seen.add(sm)
        got = get(sm)
        if not got:
            continue
        locs = [html.unescape(x) for x in re.findall(r"<loc>\s*([^<\s]+)\s*</loc>", got[0])]
        if "<sitemapindex" in got[0]:
            kids = [k for k in locs if re.search(r"recipe", k, re.I)] or [k for k in locs if re.search(r"post", k, re.I)]
            queue = kids[:4] + queue
            continue
        urls += [u for u in locs if not NOT_RECIPE.search(urllib.parse.urlsplit(u).path)]
        if len(urls) > 4000:
            break
    # A stable spread through the whole sitemap, not just its newest or oldest posts.
    return sorted(set(urls), key=lambda u: hashlib.md5(u.encode()).hexdigest())


def ld_nodes(page: str):
    for m in re.finditer(r"<script[^>]+application/ld\+json[^>]*>(.*?)</script>", page, re.I | re.S):
        try:
            data = json.loads(m.group(1).strip())
        except Exception:
            continue
        stack = [data]
        while stack:
            n = stack.pop()
            if isinstance(n, list):
                stack += n
            elif isinstance(n, dict):
                if isinstance(n.get("@graph"), list):
                    stack += n["@graph"]
                yield n


def text(v) -> str:
    if isinstance(v, str):
        return html.unescape(re.sub(r"<[^>]+>", " ", v)).strip()
    if isinstance(v, list):
        return next((t for t in (text(x) for x in v) if t), "")
    if isinstance(v, dict):
        return text(v.get("name") or v.get("text") or v.get("url") or "")
    return ""


def tlist(v) -> list[str]:
    if isinstance(v, str):
        return [s.strip() for s in v.split(",") if s.strip()]
    if isinstance(v, list):
        return [t for t in (text(x) for x in v) if t]
    return []


def image(v) -> str:
    if isinstance(v, str):
        return v
    if isinstance(v, list):
        for x in v:
            u = image(x)
            if u:
                return u
    if isinstance(v, dict):
        return v.get("url") or v.get("contentUrl") or ""
    return ""


def steps(v) -> list[str]:
    if isinstance(v, str):
        return [s.strip() for s in re.split(r"\r?\n+|(?<=\.)\s{2,}", html.unescape(re.sub(r"<[^>]+>", " ", v))) if len(s.strip()) > 2]
    out = []
    if isinstance(v, list):
        for x in v:
            if isinstance(x, str):
                out.append(text(x))
            elif isinstance(x, dict):
                if x.get("@type") == "HowToSection" or isinstance(x.get("itemListElement"), list):
                    out += steps(x.get("itemListElement"))
                else:
                    out.append(text(x.get("text") or x.get("name")))
    return [re.sub(r"\s+", " ", s) for s in out if s]


def minutes(iso) -> int | None:
    if not isinstance(iso, str):
        return None
    m = re.match(r"P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?", iso)
    if not m or not any(m.groups()):
        return None
    d, h, mi = (int(x or 0) for x in m.groups())
    return d * 1440 + h * 60 + mi or None


def label(mins: int | None) -> str | None:
    if not mins:
        return None
    h, m = divmod(mins, 60)
    return " ".join(x for x in (f"{h} hr" if h else "", f"{m} min" if m else "") if x)


MEAT = re.compile(r"\b(chicken|beef|pork|lamb|mutton|goat|bacon|ham|prosciutto|pancetta|salami|chorizo|sausage|mince|"
                  r"turkey|duck|veal|fish|salmon|tuna|cod|hake|snoek|prawns?|shrimp|crab|lobster|squid|calamari|mussels|"
                  r"clams|oysters|anchov|sardine|gelatin|lard|oxtail|steak|meat|bone broth|fish sauce|dashi|bonito|oyster sauce)\b", re.I)
BAKE = re.compile(r"\b(bake|baking|cake|cakes|bread|loaf|cookies?|biscuits?|muffins?|brownies?|blondies?|tart|pie|scones?|"
                  r"pastry|croissant|bun|buns|dessert|cupcakes?|cheesecake|focaccia|sourdough|banana bread|doughnuts?)\b", re.I)
ONEPOT = re.compile(r"one[- ]pot|one[- ]pan|sheet[- ]pan|tray ?bake|skillet|slow cooker|crock ?pot|instant pot|"
                    r"pressure cooker|casserole|stew|potjie|braise", re.I)
BATCH = re.compile(r"meal prep|freezer|make[- ]ahead|batch|leftovers", re.I)


def recipe_from(url: str, site: str, name: str, region: str):
    got = get(url)
    if not got:
        return None
    page, final = got
    for n in ld_nodes(page):
        t = n.get("@type")
        if not (t == "Recipe" or (isinstance(t, list) and "Recipe" in t)):
            continue
        title, img = text(n.get("name")), image(n.get("image"))
        ings, method = tlist(n.get("recipeIngredient")), steps(n.get("recipeInstructions"))
        if not (title and img.startswith("http") and len(ings) >= 2 and method):
            return None
        total = minutes(n.get("totalTime")) or ((minutes(n.get("prepTime")) or 0) + (minutes(n.get("cookTime")) or 0)) or None
        cats, cuis, kw = tlist(n.get("recipeCategory")), tlist(n.get("recipeCuisine")), tlist(n.get("keywords"))
        y = n.get("recipeYield")
        ytxt = text(y) if not isinstance(y, (int, float)) else str(y)
        ynum = int(m.group(0)) if (m := re.search(r"\d+", ytxt or "")) else None
        words = " ".join([title] + cats + kw)
        baking = bool(BAKE.search(words))
        occ = []
        if total and total <= 30:
            occ.append("quick30")
        if ONEPOT.search(words):
            occ.append("onepot")
        if len(ings) <= 8 and not baking:
            occ.append("pantry")
        if not baking and not MEAT.search(" ".join(ings + [title])):
            occ.append("veg")
        if (ynum and ynum >= 6 and not baking) or BATCH.search(words):
            occ.append("batch")
        if baking:
            occ.append("baking")
        if not occ:
            occ.append("dinner")
        rating = n.get("aggregateRating") if isinstance(n.get("aggregateRating"), dict) else {}
        out = {
            "title": title[:120], "image": urllib.parse.urljoin(final, img).replace("http://", "https://", 1),
            "source": final, "publisher": name, "region": region,
            "cuisine": cuis[0][:40] if cuis else None, "category": cats[0][:40] if cats else None,
            "minutes": total, "timeLabel": label(total), "serves": ytxt[:30] if ytxt else None,
            "ingredients": ings[:40], "nsteps": len(method),  # the method stays on the publisher's page
            "tags": kw[:4], "o": occ,
        }
        try:
            rv, rc = float(rating.get("ratingValue")), int(float(rating.get("ratingCount") or rating.get("reviewCount") or 0))
            if rc >= 5 and 1 <= rv <= 5:
                out["rating"], out["ratings"] = round(rv, 1), rc
        except Exception:
            pass
        return {k: v for k, v in out.items() if v not in (None, "", [])}
    return None


def site_recipes(entry):
    site, name, region = entry
    urls = recipe_urls(site)
    got = []
    for u in urls[: PER_SITE * 4]:
        if len(got) >= PER_SITE:
            break
        r = recipe_from(u, site, name, region)
        if r:
            got.append(r)
        time.sleep(0.5)  # one page at a time per publisher, gently
    print(f"{name}: {len(urls)} urls in sitemap, {len(got)} recipes kept", flush=True)
    return got


if __name__ == "__main__":
    allr = []
    with cf.ThreadPoolExecutor(10) as ex:
        for got in ex.map(site_recipes, SITES):
            allr += got
    seen, out = set(), []
    for r in allr:
        k = re.sub(r"\W+", "", r["title"].lower())
        if k not in seen:
            seen.add(k)
            out.append(r)
    if len(out) < 60:
        sys.exit(f"only {len(out)} recipes came back; keeping the file that is there")
    os.makedirs("public/data", exist_ok=True)
    with open("public/data/recipes.json", "w") as fh:
        json.dump({"count": len(out), "publishers": len({r['publisher'] for r in out}), "recipes": out},
                  fh, ensure_ascii=False, separators=(",", ":"))
    occ = {}
    for r in out:
        for o in r["o"]:
            occ[o] = occ.get(o, 0) + 1
    print(len(out), "recipes from", len({r['publisher'] for r in out}), "publishers;", occ)
