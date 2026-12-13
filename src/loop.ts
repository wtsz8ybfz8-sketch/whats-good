/**
 * Sent-list loop counts: does a list someone sends bring in a new saver?
 *
 * Vercel's custom events are Pro-only, so these go to our own Supabase table
 * (public.loop_events), which the site can add rows to and nobody can read back
 * through the public API.
 *
 * What is recorded, and nothing else:
 *   vid   a random id made on this device, kept in localStorage. Not tied to an account.
 *   name  one of the six event names below.
 *   lid   a short hash of a list's places, so opens and saves can be matched to sends.
 *   fresh true when this device first visited What's Good in this same visit.
 *   n     how many places, for list_sent only.
 * No email, account id, place names, search words, location, IP or browser string.
 *
 * Sends only on the production host, never when the browser asks not to be tracked,
 * never awaited, and every failure is swallowed: counting must never break the app.
 */

type LoopEvent = 'visit' | 'list_sent' | 'list_open' | 'list_save' | 'place_save' | 'tip_paste';

const URL_BASE = (import.meta.env.VITE_SUPABASE_URL as string | undefined) || 'https://ibdnalmezctixgvjjwtm.supabase.co';
const KEY = (import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined)
  || (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined);
const PROD_HOST = 'whats-good-nu.vercel.app';
const MAX_PER_PAGE = 30;

let sent = 0;
let fresh = false;
let vid = '';

function hex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

function enabled(): boolean {
  try {
    if (location.hostname !== PROD_HOST || !KEY) return false;
    const n = navigator as Navigator & { globalPrivacyControl?: boolean };
    if (n.doNotTrack === '1' || n.globalPrivacyControl === true) return false;
    return true;
  } catch { return false; }
}

function deviceId(): string {
  if (vid) return vid;
  try {
    const had = localStorage.getItem('wg_vid');
    if (had && /^[0-9a-f]{16}$/.test(had)) { vid = had; return vid; }
    const b = new Uint8Array(8);
    crypto.getRandomValues(b);
    vid = hex(b);
    localStorage.setItem('wg_vid', vid);
    fresh = true;
  } catch {
    vid = '';
  }
  return vid;
}

/** Short, stable hash of a list's places, so the sender's link and the opener's page match. */
export function listId(refs: string[]): string {
  let h = 0x811c9dc5;
  const s = [...new Set(refs.map((r) => r.trim().toLowerCase()))].sort().join(',');
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return h.toString(16).padStart(8, '0');
}

/** The list id inside a list link, or undefined when it is not one. */
export function listIdFromUrl(url: string): string | undefined {
  try {
    const u = new URL(url, location.origin);
    if (u.pathname.replace(/\/$/, '') !== '/l') return undefined;
    const refs = (u.searchParams.get('p') || '').split(',').filter((r) => /^[a-z-]+:[0-9a-f]{8}$/i.test(r.trim()));
    return refs.length ? listId(refs) : undefined;
  } catch { return undefined; }
}

export function count(name: LoopEvent, extra: { lid?: string; n?: number } = {}): void {
  try {
    if (!enabled() || sent >= MAX_PER_PAGE) return;
    const id = deviceId();
    if (!id) return;
    sent += 1;
    const row: Record<string, unknown> = { vid: id, name, fresh };
    if (extra.lid && /^[0-9a-f]{8}$/.test(extra.lid)) row.lid = extra.lid;
    if (typeof extra.n === 'number') row.n = Math.max(0, Math.min(100, Math.round(extra.n)));
    void fetch(URL_BASE + '/rest/v1/loop_events', {
      method: 'POST',
      keepalive: true,
      headers: { 'Content-Type': 'application/json', apikey: KEY!, Authorization: 'Bearer ' + KEY, Prefer: 'return=minimal' },
      body: JSON.stringify(row),
    }).catch(() => {});
  } catch { /* never break the app */ }
}

/** Once per device per day, for week-four return rates. */
export function countVisit(): void {
  try {
    if (!enabled()) return;
    deviceId();
    const d = new Date();
    const today = d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate();
    if (localStorage.getItem('wg_vday') === today) return;
    localStorage.setItem('wg_vday', today);
    count('visit');
  } catch { /* private mode */ }
}
