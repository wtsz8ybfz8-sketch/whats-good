/**
 * Venue search from OpenStreetMap, run SERVER-SIDE.
 *
 * ─── WHY THIS ENDPOINT EXISTS ───────────────────────────────────────────────────────
 * The browser cannot call Overpass from this origin. Two attempts proved it, in
 * production, with the console open:
 *
 *   1. POST → the Content-Type header makes it a non-simple request, so Chrome sends a
 *      preflight; Overpass answered without `Access-Control-Allow-Origin`.
 *   2. GET (no custom headers, no preflight) → overpass-api.de answered **403 in ~540ms**
 *      with no CORS headers at all, which the browser surfaces as:
 *      "blocked by CORS policy: No 'Access-Control-Allow-Origin' header is present".
 *
 * A public mirror is entitled to refuse an anonymous browser origin, and no amount of
 * client-side cleverness overrides that. Server-to-server has no CORS at all, sends a
 * proper User-Agent, and is what Overpass expects. So the call moves here.
 *
 * This is also the right place for it on cost grounds: one function response can be
 * cached at the edge and served to everyone, instead of every visitor hammering a
 * volunteer-run API.
 */

const ENDPOINTS = [
  'https://overpass-api.de/api/interpreter',
  'https://overpass.private.coffee/api/interpreter',
  'https://maps.mail.ru/osm/tools/overpass/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
  'https://overpass.osm.jp/api/interpreter',
];

const UA = 'whats-good/1.0 (+https://whats-good-nu.vercel.app)';

/* ── When every Overpass mirror refuses ──────────────────────────────────────────────
 * Observed live on 2026-12-11: a Berlin visitor got nothing, and /api/osm answered
 * "No Overpass mirror answered" for any city we have no file for. The public mirrors
 * refuse or throttle cloud-function traffic, so Overpass alone cannot carry a global app.
 * Nominatim (OSM's own geocoder) answers a structured amenity search inside a box, and
 * Photon (komoot) answers the same from the same OSM data. Both are free and keyless, and
 * the edge cache below means one call per city per hour, not one per visitor. Their rows
 * are reshaped into Overpass-style elements so the client needs no change. */
const NOMINATIM = 'https://nominatim.openstreetmap.org';
const PHOTON = 'https://photon.komoot.io';
const KIND_AMENITIES: Record<string, string[]> = {
  restaurant: ['restaurant', 'cafe', 'fast_food'],
  bar: ['bar', 'pub', 'nightclub'],
};

/** A named city's centre, for any city on earth, from Nominatim then Photon. */
async function geocode(city: string): Promise<[number, number] | null> {
  try {
    const r = await fetch(`${NOMINATIM}/search?format=jsonv2&limit=1&q=${encodeURIComponent(city)}`,
      { headers: { 'User-Agent': UA, 'Accept-Language': 'en' }, signal: AbortSignal.timeout(5000) });
    if (r.ok) {
      const d = (await r.json()) as Array<{ lat: string; lon: string }>;
      if (d[0]) return [Number(d[0].lat), Number(d[0].lon)];
    } else console.warn('osm: nominatim geocode', r.status);
  } catch (e) { console.warn('osm: nominatim geocode failed', String(e)); }
  try {
    const r = await fetch(`${PHOTON}/api/?limit=1&q=${encodeURIComponent(city)}`,
      { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(5000) });
    if (r.ok) {
      const d = (await r.json()) as { features?: Array<{ geometry?: { coordinates?: [number, number] } }> };
      const c = d.features?.[0]?.geometry?.coordinates;
      if (c) return [c[1], c[0]];
    } else console.warn('osm: photon geocode', r.status);
  } catch (e) { console.warn('osm: photon geocode failed', String(e)); }
  return null;
}

type El = { type: string; id: number; lat: number; lon: number; tags: Record<string, string> };

