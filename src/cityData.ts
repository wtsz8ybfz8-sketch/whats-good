/**
 * Venues from our own city files — `public/data/<city>.json`, built weekly by
 * `scripts/build_venues.py` (GitHub Actions) from Overture Maps Places plus each venue's own
 * website share image. No key, no quota, no bill, answers instantly from our own domain.
 *
 * Returns [] when the city has no file, so `fetchVenues` falls through to Google, then OSM.
 */
import { heroOk } from './photoTrust';
import { Venue } from './venue';
import { zoneFor, wallDate } from './cityClock';
import { spendOk } from './enrich';

interface CityVenue {
  id: string; name: string; category: string; confidence?: number;
  website?: string; phone?: string; address?: string; lat: number; lon: number;
  photo?: string; social?: string;
  /* Where the card photo came from when it is not the venue's share image: `g` the first real
     photograph in its own site's gallery, `s` a chain's own photo shared by its branches, with `ps` the
     brand's site. `spend` is the middle half of the dish prices their own menu lists. */
  pf?: 'g' | 's'; ps?: string; spend?: string;
  /* From the venue's own site (weekly build): its description, schema.org hours in OSM
     grammar, price range, menu and booking links. */
  about?: string; hours?: string; price?: string; menu?: string; bookings?: boolean;
  /* From the matching OpenStreetMap node (same name within 150 m). */
  osm?: Record<string, string>;
}

const FILES: Record<string, string> = {
  'cape town': 'cape-town', 'kaapstad': 'cape-town',
  johannesburg: 'johannesburg', joburg: 'johannesburg',
  durban: 'durban',
  pretoria: 'pretoria', tshwane: 'pretoria',
  gqeberha: 'gqeberha', 'port elizabeth': 'gqeberha',
  stellenbosch: 'stellenbosch',
  london: 'london',
  'new york': 'new-york', 'new york city': 'new-york', nyc: 'new-york', manhattan: 'new-york', brooklyn: 'new-york',
  lisbon: 'lisbon', lisboa: 'lisbon',
  nairobi: 'nairobi',
  melbourne: 'melbourne',
  'mexico city': 'mexico-city', 'ciudad de méxico': 'mexico-city', 'ciudad de mexico': 'mexico-city', cdmx: 'mexico-city',
  tokyo: 'tokyo', '東京': 'tokyo',
  berlin: 'berlin',
  paris: 'paris',
  'amsterdam': 'amsterdam',
  'barcelona': 'barcelona',
  'madrid': 'madrid',
  'roma': 'rome', 'rome': 'rome',
  'milan': 'milan', 'milano': 'milan',
  'dublin': 'dublin',
  'edinburgh': 'edinburgh',
  'manchester': 'manchester',
  'copenhagen': 'copenhagen', 'kobenhavn': 'copenhagen', 'københavn': 'copenhagen',
  'stockholm': 'stockholm',
  'vienna': 'vienna', 'wien': 'vienna',
  'prague': 'prague', 'praha': 'prague',
  'istanbul': 'istanbul',
  'athens': 'athens', 'athina': 'athens',
  'dubai': 'dubai',
  'cairo': 'cairo',
  'lagos': 'lagos',
  'accra': 'accra',
  'marrakech': 'marrakech', 'marrakesh': 'marrakech',
  'bombay': 'mumbai', 'mumbai': 'mumbai',
  'delhi': 'delhi', 'new delhi': 'delhi',
  'bangalore': 'bangalore', 'bengaluru': 'bangalore',
  'singapore': 'singapore',
  'bangkok': 'bangkok',
  'hong kong': 'hong-kong',
  'seoul': 'seoul',
  'osaka': 'osaka',
  'sydney': 'sydney',
  'auckland': 'auckland',
  'san francisco': 'san-francisco', 'sf': 'san-francisco',
  'los angeles': 'los-angeles',
  'chicago': 'chicago',
  'toronto': 'toronto',
  'montreal': 'montreal',
  'miami': 'miami', 'miami beach': 'miami',
  'austin': 'austin',
  'sao paulo': 'sao-paulo',
  'rio': 'rio-de-janeiro', 'rio de janeiro': 'rio-de-janeiro',
  'buenos aires': 'buenos-aires',
  'bogota': 'bogota',
  'lima': 'lima',
};
const BOXES: [string, number, number, number, number][] = [
  ['cape-town', 18.30, -34.15, 18.75, -33.75],
  ['johannesburg', 27.85, -26.35, 28.20, -26.00],
  ['durban', 30.90, -29.95, 31.10, -29.75],
  ['pretoria', 28.05, -25.90, 28.40, -25.65],
  ['gqeberha', 25.45, -34.06, 25.70, -33.85],
  ['stellenbosch', 18.80, -33.99, 18.92, -33.89],
  ['london', -0.25, 51.45, 0.05, 51.56],
  ['new-york', -74.03, 40.68, -73.90, 40.82],
  ['lisbon', -9.23, 38.69, -9.09, 38.80],
  ['nairobi', 36.70, -1.33, 36.90, -1.21],
  ['melbourne', 144.90, -37.86, 145.03, -37.77],
  ['mexico-city', -99.22, 19.37, -99.12, 19.45],
  ['tokyo', 139.68, 35.64, 139.79, 35.72],
  ['berlin', 13.28, 52.46, 13.49, 52.56],
  ['paris', 2.25, 48.815, 2.42, 48.905],
  ['amsterdam', 4.83, 52.34, 4.96, 52.4],
  ['barcelona', 2.1, 41.35, 2.23, 41.45],
  ['madrid', -3.75, 40.38, -3.63, 40.47],
  ['rome', 12.43, 41.86, 12.55, 41.93],
  ['milan', 9.12, 45.43, 9.24, 45.51],
  ['dublin', -6.32, 53.32, -6.2, 53.38],
  ['edinburgh', -3.25, 55.92, -3.13, 55.98],
  ['manchester', -2.3, 53.44, -2.18, 53.51],
  ['copenhagen', 12.5, 55.64, 12.62, 55.71],
  ['stockholm', 17.98, 59.3, 18.12, 59.36],
  ['vienna', 16.3, 48.17, 16.43, 48.25],
  ['prague', 14.37, 50.04, 14.48, 50.11],
  ['istanbul', 28.92, 40.98, 29.06, 41.08],
  ['athens', 23.68, 37.94, 23.78, 38.02],
  ['dubai', 55.15, 25.07, 55.33, 25.27],
  ['cairo', 31.18, 29.98, 31.3, 30.1],
  ['lagos', 3.33, 6.42, 3.5, 6.62],
  ['accra', -0.25, 5.53, -0.12, 5.66],
  ['marrakech', -8.05, 31.6, -7.95, 31.66],
  ['mumbai', 72.8, 18.9, 72.9, 19.12],
  ['delhi', 77.1, 28.52, 77.28, 28.68],
  ['bangalore', 77.55, 12.9, 77.68, 13.02],
  ['singapore', 103.8, 1.27, 103.9, 1.33],
  ['bangkok', 100.48, 13.7, 100.6, 13.78],
  ['hong-kong', 114.13, 22.26, 114.2, 22.33],
  ['seoul', 126.92, 37.49, 127.07, 37.58],
  ['osaka', 135.46, 34.64, 135.53, 34.72],
  ['sydney', 151.17, -33.92, 151.24, -33.84],
  ['auckland', 174.72, -36.89, 174.8, -36.84],
  ['san-francisco', -122.46, 37.74, -122.38, 37.81],
  ['los-angeles', -118.45, 33.98, -118.2, 34.11],
  ['chicago', -87.7, 41.85, -87.6, 41.95],
  ['toronto', -79.45, 43.63, -79.33, 43.7],
  ['montreal', -73.63, 45.48, -73.54, 45.54],
  ['miami', -80.25, 25.72, -80.12, 25.82],
  ['austin', -97.78, 30.24, -97.7, 30.3],
  ['sao-paulo', -46.7, -23.6, -46.6, -23.53],
  ['rio-de-janeiro', -43.24, -22.99, -43.16, -22.9],
  ['buenos-aires', -58.46, -34.64, -58.36, -34.56],
  ['bogota', -74.1, 4.6, -74.02, 4.7],
  ['lima', -77.06, -12.14, -77.0, -12.08],
];
const cache: Record<string, Promise<CityVenue[]>> = {};
/** "São Paulo", "sao paulo" and " Sao Paulo " are one key. */
const plainCity = (c: string) => c.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase();
/** The city we hold a file for whose core contains this point, by its display name. A
 *  visitor whose IP names a district ("Sandton", "Westminster", "Shibuya") lands on the city. */
