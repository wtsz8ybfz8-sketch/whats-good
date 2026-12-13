/**
 * The page a link preview reads.
 *
 * WhatsApp, iMessage, Slack, X and search engines do not run the app's script, so a place's
 * own address (/p/<city>/<name>-<id>) would show them only the home page's generic card.
 * vercel.json sends those readers, and only them, here: a plain page carrying the place's
 * name, photo and address as open-graph tags and as schema.org data, with the same words in
 * the body. People are served the app itself at the same address and never see this.
 *
 * A shared list (/l?t=<name>&p=<city>:<id>,…) gets the same treatment: its name, how many
 * places it holds, and the first place's photo.
 *
 * Data comes from our own city files. They are bundled with the function (vercel.json
 * includeFiles); if that ever fails, the public copy on the live site is read instead.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

interface Req { query?: Record<string, string | string[] | undefined>; headers?: Record<string, string | string[] | undefined> }
interface Res {
  status: (code: number) => Res;
  setHeader: (k: string, v: string) => void;
  send: (body: string) => void;
}
interface Row {
  id: string; name: string; category: string; address?: string; lat: number; lon: number;
  photo?: string; website?: string; phone?: string; about?: string; pf?: string;
}

const SITE = 'https://whats-good-nu.vercel.app';
const CITIES: Record<string, string> = {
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
const STORE = /\/cdn\/shop\/|cdn\.shopify\.com|\/products?\//i;
/* Mirrors FLYER_PHOTO in src/photoTrust.ts: a promotion is not a photo of the place. */
const FLYER = /(^|[-_ .])(\d+-?for-?\d+|two-?for-?one|bogo|specials?|promos?|promotion|deals?|offers?|flyer|poster|voucher|discount|combo|menus?|price-?list|pricelist|banner|sale|special-?offer|competition|giveaway|hiring|vacancy|closed|notice|qr)([-_ .]|$)/i;

const one = (v: string | string[] | undefined): string => (Array.isArray(v) ? v[0] : v) ?? '';
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
const label = (c: string) => c.replace(/_/g, ' ').replace(/\b\w/g, (m) => m.toUpperCase());

export function slugify(name: string): string {
  return name.normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase()
    .replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60).replace(/-+$/, '');
}

const files: Record<string, Row[]> = {};
async function rows(city: string): Promise<Row[]> {
  if (files[city]) return files[city];
  try {
    const d = JSON.parse(readFileSync(join(process.cwd(), 'public', 'data', city + '.json'), 'utf8'));
    return (files[city] = d.venues || []);
  } catch { /* not bundled: read the live copy */ }
  try {
    const r = await fetch(SITE + '/data/' + city + '.json');
    if (r.ok) return (files[city] = ((await r.json()) as { venues?: Row[] }).venues || []);
  } catch { /* fall through */ }
  return [];
}

function photoOf(v: Row, all: Row[]): string | undefined {
  if (!v.photo || STORE.test(v.photo) || FLYER.test(v.photo.split('/').pop() || '')) return undefined;
  /* A chain's one share image on every branch is brand art, not this place. */
  if (v.pf !== 's' && all.filter((x) => x.photo === v.photo).length > 1) return undefined;
  return v.photo;
}

function page(o: { title: string; desc: string; url: string; image?: string; body: string; ld?: unknown }): string {
  const img = o.image || SITE + '/assets/icon-512-v2.png';
  return '<!doctype html><html lang="en"><head><meta charset="utf-8">'
    + '<meta name="viewport" content="width=device-width,initial-scale=1">'
    + '<title>' + esc(o.title) + '</title>'
    + '<meta name="description" content="' + esc(o.desc) + '">'
    + '<link rel="canonical" href="' + esc(o.url) + '">'
    + '<meta property="og:site_name" content="What\'s Good">'
    + '<meta property="og:type" content="website">'
    + '<meta property="og:title" content="' + esc(o.title) + '">'
    + '<meta property="og:description" content="' + esc(o.desc) + '">'
    + '<meta property="og:url" content="' + esc(o.url) + '">'
    + '<meta property="og:image" content="' + esc(img) + '">'
    + '<meta name="twitter:card" content="' + (o.image ? 'summary_large_image' : 'summary') + '">'
    + '<meta name="twitter:title" content="' + esc(o.title) + '">'
    + '<meta name="twitter:description" content="' + esc(o.desc) + '">'
    + '<meta name="twitter:image" content="' + esc(img) + '">'
    + (o.ld ? '<script type="application/ld+json">' + JSON.stringify(o.ld).replace(/</g, '\\u003c') + '</script>' : '')
    + '</head><body>' + o.body + '<p><a href="' + esc(o.url) + '">Open in What\'s Good</a></p></body></html>';
}

