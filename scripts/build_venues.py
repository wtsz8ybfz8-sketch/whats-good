"""Build public/data/<city>.json from Overture Maps Places + each venue's own og:image.

Runs in GitHub Actions (open internet). No key, no account, no bill:
- Overture Maps Places is open data read anonymously from its public S3 bucket.
- The photo is the share image the venue publishes on its OWN website (og:image /
  twitter:image) — the picture it chose to represent itself in link previews. Logos and
  favicons are refused. Hotlinked, never re-hosted; a venue that asks is removed.
"""
import concurrent.futures as cf, html, json, os, re, struct, subprocess, sys, threading, time, urllib.error, urllib.parse, urllib.request, urllib.robotparser

CITIES = {  # name: (xmin, ymin, xmax, ymax)
    "cape-town": (18.30, -34.15, 18.75, -33.75),
    "johannesburg": (27.85, -26.35, 28.20, -26.00),
    "durban": (30.90, -29.95, 31.10, -29.75),
    "pretoria": (28.05, -25.90, 28.40, -25.65),
    "gqeberha": (25.45, -34.06, 25.70, -33.85),
    "stellenbosch": (18.80, -33.99, 18.92, -33.89),
    # Beyond South Africa: the same free pipeline, one city per continent to start.
    "london": (-0.25, 51.45, 0.05, 51.56),
    "new-york": (-74.03, 40.68, -73.90, 40.82),
    "lisbon": (-9.23, 38.69, -9.09, 38.80),
    "nairobi": (36.70, -1.33, 36.90, -1.21),
    "melbourne": (144.90, -37.86, 145.03, -37.77),
    "mexico-city": (-99.22, 19.37, -99.12, 19.45),
    "tokyo": (139.68, 35.64, 139.79, 35.72),
    "berlin": (13.28, 52.46, 13.49, 52.56),
    "paris": (2.25, 48.815, 2.42, 48.905),
    # The cities most of the world's visitors live in or travel to, so a first open anywhere
    # likely lands on a city with its own file.
    "amsterdam": (4.83, 52.34, 4.96, 52.4),
    "barcelona": (2.1, 41.35, 2.23, 41.45),
    "madrid": (-3.75, 40.38, -3.63, 40.47),
    "rome": (12.43, 41.86, 12.55, 41.93),
    "milan": (9.12, 45.43, 9.24, 45.51),
    "dublin": (-6.32, 53.32, -6.2, 53.38),
    "edinburgh": (-3.25, 55.92, -3.13, 55.98),
    "manchester": (-2.3, 53.44, -2.18, 53.51),
    "copenhagen": (12.5, 55.64, 12.62, 55.71),
    "stockholm": (17.98, 59.3, 18.12, 59.36),
    "vienna": (16.3, 48.17, 16.43, 48.25),
    "prague": (14.37, 50.04, 14.48, 50.11),
    "istanbul": (28.92, 40.98, 29.06, 41.08),
    "athens": (23.68, 37.94, 23.78, 38.02),
    "dubai": (55.15, 25.07, 55.33, 25.27),
    "cairo": (31.18, 29.98, 31.3, 30.1),
    "lagos": (3.33, 6.42, 3.5, 6.62),
    "accra": (-0.25, 5.53, -0.12, 5.66),
    "marrakech": (-8.05, 31.6, -7.95, 31.66),
    "mumbai": (72.8, 18.9, 72.9, 19.12),
    "delhi": (77.1, 28.52, 77.28, 28.68),
    "bangalore": (77.55, 12.9, 77.68, 13.02),
    "singapore": (103.8, 1.27, 103.9, 1.33),
    "bangkok": (100.48, 13.7, 100.6, 13.78),
    "hong-kong": (114.13, 22.26, 114.2, 22.33),
    "seoul": (126.92, 37.49, 127.07, 37.58),
    "osaka": (135.46, 34.64, 135.53, 34.72),
    "sydney": (151.17, -33.92, 151.24, -33.84),
    "auckland": (174.72, -36.89, 174.8, -36.84),
    "san-francisco": (-122.46, 37.74, -122.38, 37.81),
    "los-angeles": (-118.45, 33.98, -118.2, 34.11),
    "chicago": (-87.7, 41.85, -87.6, 41.95),
    "toronto": (-79.45, 43.63, -79.33, 43.7),
    "montreal": (-73.63, 45.48, -73.54, 45.54),
    "miami": (-80.25, 25.72, -80.12, 25.82),
    "austin": (-97.78, 30.24, -97.7, 30.3),
    "sao-paulo": (-46.7, -23.6, -46.6, -23.53),
    "rio-de-janeiro": (-43.24, -22.99, -43.16, -22.9),
    "buenos-aires": (-58.46, -34.64, -58.36, -34.56),
    "bogota": (-74.1, 4.6, -74.02, 4.7),
    "lima": (-77.06, -12.14, -77.0, -12.08),
}
FOOD = ["restaurant", "cafe", "coffee", "bar", "pub", "bakery", "bistro", "brewery",
        "winery", "pizza", "sushi", "steakhouse", "diner", "gastropub", "tapas", "deli",
        "brasserie", "food_truck", "dessert", "ice_cream", "tea_room", "lounge", "night_club"]
