/**
 * The table: plan a meal with friends, vote on where, book the winner.
 *
 * Every screen here is a hash route drawn into one fixed overlay that is a direct child of
 * body, so the rest of the app (lists, place pages, the map) stays exactly where it was:
 *
 *   #plan or #plan/<ref>     build a shortlist of real places, with a date, time and party size
 *   #vote/<plan>             everyone opens the same link and picks a place
 *   #book/<plan>/<id8>       the host books the winner
 *   #booked/<plan>/<id8>/<code>   the booking summary, with a calendar file
 *   #restaurants             what a restaurant pays, and what it gets
 *
 * The plan lives in the link itself (base64url JSON), so a vote link works on any phone
 * with no account and nothing stored on a server. Money shown here is the model the
 * business will charge and is labelled as an example until bookings are switched on.
 */
import { venuesByRef, placeRef, fileFor, searchPlaceNames, CITY_NAMES, tablePickIds } from './cityData';
import type { Venue } from './venue';
import { userLocale, formatQuantity } from './locale';

type Plan = { c: string; h: string; d: string; t: string; n: number; p: string[] };

const FEE = 10;          // what a diner pays per booking, example
const REFERRAL = 25;     // what a restaurant pays per seated diner, example
const FEATURED = 1499;   // a week at the top of an occasion, example

const hasCity = (c: unknown): c is string => typeof c === 'string' && Object.prototype.hasOwnProperty.call(CITY_NAMES, c);
const esc = (s: string) => s.replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]!));
/** Rand the way the owner writes it: R249, R1 499. */
export const rand = (n: number) => 'R' + Math.round(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ' ');

const enc = (p: Plan) => btoa(unescape(encodeURIComponent(JSON.stringify(p)))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
function dec(s: string): Plan | null {
  try {
    const j = JSON.parse(decodeURIComponent(escape(atob(s.replace(/-/g, '+').replace(/_/g, '/')))));
    if (!j || !hasCity(j.c) || !Array.isArray(j.p)) return null;
    return {
      c: j.c, h: String(j.h || '').slice(0, 40), d: /^\d{4}-\d{2}-\d{2}$/.test(j.d) ? j.d : today(),
      t: /^\d{2}:\d{2}$/.test(j.t) ? j.t : '19:00', n: Math.min(20, Math.max(1, Number(j.n) || 2)),
      p: j.p.filter((x: unknown) => typeof x === 'string' && /^[0-9a-f]{8}$/.test(x)).slice(0, 5),
    };
  } catch { return null; }
}
const planKey = (s: string) => { let h = 0; for (const ch of s) h = (h * 31 + ch.charCodeAt(0)) | 0; return (h >>> 0).toString(36); };

function today() {
  const d = new Date(); d.setDate(d.getDate() + (d.getHours() >= 20 ? 1 : 0));
  return d.toISOString().slice(0, 10);
}
const nextFriday = () => { const d = new Date(); d.setDate(d.getDate() + ((12 - d.getDay()) % 7 || 7)); return d.toISOString().slice(0, 10); };
/** The reader's own locale, or the browser default when a phone reports one Intl can't read. */
const loc = () => { const l = userLocale(); try { Intl.DateTimeFormat.supportedLocalesOf(l); return l; } catch { return undefined; } };
const longDate = (iso: string) => new Date(iso + 'T12:00:00').toLocaleDateString(loc(), { weekday: 'long', day: 'numeric', month: 'long' });
/** 19:30 in the reader's own clock: 19:30 in Cape Town and Berlin, 7:30 PM in New York. */
const clock = (t: string) => { const [h, m] = t.split(':').map(Number); try { return new Date(2020, 0, 1, h, m).toLocaleTimeString(loc(), { hour: 'numeric', minute: '2-digit' }); } catch { return t; } };
/** A style url() value that can't break out of its quotes. */
const bg = (u?: string) => 'background-image:url(\'' + esc((u || '').replace(/'/g, '%27')) + '\')';

const ROUTE = /^#(plan|vote|book|booked|restaurants)(\/|$)/;
let prevTable = ROUTE.test(location.hash);
/** The app's own popstate handler asks this first, so opening or closing the table never
 *  closes a place page underneath it. */
export function tableOwnsPop(): boolean {
  const now = ROUTE.test(location.hash);
  const was = prevTable;
  prevTable = now;
  return now || was;
}

let cityNow: () => string = () => 'Cape Town';
const root = () => document.getElementById('tbl') as HTMLDivElement;

/** Bumped on every route change, so a view that is still loading never draws over a newer one. */
let gen = 0;
/** How many history entries the table has added since it opened. Close steps back over them,
 *  so the phone's Back button never reopens a table that was just closed. 0 means the page
 *  was opened straight on a table link, and Close only clears the address. */
let depth = 0;
let opener: HTMLElement | null = null;
let titleBefore = '';

function mount() {
  if (root()) return;
  const el = document.createElement('div');
  el.id = 'tbl'; el.className = 'tbl'; el.hidden = true;
  el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true'); el.setAttribute('aria-labelledby', 'tblh');
  document.body.appendChild(el);
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !root()?.hidden) close(); });
}