export function cityAt(lat: number, lon: number): string | undefined {
  const hit = BOXES.find(([, x0, y0, x1, y1]) => lon > x0 && lon < x1 && lat > y0 && lat < y1);
  return hit ? CITY_NAMES[hit[0]] : undefined;
}

export function fileFor(city: string, coords?: [number, number] | null): string | undefined {
  /* The city the reader TYPED wins. Coordinates used to be checked first, so a phone in Cape
     Town searching "New York" was served the Cape Town file. GPS only decides when no city
     is named. */
  const named = plainCity(city);
  if (named) return FILES[named];
  if (coords) {
    const [lat, lon] = coords;
    const hit = BOXES.find(([, x0, y0, x1, y1]) => lon > x0 && lon < x1 && lat > y0 && lat < y1);
    if (hit) return hit[0];
  }
  return undefined;
}

function load(slug: string): Promise<CityVenue[]> {
  return (cache[slug] ??= fetch(`/data/${slug}.json`)
    .then((r) => (r.ok ? r.json() : { venues: [] }))
    .then((d: { venues?: CityVenue[] }) => d.venues || [])
    .catch(() => []));
}

/* `smoothie_juice_bar` and `salad_bar` are not bars; `bar_and_grill_restaurant` is food. */
const BARISH = /(^|_)(bar|pub|lounge|brewery|winery|night_club|cocktail|tavern|taproom|beer_garden)(_|$)/;
const NOT_BAR = /juice|salad|grill_restaurant|sushi|espresso|snack/;
const isBar = (c: string) => BARISH.test(c) && !NOT_BAR.test(c);
/* Food and drink only. Overture's coarse bucket once let post offices, couriers and a refuse
   service into the Durban file — "garbage" contains "bar". Same list as build_venues.py. */
const FOODISH = /restaurant|cafe|coffee|(^|_)bar(_|$)|pub|bakery|bistro|brewery|winery|diner|deli|gastropub|brasserie|food_truck|dessert|ice_cream|tea_room|lounge|night_club|juice|steakhouse|pizza|sushi|tavern|pancake|bagel|creperie|food_court|beer_garden|taproom/;
/* Overture files some corner shops as cafés ("Arthur's Mini Super"). The name gives them
   away, and a shop on a list of where to eat costs the whole list its credibility. */
const SHOP_NAME = /\b(mini ?super|superette|supermarket|hypermarket|spaza|grocer|grocery|groceries|convenience|bottle ?store|liquor|off-?licen[cs]e|pharmacy|chemist|butcher(y|ies)?|hardware|tabac|minimarket|mini ?market|minimart|mini ?mart|express mart|petrol|filling station|carrefour city|franprix|monoprix|tesco express|spar|7-?eleven|seven ?eleven)\b/i;
const NOT_FOODISH = /garbage|post_office|courier|shipping|delivery|catering|supply|utility|plaza|transit|barber/;

/* The occasion tile's Google type → the Overture category words that mean the same thing.
   Most names line up once the `_restaurant`/`_shop` suffix is dropped; these are the ones
   that don't. */
const TYPE_WORDS: Record<string, string[]> = {
  steak_house: ['steakhouse', 'steak'],
  hamburger_restaurant: ['burger'],
  breakfast_restaurant: ['breakfast', 'brunch', 'pancake'],
  brunch_restaurant: ['brunch', 'breakfast', 'pancake'],
  juice_shop: ['juice', 'smoothie'],
  sandwich_shop: ['sandwich', 'deli', 'bagel', 'cafe'],
  dessert_shop: ['dessert', 'ice_cream', 'bakery'],
  ice_cream_shop: ['ice_cream', 'dessert'],
  tea_house: ['tea'],
  beer_garden: ['beer', 'brewery', 'taproom'],
  lounge_bar: ['lounge', 'wine_bar'],
  tapas_restaurant: ['tapas', 'spanish'],
  fine_dining_restaurant: ['french', 'fine_dining', 'winery'],
  family_restaurant: ['family', 'pizza', 'burger', 'steakhouse'],
  food_court: ['food_court', 'fast_food'],
  buffet_restaurant: ['buffet'],
  bar: [],
  restaurant: [],
};
/* The eight moods (1 Jan): their category words, word for word from the redesign engine.
   Keyed by mood, not by Google type, so no older tile's list changes. */
