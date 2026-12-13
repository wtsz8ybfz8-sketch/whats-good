/**
 * One venue's own share photo, looked up only when its card scrolls into view.
 *
 * For cities we have not built ahead (anywhere outside the prebuilt list), the card would
 * otherwise show initials. The venue's own website usually names a photo for link previews
 * (og:image / twitter:image, or the image in its schema.org markup). This reads that one
 * page, returns the photo's address, and the edge keeps the answer for a week, so each venue
 * costs one page read per week across every visitor.
 *
 * An earlier version looked up every venue before the list showed, which pushed large cities
 * past the time limit. This one never blocks the list: the card shows initials until, and
 * unless, a photo comes back.
 *
 * Safety: it fetches a URL a visitor supplies, so it only follows public http(s) addresses on
 * ports 80/443, refuses private and local network addresses (checked again on every redirect),
 * reads at most 400 KB within 4 seconds, and returns nothing but an https image address.
 */
import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';

interface Req {
  headers: Record<string, string | string[] | undefined>;
  query?: Record<string, string | string[] | undefined>;
}
interface Res {
  status: (code: number) => Res;
  setHeader: (k: string, v: string) => void;
  json: (body: unknown) => void;
}

const one = (v: string | string[] | undefined): string => (Array.isArray(v) ? v[0] : v) ?? '';

function privateIp(ip: string): boolean {
  if (isIP(ip) === 4) {
    const [a, b] = ip.split('.').map(Number);
    return a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31)
      || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || a >= 224;
  }
  const v = ip.toLowerCase();
  if (v.startsWith('::ffff:')) return privateIp(v.slice(7));
  return v === '::1' || v === '::' || v.startsWith('fc') || v.startsWith('fd') || v.startsWith('fe80');
}

async function safeUrl(raw: string): Promise<URL | null> {
  let u: URL;
  try { u = new URL(raw); } catch { return null; }
  if (!/^https?:$/.test(u.protocol) || u.username || u.password) return null;
  if (u.port && u.port !== '80' && u.port !== '443') return null;
  const host = u.hostname.replace(/^\[|\]$/g, '');
  if (!host.includes('.') || /\.(local|internal|localhost)$/i.test(host)) return null;
  try {
    const addrs = isIP(host) ? [{ address: host }] : await lookup(host, { all: true });
    if (!addrs.length || addrs.some((a) => privateIp(a.address))) return null;
  } catch { return null; }
  return u;
}

const BAD = /logo|favicon|icon|placeholder|default|banner|screenshot|og[-_]?image|social|share|sprite|avatar|\.svg|\.gif/i;

function metaContent(page: string, prop: string): string | null {
  const p = prop.replace(/[:]/g, '\\:');
  const m = new RegExp('<meta[^>]+(?:property|name)=["\']' + p + '["\'][^>]*content=["\']([^"\']+)', 'i').exec(page)
    || new RegExp('<meta[^>]+content=["\']([^"\']+)["\'][^>]*(?:property|name)=["\']' + p + '["\']', 'i').exec(page);
  return m ? m[1].trim().replace(/&amp;/g, '&') : null;
}

function ldImage(page: string): string | null {
  const re = /<script[^>]+application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(page))) {
    try {
      const stack: unknown[] = [JSON.parse(m[1])];
      while (stack.length) {
        const n = stack.pop();
        if (Array.isArray(n)) { stack.push(...n); continue; }
        if (!n || typeof n !== 'object') continue;
        const o = n as Record<string, unknown>;
        if (Array.isArray(o['@graph'])) stack.push(...(o['@graph'] as unknown[]));
        const t = String(o['@type'] || '');
        if (/Restaurant|FoodEstablishment|Cafe|BarOrPub|Bakery|LocalBusiness/i.test(t)) {
          const img = o.image;
          const pick = typeof img === 'string' ? img : Array.isArray(img) ? img.find((x) => typeof x === 'string')
            : img && typeof img === 'object' ? (img as Record<string, unknown>).url : null;
          if (typeof pick === 'string') return pick;
        }
      }
    } catch { /* a broken block is skipped */ }
  }
  return null;
}

async function readPage(start: URL): Promise<{ page: string; final: URL } | null> {
  let url: URL | null = start;
  const deadline = Date.now() + 4000;
  for (let hop = 0; hop < 4 && url; hop++) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), Math.max(500, deadline - Date.now()));
    try {
      const r: Response = await fetch(url, {
        redirect: 'manual', signal: ctrl.signal,
        headers: { 'User-Agent': 'Mozilla/5.0 (compatible; WhatsGoodBot/0.1; +https://whats-good-nu.vercel.app)', Accept: 'text/html' },
      });
      if (r.status >= 300 && r.status < 400) {
        const next: string | null = r.headers.get('location');
        url = next ? await safeUrl(new URL(next, url).toString()) : null;
        continue;
      }
      if (!r.ok || !/html/i.test(r.headers.get('content-type') || '') || !r.body) return null;
      const reader = r.body.getReader();
      const chunks: Uint8Array[] = [];
      let size = 0;
      while (size < 400_000) {
        const { done, value } = await reader.read();
        if (done || !value) break;
        chunks.push(value); size += value.length;
        /* The share photo sits in <head>; stop once the head is over. */
        if (Buffer.concat(chunks).toString('utf8').includes('</head>')) break;
      }
      reader.cancel().catch(() => undefined);
      return { page: Buffer.concat(chunks).toString('utf8'), final: url };
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
    }
  }
  return null;
}

export default async function handler(req: Req, res: Res): Promise<void> {
  const target = await safeUrl(one(req.query?.u));
  if (!target) { res.setHeader('Cache-Control', 'public, s-maxage=86400'); res.status(200).json({}); return; }
  const got = await readPage(target);
  let photo: string | undefined;
  if (got) {
    const raw = metaContent(got.page, 'og:image:secure_url') || metaContent(got.page, 'og:image')
      || metaContent(got.page, 'twitter:image') || ldImage(got.page);
    if (raw) {
      try {
        const u = new URL(raw, got.final);
        u.protocol = 'https:';
        /* A shop's share image is a product, not the food or the place (see src/photoTrust.ts). */
        const product = /product/i.test(metaContent(got.page, 'og:type') || '')
          || /\/cdn\/shop\/|cdn\.shopify\.com|\/products?\//i.test(u.toString());
        if (!BAD.test(u.pathname) && !product) photo = u.toString();
      } catch { /* not a URL */ }
    }
  }
  /* A week at the edge either way: a venue with no photo is not asked again every visit. */
  res.setHeader('Cache-Control', 'public, s-maxage=604800, stale-while-revalidate=86400');
  res.status(200).json(photo ? { photo } : {});
}
