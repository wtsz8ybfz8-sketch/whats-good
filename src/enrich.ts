/**
 * More of a venue's page, from the venue's own website: the photographs it shows on its
 * homepage, gallery or menu page, and the dishes and prices its menu page lists.
 *
 * Free and keyless. The weekly data build (scripts/build_venues.py) reads each venue's own
 * site where its robots.txt allows, and writes `public/data/<city>-pages.json`, keyed by
 * venue id. That file loads once, the first time a reader opens a venue, so the list
 * loads exactly as before. Photographs are hotlinked through wsrv.nl at the size shown,
 * never re-hosted, and every one is credited to the site it came from with a link back.
 *
 * Paid place APIs (Google Places, Foursquare's photo and tip fields) were ruled out: both
 * charge, and Google needs a card on file before it answers at all.
 */
import { isUntrustedPhoto } from './photoTrust';
import type { Venue } from './venue';

export interface RichPhoto { url: string; full: string }
export interface Dish { name: string; price?: string }
export interface Rich { photos: RichPhoto[]; dishes: Dish[]; site?: string; siteUrl?: string }

interface PageEntry { g?: string[]; d?: { n: string; p?: string }[] }

const files: Record<string, Promise<Record<string, PageEntry>>> = {};
function load(slug: string) {
  return (files[slug] ??= fetch(`/data/${slug}-pages.json`)
    .then((r) => (r.ok ? r.json() : {}))
    .catch(() => {
      delete files[slug]; // a failed load is retried on the next venue, not remembered
      return {};
    }));
}

/* wsrv.nl, the free image CDN the cards already use: originals are often megabytes. */
const thumb = (u: string, w: number) =>
  `https://wsrv.nl/?url=${encodeURIComponent(u)}&w=${w}&h=${Math.round(w * 0.75)}&fit=cover&a=attention&output=webp&q=74`;
const large = (u: string) => `https://wsrv.nl/?url=${encodeURIComponent(u)}&w=1600&fit=inside&output=webp&q=80`;

export async function richFor(v: Venue): Promise<Rich | undefined> {
  if (!v.citySlug || !v.id.startsWith('eat-ov-')) return undefined;
  const entry = (await load(v.citySlug))[v.id.slice('eat-ov-'.length)];
  if (!entry) return undefined;
  /* A PNG named for the venue and nothing else ("Liguria.png") is its logo or a badge. */
  const named = (u: string) => {
    const f = (u.split('/').pop() || '').toLowerCase();
    const stem = f.replace(/\.(png|svg|webp|gif)$/, '');
    if (stem === f) return false;
    const key = stem.replace(/[^a-z]/g, '');
    return key.length >= 3 && v.name.toLowerCase().replace(/[^a-z]/g, '').startsWith(key);
  };
  const photos = (entry.g || []).filter((u) => !isUntrustedPhoto(u) && !named(u) && !/logo|partner|sponsor|award|badge|certif|accredit/i.test(u.split('/').pop() || '')).map((u, i) => ({ url: thumb(u, i ? 520 : 1100), full: large(u) }));
  const dishes = (entry.d || []).map((d) => ({ name: d.n, price: d.p }));
  if (photos.length < 2 && !dishes.length) return undefined;
  let site: string | undefined;
  try { site = v.hasOwnWebsite ? new URL(v.externalLink).hostname.replace(/^www\./, '') : undefined; } catch { /* no site */ }
  return { photos: photos.length >= 2 ? photos : [], dishes, site, siteUrl: v.hasOwnWebsite ? v.externalLink : undefined };
}