function close() {
  if (!ROUTE.test(location.hash)) { hide(); return; }
  if (depth > 0) { history.go(-depth); return; }
  history.replaceState(history.state, '', location.pathname + location.search);
  hide();
}
function hide() {
  const el = root(); if (!el || el.hidden) return;
  el.hidden = true; el.innerHTML = '';
  document.documentElement.classList.remove('tbl-open');
  prevTable = false; depth = 0;
  if (titleBefore) document.title = titleBefore;
  if (opener && opener.isConnected) opener.focus({ preventScroll: true });
  opener = null; titleBefore = '';
}
function show(html: string, title: string) {
  const el = root();
  if (el.hidden) {
    titleBefore = document.title;
    const a = document.activeElement as HTMLElement | null;
    opener = a && a !== document.body ? a : null;
  }
  el.innerHTML = '<div class="tbl-bar"><div class="cx tbl-barin"><span class="tbl-brand">What’s <em>Good</em> · The table</span>'
    + '<button type="button" class="tbl-x" id="tblx" aria-label="Close the table">Close</button></div></div>'
    + '<div class="tbl-body cx">' + html + '</div>';
  el.hidden = false;
  document.documentElement.classList.add('tbl-open');
  el.scrollTop = 0;
  document.title = title + ' · What’s Good';
  (el.querySelector('#tblx') as HTMLButtonElement).onclick = close;
  (el.querySelector('#tblh') as HTMLElement | null)?.focus({ preventScroll: true });
}

/* ── Places to choose from ─────────────────────────────────────────────── */
const picks: Record<string, Promise<Venue[]>> = {};
function cityPicks(slug: string): Promise<Venue[]> {
  return (picks[slug] ??= fetch('/data/' + slug + '.json')
    .then((r) => (r.ok ? r.json() : { venues: [] }))
    .then(async (d: { venues?: { id: string; photo?: string; spend?: string; about?: string }[] }) => {
      const order = await tablePickIds(slug).catch(() => [] as string[]);
      const rank = new Map(order.map((id, i) => [id, i]));
      const rows = (d.venues || []).filter((v) => v.photo && (!order.length || rank.has(v.id)));
      rows.sort((a, b) => order.length ? (rank.get(a.id) ?? 0) - (rank.get(b.id) ?? 0)
        : Number(!!b.spend) + Number(!!b.about) - Number(!!a.spend) - Number(!!a.about));
      const seen = new Set<string>();
      const vs = (await venuesByRef(rows.slice(0, 80).map((v) => slug + ':' + v.id.slice(0, 8).toLowerCase())))
        .filter((v) => v.photoUrl && !seen.has(v.photoUrl) && seen.add(v.photoUrl));
      return vs.slice(0, 24);
    })
    .catch(() => []));
}
const id8 = (v: Venue) => (placeRef(v) || ':').split(':')[1];
const card = (v: Venue, on: boolean, extra = '') =>
  '<button type="button" class="tpick" data-id="' + id8(v) + '" aria-pressed="' + on + '">'
  + '<span class="tpick-ph" style="' + bg(v.photoUrl) + '"></span>'
  + '<span class="tpick-tx"><b>' + esc(v.name) + '</b><span>' + esc([v.cuisine, v.spend].filter(Boolean).join(' · ')) + '</span>' + extra + '</span>'
  + '<span class="tpick-on" aria-hidden="true">' + (on ? 'Added' : 'Add') + '</span></button>';

