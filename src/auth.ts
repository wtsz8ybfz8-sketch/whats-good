/*
 * Email sign-in for the Saved tab, against Supabase Auth's REST endpoints.
 *
 * Two deliberate choices:
 *
 * 1. NO SDK. `@supabase/supabase-js` is ~40kB gzipped and brings a realtime client and a
 *    Postgrest builder this app does not use. Auth here is two endpoints — send a link,
 *    read the user back — so it is plain `fetch`, and the dependency list stays where
 *    CLAUDE.md 9 wants it.
 *
 * 2. MAGIC LINK, NOT PASSWORDS. The app never sees, stores or transmits a password, so
 *    there is no credential to leak from a client bundle and no reset flow to build
 *    tonight. Supabase mails a one-time link; the browser comes back with a token in the
 *    URL fragment, which never reaches a server log the way a query string would.
 *
 * Both env vars are PUBLIC by design — the anon key is meant to sit in a browser bundle
 * and is only as powerful as the row-level security policies behind it. Turn RLS on for
 * every table before storing anything per-user; without it the anon key reads everyone's
 * rows. That is a console-side switch, not something this file can enforce.
 */

/* This project's Supabase instance already exists — it was created by the Lovable build
 * (project ref `jpgycbnpfckabkjhyzbk`, see the vendored `supabase/config.toml` in commit
 * 44b5f5d) and it already carries the `saved_items` table and its RLS policy. So the URL
 * has a default and only the browser key has to be supplied.
 *
 * Two names for that key, because Supabase renamed it mid-flight: the legacy anon JWT is
 * `VITE_SUPABASE_ANON_KEY`, the current opaque `sb_publishable_…` string is
 * `VITE_SUPABASE_PUBLISHABLE_KEY` — which is what the Lovable export used. Accept either
 * rather than making the deployment guess which era it is in. */
/* The Lovable build's project, jpgycbnpfckabkjhyzbk, is NOT this app's database and is not
   reachable from the owner's Supabase account. The live project is ibdnalmezctixgvjjwtm —
   it holds the saved_items table and the auth URL configuration. Production already
   overrides this through VITE_SUPABASE_URL, so the stale default was invisible in the
   running app and cost a later reader a real detour working out which one was true. */
const DEFAULT_URL = 'https://ibdnalmezctixgvjjwtm.supabase.co';
const URL_BASE = (import.meta.env.VITE_SUPABASE_URL as string | undefined) || DEFAULT_URL;
const ANON_KEY = (import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined)
  || (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined);

const TOKEN_KEY = 'wg.auth.token';
const REFRESH_KEY = 'wg.auth.refresh';
const EMAIL_KEY = 'wg.auth.email';

export interface AuthSession {
  accessToken: string;
  email: string;
}

/**
 * False when the deployment has no Supabase credentials. The UI branches on this and
 * says so plainly rather than rendering a sign-in form that cannot possibly work — an
 * input that silently fails is worse than an honest "not configured yet".
 */
export function isAuthConfigured(): boolean {
  return Boolean(URL_BASE && ANON_KEY);
}

function headers(): Record<string, string> {
  return { 'Content-Type': 'application/json', apikey: ANON_KEY ?? '' };
}

/**
 * Asks Supabase to mail a sign-in link. `emailRedirectTo` must also be listed under
 * Authentication → URL Configuration in the Supabase dashboard, or the link lands on a
 * "requested path is invalid" page — that allow-list is console-side.
 */
export async function sendMagicLink(email: string): Promise<{ ok: boolean; error?: string }> {
  if (!isAuthConfigured()) return { ok: false, error: 'Sign-in is not configured for this deployment.' };

  try {
    const res = await fetch(`${URL_BASE}/auth/v1/otp`, {
      method: 'POST',
      headers: headers(),
      body: JSON.stringify({
        email,
        create_user: true,
        options: { email_redirect_to: window.location.origin + '/?tab=saved-recipes' },
      }),
    });

    if (res.ok) return { ok: true };

    // Supabase returns a JSON body with msg/error_description; anything else is a network
    // or gateway failure and gets a generic line rather than a raw status code.
    const body = await res.json().catch(() => null);
    return { ok: false, error: emailError(res.status, body?.error_code || body?.code, body?.msg || body?.error_description) };
  } catch {
    return { ok: false, error: 'No connection. Check your network and try again.' };
  }
}