NOT_FOOD = ["barber", "bar_and_grill_supply", "embassy", "bank", "barrister"]
# Mirrors FOODISH / NOT_FOODISH in src/cityData.ts — keep the two in step.
FOODISH = re.compile(r"restaurant|cafe|coffee|(^|_)bar(_|$)|pub|bakery|bistro|brewery|winery|diner|deli|gastropub|brasserie|food_truck|dessert|ice_cream|tea_room|lounge|night_club|juice|steakhouse|pizza|sushi|tavern|pancake|bagel|creperie|food_court|beer_garden|taproom")
NOT_FOODISH = re.compile(r"garbage|post_office|courier|shipping|delivery|catering|supply|utility|plaza|transit|barber")
# Mirrors SHOP_NAME in src/cityData.ts: corner shops Overture files as cafés.
SHOP_NAME = re.compile(r"\b(mini ?super|superette|supermarket|hypermarket|spaza|grocer|grocery|groceries|convenience|bottle ?store|liquor|off-?licen[cs]e|pharmacy|chemist|butcher(y|ies)?|hardware|tabac|minimarket|mini ?market|minimart|mini ?mart|express mart|petrol|filling station|carrefour city|franprix|monoprix|tesco express|spar|7-?eleven|seven ?eleven)\b", re.I)
# Mirrors SPAM_PHOTO in src/photoTrust.ts: a venue's domain lapsed and was taken over by a
# gambling site, so its share image is a slot-machine advert. Read from the whole address.
SPAM = re.compile(r"gacor|togel|judi|bahis|casino|kasino|1xbet|sbobet|toto-?4d|toto-?macau|slot-?online|situs|maxwin|megabet|bandar", re.I)
# Pictures of the business, not the food or room: "our story" staff shots, FAQ banners, logos,
# award badges. Read from the file name only. Mirrors NOT_PLACE_PHOTO in src/photoTrust.ts.
NOT_PLACE = re.compile(r"(^cropped-|(^|[-_ .])(our-?story|history|faqs?|customer-?care|contact(-?us)?|careers?|franchis\w*|logos?|favicon|icon|untitled(-?design)?|lux-?life|awards?|badges?|winners?|recommended|team|staff|opengraph|og-?image|share-?image|chatgpt(-?image)?|dall-?e|midjourney|ai-?generated|type|title|wordmark|symbol|call-?cent(er|re)|signage)([-_ .\d]|$))", re.I)


def _not_place(u: str) -> bool:
    from urllib.parse import unquote, urlparse
    return bool(NOT_PLACE.search(unquote(urlparse(u).path.rsplit("/", 1)[-1])))


# Logos, adverts and packaging among chains' shared photos, picked by eye (scripts/brand-art.txt).
_BA = os.path.join(os.path.dirname(os.path.abspath(__file__)), "brand-art.txt")
BRAND_ART = {l.strip() for l in open(_BA) if l.strip() and not l.startswith("#")} if os.path.exists(_BA) else set()


def strip_untrusted(venues: list, pages: dict) -> int:
    """Drop brand art and spam from cards and galleries. A venue whose own site now serves
    gambling spam also loses its website link: the link would send a reader to that site."""
    n = 0
    for v in venues:
        u = v.get("photo")
        if u and SPAM.search(u):
            v.pop("website", None)
        if u and (u in BRAND_ART or SPAM.search(u) or _not_place(u)):
            v.pop("photo", None), v.pop("pf", None), v.pop("ps", None)
            n += 1
    for e in pages.values():
        if e.get("g"):
            e["g"] = [g for g in e["g"] if g not in BRAND_ART and not SPAM.search(g) and not _not_place(g)]
            if not e["g"]:
                e.pop("g")
    return n


# Mirrors FLYER_PHOTO in src/photoTrust.ts: promotions and printed matter, read from the file name.
FLYER = re.compile(r"(^|[-_ .])(\d+-?for-?\d+|two-?for-?one|bogo|specials?|promos?|promotion|deals?|offers?|flyer|poster|voucher|discount|combo|menus?|price-?list|pricelist|banner|sale|special-?offer|competition|giveaway|hiring|vacancy|closed|notice|qr)([-_ .]|$)", re.I)



def _join(base: str, url: str) -> str:
    """urljoin that never stops a city build on a broken link in a venue's page."""
    try:
        return urllib.parse.urljoin(base, url)
    except ValueError:
        return ""

def latest_release() -> str:
    out = subprocess.run(["aws", "s3", "ls", "--no-sign-request", "s3://overturemaps-us-west-2/release/"],
                         capture_output=True, text=True, check=True).stdout
    rels = sorted(re.findall(r"PRE (\S+)/", out))
    return rels[-1]


def _ld_blocks(page: str):
    """Every schema.org object the venue publishes in its own <script type=application/ld+json>."""
    out = []
    for raw in re.findall(r'<script[^>]+application/ld\+json[^>]*>(.*?)</script>', page, re.S | re.I):
        try:
            data = json.loads(html.unescape(raw.strip()))
        except Exception:
            continue
        stack = data if isinstance(data, list) else [data]
        while stack:
            d = stack.pop()
            if isinstance(d, dict):
                if "@graph" in d:
                    stack.extend(d["@graph"] if isinstance(d["@graph"], list) else [d["@graph"]])
                out.append(d)
            elif isinstance(d, list):
                stack.extend(d)
    return out


VENUE_TYPES = re.compile(r"Restaurant|FoodEstablishment|CafeOrCoffeeShop|BarOrPub|Bakery|Brewery|Winery|LocalBusiness|IceCreamShop|FastFoodRestaurant", re.I)
DAY = {"monday": "Mo", "tuesday": "Tu", "wednesday": "We", "thursday": "Th", "friday": "Fr", "saturday": "Sa", "sunday": "Su"}