/* ── #plan ─────────────────────────────────────────────────────────────── */
async function planView(my: number, seed?: string) {
  const s0 = seed && seed.split(':')[0];
  const slug = (hasCity(s0) && s0) || fileFor(cityNow()) || 'cape-town';
  const draft: Plan = {
    c: slug, h: localStorage.getItem('wg-host') || '', d: nextFriday(), t: '19:30', n: 4,
    p: seed ? [seed.split(':')[1]] : [],
  };
  show('<p class="tbl-kick">Plan a table · ' + esc(CITY_NAMES[slug] || '') + '</p>'
    + '<h1 id="tblh" tabindex="-1">Get everyone round one table.</h1>'
    + '<p class="tbl-lede">Pick up to five places, send one link, and let the group vote. Then you book the winner.</p>'
    + '<div class="ticket"><div class="tk-row">'
      + '<label class="tk"><span>Your name</span><input id="th" autocomplete="given-name" maxlength="40" placeholder="So friends know who asked" value="' + esc(draft.h) + '"></label>'
      + '<label class="tk"><span>Day</span><input id="td" type="date" value="' + draft.d + '" min="' + today() + '"></label>'
      + '<label class="tk"><span>Time</span><input id="tt" type="time" value="' + draft.t + '" step="900"></label>'
      + '<label class="tk tk-n"><span>People</span><input id="tn" type="number" inputmode="numeric" min="2" max="20" value="' + draft.n + '"></label>'
    + '</div></div>'
    + '<div class="tbl-h2"><h2>The shortlist</h2><span id="tcount" aria-live="polite">0 of 5</span></div>'
    + '<div class="tshort" id="tshort"></div>'
    + '<label class="tfind"><span class="visually-hidden">Add a place by name</span><input id="tq" placeholder="Add a place by name" autocomplete="off"></label>'
    + '<div class="tgrid" id="tfound"></div>'
    + '<h2 class="tbl-h2 solo">Places with photos in ' + esc(CITY_NAMES[slug] || '') + '</h2>'
    + '<div class="tgrid" id="tgrid"><p class="tbl-wait">Loading places…</p></div>'
    + '<div class="tbl-dock"><div class="cx tbl-dockin"><p id="tdockt">Add at least two places to start a vote.</p>'
    + '<button type="button" class="tbl-go" id="tsend" disabled>Send the vote</button></div></div>',
    'Plan a table');

  const pool = new Map<string, Venue>();
  const all = await cityPicks(slug);
  all.forEach((v) => pool.set(id8(v), v));
  if (seed) (await venuesByRef([seed])).forEach((v) => pool.set(id8(v), v));
  if (my !== gen) return;

  document.getElementById('tgrid')!.innerHTML = all.length ? all.map((v) => card(v, draft.p.includes(id8(v)))).join('')
    : '<p class="tbl-wait">No photographed places in this city file yet. Add places by name above.</p>';
  const redraw = () => {
    root().querySelectorAll<HTMLButtonElement>('.tpick').forEach((b) => {
      const on = draft.p.includes(b.dataset.id || '');
      b.setAttribute('aria-pressed', String(on));
      const tag = b.querySelector('.tpick-on'); if (tag) tag.textContent = on ? 'Added' : 'Add';
    });
    const short = document.getElementById('tshort')!;
    short.innerHTML = draft.p.length
      ? draft.p.map((id, i) => { const v = pool.get(id); return v ? '<div class="tchip"><span>' + (i + 1) + '</span><b>' + esc(v.name) + '</b><button type="button" data-rm="' + id + '" aria-label="Remove ' + esc(v.name) + '">Remove</button></div>' : ''; }).join('')
      : '<p class="tbl-empty">Nothing yet. Tap Add on any place below.</p>';
    document.getElementById('tcount')!.textContent = draft.p.length + ' of 5';
    const ok = draft.p.length >= 2;
    (document.getElementById('tsend') as HTMLButtonElement).disabled = !ok;
    document.getElementById('tdockt')!.textContent = ok
      ? draft.p.length + ' places · ' + longDate(draft.d) + ' at ' + clock(draft.t) + ' · ' + draft.n + ' people'
      : draft.p.length === 1 ? 'Add one more place to start a vote.' : 'Add at least two places to start a vote.';
  };
  const toggle = (id: string) => {
    const at = draft.p.indexOf(id);
    if (at >= 0) draft.p.splice(at, 1); else if (draft.p.length < 5) draft.p.push(id);
    redraw();
  };
  root().querySelector('.tbl-body')!.addEventListener('click', (e) => {
    const t = e.target as HTMLElement;
    const pick = t.closest('.tpick') as HTMLElement | null;
    if (pick && pick.dataset.id) { toggle(pick.dataset.id); return; }
    const rm = t.closest('[data-rm]') as HTMLElement | null;
    if (rm) toggle(rm.dataset.rm!);
  });
  const read = () => {
    draft.h = (document.getElementById('th') as HTMLInputElement).value.trim();
    draft.d = (document.getElementById('td') as HTMLInputElement).value || draft.d;
    draft.t = (document.getElementById('tt') as HTMLInputElement).value || draft.t;
    draft.n = Math.min(20, Math.max(2, Number((document.getElementById('tn') as HTMLInputElement).value) || 2));
    redraw();
  };
  ['th', 'td', 'tt', 'tn'].forEach((id) => document.getElementById(id)!.addEventListener('change', read));
  let timer = 0;
  (document.getElementById('tq') as HTMLInputElement).addEventListener('input', (e) => {
    clearTimeout(timer);
    const q = (e.target as HTMLInputElement).value.trim();
    timer = window.setTimeout(async () => {
      const box = document.getElementById('tfound');
      if (!box) return;
      if (q.length < 2) { box.innerHTML = ''; return; }
      const found = (await searchPlaceNames(slug, q, 4)).filter((v) => placeRef(v));
      if (my !== gen || !box.isConnected) return;
      found.forEach((v) => pool.set(id8(v), v));
      box.innerHTML = found.length ? found.map((v) => card(v, draft.p.includes(id8(v)))).join('')
        : '<p class="tbl-empty">No place called that in ' + esc(CITY_NAMES[slug] || 'this city') + ' yet.</p>';
    }, 220);
  });
  document.getElementById('tsend')!.onclick = () => {
    read();
    if (draft.h) localStorage.setItem('wg-host', draft.h);
    location.hash = '#vote/' + enc(draft) + '?host=1';
  };
  redraw();
}

