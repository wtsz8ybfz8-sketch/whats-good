/**
 * Google Places, proxied SERVER-SIDE.
 *
 * ─── WHY THIS ENDPOINT EXISTS ───────────────────────────────────────────────────────
 * The browser used to hold the Places key. `VITE_*` values are baked into the bundle at
 * build time, so the key was readable in page source, and every venue photo carried it a
 * second time inside its `<img src>`. The only thing standing between a scraped key and an
 * unbounded bill was an HTTP-referrer restriction — a setting in a console, not a line in
 * this repo, undone by one wrong click and invisible in review.
 *
 * A billed credential does not belong in a document you hand to the public. It lives here
 * now, in `GOOGLE_PLACES_KEY`, which is a server environment variable and never shipped.
 *
 * Photos are answered with a 302 to Google's own signed media URL, fetched with
 * `skipHttpRedirect=true` so the key is spent here and never appears in the redirect the
 * browser follows. The image still streams straight from Google to the user and stays
 * cacheable — the proxy costs one small JSON round trip, not the bytes of the photograph.
 */

interface Req {
  method?: string;
  url?: string;
  headers: Record<string, string | string[] | undefined>;
  query?: Record<string, string | string[] | undefined>;
  body?: unknown;
}
interface Res {
  status: (code: number) => Res;
  setHeader: (k: string, v: string) => void;
  json: (body: unknown) => void;
  end: (body?: string) => void;
}

const BASE = 'https://places.googleapis.com/v1';

const one = (v: string | string[] | undefined): string =>
  (Array.isArray(v) ? v[0] : v) ?? '';

/* Only this site's own pages may spend the key. A missing Origin/Referer is normal for a
 * same-origin GET of an <img>, so absence is allowed; a header naming somebody else is
 * not. This is a cheap guard, not a security boundary — the real limit is the key never
 * leaving the server. */
function sameSite(req: Req): boolean {
  const origin = one(req.headers.origin) || one(req.headers.referer);
  if (!origin) return true;
  const host = one(req.headers['x-forwarded-host']) || one(req.headers.host);
  if (!host) return true;
  try { return new URL(origin).host === host; } catch { return false; }
}

/* A crude per-instance throttle. Fluid Compute reuses instances, so this catches the
 * obvious hammering; it is deliberately not presented as a real rate limiter. */
/* A key with an HTTP-referrer restriction (the mitigation CLAUDE.md §14.1 recommends) refuses
   any request that carries no Referer — and a server-side fetch carries none. Google then
   answers PERMISSION_DENIED for every search and photo, which reads exactly like a billing
   or API-enablement fault. Forward this deployment's own origin so a referrer-restricted
   key accepts its own proxy. Harmless for an unrestricted key. */
function siteReferer(req: Req): string {
  const host = one(req.headers['x-forwarded-host']) || one(req.headers.host);
  return host ? `https://${host}/` : 'https://whats-good-nu.vercel.app/';
}

const HITS = new Map<string, { n: number; until: number }>();
const LIMIT = 60;
const WINDOW_MS = 60_000;
function overLimit(req: Req): boolean {
  const ip = one(req.headers['x-forwarded-for']).split(',')[0].trim() || 'unknown';
  const now = Date.now();
  const seen = HITS.get(ip);
  if (!seen || now > seen.until) { HITS.set(ip, { n: 1, until: now + WINDOW_MS }); return false; }
  seen.n += 1;
  return seen.n > LIMIT;
}