const MOOD_WORDS: Record<string, string[]> = {
  mmorning: ['coffee', 'cafe', 'bakery', 'breakfast', 'brunch', 'tea_room', 'tea_house'],
  mlunch: ['sandwich', 'deli', 'delicatessen', 'noodle', 'ramen', 'pizza', 'burger', 'taco', 'poke', 'bagel', 'food_court', 'falafel', 'kebab', 'salad'],
  mdinner: ['french', 'italian', 'japanese', 'sushi', 'seafood', 'steak', 'fine_dining', 'bistro', 'mediterranean', 'spanish', 'portuguese', 'greek', 'korean', 'peruvian', 'lebanese', 'european', 'argentine', 'brazilian', 'winery'],
  mcomfort: ['indian', 'thai', 'chinese', 'vietnamese', 'turkish', 'malaysian', 'indonesian', 'ethiopian', 'african', 'mexican', 'caribbean', 'persian', 'moroccan', 'pakistani', 'nepalese', 'sri_lankan', 'filipino', 'cantonese', 'szechuan', 'dim_sum'],
  mdrink: ['cocktail', 'wine_bar', 'lounge', 'whisky', 'champagne', 'speakeasy'],
  mpub: ['pub', 'gastropub', 'beer', 'brewery', 'tavern'],
  msweet: ['dessert', 'ice_cream', 'gelato', 'patisserie', 'chocolate', 'cake', 'donut', 'creperie', 'frozen_yogurt'],
  mgreen: ['vegetarian', 'vegan', 'juice', 'smoothie'],
};
function typeWords(type?: string): string[] {
  if (!type) return [];
  if (type in TYPE_WORDS) return TYPE_WORDS[type];
  return [type.replace(/_(restaurant|shop|house)$/, '')];
}
/* A tile's own matches lead. Below this many, the rest of the city follows them, so an
   occasion with three matching venues is never a three-card screen. */
const FULL = 12;
const STOP = new Set(['restaurant', 'restaurants', 'best', 'places', 'place', 'food', 'with', 'and',
  'the', 'for', 'eat', 'local', 'popular', 'eateries', 'somewhere', 'good', 'nearby', 'bars', 'pubs']);

/* Venue share images are full-size originals (often megabytes). wsrv.nl — a free, open-source
   image CDN — resizes and re-encodes them to ~40KB WebP at card size, cached at its edge. */
const sized = (u: string, w: number) =>
  `https://wsrv.nl/?url=${encodeURIComponent(u)}&w=${w}&h=${Math.round(w * 0.75)}&fit=cover&a=attention&output=webp&q=72`;

/* All three city files are South African, and SA keeps one clock all year (UTC+2, no DST).
   "Open now" is the venue's now, never the phone's: a visitor still on London time at 23:00
   would otherwise be told a Cape Town café is open at 01:00 (CLAUDE.md §6). */
/* Now every city file is read on its own clock (cityClock.ts), not South Africa's. */
function venueNow(slug: string): Date {
  return wallDate(zoneFor(slug).zone);
}
const DAYS = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];
/** Simple OSM opening_hours ("Mo-Fr 08:00-17:00; Sa 09:00-13:00") → minutes per weekday.
 *  Returns undefined for anything richer (PH, months, sunset…) rather than guess at it. */
function spans(spec: string): [number, number][][] | undefined {
  if (/^24\/7$/.test(spec.trim())) return DAYS.map(() => [[0, 24 * 60]]);
  if (/PH|SH|sunset|sunrise|week|Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec/i.test(spec)) return undefined;
  const out: [number, number][][] = DAYS.map(() => []);
  let understood = false;
  for (const rule of spec.split(';')) {
    const m = rule.trim().match(/^([A-Za-z,\-]+)\s+((?:\d{1,2}:\d{2}\s*-\s*\d{1,2}:\d{2}\s*,?\s*)+)$/);
    if (!m) { if (rule.trim()) return undefined; continue; }
    const days = new Set<number>();
    for (const part of m[1].split(',')) {
      const [a, b] = part.split('-').map((d) => DAYS.indexOf(d));
      if (a < 0 || (b !== undefined && b < 0)) return undefined;
      if (b === undefined) days.add(a);
      else for (let d = a; ; d = (d + 1) % 7) { days.add(d); if (d === b) break; }
    }
    for (const t of m[2].matchAll(/(\d{1,2}):(\d{2})\s*-\s*(\d{1,2}):(\d{2})/g)) {
      const o = +t[1] * 60 + +t[2];
      let c = +t[3] * 60 + +t[4];
      if (c <= o) c += 24 * 60;
      days.forEach((d) => out[d].push([o, c]));
    }
    understood = true;
  }
  return understood ? out : undefined;
}
const hhmm = (min: number) => {
  const m = ((min % 1440) + 1440) % 1440;
  const d = new Date(2000, 0, 1, Math.floor(m / 60), m % 60);
  return new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' }).format(d);
};
const dayName = (i: number) => new Intl.DateTimeFormat(undefined, { weekday: 'long' })
  .format(new Date(2024, 0, 7 + i)); // 2024-01-07 was a Sunday
/** The hours fields of a Venue, worked out from a published spec. Absent when unparseable. */
function hoursFields(spec: string | undefined, slug: string): Partial<Venue> {
  const week = spec ? spans(spec) : undefined;
  if (!week) return {};
  const now = venueNow(slug);
  const today = now.getDay();
  const min = now.getHours() * 60 + now.getMinutes();
  const yesterday = week[(today + 6) % 7].map(([o, c]) => [o - 1440, c - 1440] as [number, number]);
  const live = [...yesterday, ...week[today]].find(([o, c]) => min >= o && min < c);
  const minutesToClose = live ? live[1] - min : undefined;
  const line = (d: number) => (week[d].length
    ? week[d].map(([o, c]) => hhmm(o) + '–' + hhmm(c)).join(', ') : 'Closed');
  return {
    openNow: Boolean(live),
    closingSoon: minutesToClose !== undefined && minutesToClose <= 45,
    minutesToClose,
    closesAt: live ? hhmm(live[1]) : undefined,
    opensNext: live ? undefined : (() => {
      const later = week[today].find(([o]) => o > min);
      if (later) return hhmm(later[0]);
      for (let k = 1; k < 7; k++) {
        const s = week[(today + k) % 7][0];
        if (s) return dayName((today + k) % 7) + ' ' + hhmm(s[0]);
      }
      return undefined;
    })(),
    hoursToday: line(today),
    hoursWeekly: Array.from({ length: 7 }, (_, k) => {
      const d = (today + k) % 7;
      return dayName(d) + ': ' + line(d);
    }),
  };
}