/* ── #vote ─────────────────────────────────────────────────────────────── */
type Votes = Record<string, string>; // voter name → place id8
const readVotes = (k: string): Votes => { try { return JSON.parse(localStorage.getItem('wg-votes:' + k) || '{}'); } catch { return {}; } };
const saveVotes = (k: string, v: Votes) => localStorage.setItem('wg-votes:' + k, JSON.stringify(v));

async function voteView(my: number, raw: string, host: boolean) {
  const plan = dec(raw);
  if (!plan || plan.p.length < 2) return broken();
  const key = planKey(raw);
  const vs = await venuesByRef(plan.p.map((id) => plan.c + ':' + id));
  if (my !== gen) return;
  if (vs.length < 2) return broken();
  const link = location.origin + '/#vote/' + raw;
  const who = plan.h || 'A friend';
  const me0 = localStorage.getItem('wg-voter') || '';
  show('<p class="tbl-kick">' + esc(who) + ' is planning · ' + esc(CITY_NAMES[plan.c] || '') + '</p>'
    + '<h1 id="tblh" tabindex="-1">' + esc(longDate(plan.d)) + ', ' + esc(clock(plan.t)) + '.<br><em>Where are we going?</em></h1>'
    + '<p class="tbl-lede">' + plan.n + ' people · ' + vs.length + ' places on the shortlist. Pick one. You can change your vote until the host books.</p>'
    + (host ? '<div class="tshare"><p><b>Send this link to the group.</b> Anyone can open it on any phone. No app or account.</p>'
      + '<div class="tshare-row"><input id="tlink" readonly value="' + esc(link) + '" aria-label="Vote link">'
      + '<button type="button" class="tbl-go" id="tcopy">' + ('share' in navigator ? 'Share' : 'Copy link') + '</button></div></div>' : '')
    + '<label class="tk tk-me"><span>Your name</span><input id="tme" maxlength="30" autocomplete="given-name" placeholder="So the host knows who voted" value="' + esc(me0) + '"></label>'
    + '<div class="tvote">' + vs.map((v) =>
        '<button type="button" class="tvc" data-vote="' + id8(v) + '" aria-pressed="false">'
        + '<span class="tvc-ph" style="' + bg(v.photoUrl) + '">' + (v.photoUrl ? '' : '<i>' + esc(v.name.slice(0, 1)) + '</i>') + '</span>'
        + '<span class="tvc-tx"><b>' + esc(v.name) + '</b><span>' + esc([v.cuisine, v.spend].filter(Boolean).join(' · ')) + '</span></span>'
        + '<span class="tvc-n"><b>0</b><span>votes</span></span>'
        + '<span class="tvc-bar" style="--w:0%"></span></button>').join('') + '</div>'
    + '<p class="tbl-note">In this preview, votes are counted on this phone only. Group-wide counts switch on when bookings go live.</p>'
    + (host ? '<div class="tbl-dock"><div class="cx tbl-dockin"><p class="tdock-lead" id="tlead" aria-live="polite"></p>'
      + '<button type="button" class="tbl-go" id="tbook" disabled>Book the winner</button></div></div>' : ''),
    'Vote: where are we going?');

  let lead: Venue | undefined;
  const update = () => {
    const votes = readVotes(key);
    const me = localStorage.getItem('wg-voter') || '';
    const tally = (id: string) => Object.values(votes).filter((x) => x === id).length;
    const total = Object.keys(votes).length;
    lead = total ? vs.slice().sort((a, b) => tally(id8(b)) - tally(id8(a)))[0] : undefined;
    root().querySelectorAll<HTMLButtonElement>('[data-vote]').forEach((b) => {
      const n = tally(b.dataset.vote!);
      b.setAttribute('aria-pressed', String(!!me && votes[me] === b.dataset.vote));
      b.querySelector('.tvc-n b')!.textContent = String(n);
      b.querySelector('.tvc-n span')!.textContent = n === 1 ? 'vote' : 'votes';
      (b.querySelector('.tvc-bar') as HTMLElement).style.setProperty('--w', (total ? Math.round((n / total) * 100) : 0) + '%');
    });
    const ld = document.getElementById('tlead');
    if (ld) ld.textContent = lead ? lead.name + ' leads with ' + tally(id8(lead)) + ' of ' + total + ' on this phone' : 'No votes yet';
    const bk = document.getElementById('tbook') as HTMLButtonElement | null;
    if (bk) { bk.disabled = !lead; bk.textContent = 'Book ' + (lead ? lead.name : 'the winner'); }
  };
  root().querySelectorAll<HTMLButtonElement>('[data-vote]').forEach((b) => b.onclick = () => {
    const f = document.getElementById('tme') as HTMLInputElement;
    const name = f.value.trim();
    if (!name) { f.setAttribute('aria-invalid', 'true'); f.placeholder = 'Add your name first'; f.focus(); return; }
    f.removeAttribute('aria-invalid');
    localStorage.setItem('wg-voter', name);
    const v = readVotes(key); v[name] = b.dataset.vote!; saveVotes(key, v); update();
  });
  document.getElementById('tme')!.addEventListener('change', update);
  const copy = document.getElementById('tcopy');
  if (copy) copy.onclick = async () => {
    if ('share' in navigator) { try { await navigator.share({ title: 'Where are we eating?', text: who + ' wants a vote for ' + longDate(plan.d) + '.', url: link }); return; } catch { /* closed */ } }
    try { await navigator.clipboard.writeText(link); copy.textContent = 'Copied'; } catch { (document.getElementById('tlink') as HTMLInputElement).select(); }
  };
  const bk = document.getElementById('tbook');
  if (bk) bk.onclick = () => { if (lead) location.hash = '#book/' + raw + '/' + id8(lead); };
  update();
}

