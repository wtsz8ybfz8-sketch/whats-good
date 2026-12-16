/*
 * Where a saved place or recipe actually lives.
 *
 * Two backing stores, one interface:
 *
 * - SIGNED OUT (or no Supabase configured) — localStorage, on this browser only. The UI
 *   says exactly that; it must never imply an account that does not exist.
 * - SIGNED IN — a `saved_items` row per user per item, through Supabase's REST API with
 *   the user's own access token, so row-level security decides what they can see. That
 *   is what makes the list follow them to another device.
 *
 * On sign-in the local list is pushed up and merged rather than discarded — someone who
 * saved four places before signing in should not be punished for signing in afterwards.
 *
 * No SDK, same reason as auth.ts: this is three REST calls, not a client library.
 */
import type { AuthSession } from './auth';

/* Same default as auth.ts. This used to name the Lovable build's project, which is not
   this app's database, so a deployment without VITE_SUPABASE_URL would have signed in
   against one project and saved to another. */
const URL_BASE = (import.meta.env.VITE_SUPABASE_URL as string | undefined)
  || 'https://ibdnalmezctixgvjjwtm.supabase.co';
const ANON_KEY = (import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined)
  || (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined);

/* The table is NOT ours to design — `public.saved_items` already exists in this project,
   created by the Lovable build's migration (20260810153321). Its columns are
   `kind ('venue'|'recipe')`, `ref_id`, `title`, `subtitle`, `image_url`, and its unique
   key is (user_id, kind, ref_id). An earlier pass here invented a second schema
   (`kind ('places'|'recipes')`, `name`) which would have failed the CHECK constraint on
   the first insert. This maps the app's own words onto the columns that are really there. */
const KIND: Record<SavedKind, string> = { places: 'venue', recipes: 'recipe' };

export type SavedKind = 'places' | 'recipes';
export interface SavedList { places: string[]; recipes: string[] }

/** What a saved item looked like when it was saved: enough to render it again. */
export interface SavedDetail {
  subtitle?: string; image?: string;
  /** The place's short key in our own city files ("cape-town:fdf17bc5"), so it can go in a
   *  shared list. Kept on this device only; the account table has no column for it. */
  ref?: string;
}

const DETAIL_KEY = 'wg_saved_detail';

/** The device's mirror of subtitle/photo per item name, so the Saved tab renders
 *  instantly and still has pictures when signed out. */
export function readDetails(): Record<string, SavedDetail> {
  try { return JSON.parse(localStorage.getItem(DETAIL_KEY) || '{}') || {}; } catch { return {}; }
}

export function rememberDetail(name: string, detail: SavedDetail): void {
  if (!detail.subtitle && !detail.image && !detail.ref) return;
  const all = readDetails();
  all[name] = { ...all[name], ...detail };
  try { localStorage.setItem(DETAIL_KEY, JSON.stringify(all)); } catch { /* private mode */ }
}

const LOCAL_KEY = 'wg_saved';

export function readLocal(): SavedList {
  try {
    const raw = JSON.parse(localStorage.getItem(LOCAL_KEY) || 'null');
    return raw && Array.isArray(raw.places) ? raw : { places: [], recipes: [] };
  } catch {
    return { places: [], recipes: [] };
  }
}

export function writeLocal(list: SavedList): void {
  try { localStorage.setItem(LOCAL_KEY, JSON.stringify(list)); } catch { /* private mode */ }
}