/* A chain's branches share one website domain. One branch per brand — the nearest, since
   the list is already ranked — or the screen reads like a mall directory. Social hosts are
   not brands. */
const SOCIAL = /facebook|instagram|twitter|x\.com|tiktok|linktr|wa\.me|google\./;
/* A listing's website is often the landlord's: a café inside a hotel links to the hotel,
   whose description is about the hotel's OTHER restaurant. Quote a description only when it
   names this venue, or it puts someone else's words in this venue's mouth. */
/* A chain's site template ("Discover…", "Order online…", "View restaurant details and get
   directions") says nothing about the place and read as a press release. Not quoted. */
const BOILER = /^(discover|visit|welcome to|explore|order (online|now)|find (a|your|us)|book (a|your)|view |get directions|official )|order online|get directions|view restaurant details|find a restaurant near you|explore our menu|best .* in (cape town|town)|near me/i;
function ownWords(v: CityVenue): string | undefined {
  if (!v.about || BOILER.test(v.about)) return undefined;
  const text = v.about.toLowerCase();
  const words = v.name.toLowerCase().split(/[^a-z0-9à-ÿ']+/)
    .filter((w) => w.length >= 4 && !/^(cafe|café|restaurant|coffee|kitchen|grill|bar|the|and|bistro|eatery)$/.test(w));
  return words.some((w) => text.includes(w)) ? v.about : undefined;
}
function hostOf(u: string): string | undefined {
  try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return undefined; }
}
function brandKey(v: CityVenue): string {
  try {
    const h = new URL(v.website || '').hostname.replace(/^www\./, '');
    if (h && !SOCIAL.test(h)) return h;
  } catch { /* no site */ }
  return v.name.toLowerCase().replace(/[^a-z]/g, '');
}

const label = (c: string) => c.replace(/_/g, ' ').replace(/\b\w/g, (m) => m.toUpperCase());
/* A bare "Restaurant" tells a diner nothing, and a breakfast mood that leads with one reads as
   a mistake. Where the category is that generic and OpenStreetMap names the cuisine, the card
   says it ("Breakfast Restaurant"). Vague cuisines (regional, international) keep the plain label. */
const VAGUE_CUISINE = /^(regional|international|local|yes|other|various)$/;
const kindOf = (v: { category: string; osm?: { cuisine?: string } }) => {
  if (v.category !== 'restaurant') return label(v.category);
  const c = (v.osm?.cuisine || '').split(';')[0].trim().toLowerCase();
  if (!/^[a-z_]+$/.test(c) || VAGUE_CUISINE.test(c)) return label(v.category);
  if (c === 'coffee_shop') return 'Coffee Shop';
  if (c === 'steak_house') return 'Steakhouse';
  return label(c) + ' Restaurant';
};

function km(a: [number, number], lat: number, lon: number): number {
  const r = Math.PI / 180, dLat = (lat - a[0]) * r, dLon = (lon - a[1]) * r;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a[0] * r) * Math.cos(lat * r) * Math.sin(dLon / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
}

/** OpenStreetMap tags, said in plain words. Only affirmative, locally maintained answers are
 *  shown: an absent tag means unknown, never "no". */
function goodToKnow(o?: Record<string, string>): string[] | undefined {
  if (!o) return undefined;
  const yes = (k: string) => o[k] === 'yes';
  const out: string[] = [];
  if (yes('outdoor_seating')) out.push('Outdoor seating');
  if (yes('diet:vegan') || o['diet:vegan'] === 'only') out.push('Vegan options');
  else if (yes('diet:vegetarian') || o['diet:vegetarian'] === 'only') out.push('Vegetarian options');
  if (yes('diet:halal')) out.push('Halal');
  if (o.wheelchair === 'yes') out.push('Step-free access');
  if (yes('takeaway') || o.takeaway === 'only') out.push('Takeaway');
  if (yes('delivery')) out.push('Delivery');
  if (['yes', 'recommended', 'required'].includes(o.reservation)) out.push(o.reservation === 'required' ? 'Booking required' : 'Takes bookings');
  if (['wlan', 'yes', 'wifi'].includes(o.internet_access)) out.push('Wi-Fi');
  return out.length ? out : undefined;
}

/* What a venue looks like on screen depends on the rest of its city: a chain's shared share
   image and a chain's shared hours are only spotted by counting across the whole file. So the
   per-city counts live here, built once per city, and every path that turns a row into a
   Venue (the list, a single place opened from its own link, a shared list) goes through the
   same door and shows the same thing. */
interface Ctx {
  uses: Map<string, number>;
  specFor: (v: CityVenue) => string | undefined;
  toVenue: (v: CityVenue, fits?: boolean) => Venue;
  photoKept: (v: CityVenue) => boolean;
}
const ctxCache: Record<string, Ctx> = {};
function cityCtx(slug: string, all: CityVenue[]): Ctx {
  if (ctxCache[slug]) return ctxCache[slug];
  /* A chain publishes ONE share image for every branch. Count how often each photo recurs: a
     photo used once is that venue's own; a shared one is brand art and is dropped, so a list
     never opens on six identical Ocean Basket cards. Delivery depots are not places to eat. */
  const uses = new Map<string, number>();
  for (const v of all) if (v.photo) uses.set(v.photo, (uses.get(v.photo) || 0) + 1);
  /* A photo shared by branches of ONE brand is that brand's own picture (KAUAI, Mugg & Bean):
     the list shows one branch per brand, so it can never repeat down the screen. Dropping it
     left every brunch chain in Cape Town as a blank tile. A photo shared across DIFFERENT
     brands is a mall's or a platform's image, not the venue's, and is still dropped. */
  const brandsOf = new Map<string, Set<string>>();
  for (const v of all) if (v.photo) (brandsOf.get(v.photo) || brandsOf.set(v.photo, new Set()).get(v.photo)!).add(brandKey(v));
  const brandShared = (v: CityVenue) => !!v.photo && v.pf !== 's' && (uses.get(v.photo) || 0) > 1;
  const photoKept = (v: CityVenue) => !brandShared(v) || brandsOf.get(v.photo!)!.size === 1;
  /* The same rule for hours: a chain site's one schema.org block is the brand's hours, not
     this branch's. A site-published spec shared by several venues is not trusted; the
     branch's own OpenStreetMap hours always are. */
  const hourUses = new Map<string, number>();
  for (const v of all) if (v.hours) hourUses.set(v.hours, (hourUses.get(v.hours) || 0) + 1);
  const specFor = (v: CityVenue) => v.osm?.opening_hours
    || (v.hours && (hourUses.get(v.hours) || 0) === 1 ? v.hours : undefined);
  const toVenue = (row: CityVenue, fits?: boolean): Venue => {
    const v = photoKept(row) ? row : { ...row, photo: undefined };
    return {
    id: `eat-ov-${v.id}`,
    name: v.name,
    fits,
    address: v.address || '',
    cuisine: kindOf(v),
    externalLink: v.website || `https://www.google.com/maps/search/${encodeURIComponent(`${v.name} ${v.address || ''}`)}`,
    hasOwnWebsite: Boolean(v.website),
    latitude: v.lat,
    longitude: v.lon,
    phone: v.phone || '',
    photoUrl: heroOk(v.photo) ? sized(v.photo!, 720) : undefined,
    photoPicked: heroOk(v.photo) && v.pf === 'g' ? true : undefined,
    photoNote: !heroOk(v.photo) ? undefined
      : v.pf === 's' && v.ps ? `Photo from ${v.ps}, the brand's own site`
      : brandShared(v) ? 'The brand\'s own photo, shared by its branches' : undefined,
    spend: spendOk(v.spend),
    priceTier: /^[R$€£]{1,4}$/.test(v.price || '') ? (v.price!.length as 1 | 2 | 3 | 4) : undefined,
    about: ownWords(v),
    aboutSource: ownWords(v) && v.website ? hostOf(v.website) : undefined,
    menuUrl: v.menu,
    citySlug: slug,
    goodToKnow: goodToKnow(v.osm),
    bookable: v.bookings || v.osm?.reservation === 'yes' || v.osm?.reservation === 'recommended'
      || v.osm?.reservation === 'required' || undefined,
    hoursSource: specFor(v) ? (v.osm?.opening_hours ? 'OpenStreetMap' : hostOf(v.website || '')) : undefined,
    ...hoursFields(specFor(v), slug),
    };
  };
  return (ctxCache[slug] = { uses, specFor, toVenue, photoKept });
}

/** The city a prebuilt file covers, as a person would type it. */
export const CITY_NAMES: Record<string, string> = {
  'cape-town': 'Cape Town', johannesburg: 'Johannesburg', durban: 'Durban', pretoria: 'Pretoria',
  gqeberha: 'Gqeberha', stellenbosch: 'Stellenbosch', london: 'London', 'new-york': 'New York',
  lisbon: 'Lisbon', nairobi: 'Nairobi', melbourne: 'Melbourne', 'mexico-city': 'Mexico City',
  tokyo: 'Tokyo', berlin: 'Berlin', paris: 'Paris',
  'amsterdam': 'Amsterdam',
  'barcelona': 'Barcelona',
  'madrid': 'Madrid',
  'rome': 'Rome',
  'milan': 'Milan',
  'dublin': 'Dublin',
  'edinburgh': 'Edinburgh',
  'manchester': 'Manchester',
  'copenhagen': 'Copenhagen',
  'stockholm': 'Stockholm',
  'vienna': 'Vienna',
  'prague': 'Prague',
  'istanbul': 'Istanbul',
  'athens': 'Athens',
  'dubai': 'Dubai',
  'cairo': 'Cairo',
  'lagos': 'Lagos',
  'accra': 'Accra',
  'marrakech': 'Marrakech',
  'mumbai': 'Mumbai',
  'delhi': 'Delhi',
  'bangalore': 'Bengaluru',
  'singapore': 'Singapore',
  'bangkok': 'Bangkok',
  'hong-kong': 'Hong Kong',
  'seoul': 'Seoul',
  'osaka': 'Osaka',
  'sydney': 'Sydney',
  'auckland': 'Auckland',
  'san-francisco': 'San Francisco',
  'los-angeles': 'Los Angeles',
  'chicago': 'Chicago',
  'toronto': 'Toronto',
  'montreal': 'Montréal',
  'miami': 'Miami',
  'austin': 'Austin',
  'sao-paulo': 'São Paulo',
  'rio-de-janeiro': 'Rio de Janeiro',
  'buenos-aires': 'Buenos Aires',
  'bogota': 'Bogotá',
  'lima': 'Lima',
};

/** A place's short, stable key: its city file and the first 8 characters of its id. */
export function placeRef(v: Pick<Venue, 'id' | 'citySlug'>): string | undefined {
  const m = /^eat-ov-([0-9a-f]{8})/i.exec(v.id || '');
  return v.citySlug && m ? v.citySlug + ':' + m[1].toLowerCase() : undefined;
}

export function slugify(name: string): string {
  return name.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60).replace(/-+$/, '');
}