/* ── #book ─────────────────────────────────────────────────────────────── */
async function bookView(my: number, raw: string, id: string) {
  const plan = dec(raw);
  if (!plan) return broken();
  const [v] = await venuesByRef([plan.c + ':' + id]);
  if (my !== gen) return;
  if (!v) return broken();
  show('<p class="tbl-kick">Book the table</p>'
    + '<div class="tbk"><div class="tbk-ph" style="' + bg(v.photoUrl) + '"></div>'
    + '<div><h1 id="tblh" tabindex="-1">' + esc(v.name) + '</h1>'
    + '<p class="tbl-lede">' + esc([v.cuisine, v.address].filter(Boolean).join(' · ')) + '</p>'
    + '<dl class="tfacts"><div><dt>Day</dt><dd>' + esc(longDate(plan.d)) + '</dd></div><div><dt>Time</dt><dd>' + esc(clock(plan.t)) + '</dd></div>'
    + '<div><dt>Table for</dt><dd>' + plan.n + '</dd></div>' + (v.spend ? '<div><dt>Usual spend</dt><dd>' + esc(v.spend) + ' a head</dd></div>' : '') + '</dl></div></div>'
    + '<form class="tform" id="tform" novalidate>'
      + '<label class="tk"><span>Name for the booking</span><input id="bn" autocomplete="name" required maxlength="60" value="' + esc(plan.h) + '"><em class="terr" id="bne"></em></label>'
      + '<label class="tk"><span>Mobile number</span><input id="bp" type="tel" autocomplete="tel" inputmode="tel" required placeholder="082 123 4567"><em class="terr" id="bpe"></em></label>'
      + '<label class="tk"><span>Anything the kitchen should know (optional)</span><input id="bx" maxlength="140" placeholder="A birthday, a high chair, an allergy"></label>'
      + '<div class="treceipt"><div><span>Table for ' + plan.n + '</span><span>Pay at the restaurant</span></div>'
      + '<div class="tot"><span>Booking fee when bookings go live (example)</span><span>' + rand(FEE) + '</span></div>'
      + '<p>In this preview nothing is charged and no request reaches ' + esc(v.name) + '. Call them to hold the table' + (v.phone ? ' on ' + esc(v.phone) : '') + '.</p></div>'
      + '<button class="tbl-go wide" type="submit">Get my request ready</button>'
    + '</form>', 'Book ' + v.name);
  (document.getElementById('tform') as HTMLFormElement).onsubmit = (e) => {
    e.preventDefault();
    const n = (document.getElementById('bn') as HTMLInputElement);
    const p = (document.getElementById('bp') as HTMLInputElement);
    const digits = p.value.replace(/[^\d+]/g, '');
    const nOk = n.value.trim().length >= 2;
    const pOk = /^\+?\d{9,15}$/.test(digits);
    n.setAttribute('aria-invalid', String(!nOk)); p.setAttribute('aria-invalid', String(!pOk));
    document.getElementById('bne')!.textContent = nOk ? '' : 'Add the name the restaurant should ask for.';
    document.getElementById('bpe')!.textContent = pOk ? '' : 'Add a mobile number with 10 digits, like 082 123 4567.';
    if (!nOk) { n.focus(); return; }
    if (!pOk) { p.focus(); return; }
    const code = 'WG-' + planKey(raw + id + Date.now()).slice(0, 5).toUpperCase();
    sessionStorage.setItem('wg-book:' + code, JSON.stringify({ n: n.value.trim(), x: (document.getElementById('bx') as HTMLInputElement).value.trim() }));
    location.hash = '#booked/' + raw + '/' + id + '/' + code;
  };
}

