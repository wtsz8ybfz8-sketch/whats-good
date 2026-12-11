/**
 * A venue's full page from Google Places: its photographs, what people say about it,
 * what it serves, its reviews. Loaded only when a reader opens one venue.
 *
 * Our own city files list 1,500 Cape Town places from open data, which tells you a name
 * and an address and little else: a third have any photo, one in twenty a menu. That is
 * why the page read as a wall. Google holds the photographs and the reviews, so the page
 * asks Google for this one venue when it is opened, and for nothing else.
 *
 * Cost, at Google's published prices (Dec 2026): matching the venue is an IDs-only Text
 * Search (no charge); the details are one Enterprise + Atmosphere call (1,000 free a month,
 * then $25 per 1,000); each photograph shown is one Place Photo (1,000 free, then $7 per
 * 1,000). Photos load as the reader reaches them, not all at once.
 *
 * Terms: Google's Places content may not sit beside a non-Google map, and our list map is
 * OpenStreetMap. So this content appears only on the venue page, where no map is shown,
 * and never on the list. Every photograph carries its author's name, every review its
 * author, and AI summaries carry Google's own disclosure line.
 */
import type { Venue } from './venue';

const API = '/api/places';

export interface RichPhoto { url: string; full: string; by?: string; byUri?: string }
export interface RichReview { author: string; authorUri?: string; rating?: number; when?: string; text: string }
export interface Rich {
  name: string;
  photos: RichPhoto[];
  rating?: number;
  ratings?: number;
  summary?: { text: string; disclosure?: string };
  editorial?: string;
  serves: string[];
  goodFor: string[];
  price?: string;
  hours?: string[];
  reviews: RichReview[];
  mapsUri?: string;
}

interface GText { text?: string }
interface GPlace {
  id?: string;
  displayName?: GText;
  photos?: { name?: string; authorAttributions?: { displayName?: string; uri?: string }[] }[];
  rating?: number;
  userRatingCount?: number;
  priceRange?: { startPrice?: { units?: string; currencyCode?: string }; endPrice?: { units?: string; currencyCode?: string } };
  regularOpeningHours?: { weekdayDescriptions?: string[] };
  editorialSummary?: GText;
  generativeSummary?: { overview?: GText; disclosureText?: GText };
  reviewSummary?: { text?: GText; disclosureText?: GText };
  reviews?: {
    rating?: number; relativePublishTimeDescription?: string; text?: GText; originalText?: GText;
    authorAttribution?: { displayName?: string; uri?: string };
  }[];
  googleMapsUri?: string;
  [flag: string]: unknown;
}

const SERVES: [string, string][] = [
  ['servesBreakfast', 'Breakfast'], ['servesBrunch', 'Brunch'], ['servesLunch', 'Lunch'],
  ['servesDinner', 'Dinner'], ['servesCoffee', 'Coffee'], ['servesDessert', 'Dessert'],
  ['servesVegetarianFood', 'Vegetarian dishes'], ['servesBeer', 'Beer'], ['servesWine', 'Wine'],
  ['servesCocktails', 'Cocktails'],
];
const GOOD_FOR: [string, string][] = [
  ['outdoorSeating', 'Outdoor seating'], ['reservable', 'Takes bookings'], ['goodForGroups', 'Groups'],
  ['goodForChildren', 'Children'], ['allowsDogs', 'Dogs welcome'], ['liveMusic', 'Live music'],
  ['takeout', 'Takeaway'], ['delivery', 'Delivery'],
];

/* Our own ids are prefixed; a Google venue's id is Google's place id. */
const googleId = (v: Venue) => (/^(eat-|osm-)/.test(v.id) ? undefined : v.id);

const norm = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[^a-z0-9 ]/g, ' ');
const GENERIC = /^(the|and|cafe|restaurant|coffee|bar|kitchen|grill|eatery|bistro|co|sa|cape|town)$/;
/* A match by name, so a search near the venue that returns the place next door is refused
   rather than shown as this venue's photographs. */
function sameName(a: string, b: string): boolean {
  const wa = norm(a).split(/\s+/).filter((w) => w.length > 2 && !GENERIC.test(w));
  const nb = norm(b);
  return wa.length ? wa.some((w) => nb.includes(w)) : norm(a).trim() === nb.trim();
}