/** The place's own page on What's Good, or undefined for a place found by a live search. */
export function placePath(v: Pick<Venue, 'id' | 'citySlug' | 'name'>): string | undefined {
  const ref = placeRef(v);
  if (!ref) return undefined;
  const [c, id] = ref.split(':');
  const s = slugify(v.name);
  return '/p/' + c + '/' + (s ? s + '-' : '') + id;
}

/** Reads /p/<city>/<name>-<id8> back into a city file and an id prefix. */
export function parsePlacePath(path: string): { city: string; id: string } | null {
  const m = /^\/p\/([a-z-]+)\/(?:[^/]*-)?([0-9a-f]{8})\/?$/i.exec(path);
  return m && CITY_NAMES[m[1]] ? { city: m[1], id: m[2].toLowerCase() } : null;
}

/** Opens places by their short keys ("cape-town:fdf17bc5"), in the order given. */
export async function venuesByRef(refs: string[]): Promise<Venue[]> {
  const out: Venue[] = [];
  for (const ref of refs) {
    const [c, id] = ref.split(':');
    if (!CITY_NAMES[c] || !/^[0-9a-f]{8}$/.test(id || '')) continue;
    const all = await load(c);
    const row = all.find((v) => v.id.startsWith(id));
    if (row) out.push(cityCtx(c, all).toVenue(row, true));
  }
  return out;
}