export async function renderPlace(city: string, slug: string): Promise<{ status: number; html: string }> {
  const id = (/(?:^|-)([0-9a-f]{8})$/i.exec(slug)?.[1] || '').toLowerCase();
  if (!CITIES[city] || !id) return { status: 404, html: page({ title: "What's Good", desc: 'This place could not be found.', url: SITE, body: '<h1>Not found</h1>' }) };
  const all = await rows(city);
  const v = all.find((x) => x.id.startsWith(id));
  if (!v) return { status: 404, html: page({ title: "What's Good", desc: 'This place could not be found.', url: SITE, body: '<h1>Not found</h1>' }) };
  const kind = label(v.category);
  const s = slugify(v.name);
  const url = SITE + '/p/' + city + '/' + (s ? s + '-' : '') + id;
  const image = photoOf(v, all);
  const where = [kind, v.address || CITIES[city]].filter(Boolean).join(' · ');
  const desc = v.about ? v.about.slice(0, 180) : where + '. Found on What\'s Good.';
  return {
    status: 200,
    html: page({
      title: v.name + ' · ' + CITIES[city] + ' · What\'s Good',
      desc, url, image,
      body: '<h1>' + esc(v.name) + '</h1><p>' + esc(where) + '</p>' + (v.about ? '<p>' + esc(v.about) + '</p>' : ''),
      ld: {
        '@context': 'https://schema.org', '@type': /bar|pub|lounge|brewery|winery/.test(v.category) ? 'BarOrPub' : /cafe|coffee/.test(v.category) ? 'CafeOrCoffeeShop' : 'Restaurant',
        name: v.name, url, image, telephone: v.phone || undefined, servesCuisine: kind,
        address: v.address ? { '@type': 'PostalAddress', streetAddress: v.address, addressLocality: CITIES[city] } : undefined,
        geo: { '@type': 'GeoCoordinates', latitude: v.lat, longitude: v.lon },
        sameAs: v.website || undefined,
      },
    }),
  };
}

export async function renderList(t: string, p: string, b = ''): Promise<{ status: number; html: string }> {
  const refs = p.split(',').map((r) => r.trim().toLowerCase()).filter((r) => /^[a-z-]+:[0-9a-f]{8}$/.test(r)).slice(0, 60);
  const title = (t || '').trim().slice(0, 80) || 'A list of places';
  const by = (b || '').trim().slice(0, 40);
  const found: { v: Row; all: Row[]; city: string }[] = [];
  for (const r of refs) {
    const [city, id] = r.split(':');
    if (!CITIES[city]) continue;
    const all = await rows(city);
    const v = all.find((x) => x.id.startsWith(id));
    if (v) found.push({ v, all, city });
  }
  const url = SITE + '/l?t=' + encodeURIComponent(title) + (by ? '&by=' + encodeURIComponent(by) : '') + '&p=' + refs.join(',');
  const cities = [...new Set(found.map((f) => CITIES[f.city]))].join(', ');
  const names = found.slice(0, 4).map((f) => f.v.name).join(', ') + (found.length > 4 ? ' and more' : '');
  const desc = found.length
    ? found.length + (found.length === 1 ? ' place' : ' places') + (cities ? ' in ' + cities : '') + ': ' + names + '.'
    : 'A list of places on What\'s Good.';
  const lead = found.find((f) => photoOf(f.v, f.all));
  return {
    status: 200,
    html: page({
      title: title + (by ? ', a list by ' + by : '') + ' · What\'s Good', desc, url,
      image: lead ? photoOf(lead.v, lead.all) : undefined,
      body: '<h1>' + esc(title) + '</h1><ul>' + found.map((f) => '<li>' + esc(f.v.name) + '</li>').join('') + '</ul>',
    }),
  };
}

export default async function handler(req: Req, res: Res): Promise<void> {
  const q = req.query || {};
  const out = one(q.list) ? await renderList(one(q.t), one(q.p), one(q.by)) : await renderPlace(one(q.city), one(q.slug));
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  /* Previews are cached by the apps that read them; an hour at the edge keeps a burst of
     shares in a group chat from rebuilding the same page. */
  res.setHeader('Cache-Control', 'public, s-maxage=3600, stale-while-revalidate=86400');
  res.status(out.status).send(out.html);
}