/* Supabase's own wording ("Email address not authorized") means nothing to someone on a
 * phone. The first case matters most: until the project has its own mail service,
 * Supabase only delivers sign-in emails to the project team's addresses, so a stranger
 * who types their email gets this, and should be pointed at Google instead. */
function emailError(status: number, code?: string, raw?: string): string {
  const c = (String(code || '') + ' ' + String(raw || '')).toLowerCase();
  if (c.includes('not_authorized') || c.includes('not authorized')) {
    return 'Email sign-in can’t reach that address yet. Continue with Google instead, and your saves come with you.';
  }
  if (status === 429 || c.includes('rate_limit') || c.includes('rate limit')) {
    return 'Too many sign-in emails went out just now. Continue with Google, or try the email again in a little while.';
  }
  if (c.includes('invalid') || c.includes('validation')) return 'That email address doesn’t look right. Check it and try again.';
  return 'That didn’t go through. Try again in a moment.';
}

/**
 * Reads the token Supabase leaves in the URL fragment after a magic-link click, confirms
 * it against /auth/v1/user, and clears the fragment so the token is not left sitting in
 * the address bar, in a screenshot, or in a shared link. Returns null when there is no
 * token in the URL, which is the normal case on every ordinary page load.
 */
export async function captureSessionFromUrl(): Promise<AuthSession | null> {
  if (!isAuthConfigured()) return null;

  const clean = () =>
    window.history.replaceState({}, '', window.location.pathname);

  /* A provider sign-in can come back two ways. The implicit flow puts the tokens in the
     fragment, which is what the magic link does and what this only used to read. The PKCE
     flow — Supabase's newer default — comes back as ?code= in the QUERY string instead,
     and reading only the fragment meant Google reported a perfectly successful sign-in
     while the app quietly stayed signed out and saved to this device. Handle both. */
  const query = new URLSearchParams(window.location.search);
  const code = query.get('code');
  if (code) {
    /* The verifier that was generated before the redirect. Without it this exchange
       CANNOT succeed — GoTrue's pkce grant requires auth_code AND code_verifier, and the
       previous version of this function sent only the code. That call was guaranteed to
       fail; it merely looked harmless because signInWithGoogle() never asked for PKCE in
       the first place, so no ?code= ever arrived to run it. */
    const verifier = takeVerifier();
    clean();
    if (!verifier) return null;
    try {
      const res = await fetch(`${URL_BASE}/auth/v1/token?grant_type=pkce`, {
        method: 'POST',
        headers: headers(),
        body: JSON.stringify({ auth_code: code, code_verifier: verifier }),
      });
      if (res.ok) {
        const data = await res.json();
        if (data?.access_token) {
          const session = await verify(data.access_token);
          if (session) { persist(session, data.refresh_token); return session; }
        }
      }
    } catch { /* fall through to the fragment */ }
  }

  if (!window.location.hash) return null;
  const params = new URLSearchParams(window.location.hash.slice(1));
  const accessToken = params.get('access_token');
  if (!accessToken) return null;

  // replaceState, not pushState: the token URL must not become a back-button destination.
  window.history.replaceState({}, '', window.location.pathname + window.location.search);

  const session = await verify(accessToken);
  if (session) persist(session, params.get('refresh_token'));
  return session;
}

