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
import { isUntrustedPhoto, isGraphicFile } from './photoTrust';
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

/* A scraped menu earns its place only if it reads like a menu. Allergen keys ("Allergene : A, C,
   G") and section headings are not dishes, and a price under the floor is a misread (Massimo's
   pizzas at R4 were option add-ons parsed as mains). When most of a menu fails, none of it shows:
   a half-wrong price list is worse than no list. Floors are per currency, in local units. */
const NOT_DISH = /allerg|^contains\b|may contain|glutine|lattosio|crostacei|solfiti|frutta a guscio|\bmenu\b|^(starters?|mains?|desserts?|drinks?|sides?|extras?|add[- ]?ons?)$/i;
const FLOOR: [RegExp, number][] = [[/^(R|ZAR)/i, 20], [/^(Ksh|KES)/i, 100], [/^(¥|JPY)/, 150], [/^(₹|Rs|INR)/i, 50], [/^(AED|Dhs?)/i, 8], [/^(฿|THB)/, 30], [/^(R\$|BRL)/, 8], [/^(Mex\$|MXN)/i, 25]];
function priceOk(p: string): boolean {
  const n = parseFloat((p.match(/\d+(?:[.,]\d+)?/)?.[0] || '').replace(',', '.'));
  if (!isFinite(n)) return true;
  const cur = p.replace(/[\d.,\s–-].*$/, '').trim();
  const floor = FLOOR.find(([re]) => re.test(cur))?.[1] ?? 1.5;
  return n >= floor;
}
/** A baked "R3–5 a dish" range is the same misread as the dishes under it: drop it. */
export function spendOk(spend?: string): string | undefined {
  return spend && priceOk(spend) ? spend : undefined;
}
export function realDishes(raw: { n: string; p?: string }[]): Dish[] {
  const named = raw.filter((d) => d.n && d.n.trim().length > 2 && !NOT_DISH.test(d.n.trim()));
  const ok = named.filter((d) => !d.p || priceOk(d.p));
  if (named.length && ok.length < named.length * 0.6) return [];
  return ok.map((d) => ({ name: d.n, price: d.p }));
}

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
    const full = v.name.toLowerCase().replace(/[^a-z]/g, '');
    if (key.length >= 3 && full.startsWith(key)) return true;
    /* "Nonna-long-scaled.png", "LTC-White-copy.png": the venue's first word or its initials
       leading a graphic file's name is its wordmark. */
    const words = v.name.toLowerCase().split(/[^a-z]+/).filter(Boolean);
    const parts = stem.split(/[^a-z0-9]+/).filter(Boolean);
    const lead = parts[0] || '';
    const initials = words.map((w) => w[0]).join('');
    const rest = parts.slice(1).every((p) => /^(\d+|x?\d+x\d+|long|round|white|black|dark|light|copy|scaled|horizontal|vertical|main|primary|alt|new|final|web|hd|small|large)$/.test(p));
    return rest && ((lead.length >= 4 && lead === words[0]) || (initials.length >= 2 && lead === initials));
  };
  /* A PNG, SVG or GIF in a gallery is often a graphic (The Brasserie's led with a sister
     brand's wordmark), so photos lead and graphics go last. Dropping them outright would
     empty 3,819 galleries on a guess, so they stay, behind the photos. Promo tiles
     ("A la carte", "Collect", "Order online") are adverts, not the room, and go. */
  const graphic = (u: string) => isGraphicFile(u) && !/venue|interior|inside|food|dish|photo|img|dsc|pic|room|table|plate|kitchen|terrace|garden|view/i.test(u.split('/').pop() || '');
  const promo = (u: string) => /(^|[-_ ])(a[-_ ]?la[-_ ]?carte|collect(ion)?|delivery|take-?away|voucher|gift[-_ ]?card|order[-_ ]?online|special(s|-offer)?|promo|banner|flyer|poster)([-_ .]|$)/i.test(u.split('/').pop() || '');
  const gallery = [...(entry.g || [])].sort((x, y) => Number(graphic(x)) - Number(graphic(y)));
  const photos = gallery.filter((u) => !isUntrustedPhoto(u) && !named(u) && !promo(u) && !/logo|partner|sponsor|award|badge|certif|accredit/i.test(u.split('/').pop() || '')).map((u, i) => ({ url: thumb(u, i ? 520 : 1100), full: large(u) }));
  const dishes = realDishes(entry.d || []);
  if (photos.length < 2 && !dishes.length) return undefined;
  let site: string | undefined;
  try { site = v.hasOwnWebsite ? new URL(v.externalLink).hostname.replace(/^www\./, '') : undefined; } catch { /* no site */ }
  return { photos: photos.length >= 2 ? photos : [], dishes, site, siteUrl: v.hasOwnWebsite ? v.externalLink : undefined };
}