function ics(plan: Plan, v: Venue, code: string) {
  const start = plan.d.replace(/-/g, '') + 'T' + plan.t.replace(':', '') + '00';
  const [hh, mm] = plan.t.split(':').map(Number);
  const endH = String(Math.min(23, hh + 2)).padStart(2, '0');
  const end = plan.d.replace(/-/g, '') + 'T' + endH + String(mm).padStart(2, '0') + '00';
  const clean = (s: string) => s.replace(/[\\;,]/g, (ch) => '\\' + ch).replace(/\n/g, ' ');
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Whats Good//The table//EN', 'BEGIN:VEVENT',
    'UID:' + code + '@whats-good', 'DTSTAMP:' + new Date().toISOString().replace(/[-:]/g, '').slice(0, 15) + 'Z',
    'DTSTART:' + start, 'DTEND:' + end, 'SUMMARY:' + clean('Table for ' + plan.n + ' at ' + v.name),
    'LOCATION:' + clean(v.address || v.name), 'DESCRIPTION:' + clean('Planned on What\'s Good. Reference ' + code + '.'),
    'END:VEVENT', 'END:VCALENDAR'].join('\r\n');
}

async function bookedView(my: number, raw: string, id: string, code: string) {
  const plan = dec(raw);
  if (!plan || !/^WG-[0-9A-Z]{1,5}$/.test(code)) return broken();
  const [v] = await venuesByRef([plan.c + ':' + id]);
  if (my !== gen) return;
  if (!v) return broken();
  let who = plan.h;
  try { who = JSON.parse(sessionStorage.getItem('wg-book:' + code) || '{}').n || who; } catch { /* keep host */ }
  show('<p class="tbl-kick">Preview · ' + esc(code) + '</p>'
    + '<h1 id="tblh" tabindex="-1">Your request for <em>' + esc(v.name) + '</em> is ready.</h1>'
    + '<p class="tbl-lede">Table for ' + plan.n + ', ' + esc(longDate(plan.d)) + ' at ' + esc(clock(plan.t)) + (who ? ', under ' + esc(who) : '') + '. Not booked yet: call ' + esc(v.name) + ' to hold it.</p>'
    + '<div class="tbk-ph wide" style="' + bg(v.photoUrl) + '"></div>'
    + '<div class="tnext">'
      + '<a class="tbl-go" id="tics" download="whats-good-' + esc(code) + '.ics" href="#">Add to calendar</a>'
      + (v.phone ? '<a class="tbl-alt" href="tel:' + esc(v.phone) + '">Call ' + esc(v.name) + '</a>' : '')
      + '<a class="tbl-alt" href="#vote/' + raw + '">Back to the vote</a>'
    + '</div>'
    + '<p class="tbl-note">Preview: this request is not sent to the restaurant yet, and nothing was charged. When bookings go live, ' + esc(v.name)
      + ' confirms by SMS and pays What’s Good ' + rand(REFERRAL) + ' for each diner seated (example).</p>', 'Booking request (preview)');
  const blob = new Blob([ics(plan, v, code)], { type: 'text/calendar' });
  (document.getElementById('tics') as HTMLAnchorElement).href = URL.createObjectURL(blob);
}