async function verify(accessToken: string): Promise<AuthSession | null> {
  try {
    const res = await fetch(`${URL_BASE}/auth/v1/user`, {
      headers: { ...headers(), Authorization: `Bearer ${accessToken}` },
    });
    if (!res.ok) return null;
    const user = await res.json();
    return user?.email ? { accessToken, email: user.email } : null;
  } catch {
    return null;
  }
}

function persist(session: AuthSession, refreshToken?: string | null): void {
  try {
    localStorage.setItem(TOKEN_KEY, session.accessToken);
    localStorage.setItem(EMAIL_KEY, session.email);
    /* Access tokens last about an hour. Without the refresh token beside it, a session
       simply died mid-use and the UI dropped to signed-out with no explanation. */
    if (refreshToken) localStorage.setItem(REFRESH_KEY, refreshToken);
  } catch {
    /* Private mode: the session is session-only, which is still correct behaviour. */
  }
}

/**
 * The session from a previous visit, if the stored token is still valid. Deliberately
 * re-checked against the server rather than trusted from localStorage — a token that
 * expired or was revoked would otherwise keep the UI showing a signed-in state that no
 * longer buys the user anything.
 */
export async function restoreSession(): Promise<AuthSession | null> {
  if (!isAuthConfigured()) return null;

  let token: string | null = null;
  try {
    token = localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
  if (!token) return null;

  const session = await verify(token);
  if (session) return session;

  /* Expired rather than revoked, most of the time. Spend the refresh token before
     throwing the user out — signing someone out because an hour passed is a bug, not
     security. */
  const refreshed = await refresh();
  if (refreshed) return refreshed;
  signOut();
  return null;
}

async function refresh(): Promise<AuthSession | null> {
  let token: string | null = null;
  try { token = localStorage.getItem(REFRESH_KEY); } catch { return null; }
  if (!token) return null;
  try {
    const res = await fetch(`${URL_BASE}/auth/v1/token?grant_type=refresh_token`, {
      method: 'POST',
      headers: headers(),
      body: JSON.stringify({ refresh_token: token }),
    });
    if (!res.ok) return null;
    const data = await res.json();
    if (!data?.access_token) return null;
    const session = await verify(data.access_token);
    if (session) persist(session, data.refresh_token);
    return session;
  } catch { return null; }
}

/* ─── PKCE ────────────────────────────────────────────────────────────────────────────
 *
 * The provider handshake used to run WITHOUT a code_challenge, which makes GoTrue fall
 * back to the implicit flow and hand the access token back in the URL fragment. That
 * works, and it is also the flow OAuth 2.1 removed: the token lands in the address bar,
 * in `history`, and in anything that reads document.location — including a referrer if
 * the page ever loads a third-party asset before the fragment is cleaned.
 *
 * PKCE returns a single-use `?code=` instead, worthless to anyone who does not hold the
 * verifier this browser generated and never transmitted. The exchange branch above was
 * already written for that flow; the missing half was ever asking for it.
 *
 * sessionStorage, not localStorage: the verifier is dead the moment it is spent, and a
 * value that outlives the tab is a value that can be stolen from a shared machine.
 */
const VERIFIER_KEY = 'wg.auth.pkce';

function base64url(bytes: Uint8Array): string {
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/** 32 random bytes, base64url-encoded — 43 characters, the RFC 7636 minimum length. */
function makeVerifier(): string {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return base64url(bytes);
}

async function challengeFor(verifier: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
  return base64url(new Uint8Array(digest));
}

/** Reads the verifier and removes it in one motion: it is valid for exactly one exchange. */
function takeVerifier(): string | null {
  try {
    const v = sessionStorage.getItem(VERIFIER_KEY);
    sessionStorage.removeItem(VERIFIER_KEY);
    return v;
  } catch {
    return null;
  }
}

/**
 * Sends the browser to Supabase's own OAuth entry point. There is no SDK in this app, and
 * none is needed: the provider handshake is a redirect and the session comes back to
 * captureSessionFromUrl(), which handles both the PKCE code and the magic link's fragment.
 *
 * Passwordless email is defensible, but it asks someone to leave the page, open a mail
 * client and come back — three chances to lose them, on a page whose whole job is a
 * single decision. A provider button is one tap and identity people already trust.
 *
 * If crypto.subtle is unavailable — it is gated on a secure context, so this means an
 * http:// origin — the call falls back to the implicit flow rather than doing nothing.
 * A sign-in button that silently does nothing is worse than one using the older flow.
 */
export async function signInWithGoogle(): Promise<void> {
  const back = window.location.origin + window.location.pathname;
  const authorize = URL_BASE + '/auth/v1/authorize?provider=google&redirect_to='
    + encodeURIComponent(back);

  try {
    const verifier = makeVerifier();
    const challenge = await challengeFor(verifier);
    sessionStorage.setItem(VERIFIER_KEY, verifier);
    window.location.href = authorize
      + '&code_challenge=' + encodeURIComponent(challenge)
      + '&code_challenge_method=s256';
  } catch {
    window.location.href = authorize;
  }
}

export function signOut(): void {
  try {
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(REFRESH_KEY);
    localStorage.removeItem(EMAIL_KEY);
  } catch {
    /* Nothing stored, nothing to clear. */
  }
}

/* ─── Google's own button (not used at the moment) ─────────────────────────────────────
 *
 * Switched off on 16 Dec 2026. It runs Google's popup, which Google says does not work on
 * iPhone ("redirect mode is required for iOS") and which this site's
 * Cross-Origin-Opener-Policy: same-origin header breaks wherever the browser has no
 * FedCM. Its client ID's Authorised JavaScript origins have also never been confirmed.
 * The Saved tab's button uses signInWithGoogle() above, a full-page redirect that works
 * on every browser. Bring this back only after the origin is confirmed in Google Cloud
 * and it has been tried on an iPhone.
 *
 * ─── What it was for ─────────────────────────────────────────────────────────────
 *
 * The redirect above sends people through Supabase's OAuth endpoint, so Google's screen
 * reads "Sign in to <project-ref>.supabase.co": a random string that looks like a
 * phishing page, on the one screen where trust decides whether anyone signs up. The fix
 * Supabase documents without paying for a custom domain is Google Identity Services:
 * Google's own button runs on THIS page, Google names this site's address, and the ID
 * token it hands back is exchanged with Supabase directly (grant_type=id_token). That
 * exchange checks the token's audience against the client ID; it never uses the client
 * secret, so a wrong secret in the Supabase dashboard cannot break it.
 *
 * The client ID is public by design (Google prints it in every sign-in URL). An env var
 * can override it; the fallback is the ID the Supabase Google provider already uses, so
 * the token's audience matches without any dashboard change. */
export const GOOGLE_CLIENT_ID = (import.meta.env.VITE_GOOGLE_CLIENT_ID as string | undefined)
  || '750718763855-pcqioa76bpmnjcmbb9d4rsaafd4j991b.apps.googleusercontent.com';

interface GsiApi {
  initialize(opts: Record<string, unknown>): void;
  renderButton(el: HTMLElement, opts: Record<string, unknown>): void;
}
declare global { interface Window { google?: { accounts?: { id?: GsiApi } } } }

let gsiLoad: Promise<GsiApi | null> | null = null;

/** Loads Google's script once. Resolves null if it is blocked or does not arrive in 6 s,
 *  so the caller can keep the plain button instead of leaving an empty gap. */
function loadGsi(): Promise<GsiApi | null> {
  if (gsiLoad) return gsiLoad;
  gsiLoad = new Promise((resolve) => {
    if (window.google?.accounts?.id) { resolve(window.google.accounts.id); return; }
    const s = document.createElement('script');
    s.src = 'https://accounts.google.com/gsi/client';
    s.async = true;
    const timer = window.setTimeout(() => resolve(null), 6000);
    s.onload = () => { window.clearTimeout(timer); resolve(window.google?.accounts?.id ?? null); };
    s.onerror = () => { window.clearTimeout(timer); gsiLoad = null; resolve(null); };
    document.head.appendChild(s);
  });
  return gsiLoad;
}

async function sha256Hex(text: string): Promise<string> {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return Array.from(new Uint8Array(d)).map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** Swaps Google's ID token for a Supabase session. The raw nonce goes to Supabase; Google
 *  only ever saw its hash, which is what stops a captured token being replayed. */
async function exchangeIdToken(idToken: string, nonce: string): Promise<{ session?: AuthSession; error?: string }> {
  try {
    const res = await fetch(`${URL_BASE}/auth/v1/token?grant_type=id_token`, {
      method: 'POST',
      headers: headers(),
      body: JSON.stringify({ provider: 'google', id_token: idToken, nonce }),
    });
    const data = await res.json().catch(() => null);
    if (!res.ok || !data?.access_token) {
      return { error: friendlyAuthError(data?.msg || data?.error_description || data?.error) };
    }
    const session = await verify(data.access_token);
    if (!session) return { error: friendlyAuthError() };
    persist(session, data.refresh_token);
    return { session };
  } catch {
    return { error: 'No connection. Check your network and try again.' };
  }
}

/**
 * Puts Google's own "Continue with Google" button into `slot`. Returns false when the
 * script could not load, so the caller keeps its fallback button. `onDone` gets either a
 * session or a plain-English error to show under the button.
 */
export async function mountGoogleButton(
  slot: HTMLElement,
  onDone: (out: { session?: AuthSession; error?: string }) => void,
): Promise<boolean> {
  if (!isAuthConfigured() || !window.crypto?.subtle) return false;
  const gsi = await loadGsi();
  if (!gsi || !slot.isConnected) return false;

  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  const nonce = base64url(bytes);
  const hashed = await sha256Hex(nonce);

  gsi.initialize({
    client_id: GOOGLE_CLIENT_ID,
    nonce: hashed,
    ux_mode: 'popup',
    use_fedcm_for_button: true,
    itp_support: true,
    callback: async (resp: { credential?: string }) => {
      if (!resp?.credential) { onDone({ error: friendlyAuthError() }); return; }
      onDone(await exchangeIdToken(resp.credential, nonce));
    },
  });
  gsi.renderButton(slot, {
    type: 'standard', theme: 'outline', size: 'large', shape: 'pill',
    text: 'continue_with', logo_alignment: 'center',
    width: Math.min(400, Math.max(200, Math.round(slot.getBoundingClientRect().width) || 320)),
  });
  return true;
}

/** Plain-English line for a failed sign-in. The raw provider text ("invalid_client",
 *  "Unable to exchange external code") means nothing to the person holding the phone. */
function friendlyAuthError(raw?: string): string {
  const r = (raw || '').toLowerCase();
  if (r.includes('cancel') || r.includes('access_denied')) return 'Sign-in was cancelled. Your saved places are still here on this device.';
  /* Only point at the email link when the email box is on (VITE_EMAIL_SIGNIN, see renderSaved). */
  return 'Google sign-in didn’t go through, so you’re still signed out. Your saved places are safe on this device. '
    + (import.meta.env.VITE_EMAIL_SIGNIN === '1' ? 'Try again, or use the email link instead.' : 'Try again in a moment.');
}

/**
 * A provider sign-in that fails comes back with ?error=… (or #error=…) and used to be
 * ignored, so the page simply looked as if nothing had happened. Reads it, clears it
 * from the address bar, and returns a line to show; null when there was no error.
 */
export function takeAuthErrorFromUrl(): string | null {
  const q = new URLSearchParams(window.location.search);
  const h = new URLSearchParams(window.location.hash.slice(1));
  const err = q.get('error') || h.get('error');
  if (!err) return null;
  const desc = q.get('error_description') || h.get('error_description') || err;
  window.history.replaceState({}, '', window.location.pathname);
  return friendlyAuthError(desc);
}