/** The user's id, decoded from the access token's payload — no extra round trip. */
function userId(session: AuthSession): string {
  try {
    return JSON.parse(atob(session.accessToken.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).sub;
  } catch {
    return '';
  }
}

function restHeaders(session: AuthSession): Record<string, string> {
  return {
    'Content-Type': 'application/json',
    apikey: ANON_KEY ?? '',
    Authorization: `Bearer ${session.accessToken}`,
  };
}

/** Everything this account has kept, newest first. */
export async function fetchRemote(session: AuthSession): Promise<SavedList | null> {
  try {
    const res = await fetch(
      `${URL_BASE}/rest/v1/saved_items?select=kind,title,subtitle,image_url&order=created_at.desc`,
      { headers: restHeaders(session) },
    );
    if (!res.ok) return null;
    const rows = (await res.json()) as
      { kind: string; title: string; subtitle?: string; image_url?: string }[];
    /* Bring the account's own pictures back down to this device, so a fresh browser that
       has just signed in shows the same tab as the one that did the saving. */
    rows.forEach((r) => rememberDetail(r.title, { subtitle: r.subtitle, image: r.image_url }));
    return {
      places: rows.filter((r) => r.kind === KIND.places).map((r) => r.title),
      recipes: rows.filter((r) => r.kind === KIND.recipes).map((r) => r.title),
    };
  } catch {
    return null;
  }
}

/* `user_id` has no default on this table — the migration declares it NOT NULL with only
   an RLS check — so the client sends it, read from the JWT's `sub`. The RLS policy still
   refuses anything that is not the caller's own id.
   `ref_id` is the venue/recipe name: Places ids are not stable across queries (CLAUDE.md
   6), so the name is the only key that survives a re-search. */
export async function addRemote(
  session: AuthSession, kind: SavedKind, name: string, detail?: SavedDetail,
): Promise<boolean> {
  try {
    const res = await fetch(`${URL_BASE}/rest/v1/saved_items`, {
      method: 'POST',
      headers: { ...restHeaders(session), Prefer: 'resolution=ignore-duplicates' },
      /* `subtitle` and `image_url` are columns the migration already created and that
         nothing has ever written. Without them the Saved tab is a list of bare names
         with monogram plates — the one screen in a photography-led product guaranteed to
         have no photographs, on the items the reader liked most. */
      body: JSON.stringify({
        user_id: userId(session), kind: KIND[kind], ref_id: name, title: name,
        subtitle: detail?.subtitle || null, image_url: detail?.image || null,
      }),
    });
    return res.ok;
  } catch {
    return false;
  }
}

export async function removeRemote(session: AuthSession, kind: SavedKind, name: string): Promise<boolean> {
  try {
    const res = await fetch(
      `${URL_BASE}/rest/v1/saved_items?kind=eq.${encodeURIComponent(KIND[kind])}`
        + `&ref_id=eq.${encodeURIComponent(name)}`,
      { method: 'DELETE', headers: restHeaders(session) },
    );
    return res.ok;
  } catch {
    return false;
  }
}

/**
 * Called once, immediately after a session appears. Anything saved on this device before
 * signing in is pushed to the account; the returned list is the union, so the tab shows
 * one list rather than two competing ones.
 */
export async function mergeLocalIntoRemote(session: AuthSession): Promise<{ list: SavedList; ok: boolean }> {
  const local = readLocal();
  const fetched = await fetchRemote(session);
  /* A failed read used to be treated as an empty account, and nothing told the person
     their saves had not reached it. Now the caller hears about it and can say so. */
  let ok = fetched !== null;
  const remote = fetched ?? { places: [], recipes: [] };

  const pending: Promise<boolean>[] = [];
  (['places', 'recipes'] as SavedKind[]).forEach((kind) => {
    local[kind].filter((n) => !remote[kind].includes(n))
      .forEach((n) => { pending.push(addRemote(session, kind, n, readDetails()[n])); remote[kind].push(n); });
  });
  if (pending.length && (await Promise.all(pending)).some((r) => !r)) ok = false;

  /* The local copy stays as a mirror, so a reload renders instantly and an offline
     session still shows the list it had. The account remains the source of truth. */
  /* Read the device again: a save tapped while the network calls were out would
     otherwise be written over by the older copy read at the start. */
  const now = readLocal();
  (['places', 'recipes'] as SavedKind[]).forEach((kind) => {
    now[kind].filter((n) => !remote[kind].includes(n)).forEach((n) => remote[kind].push(n));
  });
  writeLocal(remote);
  return { list: remote, ok };
}