def _hours_from_spec(specs) -> str | None:
    """openingHoursSpecification → OSM grammar (`Mo 08:00-17:00; Tu …`), which the app
    already parses for open-now. Anything it can't express cleanly is dropped, not guessed."""
    rules = []
    for sp in specs if isinstance(specs, list) else [specs]:
        if not isinstance(sp, dict):
            continue
        days = sp.get("dayOfWeek")
        days = days if isinstance(days, list) else [days]
        o, c = str(sp.get("opens") or "")[:5], str(sp.get("closes") or "")[:5]
        if re.fullmatch(r"24 ?h(ours?)?", str(sp.get("opens") or "").strip(), re.I) or \
                re.fullmatch(r"24 ?h(ours?)?", str(sp.get("closes") or "").strip(), re.I):
            o, c = "00:00", "24:00"  # "24 Hours" is how several chains publish round-the-clock
        if not re.fullmatch(r"\d{2}:\d{2}", o) or not re.fullmatch(r"\d{2}:\d{2}", c):
            continue
        for d in days:
            k = DAY.get(str(d or "").rsplit("/", 1)[-1].lower())
            if k:
                rules.append(f"{k} {o}-{c}")
    return "; ".join(rules) or None


BOT_UA = "Mozilla/5.0 (compatible; WhatsGoodBot/0.1; +https://github.com/wtsz8ybfz8-sketch/whats-good)"
_robots: dict = {}
_robots_lock = threading.Lock()
_host_last: dict = {}
_host_lock = threading.Lock()
LOCATOR_HOST = re.compile(r"^(locations?|stores?|ourcafes|restaurants|find-us|branches)[.-]|\.(nandos|bootlegger)", re.I)


def allowed_by_robots(url: str) -> bool:
    """Respect the venue's robots.txt. Missing file (404/410) = allowed; any other failure = not."""
    u = urllib.parse.urlsplit(url)
    host = f"{u.scheme}://{u.netloc}"
    with _robots_lock:
        rp = _robots.get(host)
    if rp is None:
        rp = urllib.robotparser.RobotFileParser()
        try:
            req = urllib.request.Request(host + "/robots.txt", headers={"User-Agent": BOT_UA})
            with urllib.request.urlopen(req, timeout=7) as r:
                rp.parse(r.read(300_000).decode("utf-8", "ignore").splitlines())
        except urllib.error.HTTPError as e:
            rp = "open" if e.code in (404, 410) else "closed"
        except Exception:
            rp = "closed"
        with _robots_lock:
            _robots[host] = rp
    if rp == "open":
        return True
    if rp == "closed":
        return False
    return rp.can_fetch("WhatsGoodBot", url)


def fetch_page(url: str):
    """(page, final_url) or None. Locator hosts (one subdomain serving hundreds of branches)
    get one request a second and up to three tries; everything else one try, as before."""
    if not allowed_by_robots(url):
        return None
    host = urllib.parse.urlsplit(url).netloc
    slow = bool(LOCATOR_HOST.search(host))
    for attempt in range(3 if slow else 1):
        if slow:
            with _host_lock:
                wait = _host_last.get(host, 0) + 1.0 - time.time()
                _host_last[host] = max(time.time(), _host_last.get(host, 0) + 1.0)
            if wait > 0:
                time.sleep(wait)
        try:
            req = urllib.request.Request(url, headers={"User-Agent": BOT_UA})
            with urllib.request.urlopen(req, timeout=12 if slow else 7) as r:
                if "html" not in (r.headers.get("Content-Type") or ""):
                    return None
                return r.read(600_000).decode("utf-8", "ignore"), r.geturl()
        except urllib.error.HTTPError as e:
            if e.code in (404, 410, 401, 403):
                return None
        except Exception:
            pass
        if slow:
            time.sleep(3 * (attempt + 1))
    return None


def page_facts(url: str) -> dict:
    """What the venue says about itself on its own website: share photo, one-line description,
    and — when it publishes schema.org markup — hours, price range, cuisine, menu link and
    whether it takes bookings. Self-published ratings are ignored: a venue grading itself is
    not evidence."""
    got = fetch_page(url)
    if not got:
        return {}
    page, final = got
    facts: dict = {}

    def meta(*props):
        for prop in props:
            m = (re.search(r'<meta[^>]+(?:property|name)=["\']%s["\'][^>]*content=["\']([^"\']+)' % re.escape(prop), page, re.I)
                 or re.search(r'<meta[^>]+content=["\']([^"\']+)["\'][^>]*(?:property|name)=["\']%s["\']' % re.escape(prop), page, re.I))
            if m:
                return html.unescape(m.group(1).strip())
        return None

    img = meta("og:image:secure_url", "og:image", "twitter:image")
    if img:
        img = _join(final, img)
        # Site-wide share cards and banners are usually text on a background, not a photograph
        # of the place; on a food app they read as a screenshot of a website.
        # A shop's share image (Shopify serves from /cdn/shop/) is a product, not the place.
        if img.startswith("http") and not re.search(r"/cdn/shop/|cdn\.shopify\.com|/products?/", img, re.I) and not re.search(
                r"logo|favicon|icon|placeholder|default|banner|header|slider|slide[-_]|screenshot|og[-_]?image|social|share|fb[-_]|twitter|seo|thumbnail[-_]default", img, re.I):
            if not FLYER.search(img.rsplit("/", 1)[-1]):
                facts["photo"] = img.replace("http://", "https://", 1)
    desc = meta("og:description", "description", "twitter:description")
    # Boilerplate ("Just another WordPress site", cookie notices) is not a description.
    if desc and 30 <= len(desc) <= 400 and not re.search(r"wordpress|wix|squarespace|cookie|lorem", desc, re.I):
        facts["about"] = re.sub(r"\s+", " ", desc)

    for d in _ld_blocks(page):
        t = d.get("@type")
        t = " ".join(t) if isinstance(t, list) else str(t or "")
        if not VENUE_TYPES.search(t):
            continue
        hrs = _hours_from_spec(d.get("openingHoursSpecification")) if d.get("openingHoursSpecification") else None
        if not hrs and isinstance(d.get("openingHours"), (str, list)):
            oh = d["openingHours"]
            hrs = "; ".join(oh) if isinstance(oh, list) else oh
            if not re.fullmatch(r"[A-Za-z ,:\-;0-9]+", hrs or ""):
                hrs = None
        if hrs:
            facts.setdefault("hours", hrs)
        pr = d.get("priceRange")
        if isinstance(pr, str) and 0 < len(pr) <= 24:
            facts.setdefault("price", pr.strip())
        sc = d.get("servesCuisine")
        if sc:
            facts.setdefault("cuisines", [c for c in (sc if isinstance(sc, list) else [sc]) if isinstance(c, str)][:4])
        menu = d.get("hasMenu") or d.get("menu")
        if isinstance(menu, dict):
            menu = menu.get("url")
        if isinstance(menu, str) and menu.startswith("http"):
            facts.setdefault("menu", menu)
        ar = d.get("acceptsReservations")
        if ar in (True, "True", "true", "Yes", "yes"):
            facts.setdefault("bookings", True)
    try:
        site_extras(page, final, facts)
    except Exception:  # one venue's odd page must never stop a whole city's build
        pass
    return facts


