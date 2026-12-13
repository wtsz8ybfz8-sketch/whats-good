/**
 * A street-level photo of a venue's frontage, from Mapillary, for cards that have no photo
 * of their own. Asked for only when such a card scrolls into view.
 *
 * Mapillary is a free, open collection of street photos. Its API needs a client access
 * token, read from MAPILLARY_TOKEN. Until that variable exists this answers
 * `{ off: true }` and the card keeps its initials, so the feature switches itself on the
 * moment the token is added in Vercel and the site redeploys. Nothing else has to change.
 *
 * Choosing the photo: images within 45 m of the venue, not panoramas, whose camera faces
 * the venue (camera heading within 50 degrees of the bearing from the camera to the
 * venue). Of those, the nearest wins. A photo pointing down the street away from the door
 * is worse than initials, so if nothing faces the venue, nothing is returned.
 *
 * Mapillary's photo addresses are signed and expire, so the edge keeps an answer for six
 * hours, not a week. Credit "© Mapillary" is shown on every photo used, as its terms ask.
 */

interface Req { query?: Record<string, string | string[] | undefined> }
interface Res {
  status: (code: number) => Res;
  setHeader: (k: string, v: string) => void;
  json: (body: unknown) => void;
}

interface MlyImage {
  id: string;
  thumb_1024_url?: string;
  is_pano?: boolean;
  compass_angle?: number;
  computed_compass_angle?: number;
  geometry?: { coordinates: [number, number] };
  computed_geometry?: { coordinates: [number, number] };
  captured_at?: number;
}

const one = (v: string | string[] | undefined): string => (Array.isArray(v) ? v[0] : v) ?? '';
const rad = (d: number) => (d * Math.PI) / 180;

function metres(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const a = Math.sin(rad(lat2 - lat1) / 2) ** 2
    + Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(rad(lon2 - lon1) / 2) ** 2;
  return 6371000 * 2 * Math.asin(Math.sqrt(a));
}

function bearing(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const y = Math.sin(rad(lon2 - lon1)) * Math.cos(rad(lat2));
  const x = Math.cos(rad(lat1)) * Math.sin(rad(lat2))
    - Math.sin(rad(lat1)) * Math.cos(rad(lat2)) * Math.cos(rad(lon2 - lon1));
  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
}

const turn = (a: number, b: number) => { const d = Math.abs(a - b) % 360; return d > 180 ? 360 - d : d; };

export function pickFacing(images: MlyImage[], lat: number, lon: number): MlyImage | null {
  let best: { img: MlyImage; score: number } | null = null;
  for (const img of images) {
    if (img.is_pano || !img.thumb_1024_url) continue;
    const c = (img.computed_geometry || img.geometry)?.coordinates;
    const heading = img.computed_compass_angle ?? img.compass_angle;
    if (!c || typeof heading !== 'number') continue;
    const [ilon, ilat] = c;
    const dist = metres(ilat, ilon, lat, lon);
    if (dist > 45 || dist < 2) continue;
    const off = turn(heading, bearing(ilat, ilon, lat, lon));
    if (off > 50) continue;
    const score = dist + off * 0.4; // a few metres closer beats a slightly better angle
    if (!best || score < best.score) best = { img, score };
  }
  return best?.img ?? null;
}

export default async function handler(req: Req, res: Res): Promise<void> {
  const token = process.env.MAPILLARY_TOKEN;
  const lat = Number(one(req.query?.lat));
  const lon = Number(one(req.query?.lon));
  if (!token) {
    res.setHeader('Cache-Control', 'public, s-maxage=600');
    res.status(200).json({ off: true });
    return;
  }
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) {
    res.setHeader('Cache-Control', 'public, s-maxage=86400');
    res.status(200).json({});
    return;
  }

  const url = 'https://graph.mapillary.com/images?' + new URLSearchParams({
    access_token: token,
    fields: 'id,thumb_1024_url,is_pano,compass_angle,computed_compass_angle,geometry,computed_geometry,captured_at',
    lat: lat.toFixed(6),
    lng: lon.toFixed(6),
    radius: '45',
    limit: '40',
  });

  try {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), 5000);
    const r = await fetch(url, { signal: ctl.signal });
    clearTimeout(timer);
    if (!r.ok) {
      res.setHeader('Cache-Control', 'public, s-maxage=300');
      res.status(200).json({});
      return;
    }
    const body = (await r.json()) as { data?: MlyImage[] };
    const img = pickFacing(body.data || [], lat, lon);
    res.setHeader('Cache-Control', 'public, s-maxage=21600');
    res.status(200).json(img
      ? { photo: img.thumb_1024_url, credit: '© Mapillary', page: 'https://www.mapillary.com/app/?pKey=' + img.id }
      : {});
  } catch {
    res.setHeader('Cache-Control', 'public, s-maxage=300');
    res.status(200).json({});
  }
}