async function matchId(v: Venue, signal: AbortSignal): Promise<string | undefined> {
  if (typeof v.latitude !== 'number' || typeof v.longitude !== 'number') return undefined;
  const r = await fetch(API + '?path=searchText', {
    method: 'POST',
    signal,
    /* IDs only: the one Text Search tier Google does not charge for. */
    headers: { 'Content-Type': 'application/json', 'X-Goog-FieldMask': 'places.id' },
    body: JSON.stringify({
      textQuery: v.name,
      maxResultCount: 1,
      locationBias: { circle: { center: { latitude: v.latitude, longitude: v.longitude }, radius: 250 } },
    }),
  });
  if (!r.ok) return undefined;
  const d = await r.json() as { places?: { id?: string }[] };
  return d.places?.[0]?.id;
}

const photoUrl = (name: string, w: number) => `${API}?photo=${encodeURIComponent(name)}&w=${w}`;
const rands = (u?: string) => (u ? 'R' + Number(u).toLocaleString('en-ZA') : '');

function shape(p: GPlace): Rich {
  const start = p.priceRange?.startPrice?.units;
  const end = p.priceRange?.endPrice?.units;
  const zar = (p.priceRange?.startPrice?.currencyCode || p.priceRange?.endPrice?.currencyCode) === 'ZAR';
  const summary = p.reviewSummary?.text?.text
    ? { text: p.reviewSummary.text.text, disclosure: p.reviewSummary.disclosureText?.text }
    : p.generativeSummary?.overview?.text
      ? { text: p.generativeSummary.overview.text, disclosure: p.generativeSummary.disclosureText?.text }
      : undefined;
  return {
    name: p.displayName?.text || '',
    photos: (p.photos || []).filter((x) => x.name).slice(0, 10).map((x) => ({
      url: photoUrl(x.name!, 800),
      full: photoUrl(x.name!, 1600),
      by: x.authorAttributions?.[0]?.displayName,
      byUri: x.authorAttributions?.[0]?.uri,
    })),
    rating: typeof p.rating === 'number' ? p.rating : undefined,
    ratings: p.userRatingCount,
    summary,
    editorial: p.editorialSummary?.text,
    serves: SERVES.filter(([k]) => p[k] === true).map(([, l]) => l),
    goodFor: GOOD_FOR.filter(([k]) => p[k] === true).map(([, l]) => l),
    price: zar && (start || end)
      ? (start && end ? rands(start) + '–' + rands(end) : start ? 'From ' + rands(start) : 'Up to ' + rands(end)) + ' a person'
      : undefined,
    hours: p.regularOpeningHours?.weekdayDescriptions,
    reviews: (p.reviews || [])
      .map((r) => ({
        author: r.authorAttribution?.displayName || 'A Google user',
        authorUri: r.authorAttribution?.uri,
        rating: r.rating,
        when: r.relativePublishTimeDescription,
        text: (r.text?.text || r.originalText?.text || '').trim(),
      }))
      .filter((r) => r.text.length > 40)
      .slice(0, 4),
    mapsUri: p.googleMapsUri,
  };
}

const memo = new Map<string, Promise<Rich | null>>();

/** The venue's full page, or null when Google has nothing for it or cannot be reached. */
export function richFor(v: Venue): Promise<Rich | null> {
  const key = v.id;
  const hit = memo.get(key);
  if (hit) return hit;
  const run = (async (): Promise<Rich | null> => {
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), 12_000);
    try {
      const id = googleId(v) || await matchId(v, ctl.signal);
      if (!id) return null;
      const r = await fetch(API + '?details=' + encodeURIComponent(id), { signal: ctl.signal });
      if (!r.ok) return null;
      const rich = shape(await r.json() as GPlace);
      if (!googleId(v) && !sameName(v.name, rich.name)) return null;
      return rich;
    } catch {
      return null;
    } finally {
      clearTimeout(t);
    }
  })();
  memo.set(key, run);
  /* A failure is not remembered, so a later visit can try again. */
  run.then((x) => { if (!x) memo.delete(key); });
  return run;
}