/** A saved place's short key, found by its exact name in a city file. */
export async function refByName(citySlug: string, name: string): Promise<string | undefined> {
  const all = await load(citySlug);
  const n = name.trim().toLowerCase();
  const row = all.find((v) => v.name.trim().toLowerCase() === n);
  return row ? citySlug + ':' + row.id.slice(0, 8).toLowerCase() : undefined;
}

/* Chains (1 Jan, "drop chains"): a brand with three or more branches in the city file is left
   out of every list. The brand is the first two words of the name (three when the second is a
   joining word), the redesign engine's rule. Pubs keep their exact name, because "The Red
   Lion" is many different pubs, not one chain. */
const CHAIN_SRC = "\\b(hungry lion|nando'?s|kfc|mc ?donald'?s|steers|wimpy|debonairs|roman'?s pizza|chicken licken|burger king|fishaways|pizza hut|domino'?s|galito'?s|spur|mugg ?(&|and) ?bean|starbucks|vida e caff[eè]|seattle coffee|bootlegger|ocean basket|panarottis|john dory'?s|rocomamas|simply asia|pedros|king pie|subway|krispy kreme|dunkin|tim hortons|costa coffee|pret a manger|greggs|five guys|taco bell|wendy'?s|popeyes|chipotle|papa john'?s|little caesars|jollibee|nordsee|quick)\\b";
const JOIN = new Set(['of', '&', 'and', 'a', 'at', 'e', 'de', 'la', 'le']);
const isPub = (v: CityVenue) => /(^|_)(pub|gastropub|tavern)($|_)/.test(v.category);
function chainKey(v: CityVenue): string {
  const w = v.name.toLowerCase().replace(/[^\p{L}\p{N}&\s]/gu, ' ').split(/\s+/).filter(Boolean);
  if (isPub(v)) return 'pub:' + w.join(' ');
  if (w[0] === 'the' || w[0] === 'ye') w.shift();
  return w.slice(0, JOIN.has(w[1]) ? 3 : 2).join(' ');
}
const chainCache: Record<string, Set<string>> = {};
function siteOf(v: CityVenue): string {
  try {
    const h = new URL(v.website || '').hostname.replace(/^www\./, '');
    return h && !SOCIAL.test(h) ? 'site:' + h : '';
  } catch { return ''; }
}
function chainsIn(slug: string, all: CityVenue[]): Set<string> {
  if (chainCache[slug]) return chainCache[slug];
  const n = new Map<string, number>();
  const add = (k: string) => { if (k) n.set(k, (n.get(k) ?? 0) + 1); };
  all.forEach((v) => { if (!isPub(v)) { add(chainKey(v)); add(siteOf(v)); } });
  return (chainCache[slug] = new Set([...n].filter(([, c]) => c >= 3).map(([k]) => k)));
}
/* Branches named "Brand Suburb" ("Wimpy Kenilworth", "Steers Tokai") share no two-word key
   and often no website in the data, so the known chains are also dropped by name. "Quick" is
   left out of this list: it is a Belgian chain, and a common word in independent names. */
const KNOWN_CHAIN = new RegExp(CHAIN_SRC.replace('|quick', '') + '|\\b(tashas|food lover\'?s|vida e caff)', 'i');
const isChain = (v: CityVenue, chains: Set<string>) => !isPub(v)
  && (chains.has(chainKey(v)) || chains.has(siteOf(v)) || KNOWN_CHAIN.test(v.name));

/** Where a city's restaurants are, as [lat, lon]: the middle of the busiest square kilometre
 *  in its file. Walking times are measured from here when the reader hasn't shared their
 *  position. A metro box's midpoint, and even the median venue, sat in the suburbs (Cape
 *  Town's fell near Observatory, so the CBD read as 80 minutes away); the busiest block is
 *  where people go out, in any city. */
const hubCache: Record<string, Promise<[number, number] | null>> = {};
export function cityHub(city: string): Promise<[number, number] | null> {
  const slug = fileFor(city);
  if (!slug) return Promise.resolve(null);
  return (hubCache[slug] ??= load(slug).then((all) => {
    const cells = new Map<string, { n: number; lat: number; lon: number }>();
    all.forEach((v) => {
      if (typeof v.lat !== 'number' || typeof v.lon !== 'number') return;
      const k = Math.round(v.lat / 0.009) + ':' + Math.round(v.lon / 0.011);
      const c = cells.get(k) ?? { n: 0, lat: 0, lon: 0 };
      c.n++; c.lat += v.lat; c.lon += v.lon; cells.set(k, c);
    });
    const top = [...cells.values()].sort((a, b) => b.n - a.n)[0];
    return top ? [top.lat / top.n, top.lon / top.n] as [number, number] : null;
  }));
}

/** Ids of a city's photographed places that are not chains, nearest the busiest block
 *  first. The Plan a table picker listed RocoMamas and Hungry Lion branches in far suburbs;
 *  it now draws on the same chain rule and the same centre as the results list. */
export async function tablePickIds(slug: string): Promise<string[]> {
  const all = await load(slug);
  const chains = chainsIn(slug, all);
  const hub = await cityHub(CITY_NAMES[slug] || slug);
  const d = (v: CityVenue) => hub ? (v.lat - hub[0]) ** 2 + ((v.lon - hub[1]) * Math.cos(hub[0] * Math.PI / 180)) ** 2 : 0;
  return all.filter((v) => v.photo && !isChain(v, chains))
    .sort((a, b) => d(a) - d(b)).map((v) => v.id);
}