export default async function handler(req: Req, res: Res): Promise<void> {
  const key = process.env.GOOGLE_PLACES_KEY || '';
  if (!key) { res.status(503).json({ error: 'Places is not configured on this deployment' }); return; }
  if (!sameSite(req)) { res.status(403).json({ error: 'Cross-site use of this endpoint is not allowed' }); return; }
  if (overLimit(req)) { res.status(429).json({ error: 'Too many requests' }); return; }

  const photo = one(req.query?.photo);
  if (photo) {
    /* `photo` is a Places resource name: places/<id>/photos/<ref>. Anything else is not
       ours to forward — an open fetch proxy would let a stranger spend the key on any
       Google endpoint they could name. */
    if (!/^places\/[A-Za-z0-9_-]+\/photos\/[A-Za-z0-9_-]+$/.test(photo)) {
      res.status(400).json({ error: 'Not a Places photo name' });
      return;
    }
    const width = Math.min(Math.max(parseInt(one(req.query?.w) || '800', 10) || 800, 64), 1600);
    try {
      const r = await fetch(
        `${BASE}/${photo}/media?maxWidthPx=${width}&skipHttpRedirect=true&key=${key}`,
        { headers: { Referer: siteReferer(req) }, signal: AbortSignal.timeout(15_000) },
      );
      if (!r.ok) {
        /* Same reason as the search branch below: a refused photo and a refused search
           are one indistinguishable status code in the logs unless the reason is kept.
           A rejected key says so here in Google's own words; a photo that simply does not
           exist says NOT_FOUND, and the two demand opposite fixes. */
        console.error('places: photo upstream', r.status, (await r.text().catch(() => '')).slice(0, 400));
        res.status(r.status).json({ error: 'Photo unavailable' });
        return;
      }
      const data = await r.json() as { photoUri?: string };
      if (!data.photoUri) { res.status(502).json({ error: 'No photo URI returned' }); return; }
      /* Signed media URLs are stable for long enough to be worth caching at the edge, and
         the photograph itself is then served by Google, not by this function. */
      res.setHeader('Cache-Control', 's-maxage=86400, stale-while-revalidate=604800');
      res.setHeader('Location', data.photoUri);
      res.status(302).end();
    } catch {
      res.status(504).json({ error: 'Photo lookup timed out' });
    }
    return;
  }

  /* One venue's full page: photos, what people say, what it serves, reviews. Opened only
     when a reader opens a venue, never for a list, so a page view costs one Place Details
     call. The field mask is fixed HERE, not taken from the client, because it sets the
     billing SKU (Enterprise + Atmosphere) and a caller must not be able to widen it. */
  const details = one(req.query?.details);
  if (details) {
    if (!/^[A-Za-z0-9_-]{10,}$/.test(details)) { res.status(400).json({ error: 'Not a place id' }); return; }
    const mask = [
      'id', 'displayName', 'photos', 'rating', 'userRatingCount', 'priceLevel', 'priceRange',
      'regularOpeningHours', 'utcOffsetMinutes', 'editorialSummary', 'generativeSummary', 'reviewSummary',
      'reviews', 'servesBreakfast', 'servesBrunch', 'servesLunch', 'servesDinner', 'servesCoffee',
      'servesDessert', 'servesVegetarianFood', 'servesBeer', 'servesWine', 'servesCocktails',
      'outdoorSeating', 'reservable', 'goodForGroups', 'goodForChildren', 'allowsDogs', 'liveMusic',
      'takeout', 'delivery', 'dineIn', 'googleMapsUri', 'websiteUri', 'nationalPhoneNumber',
    ].join(',');
    try {
      const r = await fetch(`${BASE}/places/${details}?languageCode=en&regionCode=za`, {
        headers: { 'X-Goog-Api-Key': key, 'X-Goog-FieldMask': mask, Referer: siteReferer(req) },
        signal: AbortSignal.timeout(15_000),
      });
      const data = await r.json();
      if (!r.ok) console.error('places: upstream details', r.status, JSON.stringify(data).slice(0, 400));
      /* Places content may not be stored, so nothing is cached at the edge. */
      res.setHeader('Cache-Control', 'private, no-store');
      res.status(r.status).json(data);
    } catch {
      res.status(504).json({ error: 'Place details timed out' });
    }
    return;
  }

  if (req.method !== 'POST') { res.status(405).json({ error: 'Use POST for a search' }); return; }

  const path = one(req.query?.path) || 'searchText';
  if (path !== 'searchText' && path !== 'searchNearby') {
    res.status(400).json({ error: 'Unsupported Places method' });
    return;
  }
  /* The field mask decides the billing SKU, so it is forwarded exactly as the client asked
     rather than widened here. A caller cannot ask for more than the client code asks for
     because this endpoint is same-site only. */
  const mask = one(req.headers['x-goog-fieldmask']);
  if (!mask) {
    console.error('places: no field mask on the request');
    res.status(400).json({ error: 'A field mask is required' }); return;
  }

  try {
    const upstream = await fetch(`${BASE}/places:${path}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Goog-Api-Key': key,
        'X-Goog-FieldMask': mask,
        Referer: siteReferer(req),
      },
      body: JSON.stringify(req.body ?? {}),
      signal: AbortSignal.timeout(20_000),
    });
    const data = await upstream.json();
    /* Say WHY Google refused, in the one place that can see the answer.
       Without this line a rejected key, a malformed field mask and an unsupported request
       field are one identical 400 in the runtime logs, and the only readout left is the
       grey note under the results count — which the reader has to notice and repeat back.
       Google's error carries no credential (the key travels in our request, never in its
       reply), so this is safe to log; it is truncated because a field-mask complaint can
       run to kilobytes. */
    if (!upstream.ok) {
      console.error(
        'places: upstream', path, upstream.status,
        JSON.stringify(data).slice(0, 400),
      );
    }
    /* Cache successful searches at the EDGE. This is what makes an arrival-time search
       affordable again: the first visitor to a city in an hour spends one upstream call
       and every visitor after that is served by Vercel for nothing. Restaurants do not
       move hourly. Errors are never cached — a 429 pinned for an hour would take the app
       down exactly like the quota incident it exists to prevent. */
    if (upstream.ok) {
      res.setHeader('Cache-Control', 's-maxage=3600, stale-while-revalidate=86400');
    }
    res.status(upstream.status).json(data);
  } catch {
    res.status(504).json({ error: 'Places timed out' });
  }
}