/** Named eating or drinking places in a ~5km box, from Nominatim's structured search. */
async function nominatimPlaces(lat: number, lon: number, kind: string): Promise<El[]> {
  const box = `${lon - 0.07},${lat + 0.045},${lon + 0.07},${lat - 0.045}`;
  const out: El[] = [];
  for (const amenity of KIND_AMENITIES[kind] || KIND_AMENITIES.restaurant) {
    try {
      const r = await fetch(`${NOMINATIM}/search?format=jsonv2&amenity=${amenity}&viewbox=${box}&bounded=1&limit=40&extratags=1&addressdetails=1`,
        { headers: { 'User-Agent': UA, 'Accept-Language': 'en' }, signal: AbortSignal.timeout(5000) });
      if (!r.ok) { console.warn('osm: nominatim search', amenity, r.status); continue; }
      const rows = (await r.json()) as Array<{
        osm_type: string; osm_id: number; lat: string; lon: string; name?: string; type?: string;
        extratags?: Record<string, string> | null; address?: Record<string, string>;
      }>;
      for (const p of rows) {
        if (!p.name) continue;
        const a = p.address || {};
        out.push({
          type: p.osm_type, id: p.osm_id, lat: Number(p.lat), lon: Number(p.lon),
          tags: {
            ...(p.extratags || {}), name: p.name, amenity: p.type || amenity,
            ...(a.road ? { 'addr:street': a.road } : {}),
            ...(a.house_number ? { 'addr:housenumber': a.house_number } : {}),
            ...(a.suburb || a.city_district ? { 'addr:suburb': a.suburb || a.city_district } : {}),
            ...(a.city || a.town ? { 'addr:city': a.city || a.town } : {}),
          },
        });
      }
    } catch (e) { console.warn('osm: nominatim search failed', amenity, String(e)); }
  }
  return out;
}

/** The same from Photon, when Nominatim refuses too. Fewer tags, still real places. */
async function photonPlaces(lat: number, lon: number, kind: string): Promise<El[]> {
  const out: El[] = [];
  const bbox = `${lon - 0.07},${lat - 0.045},${lon + 0.07},${lat + 0.045}`;
  for (const amenity of KIND_AMENITIES[kind] || KIND_AMENITIES.restaurant) {
    try {
      const r = await fetch(`${PHOTON}/api/?q=${amenity.replace('_', ' ')}&osm_tag=amenity:${amenity}&lat=${lat}&lon=${lon}&bbox=${bbox}&limit=40`,
        { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(5000) });
      if (!r.ok) { console.warn('osm: photon search', amenity, r.status); continue; }
      const d = (await r.json()) as { features?: Array<{ geometry?: { coordinates?: [number, number] }; properties?: Record<string, string | number> }> };
      for (const f of d.features || []) {
        const p = f.properties || {};
        const c = f.geometry?.coordinates;
        if (!p.name || !c) continue;
        const t = String(p.osm_type || 'N');
        out.push({
          type: t === 'W' ? 'way' : t === 'R' ? 'relation' : 'node', id: Number(p.osm_id), lat: c[1], lon: c[0],
          tags: {
            name: String(p.name), amenity: String(p.osm_value || amenity),
            ...(p.street ? { 'addr:street': String(p.street) } : {}),
            ...(p.housenumber ? { 'addr:housenumber': String(p.housenumber) } : {}),
            ...(p.district ? { 'addr:suburb': String(p.district) } : {}),
            ...(p.city ? { 'addr:city': String(p.city) } : {}),
          },
        });
      }
    } catch (e) { console.warn('osm: photon search failed', amenity, String(e)); }
  }
  return out;
}

/** Overpass from every mirror at once; the first good answer wins. */
async function overpass(query: string): Promise<{ elements: OsmEl[] } | null> {
  try {
    return await Promise.any(ENDPOINTS.map(async (endpoint) => {
      const r = await fetch(`${endpoint}?data=${encodeURIComponent(query)}`,
        { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(9000) });
      if (!r.ok) { console.warn('osm: overpass', endpoint, r.status); throw new Error(String(r.status)); }
      const data = (await r.json()) as { elements?: OsmEl[] };
      if (!Array.isArray(data.elements)) throw new Error('no elements');
      return { elements: data.elements };
    }));
  } catch {
    return null;
  }
}

const AMENITY: Record<string, string> = {
  restaurant: 'restaurant|cafe|fast_food|ice_cream',
  bar: 'bar|pub|biergarten|nightclub',
};

/** The cities this app ships. A radius beats an area-name lookup, which silently
 *  resolved to zero elements for Cape Town — verified by curl, not assumed. */
const CENTRES: Record<string, [number, number]> = {
  Johannesburg: [-26.2041, 28.0473],
  'Cape Town': [-33.9249, 18.4241],
  Durban: [-29.8587, 31.0218],
  Pretoria: [-25.7479, 28.2293],
  London: [51.5072, -0.1276],
  Paris: [48.8566, 2.3522],
  'New York': [40.7128, -74.006],
};

function buildQuery(city: string, kind: string): string | null {
  const centre = CENTRES[city];
  const amenity = AMENITY[kind];
  if (!centre || !amenity) return null;
  const filter = `["amenity"~"^(${amenity})$"]["name"]`;
  const around = `(around:6000,${centre[0]},${centre[1]})`;
  return `[out:json][timeout:25];\n(\n  node${filter}${around};\n  way${filter}${around};\n);\nout center tags 60;`;
}