export async function fetchCityVenues(
  query: string,
  city: string,
  kind: 'restaurant' | 'bar',
  coords?: [number, number] | null,
  type?: string,
  strict = false,
  occasion = '',
): Promise<Venue[]> {
  const slug = fileFor(city, coords);
  if (!slug) return [];
  const all = await load(slug);
  const { specFor, toVenue, photoKept } = cityCtx(slug, all);
  const pool = all
    .filter((v) => FOODISH.test(v.category) && !NOT_FOODISH.test(v.category) && !SHOP_NAME.test(v.name))
    .filter((v) => (kind === 'bar') === isBar(v.category))
    /* An occasion is a promise about the room. Date night listed Hungry Lion, Nando's and a
       closed coffee shop because the tile only asked for "restaurant" and every counter
       qualifies. A sit-down occasion drops counters and chains; an evening one drops the
       places that close at five. */
    .filter((v) => fitsOccasion(v, occasion))
    /* A chain's own photo (`pf: 's'`) is shared on purpose and labelled as the brand's; the list
       already shows one branch per brand, so it can never repeat down the screen. */
    .map((v) => (photoKept(v) ? v : { ...v, photo: undefined }));
  /* The tile's category is matched against the venue's real Overture category; typed words
     and area names against category, name and address. Before this, "Quick lunch" matched
     only a venue NAMED Lunchworks and the screen showed one card. */
  const words = query.toLowerCase().split(/[^a-z]+/).filter((w) => w.length > 2 && !STOP.has(w));
  const stem = (w: string) => w.replace(/(es|s)$/, '');
  const cats = MOOD_WORDS[occasion] ?? typeWords(type);
  /* The kind can be in the venue's category, in its OpenStreetMap cuisine ("breakfast;coffee")
     or in its own words ("all-day breakfast"). Only the category counted before, so Slow
     morning found 9 brunch places and padded the screen with curry houses while 20 cafés that
     say they serve breakfast sat outside the list. Category or cuisine is the strong signal;
     the place's own description is the weaker one. */
  const catRes = cats.map((c) => new RegExp('\\b' + c.replace(/_/g, '[ _-]?') + '(e?s)?\\b', 'i'));
  const score = (v: CityVenue) => {
    const cuisine = (v.osm?.cuisine || '').toLowerCase().split(';').map((c) => c.trim());
    let n = cats.some((c) => v.category.includes(c) || cuisine.some((k) => k.includes(c))) ? 2 : 0;
    const hay = `${v.category} ${v.name} ${v.address || ''} ${v.about || ''} ${v.osm?.cuisine || ''}`.toLowerCase();
    if (words.some((w) => hay.includes(stem(w)))) n += 1;
    /* A typed search keeps only places that match the typed words, so the mood's kind found in
       a place's own description cannot count as a match there. It did: "zzqxvbn" under Slow
       morning listed 18 cafés whose blurbs mention breakfast, and never showed "No place". */
    else if (n === 0 && !(strict && words.length) && catRes.some((re) => re.test(v.about || ''))) n = 1;
    return n;
  };
  /* With no position to sort by, the place that tells you more about itself leads. */
  const okPhoto = (v: CityVenue) => heroOk(v.photo);
  const rich = (v: CityVenue) => Number(!!specFor(v)) + Number(!!v.about) + Number(!!v.menu);
  /* Open now 2, hours unknown 1, known to be closed 0. "What's good right now" that leads
     with a shut door answers a different question. */
  const openRank = (v: CityVenue) => {
    const h = hoursFields(specFor(v), slug);
    return h.openNow === undefined ? 1 : h.openNow ? 2 : 0;
  };
  const walkRank = (x: { v: CityVenue; d: number; o: number }) => (x.d * 1000 * 1.3) / 80
    + (x.o === 2 ? 0 : x.o === 0 ? 12 : 4) - (okPhoto(x.v) ? 3 : 0);
  const rank = (list: CityVenue[]) => list
    .map((v) => ({ v, d: coords ? km(coords, v.lat, v.lon) : 0, o: openRank(v) }))
    .filter((x) => !(occasion === 'late' && x.o === 0))
    /* Photographed venues first: a decision is easier over a picture, and a blank tile reads
       as a gap in the app (Lunika's call, 13 Dec). Then open, nearest, confidence. */
    /* With a starting point, nearest first, the redesign engine's rule (1 Jan): walking
       minutes, plus 12 if known shut, 4 if hours unknown, minus 3 for a photo. Without one,
       photographed venues first (Lunika's call, 13 Dec), then open, nearest, confidence. */
    .sort((a, b) => (coords ? walkRank(a) - walkRank(b) : 0)
      || Number(okPhoto(b.v)) - Number(okPhoto(a.v)) || b.o - a.o || a.d - b.d
      || rich(b.v) - rich(a.v) || (b.v.confidence ?? 0) - (a.v.confidence ?? 0))
    .map((x) => x.v);
  const scored = pool.map((v) => ({ v, s: score(v) }));
  const fitting = new Set(scored.filter((x) => x.s > 0).map((x) => x.v.id));
  const matched = scored.filter((x) => x.s > 0).length;
  /* Best matches first (category AND words beat either alone), each band ranked. */
  /* Typed words are a claim ("ramen"), not a mood: padding the list with unrelated venues to
     reach a full screen made every search return the same 40 places. When the reader typed
     real words, only venues that actually match them are listed, and none is an honest answer. */
  const wordsOnly = strict && words.length > 0;
  const bands = (wordsOnly ? [3, 1] : [3, 2, 1]).map((n) => rank(scored.filter((x) => x.s === n).map((x) => x.v)));
  const lead = bands.flat();
  const rest = wordsOnly || matched >= FULL ? [] : rank(scored.filter((x) => x.s === 0).map((x) => x.v));
  const seen = new Set<string>();
  const chains = chainsIn(slug, all);
  const one = [...lead, ...rest].filter((v) => {
    if (isChain(v, chains)) return false;
    const k = brandKey(v);
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
  const scoreOf = new Map(scored.map((x) => [x.v.id, x.s]));
  return one.slice(0, 40).map((v) => ({ ...toVenue(v, fitting.has(v.id)), fit: scoreOf.get(v.id) ?? 0 }));
}

/* Counters, cafés and chains: fine for lunch, wrong for a night out. */
const COUNTER = /fast_food|coffee|(^|_)cafe|bakery|juice|smoothie|ice_cream|dessert|food_court|sandwich|snack|donut|bagel|food_truck|delicatessen|deli$|tea_room|chicken_restaurant|fish_and_chips|pancake|creperie|food_stand|kiosk/;
const DAYTIME = /coffee|(^|_)cafe|bakery|juice|smoothie|ice_cream|dessert|tea_room|breakfast|brunch|donut|bagel|pancake|sandwich|delicatessen/;
const CHAIN = /\b(hungry lion|nando'?s|kfc|mc ?donald'?s|steers|wimpy|debonairs|roman'?s pizza|chicken licken|burger king|fishaways|pizza hut|domino'?s|galito'?s|spur|mugg ?(&|and) ?bean|starbucks|vida e caff[eè]|seattle coffee|bootlegger|ocean basket|panarottis|john dory'?s|rocomamas|simply asia|pedros|king pie|subway|krispy kreme|dunkin|tim hortons|costa coffee|pret a manger|greggs|five guys|taco bell|wendy'?s|popeyes|chipotle|papa john'?s|little caesars|jollibee|nordsee|quick)\b/i;
const SIT_DOWN = new Set(['date', 'celebrate', 'mdinner']);
const EVENING = new Set(['date', 'celebrate', 'late', 'nu', 'steak', 'seafood', 'fire', 'tapas', 'comfort', 'mdinner', 'mcomfort']);
function fitsOccasion(v: CityVenue, occasion: string): boolean {
  if (SIT_DOWN.has(occasion) && (COUNTER.test(v.category) || CHAIN.test(v.name))) return false;
  if (EVENING.has(occasion) && DAYTIME.test(v.category)) return false;
  return true;
}

/* ── tips: finding the place a message is about ──────────────────────────────
   A pasted tip is free text, a link or words read off a screenshot. These two helpers
   look for the place in a city's own file, on this device: nothing is sent anywhere. */

/** Lower case, no accents, "&" as "and", every run of punctuation one space. */
export function foldText(s: string): string {
  return ' ' + s.normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase()
    .replace(/&/g, ' and ').replace(/[’']/g, '').replace(/[^a-z0-9]+/g, ' ').trim() + ' ';
}
/* Names that are also everyday words would match half of every message. */
const TOO_PLAIN = /^ (the )?(cafe|coffee|kitchen|bistro|restaurant|bar|pub|grill|deli|bakery|eatery|tavern|lounge|diner|pizza|sushi|social|local|home|house|market|garden|corner|station|good|best|brunch|lunch|dinner|breakfast|the [a-z]{1,3}) $/;

const GENERIC_END = / (ristorante|restaurant|restaurante|trattoria|osteria|cafe|caffe|coffee|bar|bistro|brasserie|kitchen|grill|eatery|deli|bakery|pizzeria|tavern|pub|lounge|and (bar|grill|kitchen))+ $/;
const GENERIC_START = /^ (ristorante|restaurant|restaurante|trattoria|osteria|cafe|caffe|bar|bistro|brasserie|pizzeria) /;

function foodRows(all: CityVenue[]): CityVenue[] {
  return all.filter((v) => FOODISH.test(v.category) && !NOT_FOODISH.test(v.category));
}

/**
 * The places in `slug` whose names appear in `text`, best first. A longer name beats a
 * shorter one it contains ("Kloof Street House" over "House"), and a place near `near`
 * (coordinates from a maps link) beats a namesake across town.
 */
export async function findPlacesInText(slug: string, text: string, near?: [number, number] | null): Promise<Venue[]> {
  const all = await load(slug);
  const hay = foldText(text);
  const hits: { v: CityVenue; s: number }[] = [];
  for (const v of foodRows(all)) {
    const full = foldText(v.name);
    const bare = full.replace(/^ the /, ' ');
    if (full.length < 6 || TOO_PLAIN.test(full)) continue;
    /* People say "Liguria", not "Liguria Ristorante": the name without a kind-of-place word
       at either end also counts, when what is left is still a real name. */
    const core = bare.replace(GENERIC_END, ' ').replace(GENERIC_START, ' ');
    const ok = (x: string) => x.length >= 7 && !TOO_PLAIN.test(x) && hay.includes(x);
    const at = hay.includes(full) ? full : ok(bare) ? bare : core !== bare && ok(core) ? core : '';
    if (!at) continue;
    let s = at.length + (at.trim().includes(' ') ? 6 : 0);
    if (near) s += Math.max(0, 30 - km(near, v.lat, v.lon) * 10);
    hits.push({ v, s });
  }
  hits.sort((a, b) => b.s - a.s);
  /* Drop a hit whose name sits inside a better hit's name. */
  const kept: CityVenue[] = [];
  for (const { v } of hits) {
    const f = foldText(v.name);
    if (kept.some((k) => foldText(k.name).includes(f) && foldText(k.name) !== f)) continue;
    if (kept.some((k) => foldText(k.name) === f) && !near) continue;
    kept.push(v);
    if (kept.length >= 4) break;
  }
  const { toVenue } = cityCtx(slug, all);
  return kept.map((v) => toVenue(v, true));
}

/** Places in `slug` whose names start with, then contain, what was typed. */
export async function searchPlaceNames(slug: string, typed: string, limit = 6): Promise<Venue[]> {
  const q = foldText(typed).trim();
  if (q.length < 2) return [];
  const all = await load(slug);
  const rows = foodRows(all);
  const starts = rows.filter((v) => foldText(v.name).trim().startsWith(q));
  const has = rows.filter((v) => !starts.includes(v) && foldText(v.name).includes(' ' + q));
  const { toVenue } = cityCtx(slug, all);
  return [...starts, ...has].slice(0, limit).map((v) => toVenue(v, true));
}

/** The place nearest to a point, within 150 m: what a maps link with coordinates means. */
export async function placeAt(slug: string, at: [number, number]): Promise<Venue | undefined> {
  const all = await load(slug);
  let best: CityVenue | undefined, d = 0.15;
  for (const v of foodRows(all)) {
    const k = km(at, v.lat, v.lon);
    if (k < d) { d = k; best = v; }
  }
  return best ? cityCtx(slug, all).toVenue(best, true) : undefined;
}

/** The city file a point falls in, if any. */
export function fileAt(at: [number, number]): string | undefined {
  const [lat, lon] = at;
  return BOXES.find(([, x0, y0, x1, y1]) => lon > x0 && lon < x1 && lat > y0 && lat < y1)?.[0];
}