# ── More of what the venue shows on its own site: photographs and dishes ─────────────────
# Free, keyless, and the venue's own words and pictures: the photographs it puts on its
# homepage, gallery or menu page, and the dishes and prices its menu page lists. Read only
# where robots.txt allows, hotlinked never re-hosted, credited to the site with a link back.
IMG_BAD = re.compile(r"logo|favicon|icon|sprite|placeholder|avatar|badge|flag|payment|visa|mastercard|paypal|"
                     r"award|tripadvisor|certificate|qr[-_]|arrow|button|spinner|loader|pixel|spacer|blank|"
                     r"whatsapp|facebook|instagram|twitter|tiktok|youtube|linkedin|google|maps?[-_./]|emoji|"
                     r"gravatar|cookie|signature|badge|stamp|voucher|promo|campaign|competition|_mobile|-mobile|\.svg|\.gif|data:", re.I)
IMG_OK = re.compile(r"\.(jpe?g|png|webp|avif)(\?|$)|wixstatic\.com/media|squarespace-cdn|ctfassets|cloudinary|imgix", re.I)
SUBPAGE = re.compile(r"gallery|photos?|menus?|food|eat|dishes|kitchen|breakfast|lunch|dinner", re.I)
# A price in the venue's own currency: R, $, £, €, ¥, KSh, MX$ before the number, or € after it
# (Lisbon writes "12,50 €"). Group 1 is the symbol, group 2 the whole units.
PRICE = re.compile(r"(?<![\w$])(R|£|€|¥|KSh|Ksh|MX\$|A\$|\$)\s?(\d{1,5})(?:[.,]\d{2})?(?!\d)|(?<![\w.,])(\d{1,4})(?:[.,]\d{2})?\s?(€)")


def _price(m) -> tuple[str, int]:
    """(symbol, whole units) from a PRICE match, whichever side the symbol was on."""
    return (m.group(1), int(m.group(2))) if m.group(1) else (m.group(4), int(m.group(3)))
NOT_DISH = re.compile(r"deliver|order|book|call|whatsapp|total|vat|service charge|minimum|corkage|voucher|gift|"
                      r"terms|cookie|copyright|©|special|per person|subscribe|newsletter|opening|hours|monday|sunday|"
                      r"fee|serves \d|per guest|gratuity|per hour|event|venue hire|deposit", re.I)


def _attr(tag: str, name: str):
    m = re.search(r'\s%s=["\']([^"\']+)' % name, tag, re.I)
    return html.unescape(m.group(1)) if m else None


def _img_key(u: str) -> str:
    """The same photograph at different sizes is one photograph."""
    u = u.split("?")[0]
    u = re.sub(r"/v1/fill/.*$", "", u)
    u = re.sub(r"-\d{2,4}x\d{2,4}(?=\.\w+$)", "", u).lower()
    # The same file name on the same site is the same photo, even from another folder
    # (a hero image copied into uploads/, for example).
    host = re.sub(r"^https?://(www\.)?", "", u).split("/")[0]
    return host + "/" + u.rsplit("/", 1)[-1]


def page_images(page: str, base: str) -> list[str]:
    out = []
    for m in re.finditer(r"<img\b[^>]*>", page, re.I):
        t = m.group(0)
        small = False
        for a, lo in (("width", 300), ("height", 200)):
            n = re.sub(r"\D", "", _attr(t, a) or "")
            if n and int(n) < lo:
                small = True
        if small or re.search(r"logo|icon", _attr(t, "alt") or "", re.I):
            continue
        src = None
        ss = _attr(t, "srcset") or _attr(t, "data-srcset")
        if ss:
            best = -1
            for part in ss.split(","):
                bits = part.strip().split()
                if not bits:
                    continue
                w = int(re.sub(r"\D", "", bits[1]) or 0) if len(bits) > 1 and bits[1].endswith("w") else 0
                if 0 < w <= 1800 and w > best or best < 0:
                    best, src = w, bits[0]
        src = src or _attr(t, "data-src") or _attr(t, "data-lazy-src") or _attr(t, "src")
        if src:
            out.append(src)
    out += [html.unescape(m.group(1)) for m in re.finditer(r"background(?:-image)?:\s*url\(\s*['\"]?([^'\")]+)", page, re.I)]
    good = []
    for src in out:
        u = _join(base, src.strip())
        if u.startswith("http") and IMG_OK.search(u) and not IMG_BAD.search(u) and not FLYER.search(u.rsplit("/", 1)[-1]):
            good.append(u.replace("http://", "https://", 1))
    return good


def page_lines(page: str) -> list[str]:
    t = re.sub(r"(?is)<(script|style|noscript|svg|nav|footer|header)\b.*?</\1>", " ", page)
    t = re.sub(r"(?i)<br\s*/?>|</(p|li|h\d|div|td|tr|dt|dd|span|strong|b)>", "\n", t)
    t = html.unescape(re.sub(r"<[^>]+>", " ", t))
    return [re.sub(r"\s+", " ", x).strip() for x in t.split("\n") if x.strip()]


