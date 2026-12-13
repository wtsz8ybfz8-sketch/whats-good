/*
 * Tips: the recommendations people already have, turned into places.
 *
 * Someone pastes what a friend sent them: a WhatsApp message, a Google Maps link, a reel
 * link or the words read off a screenshot. This module reads it ON THE DEVICE. It never
 * calls a model or a paid API. It pulls out:
 *   - who told them (WhatsApp's own "Name:" prefix, or "from Thandi", "Thandi says"),
 *   - what to order ("try the gnocchi", "get the lamb"),
 *   - the occasion it suits (date night, cheap, coffee…),
 *   - what kind of source it was, and any place name or coordinates a maps link carries.
 * Matching that to a real place is cityData.findPlacesInText's job.
 *
 * Instagram and TikTok links are kept as links. Their public embed lookups return a
 * player and nothing else (no caption, no author), so a reel never names its own place:
 * the person names it once. That limit is said on screen, not hidden.
 */

export type TipSource = 'message' | 'maps' | 'reel' | 'screenshot' | 'link';

export interface ReadTip {
  source: TipSource;
  url?: string;
  from?: string;
  dish?: string;
  occasion?: string;
  /** A place name a maps link spelled out. */
  mapsName?: string;
  /** Coordinates a maps link carried. */
  at?: [number, number];
  /** A city named in the text, as the app's own city name. */
  cityName?: string;
}

export interface Tip {
  name: string;
  ref?: string;
  from?: string;
  dish?: string;
  occasion?: string;
  source: TipSource;
  url?: string;
  lat?: number;
  lon?: number;
  area?: string;
  /** When it was kept, ms since 1970. */
  at: number;
}

/** The occasions a tip can be filed under, in the order they are offered. */
export const OCCASIONS: { k: string; n: string; re: RegExp }[] = [
  { k: 'date', n: 'Date night', re: /\b(date|romantic|anniversary|special someone)\b/i },
  { k: 'celebrate', n: 'Celebrating', re: /\b(birthday|celebrat\w*|graduation|promotion)\b/i },
  { k: 'cheap', n: 'Cheap and good', re: /\b(cheap|budget|affordable|bargain|steal|value)\b/i },
  { k: 'coffee', n: 'Coffee', re: /\b(coffee|flat white|espresso|latte|cortado|laptop)\b/i },
  { k: 'brunch', n: 'Breakfast and brunch', re: /\b(breakfast|brunch|eggs|pancakes?)\b/i },
  { k: 'drinks', n: 'Drinks', re: /\b(cocktails?|drinks|wine bar|beers?|negroni|martini|sundowners?)\b/i },
  { k: 'family', n: 'With family', re: /\b(kids?|family|parents|mom|mum|dad)\b/i },
  { k: 'friends', n: 'With friends', re: /\b(group|friends|squad|crew|table for)\b/i },
];
export const occasionName = (k?: string) => OCCASIONS.find((o) => o.k === k)?.n;

const CITY_WORDS: [RegExp, string][] = [
  [/cape town|kaapstad|\bcpt\b/i, 'Cape Town'], [/johannesburg|joburg|jozi|\bjhb\b/i, 'Johannesburg'],
  [/durban/i, 'Durban'], [/pretoria|tshwane/i, 'Pretoria'], [/gqeberha|port elizabeth/i, 'Gqeberha'],
  [/stellenbosch|stellies/i, 'Stellenbosch'], [/london/i, 'London'], [/new york|\bnyc\b|brooklyn|manhattan/i, 'New York'],
  [/lisbon|lisboa/i, 'Lisbon'], [/nairobi/i, 'Nairobi'], [/melbourne/i, 'Melbourne'],
  [/mexico city|\bcdmx\b/i, 'Mexico City'], [/tokyo/i, 'Tokyo'], [/berlin/i, 'Berlin'], [/paris/i, 'Paris'],
];

const URL_RE = /https?:\/\/[^\s<>"')]+/gi;

function tidyName(s: string): string {
  return s.replace(/\s+/g, ' ').trim().replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N})]+$/gu, '');
}

