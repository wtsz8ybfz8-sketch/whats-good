/**
 * "Worth it?" — the shared thumbs up or down on every place.
 *
 * Votes live in Supabase (public.place_ratings, see supabase/migrations). The site can
 * only call two functions: rate_place to set or clear this device's vote on one place,
 * and place_rating_counts to read totals. The table itself is closed to the public API.
 *
 * What leaves the device, and nothing else: the place's id, a random 32-hex token made on
 * this device (kept in localStorage as wg_rtok; the database stores only its sha256) and
 * the vote. No account, email, location or search words.
 *
 * A score is only shown once a place has MIN ratings: "100% worth it" from one person is
 * not a score. Every failure is swallowed and answered with null, so a slow or refused
 * call never breaks a card or a page.
 */
import { formatQuantity } from './locale';

export const MIN = 3;
export type Counts = { yes: number; total: number };

const URL_BASE = (import.meta.env.VITE_SUPABASE_URL as string | undefined) || 'https://ibdnalmezctixgvjjwtm.supabase.co';
/* The publishable key is public by design (it ships in every page that talks to Supabase).
   The fallback lets a build without the env var, such as CI, run the same code path. */
const KEY = (import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined)
  || (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined)
  || 'sb_publishable_4dXkUQpka0mc7SAc7b3YaQ_J6PlZzPn';
const TTL = 60_000;
const REF = /^[a-z0-9:_-]{3,80}$/;

const cache = new Map<string, { c: Counts; at: number }>();

function headers(): Record<string, string> {
  return { 'Content-Type': 'application/json', apikey: KEY, Authorization: 'Bearer ' + KEY };
}

/** A place's id for ratings: its own page id when it has one, else the id the search gave. */
export function ratingRef(ref: string | undefined, id: string): string | undefined {
  const r = (ref || id || '').toLowerCase();
  return REF.test(r) ? r : undefined;
}

function token(): string | null {
  try {
    const had = localStorage.getItem('wg_rtok');
    if (had && /^[0-9a-f]{32}$/.test(had)) return had;
    const b = new Uint8Array(16);
    crypto.getRandomValues(b);
    const t = Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
    localStorage.setItem('wg_rtok', t);
    return t;
  } catch { return null; }
}

export function cached(ref: string): Counts | undefined {
  return cache.get(ref)?.c;
}

/** Totals for up to 100 places in one call. Places with no votes come back as 0 of 0. */
export async function countsFor(refs: string[]): Promise<Map<string, Counts>> {
  const now = Date.now();
  const want = [...new Set(refs.filter((r) => REF.test(r)))];
  const stale = want.filter((r) => { const h = cache.get(r); return !h || now - h.at > TTL; }).slice(0, 100);
  if (stale.length) {
    try {
      const res = await fetch(URL_BASE + '/rest/v1/rpc/place_rating_counts', {
        method: 'POST', headers: headers(), body: JSON.stringify({ p_places: stale }),
      });
      if (res.ok) {
        const rows = await res.json() as { place: string; yes: number; total: number }[];
        stale.forEach((r) => cache.set(r, { c: { yes: 0, total: 0 }, at: now }));
        if (Array.isArray(rows)) rows.forEach((row) => {
          if (row && typeof row.place === 'string') cache.set(row.place, { c: { yes: +row.yes || 0, total: +row.total || 0 }, at: now });
        });
      }
    } catch { /* offline or refused: show no score */ }
  }
  const out = new Map<string, Counts>();
  want.forEach((r) => { const h = cache.get(r); if (h) out.set(r, h.c); });
  return out;
}

/** Sets (true / false) or clears (null) this device's vote. Answers the new totals, or null. */
export async function rate(ref: string, worth: boolean | null): Promise<Counts | null> {
  const t = token();
  if (!t || !REF.test(ref)) return null;
  try {
    const res = await fetch(URL_BASE + '/rest/v1/rpc/rate_place', {
      method: 'POST', headers: headers(), body: JSON.stringify({ p_place: ref, p_token: t, p_worth: worth }),
    });
    if (!res.ok) return null;
    const rows = await res.json() as { yes: number; total: number }[];
    const row = Array.isArray(rows) ? rows[0] : null;
    if (!row) return null;
    const c = { yes: +row.yes || 0, total: +row.total || 0 };
    cache.set(ref, { c, at: Date.now() });
    return c;
  } catch { return null; }
}

const pct = (c: Counts) => Math.round((100 * c.yes) / c.total);

/** For a card: "92% worth it (13)", or '' until the place has MIN ratings. */
export function cardLine(c?: Counts): string {
  if (!c || c.total < MIN) return '';
  return formatQuantity(pct(c), 0) + '% worth it (' + formatQuantity(c.total, 0) + ')';
}

/** For a place's page: the score, or how far it is from having one. */
export function pageLine(c?: Counts): string {
  if (!c) return '';
  if (c.total >= MIN) return formatQuantity(pct(c), 0) + '% say it’s worth it · ' + formatQuantity(c.total, 0) + ' ratings';
  if (c.total === 0) return 'No ratings yet. The score shows once ' + MIN + ' people have said.';
  return formatQuantity(c.total, 0) + (c.total === 1 ? ' rating' : ' ratings') + ' so far. The score shows from ' + MIN + '.';
}