def _dish_name(s: str):
    s = re.sub(r"[\s.\-–—…|:]+$", "", PRICE.sub("", s)).strip(" .-–—|:")
    if not (3 <= len(s) <= 60) or not re.match(r"[A-Za-zÀ-ÿ]", s) or NOT_DISH.search(s):
        return None
    if len(s.split()) > 9 or sum(c.isdigit() for c in s) > 3:
        return None
    # A question or a slogan is a promotion, and "Add avocado" is an extra, not a dish.
    if "?" in s or re.match(r"(?i)add\b|extra\b|\+", s) or re.search(r"(?i)\(\s*add|:.{25,}", s):
        return None
    return s


def page_dishes(page: str) -> list[dict]:
    """Dish names with their price, from a menu page. Only priced lines count, and a page
    needs at least three before any are kept: fewer is more likely a coincidence than a menu."""
    found = []
    # schema.org Menu first, when the site publishes it
    for d in _ld_blocks(page):
        for item in (d.get("hasMenuItem") or []) if isinstance(d.get("hasMenuItem"), list) else []:
            if isinstance(item, dict) and isinstance(item.get("name"), str):
                off = item.get("offers") or {}
                pr = off.get("price") if isinstance(off, dict) else None
                cur = {"ZAR": "R", "USD": "$", "GBP": "£", "EUR": "€", "JPY": "¥", "KES": "KSh", "MXN": "MX$", "AUD": "A$"}.get(
                    str(off.get("priceCurrency") or "").upper(), "") if isinstance(off, dict) else ""
                found.append({"n": item["name"].strip()[:60], **({"p": f"{cur}{pr}"} if pr and cur else {})})
    if len(found) < 3:
        found = []
        lines = page_lines(page)
        for i, line in enumerate(lines):
            m = PRICE.search(line)
            if not m:
                continue
            name = _dish_name(line)
            if not name:
                # price on its own line: the name is the line above, or two above when the
                # line above is the description
                for back in (1, 2):
                    if i - back >= 0 and not PRICE.search(lines[i - back]):
                        cand = lines[i - back]
                        if back == 1 and len(cand) > 60:
                            continue
                        name = _dish_name(cand)
                        if name:
                            break
            if name:
                sym, n = _price(m)
                if n >= 2:
                    found.append({"n": name, "p": f"{sym}{n}"})
    seen, out = set(), []
    for f in found:
        k = f["n"].lower()
        if k not in seen:
            seen.add(k)
            out.append(f)
    return out[:12] if len(out) >= 3 else []


def site_extras(page: str, final: str, facts: dict) -> None:
    host = urllib.parse.urlsplit(final).netloc
    imgs = page_images(page, final)
    dishes: list = []
    if not LOCATOR_HOST.search(host):
        links = []
        for m in re.finditer(r'<a\b[^>]*href=["\']([^"\'#]+)["\'][^>]*>(.*?)</a>', page, re.I | re.S):
            href = _join(final, html.unescape(m.group(1)))
            text = re.sub(r"<[^>]+>", " ", m.group(2))
            if urllib.parse.urlsplit(href).netloc == host and href.rstrip("/") != final.rstrip("/") \
                    and SUBPAGE.search(urllib.parse.urlsplit(href).path + " " + text) \
                    and not re.search(r"\.(pdf|jpe?g|png|zip)$", href, re.I):
                links.append(href)
        menu_first = sorted(dict.fromkeys(links), key=lambda h: 0 if re.search(r"menu", h, re.I) else 1)
        if facts.get("menu", "").startswith("http") and urllib.parse.urlsplit(facts["menu"]).netloc == host:
            menu_first.insert(0, facts["menu"])
        for href in list(dict.fromkeys(menu_first))[:2]:
            got = fetch_page(href)
            if not got:
                continue
            sub, sub_final = got
            imgs += page_images(sub, sub_final)
            if not dishes:
                dishes = page_dishes(sub)
                if dishes and "menu" not in facts and re.search(r"menu", sub_final, re.I):
                    facts["menu"] = sub_final
    if not dishes:
        dishes = page_dishes(page)
    # A chain's store-locator page shows the brand logo and stock product shots, not this
    # branch, so it gives no gallery. A PNG share image is nearly always a logo.
    if LOCATOR_HOST.search(host):
        imgs = []
    lead = facts.get("photo") or ""
    seen, gallery = set(), []
    for u in ([lead] if lead and not re.search(r"\.png(\?|$)", lead, re.I) else []) + imgs:
        k = _img_key(u)
        if k not in seen:
            seen.add(k)
            gallery.append(u)
    if len(gallery) >= 2 and not LOCATOR_HOST.search(host):
        facts["gallery"] = gallery[:8]
    if dishes:
        facts["dishes"] = dishes


OSM_KEEP = ("opening_hours", "cuisine", "outdoor_seating", "diet:vegan", "diet:vegetarian", "diet:halal",
            "wheelchair", "reservation", "takeaway", "delivery", "internet_access", "smoking")
# Public Overpass servers are often busy (502s, timeouts). Try each, twice, with a pause:
# a city without OSM tags still builds, it just has fewer hours and details.
OVERPASS = ["https://overpass-api.de/api/interpreter", "https://overpass.private.coffee/api/interpreter",
            "https://maps.mail.ru/osm/tools/overpass/api/interpreter", "https://overpass.kumi.systems/api/interpreter"]