/* ── #restaurants ──────────────────────────────────────────────────────── */
function restaurantsView() {
  show('<p class="tbl-kick">For restaurants</p>'
    + '<h1 id="tblh" tabindex="-1">Full tables, <em>paid on results.</em></h1>'
    + '<p class="tbl-lede">Groups plan on What’s Good, vote, and book the winner. You pay only when they sit down.</p>'
    + '<div class="tprice">'
      + '<div><b>' + rand(REFERRAL) + '</b><span>per diner seated from a What’s Good booking. No monthly fee, no contract.</span></div>'
      + '<div><b>' + rand(FEATURED) + '</b><span>a week to lead an occasion, like Date night or Sundowners, in your city. Labelled as featured.</span></div>'
      + '<div><b>' + rand(0) + '</b><span>to be listed. Every place in the city file is already on What’s Good with its own page.</span></div>'
    + '</div>'
    + '<h2 class="tbl-h2 solo">What a month could look like</h2>'
    + '<div class="tcalc"><label class="tk"><span>Group bookings a week</span><input id="tgrp" type="range" min="1" max="40" value="8"></label>'
    + '<label class="tk"><span>Average group size</span><input id="tsz" type="range" min="2" max="10" value="4"></label>'
    + '<div class="tcalc-out" aria-live="polite" id="rout"></div></div>'
    + '<p class="tbl-note">All prices are examples while bookings are in preview. Sign-ups open when bookings go live.</p>', 'For restaurants');
  const out = () => {
    const c = Number((document.getElementById('tgrp') as HTMLInputElement).value);
    const s = Number((document.getElementById('tsz') as HTMLInputElement).value);
    const diners = Math.round(c * s * 4.33);
    document.getElementById('rout')!.innerHTML = '<div><span>Diners a month</span><b>' + formatQuantity(diners, 0) + '</b></div>'
      + '<div><span>You pay What’s Good</span><b>' + rand(diners * REFERRAL) + '</b></div>'
      + '<p>' + c + ' groups of ' + s + ' a week. Your takings from those tables stay yours.</p>';
  };
  ['tgrp', 'tsz'].forEach((id) => document.getElementById(id)!.addEventListener('input', out));
  out();
}