/** What a Google Maps link says about its place, where it says anything. */
function readMapsUrl(u: URL): { name?: string; at?: [number, number] } {
  const out: { name?: string; at?: [number, number] } = {};
  const place = /\/maps\/place\/([^/]+)/.exec(u.pathname);
  if (place) out.name = tidyName(decodeURIComponent(place[1].replace(/\+/g, ' ')).split(',')[0]);
  const q = u.searchParams.get('q') || u.searchParams.get('query');
  if (!out.name && q && !/^-?\d+(\.\d+)?,\s*-?\d+(\.\d+)?$/.test(q)) out.name = tidyName(q.split(',')[0]);
  const coords = /@(-?\d+\.\d+),(-?\d+\.\d+)/.exec(u.href) || /!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)/.exec(u.href)
    || (q ? /^(-?\d+\.\d+),\s*(-?\d+\.\d+)$/.exec(q) : null);
  if (coords) out.at = [Number(coords[1]), Number(coords[2])];
  return out;
}

/* "[13/12/2026, 18:02] Thandi: …" (iPhone) and "13/12/2026, 18:02 - Thandi: …" (Android). */
const WA_LINE = /^\s*\[?\d{1,4}[/.-]\d{1,2}[/.-]\d{1,4},?\s+\d{1,2}:\d{2}(?::\d{2})?\s*(?:[ap]\.?m\.?)?\]?\s*(?:-\s*)?([^:\n]{1,40}):\s/im;
const FROM_RE = /\b(?:from|via|thanks to|rec(?:ommended)? by|says|said)\s+([A-Z][\p{L}'-]+(?:\s[A-Z][\p{L}'-]+)?)/u;
const SAYS_RE = /\b([A-Z][\p{L}'-]+)\s+(?:says|said|swears|recommends|told me)\b/u;
const NOT_NAMES = /^(You|I|We|They|He|She|It|The|This|That|Google|Instagram|Tiktok|TikTok|Maps)$/;

const DISH_RE = /\b(?:try|get|order|have|eat)\s+(?:the|their|a|an)\s+([\p{L}'-]+(?:\s+[\p{L}'-]+){0,3}?)(?=[,.!?\n]|\s+(?:is|are|at|there|it|and|but|so|if|when|because|which)\b|$)/iu;
const DISH_IS_RE = /\bthe\s+([\p{L}'-]+(?:\s+[\p{L}'-]+){0,3}?)\s+(?:is|are|was|were)\s+(?:unreal|insane|amazing|incredible|the best|so good|next level|to die for|life changing|elite)/iu;

export function readTip(raw: string, fromImage = false): ReadTip {
  const text = raw.trim();
  const tip: ReadTip = { source: fromImage ? 'screenshot' : 'message' };
  const urls = text.match(URL_RE) || [];
  for (const s of urls) {
    let u: URL;
    try { u = new URL(s); } catch { continue; }
    const h = u.hostname.replace(/^www\./, '');
    if (/(^|\.)google\.[a-z.]+$/.test(h) && u.pathname.startsWith('/maps') || /^maps\.app\.goo\.gl$|^goo\.gl$/.test(h)
      || /^maps\.google\./.test(h)) {
      tip.source = 'maps'; tip.url = s;
      const m = readMapsUrl(u);
      if (m.name) tip.mapsName = m.name;
      if (m.at) tip.at = m.at;
      break;
    }
    if (/instagram\.com$|tiktok\.com$|youtube\.com$|youtu\.be$/.test(h)) {
      tip.source = 'reel'; tip.url = s; break;
    }
    if (!tip.url) { tip.url = s; if (tip.source === 'message' && text.replace(URL_RE, '').trim().length < 8) tip.source = 'link'; }
  }
  const words = text.replace(URL_RE, ' ');
  const wa = WA_LINE.exec(words);
  const from = wa?.[1] || FROM_RE.exec(words)?.[1] || SAYS_RE.exec(words)?.[1];
  if (from && !NOT_NAMES.test(from.trim())) tip.from = tidyName(from).slice(0, 40);
  const body = wa ? words.slice((wa.index || 0) + wa[0].length) : words;
  /* "the burrata at Giovanni's is unreal" names a dish and a place: keep only the dish. */
  const dish = (DISH_RE.exec(body)?.[1] || DISH_IS_RE.exec(body)?.[1])?.split(/\s+(?:at|from|in)\s+/i)[0];
  if (dish && dish.length > 2 && !/^(place|spot|one|vibe|vibes|food|menu)$/i.test(dish)) tip.dish = dish.toLowerCase();
  tip.occasion = OCCASIONS.find((o) => o.re.test(body))?.k;
  tip.cityName = CITY_WORDS.find(([re]) => re.test(words))?.[1];
  return tip;
}