def osm_tags(box) -> list[dict]:
    """Whole box first; if every mirror fails (Johannesburg's box returned nothing), retry as
    four tiles so each query is a quarter the size and fits the servers' time limit."""
    out = _osm_query(box, 360)
    if out:
        return out
    xmin, ymin, xmax, ymax = box
    mx, my = (xmin + xmax) / 2, (ymin + ymax) / 2
    seen, merged = set(), []
    for t in [(xmin, ymin, mx, my), (mx, ymin, xmax, my), (xmin, my, mx, ymax), (mx, my, xmax, ymax)]:
        for o in _osm_query(t, 240):
            k = (o["name"], round(o["lat"], 5), round(o["lon"], 5))
            if k not in seen:
                seen.add(k)
                merged.append(o)
    print("osm tiled", len(merged))
    return merged


def _osm_query(box, budget) -> list[dict]:
    """Every named food or drink place in the box from OpenStreetMap, with the tags locals
    maintain — hours, cuisine, outdoor seating, vegan options. One request per city."""
    xmin, ymin, xmax, ymax = box
    q = f"""[out:json][timeout:90];
      nwr["amenity"~"^(restaurant|cafe|bar|pub|fast_food|ice_cream|biergarten)$"]["name"]({ymin},{xmin},{ymax},{xmax});
      out center tags qt;"""
    deadline = time.time() + budget  # bounded, so the weekly job stays inside its limit
    for attempt, url in enumerate(OVERPASS * 2):
        if time.time() > deadline:
            break
        if attempt:
            time.sleep(15)
        try:
            data = urllib.parse.urlencode({"data": q}).encode()
            req = urllib.request.Request(url, data=data, headers={"User-Agent": BOT_UA})
            with urllib.request.urlopen(req, timeout=100) as r:
                els = json.load(r).get("elements", [])
            out = []
            for e in els:
                lat = e.get("lat") or (e.get("center") or {}).get("lat")
                lon = e.get("lon") or (e.get("center") or {}).get("lon")
                if lat is None:
                    continue
                out.append({"name": e["tags"]["name"], "lat": lat, "lon": lon,
                            **{k: v for k, v in e["tags"].items() if k in OSM_KEEP}})
            print("osm", len(out), "places from", url)
            return out
        except Exception as ex:
            print("overpass failed", url, ex)
    return []


def _norm(n: str) -> str:
    return re.sub(r"[^a-z0-9]", "", re.sub(r"\b(the|restaurant|cafe|café|bar|grill|and|&)\b", "", n.lower()))


def match_osm(venues: list[dict], osm: list[dict]) -> int:
    """Same place = same normalised name within ~150 m. Name alone would merge every branch of
    a chain; distance alone would merge neighbours. Both, or no match."""
    import math
    grid: dict = {}
    for o in osm:
        grid.setdefault(_norm(o["name"]), []).append(o)
    hit = 0
    for v in venues:
        best = None
        for o in grid.get(_norm(v["name"]), []):
            dy = (o["lat"] - v["lat"]) * 111_000
            dx = (o["lon"] - v["lon"]) * 111_000 * math.cos(math.radians(v["lat"]))
            d = math.hypot(dx, dy)
            if d < 150 and (best is None or d < best[0]):
                best = (d, o)
        if best:
            o = best[1]
            osm_facts = {k: o[k] for k in OSM_KEEP if k in o}
            if osm_facts:
                v["osm"] = osm_facts
                hit += 1
    return hit


def build(release: str, slug: str, box) -> None:
    import duckdb  # only the full build needs it; `--finish` runs without
    con = duckdb.connect()
    con.execute("INSTALL httpfs; LOAD httpfs; SET s3_region='us-west-2';")
    src = f"read_parquet('s3://overturemaps-us-west-2/release/{release}/theme=places/type=place/*', hive_partitioning=1)"
    cols = {r[0]: r[1] for r in con.execute(f"DESCRIBE SELECT * FROM {src}").fetchall()}
    print("columns:", {k: v[:60] for k, v in cols.items()})
    # Overture renamed its category field across releases; use the FINEST one this release
    # carries. `basic_category` is a coarse bucket ("restaurant") and preferring it collapsed
    # every pizza, sushi and steak house into one word, so no occasion tile could match them.
    if "taxonomy" in cols:
        cat = "taxonomy.primary"
    elif "categories" in cols:
        cat = "categories.primary"
    else:
        cat = "basic_category"
    pick = lambda name, expr: expr if name in cols else "NULL"
    like = " OR ".join(f"lower({cat}) LIKE '%{w}%'" for w in FOOD)
    notlike = " AND ".join(f"lower({cat}) NOT LIKE '%{w}%'" for w in NOT_FOOD)
    xmin, ymin, xmax, ymax = box
    rows = con.execute(f"""
      SELECT id, names.primary, {cat}, {pick('confidence', 'confidence')},
             {pick('websites', 'websites[1]')}, {pick('phones', 'phones[1]')},
             {pick('addresses', 'addresses[1].freeform')}, {pick('addresses', 'addresses[1].locality')},
             (bbox.xmin + bbox.xmax) / 2, (bbox.ymin + bbox.ymax) / 2,
             {pick('socials', 'socials[1]')}
      FROM {src}
      WHERE bbox.xmin > {xmin} AND bbox.xmax < {xmax} AND bbox.ymin > {ymin} AND bbox.ymax < {ymax}
        AND names.primary IS NOT NULL AND {cat} IS NOT NULL
        AND ({like}) AND ({notlike}) AND coalesce({pick('confidence', 'confidence')}, 1) >= 0.7
        AND coalesce({pick('operating_status', 'operating_status')}, 'open') = 'open'
      ORDER BY coalesce({pick('confidence', 'confidence')}, 1) DESC LIMIT 2500
    """).fetchall()
    # LIKE '%bar%' also matches "garbage_collection_service"; the regex is the real gate.
    rows = [r for r in rows if FOODISH.search(r[2]) and not NOT_FOODISH.search(r[2]) and not SHOP_NAME.search(r[1] or '')][:1500]
    venues = [dict(id=r[0], name=r[1], category=r[2], confidence=round(r[3], 2) if r[3] is not None else None, website=r[4], phone=r[5],
                   address=", ".join(x for x in (r[6], r[7]) if x), lon=round(r[8], 6), lat=round(r[9], 6),
                   social=r[10]) for r in rows]
    # A place's listed website is sometimes its landlord's or a neighbour's: a cafe inside a
    # church hall listed with the church's site. Its photos would then be the church's.
    for v in venues:
        host = urllib.parse.urlsplit(v["website"] or "").netloc.lower()
        if host and NOT_VENUE_SITE.search(host) and not NOT_VENUE_SITE.search(v["name"]):
            v["website"] = None
    with cf.ThreadPoolExecutor(32) as ex:
        futs = {ex.submit(page_facts, v["website"]): v for v in venues if v["website"]}
        for f in cf.as_completed(futs):
            futs[f].update(f.result())
    print(slug, "osm matches:", match_osm(venues, osm_tags(box)))
    for k in ("about", "hours", "price", "menu", "cuisines", "bookings"):
        print(" ", k, sum(1 for v in venues if k in v))
    print(" ", "gallery", sum(1 for v in venues if "gallery" in v), "dishes", sum(1 for v in venues if "dishes" in v))
    venues = [{k: v for k, v in x.items() if v not in (None, "")} for x in venues]
    os.makedirs("public/data", exist_ok=True)
    # Galleries and dishes load only when a reader opens a venue, so the list stays as light
    # as it was: a second file keyed by venue id.
    pages = {}
    for v in venues:
        g, d = v.pop("gallery", None), v.pop("dishes", None)
        if g or d:
            pages[v["id"]] = {k: x for k, x in (("g", g), ("d", d)) if x}
    with open(f"public/data/{slug}-pages.json", "w") as fh:
        json.dump(pages, fh, ensure_ascii=False, separators=(",", ":"))
    with open(f"public/data/{slug}.json", "w") as fh:
        json.dump({"source": f"Overture Maps Places {release}", "count": len(venues), "venues": venues},
                  fh, ensure_ascii=False, separators=(",", ":"))
    print(slug, len(venues), "venues,", sum(1 for v in venues if "photo" in v), "with photos")