function broken() {
  show('<h1 id="tblh" tabindex="-1">This plan link is incomplete.</h1>'
    + '<p class="tbl-lede">Ask whoever sent it to share it again, or start your own.</p>'
    + '<a class="tbl-go" href="#plan">Plan a table</a>', 'Plan link incomplete');
}

/* ── Router ────────────────────────────────────────────────────────────── */
function route(first = false) {
  const my = ++gen;
  const h = location.hash;
  if (!ROUTE.test(h)) { hide(); return; }
  mount();
  // Tag each table entry in history with how deep into the table it is, so Close can step
  // back over exactly those entries and Back after Close lands where the person started.
  const raw = history.state as unknown;
  const st = raw && typeof raw === 'object' ? raw as { tbl?: number } : null;
  if (st && typeof st.tbl === 'number') depth = st.tbl;
  else if (raw == null || st) {
    depth = first ? 0 : (root()!.hidden ? 1 : depth + 1);
    history.replaceState({ ...(st || {}), tbl: depth }, '');
  } else depth = 0;
  const [path, q] = h.slice(1).split('?');
  const parts = path.split('/');
  if (parts[0] === 'plan') planView(my, parts[1] && /^[a-z-]+:[0-9a-f]{8}$/.test(parts[1]) ? parts[1] : undefined);
  else if (parts[0] === 'vote') voteView(my, parts[1] || '', /(^|&)host=1/.test(q || ''));
  else if (parts[0] === 'book') bookView(my, parts[1] || '', parts[2] || '');
  else if (parts[0] === 'booked') bookedView(my, parts[1] || '', parts[2] || '', parts[3] || '');
  else restaurantsView();
}

export function initTable(getCity: () => string) {
  cityNow = getCity;
  addEventListener('hashchange', () => route());
  if (ROUTE.test(location.hash)) route(true);
}