/** The same radius sweep as buildQuery, but around an arbitrary coordinate instead of a
 *  named city. This is what makes discovery work ANYWHERE on earth rather than only in the
 *  handful of cities in CENTRES — fed by the reader's IP location (api/geo.ts) or, once
 *  granted, their precise position. */
function sweepQuery(lat: number, lon: number, kind: string): string | null {
  const amenity = AMENITY[kind];
  if (!amenity) return null;
  const filter = `["amenity"~"^(${amenity})$"]["name"]`;
  const around = `(around:6000,${lat},${lon})`;
  return `[out:json][timeout:25];\n(\n  node${filter}${around};\n  way${filter}${around};\n);\nout center tags 60;`;
}

interface Req { query?: Record<string, string | string[] | undefined> }
interface Res {
  status: (code: number) => Res;
  setHeader: (k: string, v: string) => void;
  json: (body: unknown) => void;
}

const one = (v: string | string[] | undefined): string =>
  (Array.isArray(v) ? v[0] : v) ?? '';

/* A second mode: the TAGS OpenStreetMap holds for one venue, looked up by position.
 *
 * This is the part Google will not tell you and OSM will, for free, because volunteers
 * walked in and recorded it: whether the kitchen does vegan, whether the door takes a
 * wheelchair, whether there is a table outside, whether they do takeaway. 60 metres is
 * tight enough that a match is the same building rather than its neighbour. */
function factsQuery(lat: number, lon: number): string {
  const filter = '["amenity"~"^(restaurant|cafe|fast_food|bar|pub|ice_cream|biergarten)$"]["name"]';
  return `[out:json][timeout:20];\n(\n  node${filter}(around:60,${lat},${lon});\n  way${filter}(around:60,${lat},${lon});\n);\nout tags center 8;`;
}

/* ── Free, real venue photographs ────────────────────────────────────────────────────
 *
 * Google Places photos are a paid tier the project will not buy, and NO free Places API
 * returns venue photos either (Foursquare's photo endpoint is premium-only; Geoapify and
 * Overture carry none). So photos are ASSEMBLED, not bought, from sources that are free:
 *
 *   1. the venue's own OSM `image` tag — the exact place, when a mapper added one;
 *   2. a Wikidata P18 photograph via `wikidata` / `brand:wikidata` — a real photo of the
 *      place or its brand (a KFC storefront, a Nando's branch), resolved in ONE batched
 *      call for every id at once;
 *   3. the og:image on the venue's own website — again the exact place.
 *
 * Logos (Wikidata P154) are deliberately refused: a grid of logos reads as advertising,
 * not as somewhere to eat. A venue with none of the three keeps its monogram plate, which
 * is a designed fallback, not a missing image. All of this runs server-side — where CORS,
 * a real User-Agent and the edge cache apply — and is cached with the venue list, so the
 * whole resolution happens once per city per hour, not once per visitor. */
interface OsmEl {
  type: string;
  id: number;
  tags?: Record<string, string>;
}

function commonsFile(filename: string): string {
  return `https://commons.wikimedia.org/wiki/Special:FilePath/${encodeURIComponent(filename)}?width=640`;
}

/** A usable image URL from an OSM `image` tag: an http(s) URL as-is, or a Commons file
 *  reference turned into a served URL. Anything else (a bare word, a dead scheme) is not
 *  an image and is ignored. */
function imageTagUrl(v?: string): string | null {
  if (!v) return null;
  if (/^https?:\/\//i.test(v)) return v;
  const file = v.replace(/^(File|Image):/i, '').trim();
  return file && /\.(jpe?g|png|webp|gif)$/i.test(file) ? commonsFile(file) : null;
}

/** P18 photographs for many Wikidata entities in a single request. P154 (logo) is never
 *  read. Returns qid → served Commons URL; failures simply leave a qid out. */
async function wikidataPhotos(qids: string[]): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  if (!qids.length) return out;
  try {
    const url = `https://www.wikidata.org/w/api.php?action=wbgetentities&ids=${qids.join('|')}&props=claims&format=json&origin=*`;
    const res = await fetch(url, {
      headers: { 'User-Agent': 'whats-good/1.0 (+https://whats-good-nu.vercel.app)' },
      signal: AbortSignal.timeout(6000),
    });
    if (!res.ok) return out;
    const data = (await res.json()) as {
      entities?: Record<string, { claims?: Record<string, Array<{ mainsnak?: { datavalue?: { value?: unknown } } }>> }>;
    };
    for (const [qid, ent] of Object.entries(data.entities || {})) {
      const file = ent.claims?.P18?.[0]?.mainsnak?.datavalue?.value;
      if (typeof file === 'string' && file) out.set(qid, commonsFile(file));
    }
  } catch {
    /* Leave whatever resolved; the rest fall through to website or monogram. */
  }
  return out;
}