# ── A photo for every card that can honestly have one ─────────────────────────────────────
# The list card used only the share image, so a venue whose site showed us eight photographs
# still drew a grey initials tile. Here, after the build, a card with no share image takes
# the first gallery photo that is really a photograph: a sensible size and shape, read from
# the image file's own first bytes, and not a divider, pattern or placeholder by name.
# A chain whose branch pages are store locators gets one photo from the brand's own home
# page, marked as the brand's, so the app can say so.
THUMB_BAD = re.compile(r"dummy|delim|divider|separator|pattern|texture|(^|[-_/])bg([-_.]|$)|background|shape|"
                       r"(^|[-_/])line|dots|wave|overlay|frame|border|corner|ornament|graphic|text|map|menu|"
                       r"screenshot|qr|coupon|poster|flyer|price|special|logo|icon|white|black|transparent|"
                       r"(^|[-_/])(\d{1,2}|img|image)\.(jpe?g|png|webp)$", re.I)
_dims_cache: dict = {}


def img_dims(url: str):
    """(width, height) from the first bytes of a JPEG, PNG, WebP or AVIF file, else None."""
    if url in _dims_cache:
        return _dims_cache[url]
    out = None
    try:
        req = urllib.request.Request(url, headers={"User-Agent": BOT_UA, "Range": "bytes=0-131071"})
        with urllib.request.urlopen(req, timeout=8) as r:
            d = r.read(131072)
        if d[:8] == b"\x89PNG\r\n\x1a\n":
            out = struct.unpack(">II", d[16:24])
        elif d[:2] == b"\xff\xd8":
            i = 2
            while i + 9 < len(d):
                if d[i] != 0xFF:
                    i += 1
                    continue
                mk = d[i + 1]
                if mk in (0xD8, 0x01) or 0xD0 <= mk <= 0xD7:
                    i += 2
                    continue
                ln = struct.unpack(">H", d[i + 2:i + 4])[0]
                if 0xC0 <= mk <= 0xCF and mk not in (0xC4, 0xC8, 0xCC):
                    h, w = struct.unpack(">HH", d[i + 5:i + 9])
                    out = (w, h)
                    break
                i += 2 + ln
        elif d[:4] == b"RIFF" and d[8:12] == b"WEBP":
            kind = d[12:16]
            if kind == b"VP8 ":
                w, h = struct.unpack("<HH", d[26:30])
                out = (w & 0x3FFF, h & 0x3FFF)
            elif kind == b"VP8L":
                b = int.from_bytes(d[21:25], "little")
                out = ((b & 0x3FFF) + 1, ((b >> 14) & 0x3FFF) + 1)
            elif kind == b"VP8X":
                out = (int.from_bytes(d[24:27], "little") + 1, int.from_bytes(d[27:30], "little") + 1)
        else:
            j = d.find(b"ispe")
            if j > 0:
                out = struct.unpack(">II", d[j + 8:j + 16])
    except Exception:
        out = None
    _dims_cache[url] = out
    return out


def is_photo(url: str, min_w: int = 480) -> bool:
    name = urllib.parse.urlsplit(url).path.rsplit("/", 1)[-1]
    if THUMB_BAD.search(name) or IMG_BAD.search(url):
        return False
    wh = img_dims(url)
    if not wh or not wh[0] or not wh[1]:
        return False
    w, h = wh
    if re.search(r"\.png(\?|$)", url, re.I) and w < 900:
        return False  # small PNGs are nearly always graphics
    return w >= min_w and h >= 300 and 0.6 <= w / h <= 2.3


NOT_VENUE_SITE = re.compile(r"kerk|church|chapel|parish|cathedral|mosque|masjid|synagogue|temple|municipal|\.gov\b|\.gov\.", re.I)