/* ── several places in one tip ─────────────────────────────────────────────────
   "Liguria for the gnocchi, and get the pork belly at Kloof Street House" is two tips. Each
   place takes the dish said next to it, never the other place's. */
const fold = (x: string) => x.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const DISH_WORDS = "([\\p{L}'-]+(?:\\s+[\\p{L}'-]+){0,3}?)";
const cleanDish = (d?: string) => {
  const x = d?.trim().toLowerCase();
  return x && x.length > 2 && !/^(place|spot|one|vibe|vibes|food|menu|time|night)$/i.test(x) ? x : undefined;
};
/** The dish named next to each place in a message, keyed by the place's name as given. */
export function dishesByPlace(text: string, names: string[]): Record<string, string | undefined> {
  const t = fold(text);
  const at = names.map((n) => {
    const f = fold(n), bare = f.replace(/^the /, '');
    const core = bare.replace(/(\s+(ristorante|restaurant|restaurante|trattoria|osteria|cafe|caffe|coffee|bar|bistro|brasserie|kitchen|grill|eatery|deli|bakery|pizzeria|tavern|pub|lounge))+$/, '')
      .replace(/^(ristorante|restaurant|restaurante|trattoria|osteria|cafe|caffe|bar|bistro|brasserie|pizzeria)\s+/, '');
    const form = [f, bare, core].find((x) => x.length >= 4 && t.indexOf(x) >= 0) || f;
    return { n, i: t.indexOf(form), len: form.length };
  }).filter((x) => x.i >= 0).sort((a, b) => a.i - b.i);
  const out: Record<string, string | undefined> = {};
  at.forEach((x, k) => {
    const prevEnd = k ? at[k - 1].i + at[k - 1].len : 0;
    const nextStart = k + 1 < at.length ? at[k + 1].i : t.length;
    const sentStart = Math.max(prevEnd, t.lastIndexOf('.', x.i) + 1, t.lastIndexOf('\n', x.i) + 1);
    const before = text.slice(sentStart, x.i);
    const after = text.slice(x.i + x.len, nextStart);
    const pre = new RegExp("\\b(?:the|their)\\s+" + DISH_WORDS + "\\s+(?:at|from)\\s+$", 'iu').exec(before)?.[1];
    const post = /^\s*(?:'s|’s)?\s*(?:for|[-–—:])\s+(?:the|their|a|an)?\s*([\p{L}'-]+(?:\s+[\p{L}'-]+){0,3}?)(?=[,.!?\n]|\s+(?:and|but|or|is|are|at|if|when)\b|$)/iu.exec(after)?.[1];
    out[x.n] = cleanDish(pre) || cleanDish(post)
      || cleanDish(DISH_RE.exec(after)?.[1]?.split(/\s+(?:at|from|in)\s+/i)[0])
      || cleanDish(DISH_IS_RE.exec(after)?.[1])
      || cleanDish(DISH_RE.exec(before)?.[1]?.split(/\s+(?:at|from|in)\s+/i)[0]);
  });
  return out;
}

/* ── the guide: kept on this device, next to the saved list ─────────────────── */
const KEY = 'wg_tips';

export function readTips(): Tip[] {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) || '[]');
    return Array.isArray(v) ? v.filter((t) => t && typeof t.name === 'string') : [];
  } catch { return []; }
}

/** Keeps a tip. A second tip for the same place replaces the first, keeping its date. */
export function keepTip(t: Tip): void {
  const all = readTips();
  const i = all.findIndex((x) => x.name === t.name);
  if (i >= 0) all[i] = { ...all[i], ...Object.fromEntries(Object.entries(t).filter(([, v]) => v !== undefined && v !== '')) } as Tip;
  else all.unshift(t);
  try { localStorage.setItem(KEY, JSON.stringify(all.slice(0, 500))); } catch { /* private mode */ }
}

export function dropTip(name: string): void {
  try { localStorage.setItem(KEY, JSON.stringify(readTips().filter((t) => t.name !== name))); } catch { /* private mode */ }
}

export const SOURCE_NAME: Record<TipSource, string> = {
  message: 'A message', maps: 'A maps link', reel: 'A reel', screenshot: 'A screenshot', link: 'A link',
};