/** Resolve a real photo for each named venue and write it back onto `tags.image`, so the
 *  cached Overpass response carries it and the client reads it with no extra round trip. */
async function addFreeImages(elements: OsmEl[]): Promise<void> {
  const named = elements.filter((e) => e.tags?.name);

  // 1) A direct image already on the venue wins — it is the exact place.
  const needsImage: OsmEl[] = [];
  for (const el of named) {
    const direct = imageTagUrl(el.tags!.image);
    if (direct) el.tags!.image = direct;
    else needsImage.push(el);
  }
  if (!needsImage.length) return;

  // 2) Wikidata P18 photographs, one batched call for every id present.
  const qidOf = new Map<OsmEl, string>();
  for (const el of needsImage) {
    const q = el.tags!.wikidata || el.tags!['brand:wikidata'];
    if (q && /^Q\d+$/.test(q)) qidOf.set(el, q);
  }
  const photos = await wikidataPhotos([...new Set(qidOf.values())]);
  for (const el of needsImage) {
    const q = qidOf.get(el);
    const img = q ? photos.get(q) : undefined;
    if (img) el.tags!.image = img;
  }
  /* A website og:image tier lived here. Measured against real data it resolved almost
     nothing — store-locator pages return a generic graphic or none — while adding a fetch
     per venue that pushed cold, large-city responses past the request timeout. Dropped:
     the cost was real and the benefit was not. A venue with no OSM image and no Wikidata
     photo keeps its monogram plate. */
}

export default async function handler(req: Req, res: Res): Promise<void> {
  const city = one(req.query?.city);
  const kind = one(req.query?.kind) || 'restaurant';
  const lat = Number(one(req.query?.lat));
  const lon = Number(one(req.query?.lon));

  const scope = one(req.query?.scope);
  /* Coordinates + scope=area are the "around me" sweep that makes the app global — any
     point on earth, not one of a handful of named cities. Coordinates alone stay the
     single-venue facts lookup. No coordinates falls back to the named-city sweep. */
  const haveCoords = Number.isFinite(lat) && Number.isFinite(lon) && (lat !== 0 || lon !== 0);
  /* Round the area sweep to a ~2km grid so nearby readers share ONE edge-cached response
     instead of each triggering a fresh live Overpass hit — those uncached live hits are what
     return 502 when the mirrors are busy (observed: New York & Cape Town 502 while London,
     already warm, served 200). Precise coords stay for the single-venue facts lookup. */
  const grid = (n: number) => Math.round(n * 50) / 50;
  const area = haveCoords && scope === 'area';
  let centre: [number, number] | null = area ? [grid(lat), grid(lon)] : null;
  let query: string | null;
  if (haveCoords && !area) query = factsQuery(lat, lon);
  else if (area) query = sweepQuery(centre![0], centre![1], kind);
  else {
    /* Any city on earth, not only the ones in CENTRES: geocode the name. */
    query = buildQuery(city, kind);
    centre = CENTRES[city] || null;
    if (!query && city && AMENITY[kind]) {
      centre = await geocode(city);
      if (centre) query = sweepQuery(grid(centre[0]), grid(centre[1]), kind);
    }
  }
  if (!query) {
    res.status(400).json({ error: 'Unknown city or kind, and no coordinates given' });
    return;
  }

  let data = await overpass(query);
  /* Area and city sweeps get the Nominatim, then Photon, fallback. The single-venue facts
     lookup does not: it is an extra, and a wrong neighbour is worse than no facts. */
  if (!data?.elements.length && centre) {
    let els: El[] = await nominatimPlaces(centre[0], centre[1], kind);
    if (!els.length) els = await photonPlaces(centre[0], centre[1], kind);
    const seen = new Set<string>();
    els = els.filter((e) => { const k = e.type + e.id; if (seen.has(k)) return false; seen.add(k); return true; });
    if (els.length) data = { elements: els.slice(0, 60) as unknown as OsmEl[] };
  }
  if (!data) {
    res.status(502).json({ error: 'No Overpass mirror answered' });
    return;
  }

  await addFreeImages(data.elements);
  res.setHeader('Cache-Control', data.elements.length
    ? 's-maxage=3600, stale-while-revalidate=86400'
    : 's-maxage=60');
  res.status(200).json(data);
}