def brand_root(host: str) -> str:
    host = re.sub(r"^www\.", "", host.lower())
    parts = host.split(".")
    if len(parts) > 2 and re.match(r"(locations?|stores?|store|find|order|branches|restaurants|ourcafes)$", parts[0]):
        host = ".".join(parts[1:])
    return host


def finish_city(slug: str) -> None:
    path, ppath = f"public/data/{slug}.json", f"public/data/{slug}-pages.json"
    data = json.load(open(path))
    pages = json.load(open(ppath)) if os.path.exists(ppath) else {}
    venues = data["venues"]
    for v in venues:
        # `b` marked a photo from a brand's home page, a step that brought back adverts and was
        # dropped; those photos go. `s` (a chain's own shared photo) is worked out again below.
        if v.get("pf") == "b":
            v.pop("photo", None)
        if v.get("pf") in ("b", "s"):
            v.pop("pf", None), v.pop("ps", None)
    strip_untrusted(venues, pages)
    # 1) a gallery photo for cards with no share image
    need = [v for v in venues if not v.get("photo") and pages.get(v["id"], {}).get("g")]

    def first_photo(v):
        for u in pages[v["id"]]["g"][:6]:
            if is_photo(u):
                return u
        return None

    with cf.ThreadPoolExecutor(24) as ex:
        for v, u in zip(need, ex.map(first_photo, need)):
            if u:
                v["photo"], v["pf"] = u, "g"
    # 2) A chain shows one photo on every branch page. A real photograph of the brand's food or
    #    café (JPEG or WebP, not a share card, banner or app advert) is kept and marked as the
    #    brand's, so the app can say so; the list shows one branch per brand, so it never
    #    repeats. Share cards and other graphics stay off cards. (Looking up each brand's home
    #    page was tried and dropped: it returned adverts and website screenshots.)
    uses: dict = {}
    for v in venues:
        if v.get("photo"):
            uses[v["photo"]] = uses.get(v["photo"], 0) + 1
    BRAND_BAD = re.compile(r"og|seo|meta|share|social|customer|loyalty|app|banner|hero|faq|website|content|card|stock|"
                           r"promo|campaign|deal|special|logo|\.png", re.I)
    for v in venues:
        u = v.get("photo")
        if u and uses[u] > 1:
            name = urllib.parse.urlsplit(u).path.rsplit("/", 1)[-1]
            if re.search(r"\.(jpe?g|webp)$", name, re.I) and not BRAND_BAD.search(name) and v.get("website"):
                v["pf"], v["ps"] = "s", brand_root(urllib.parse.urlsplit(v["website"]).netloc)
    # 3) what most dishes cost, for the card, from the dishes their own menu lists
    for v in venues:
        ds = pages.get(v["id"], {}).get("d") or []
        prices = []
        for d in ds:
            m = re.match(r"(\D+)(\d+)$", d.get("p", ""))
            if m:
                prices.append((m.group(1), int(m.group(2))))
        syms = {p[0] for p in prices}
        if len(prices) >= 4 and len(syms) == 1:
            ns = sorted(p[1] for p in prices)
            med = ns[len(ns) // 2]
            ns = [n for n in ns if med / 3 <= n <= med * 3]
            if len(ns) >= 4:
                q = lambda f: ns[min(len(ns) - 1, int(f * (len(ns) - 1) + 0.5))]
                lo, hi, sym = q(0.25), q(0.75), syms.pop()
                # Above these a "menu" is catering platters, venue hire or pottery, not a meal.
                cap = {"R": 380, "$": 60, "£": 45, "€": 45, "¥": 7000, "KSh": 4000, "Ksh": 4000, "MX$": 700, "A$": 70}.get(sym, 0)
                v.pop("spend", None)
                # Below these a "dish" is an add-on or a misread (Massimo's pizzas at R4).
                floor = {"R": 20, "KSh": 100, "Ksh": 100, "¥": 150, "MX$": 25}.get(sym, 1.5)
                if cap and hi <= cap and lo >= floor:
                    v["spend"] = f"{sym}{lo}" if lo == hi else f"{sym}{lo}–{hi}"
    with open(path, "w") as fh:
        json.dump(data, fh, ensure_ascii=False, separators=(",", ":"))
    if pages:
        with open(ppath, "w") as fh:
            json.dump(pages, fh, ensure_ascii=False, separators=(",", ":"))
    n = len(venues)
    ph = sum(1 for v in venues if v.get("photo"))
    print(f"{slug}: {n} venues, {ph} with a card photo ({round(100 * ph / max(n, 1))}%): "
          f"{sum(1 for v in venues if v.get('pf') == 'g')} from galleries, "
          f"{sum(1 for v in venues if v.get('pf') == 's')} brand photos across {len({v.get('ps') for v in venues if v.get('pf') == 's'})} chains, "
          f"{sum(1 for v in venues if v.get('photo') and (v.get('pf') == 's' or uses.get(v['photo'], 0) == 1))} shown on a card, "
          f"{sum(1 for v in venues if v.get('website'))} with a website, {sum(1 for v in venues if v.get('spend'))} with a menu price range")


if __name__ == "__main__":
    # ONLY=london,tokyo builds just those cities; --finish reworks the photos and price ranges
    # of files already built, without reading Overture or the venues' pages again.
    only = [c for c in os.environ.get("ONLY", "").split(",") if c]
    todo = {k: v for k, v in CITIES.items() if not only or k in only}
    if "--finish" in sys.argv:
        for slug in todo:
            if os.path.exists(f"public/data/{slug}.json"):
                finish_city(slug)
        sys.exit(0)
    rel = latest_release()
    print("release", rel)
    for slug, box in todo.items():
        build(rel, slug, box)
        finish_city(slug)
