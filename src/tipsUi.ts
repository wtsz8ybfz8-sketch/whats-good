/*
 * The tip sheet and the guide.
 *
 * Paste a tip → see the place it is about → say who told you and what it suits → keep it.
 * The guide is the same saved places, sorted three ways: near you now, by occasion, and by
 * who told you. Each group can go out as a shared list.
 *
 * Everything here runs on the device. Words are read by tips.ts, places are matched in the
 * city's own file, and a screenshot is read by Tesseract in the browser. The only network
 * fetches are the city file (already used by the app) and, for a screenshot, Tesseract's
 * engine and English model, loaded once on first use.
 */
import { count } from './loop';
import type { Venue } from './venue';
import {
  readTip, readTips, dishesByPlace, keepTip, dropTip, OCCASIONS, occasionName, SOURCE_NAME,
  type ReadTip, type Tip,
} from './tips';
import {
  fileFor, fileAt, foldText, findPlacesInText, searchPlaceNames, placeAt, placeRef, CITY_NAMES, venuesByRef,
} from './cityData';
import { formatDistance } from './locale';

export interface TipDeps {
  city: () => string;
  here: () => [number, number] | null;
  esc: (s: string) => string;
  phAttrs: (url?: string, name?: string, extra?: string, kind?: string) => string;
  /** Saves a place (if it is not already saved) with its picture and short key. */
  save: (name: string, detail: { subtitle?: string; image?: string; ref?: string }) => void;
  isSaved: (name: string) => boolean;
  unsave: (name: string) => void;
  open: (v: Venue) => void;
  /** Starts a named list from these places and shows it. */
  makeList: (title: string, items: { name: string; ref?: string; image?: string; sub?: string }[]) => void;
  /** Opens the add-to-list picker for one place. */
  addToList: (item: { name: string; ref?: string; image?: string; sub?: string }) => void;
  /** How many lists a place is in. */
  listCount: (name: string) => number;
  locate: () => Promise<void>;
  /** Redraw whatever shows saved places. */
  changed: () => void;
  showGuide: () => void;
}

let D: TipDeps;
let sheet: HTMLElement | null = null;
let lastFocus: HTMLElement | null = null;
let readId = 0;

/* What the sheet holds between keystrokes. */
let read: ReadTip | null = null;
let candidates: Venue[] = [];
/* More than one different place named in one tip: every one is kept, each with its own dish. */
let picks: { v: Venue; dish?: string; on: boolean }[] = [];
let chosen: Venue | null = null;
let typedName = '';
let occasion: string | undefined;
let slug: string | undefined;
let mode: 'near' | 'occasion' | 'who' = 'occasion';


export function initTips(deps: TipDeps): void {
  D = deps;
  /* The phone's button sits in the bottom bar; the desktop button sits in the header.
     Neither is inside a transformed parent (§12). */
  const fab = document.createElement('button');
  fab.type = 'button';
  fab.className = 'tipfab';
  fab.id = 'tipfab';
  fab.setAttribute('aria-label', 'Paste a tip');
  fab.innerHTML = '<span aria-hidden="true">+</span>Tip';
  fab.onclick = () => openTipSheet();
  /* It sits in the middle of the phone's bottom bar, between the sections. */
  const bar = document.getElementById('tabs');
  if (bar) bar.insertBefore(fab, bar.children[2] || null); else document.body.appendChild(fab);
  const hb = document.createElement('button');
  hb.type = 'button';
  hb.className = 'tipbtn';
  hb.textContent = 'Paste a tip';
  hb.onclick = () => openTipSheet();
  document.querySelector('.hctrl')?.prepend(hb);

  /* Pasting anywhere outside a field opens the sheet with what was pasted. */
  document.addEventListener('paste', (e) => {
    const t = e.target as HTMLElement | null;
    if (sheet?.classList.contains('on')) return;
    if (t && (t.closest('input,textarea,select,[contenteditable="true"]'))) return;
    const img = [...(e.clipboardData?.items || [])].find((i) => i.type.startsWith('image/'))?.getAsFile();
    const text = e.clipboardData?.getData('text') || '';
    if (!img && text.trim().length < 3) return;
    e.preventDefault();
    openTipSheet(text);
    if (img) void readImage(img);
  });

  /* Android's share sheet sends text here (manifest share_target). iPhone has no share
     target for web apps, so there it is copy and paste. */
  const q = new URLSearchParams(location.search);
  const shared = [q.get('title'), q.get('text'), q.get('url')].filter(Boolean).join('\n');
  if (q.has('tip') || shared) {
    history.replaceState(null, '', location.pathname === '/' ? '/' : location.pathname);
    setTimeout(() => openTipSheet(shared), 400);
  }
}

/* ── the sheet ─────────────────────────────────────────────────────────────── */
function ensureSheet(): HTMLElement {
  if (sheet) return sheet;
  sheet = document.createElement('div');
  sheet.className = 'tsheet';
  sheet.id = 'tipsheet';
  sheet.innerHTML = '<div class="tscrim" data-x></div>'
    + '<div class="tspanel" role="dialog" aria-modal="true" aria-labelledby="tsh">'
    + '<div class="tshead"><h2 id="tsh">Paste a <em>tip</em>.</h2>'
    + '<button type="button" class="tsx" data-x aria-label="Close">Close</button></div>'
    + '<p class="tssub">The message a friend sent, a Google Maps link, a reel, or a screenshot of any of them. '
    + 'It’s read on this device. Nothing is uploaded.</p>'
    + '<label class="visually-hidden" for="tipin">What they sent you</label>'
    + '<textarea id="tipin" rows="4" placeholder="Paste what they sent you" autocomplete="off" spellcheck="false"></textarea>'
    + '<div class="tsrow">'
    + '<label class="tsfile"><input type="file" id="tipimg" accept="image/*">Add a screenshot</label>'
    + '<button type="button" class="tslink" id="tipex">Try an example</button></div>'
    + '<div id="tipread" class="tsread" aria-live="polite"></div>'
    + '</div>';
  document.body.appendChild(sheet);
  sheet.querySelectorAll('[data-x]').forEach((b) => ((b as HTMLElement).onclick = closeTipSheet));
  sheet.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { e.preventDefault(); closeTipSheet(); }
    if (e.key === 'Tab') trapFocus(e);
  });
  const ta = sheet.querySelector('#tipin') as HTMLTextAreaElement;
  let t: number | undefined;
  ta.addEventListener('input', () => { clearTimeout(t); t = window.setTimeout(() => void readText(ta.value), 220); });
  ta.addEventListener('paste', (e) => {
    const img = [...(e.clipboardData?.items || [])].find((i) => i.type.startsWith('image/'))?.getAsFile();
    if (img) { e.preventDefault(); void readImage(img); }
  });
  const panel = sheet.querySelector('.tspanel') as HTMLElement;
  panel.addEventListener('dragover', (e) => { e.preventDefault(); panel.classList.add('drop'); });
  panel.addEventListener('dragleave', () => panel.classList.remove('drop'));
  panel.addEventListener('drop', (e) => {
    e.preventDefault(); panel.classList.remove('drop');
    const f = [...(e.dataTransfer?.files || [])].find((x) => x.type.startsWith('image/'));
    if (f) void readImage(f);
    else { const s = e.dataTransfer?.getData('text'); if (s) { ta.value = s; void readText(s); } }
  });
  (sheet.querySelector('#tipimg') as HTMLInputElement).onchange = (e) => {
    const f = (e.target as HTMLInputElement).files?.[0];
    if (f) void readImage(f);
    (e.target as HTMLInputElement).value = '';
  };
  (sheet.querySelector('#tipex') as HTMLButtonElement).onclick = () => void example();
  return sheet;
}

function trapFocus(e: KeyboardEvent) {
  const f = [...sheet!.querySelectorAll<HTMLElement>('button,input,textarea,[tabindex]:not([tabindex="-1"])')]
    .filter((x) => !x.hasAttribute('disabled') && x.offsetParent !== null);
  if (!f.length) return;
  const first = f[0], last = f[f.length - 1];
  if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
  else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
}

export function openTipSheet(prefill = ''): void {
  const s = ensureSheet();
  lastFocus = document.activeElement as HTMLElement | null;
  reset();
  const ta = s.querySelector('#tipin') as HTMLTextAreaElement;
  ta.value = prefill;
  s.classList.add('on');
  document.body.dataset.sheet = 'on';
  requestAnimationFrame(() => ta.focus({ preventScroll: true }));
  if (prefill.trim()) void readText(prefill);
}

export function closeTipSheet(): void {
  if (!sheet) return;
  sheet.classList.remove('on');
  delete document.body.dataset.sheet;
  readId++;
  lastFocus?.focus?.({ preventScroll: true });
}

function reset() {
  read = null; candidates = []; picks = []; chosen = null; typedName = ''; occasion = undefined; slug = undefined;
  const out = sheet?.querySelector('#tipread');
  if (out) out.innerHTML = '';
}

async function example() {
  const s = fileFor(D.city());
  const ta = sheet!.querySelector('#tipin') as HTMLTextAreaElement;
  if (!s) {
    ta.value = '';
    out().innerHTML = '<p class="tsnote">Examples use the places we hold for 15 cities. Pick one of those cities at the top, or paste a real tip.</p>';
    return;
  }
  /* A real place from this city's own file, so the example shows a real match. The
     message around it is a sample, and is labelled as one. */
  /* The name search needs two letters at least, so a one-letter query found nothing and
     the button did nothing at all. Try a few common openings until a photographed place
     turns up. */
  let v: Awaited<ReturnType<typeof searchPlaceNames>>[number] | undefined;
  for (const q of ['the', 'ca', 'la', 'ma', 'sa', 'ba', 'le', 'bo']) {
    const pool = await searchPlaceNames(s, q, 60);
    v = pool.find((x) => x.photoUrl && x.name.length > 6) || v || pool[0];
    if (v?.photoUrl) break;
  }
  if (!v) {
    out().innerHTML = '<p class="tsnote">The example couldn’t load just now. Paste a real tip instead.</p>';
    return;
  }
  const d = new Date();
  const stamp = String(d.getDate()).padStart(2, '0') + '/' + String(d.getMonth() + 1).padStart(2, '0') + '/' + d.getFullYear();
  ta.value = '[' + stamp + ', 18:02] Thandi: ok you HAVE to go to ' + v.name + ', perfect for a date night. Go early, it fills up';
  await readText(ta.value, true);
}

const out = () => sheet!.querySelector('#tipread') as HTMLElement;

/* ── reading ───────────────────────────────────────────────────────────────── */
async function readText(text: string, isExample = false, fromImage = false) {
  const id = ++readId;
  if (text.trim().length < 3) { if (!fromImage) out().innerHTML = ''; return; }
  read = readTip(text, fromImage);
  occasion = read.occasion;
  slug = (read.at && fileAt(read.at)) || (read.cityName && fileFor(read.cityName)) || fileFor(D.city());
  chosen = null; candidates = []; picks = [];
  if (slug) {
    let found: Venue[] = [];
    if (read.mapsName) found = await searchPlaceNames(slug, read.mapsName, 3);
    if (!found.length) found = await findPlacesInText(slug, (read.mapsName ? read.mapsName + ' ' : '') + text, read.at);
    if (!found.length && read.at) { const v = await placeAt(slug, read.at); if (v) found = [v]; }
    if (id !== readId) return;
    candidates = found;
    chosen = found[0] || null;
    /* Branches of one name are a question (which one?); different names are different tips. */
    const byName = new Map<string, Venue>();
    for (const v of found) if (!byName.has(foldText(v.name))) byName.set(foldText(v.name), v);
    if (byName.size > 1) {
      const dishes = dishesByPlace(text, [...byName.values()].map((v) => v.name));
      picks = [...byName.values()].map((v) => ({ v, dish: dishes[v.name], on: true }));
    }
  }
  typedName = chosen ? '' : read.mapsName || '';
  draw(isExample);
}

/* Tesseract is ~3 MB of engine and model, so it loads only when a screenshot arrives. */
async function readImage(file: File) {
  const id = ++readId;
  const url = URL.createObjectURL(file);
  out().innerHTML = '<div class="tsimg"><img src="' + url + '" alt="Your screenshot"><div><b>Reading your screenshot</b>'
    + '<span id="tsprog">Getting the reader ready…</span><div class="tsbar"><i id="tsbar"></i></div></div></div>';
  try {
    const { createWorker } = await import('tesseract.js');
    const worker = await createWorker('eng', 1, {
      logger: (m: { status: string; progress: number }) => {
        if (id !== readId) return;
        const p = document.getElementById('tsprog'), b = document.getElementById('tsbar');
        if (p) p.textContent = m.status === 'recognizing text' ? 'Reading the words' : 'Getting the reader ready';
        if (b) b.style.width = Math.round((m.progress || 0) * 100) + '%';
      },
    });
    const { data } = await worker.recognize(file);
    await worker.terminate();
    if (id !== readId) return;
    const text = (data.text || '').replace(/\n{2,}/g, '\n').trim();
    const ta = sheet!.querySelector('#tipin') as HTMLTextAreaElement;
    if (!text) {
      out().innerHTML = '<p class="tsnote">No words came off that picture. Paste the message text instead, or type the place below.</p>';
      read = { source: 'screenshot' }; drawManualOnly();
      return;
    }
    ta.value = text;
    await readText(text, false, true);
    out().insertAdjacentHTML('afterbegin', '<div class="tsthumb"><img src="' + url + '" alt="Your screenshot"><span>Read from your screenshot on this device</span></div>');
  } catch {
    if (id !== readId) return;
    out().innerHTML = '<p class="tsnote">The screenshot reader couldn’t load just now. Paste the text, or type the place below.</p>';
    read = { source: 'screenshot' }; drawManualOnly();
  }
}

function drawManualOnly() {
  slug = fileFor(D.city()); candidates = []; chosen = null;
  out().insertAdjacentHTML('beforeend', '<div id="tsrest"></div>');
  draw(false, true);
}

/* ── drawing the result ────────────────────────────────────────────────────── */
function draw(isExample: boolean, append = false) {
  const e = D.esc;
  const r = read!;
  const chips: string[] = ['<span class="tschip src">' + SOURCE_NAME[r.source] + '</span>'];
  if (r.dish && picks.length < 2) chips.push('<span class="tschip">Try the ' + e(r.dish) + '</span>');
  if (r.cityName && slug) chips.push('<span class="tschip">' + e(CITY_NAMES[slug] || r.cityName) + '</span>');
  const reelNote = r.source === 'reel'
    ? '<p class="tsnote">Instagram and TikTok don’t share a reel’s caption with other apps, so name the place once below. The link stays with it, so you can watch it again.</p>'
    : r.source === 'maps' && !chosen && /goo\.gl/.test(r.url || '')
      ? '<p class="tsnote">Short Maps links hide the place’s name. Open it once and paste the full link, or type the name below.</p>'
      : '';
  const noCity = !slug
    ? '<p class="tsnote">We don’t hold places for ' + e(D.city() || 'this city') + ' yet. Type the name and it’s kept as you wrote it.</p>'
    : '';
  const multi = picks.length > 1
    ? '<p class="tslbl">' + picks.length + ' places in this tip</p><div class="tscands" role="group" aria-label="Places in this tip">'
      + picks.map((p, i) => '<button type="button" class="tscand" role="checkbox" data-m="' + i + '" aria-checked="' + p.on + '">'
        + '<span ' + D.phAttrs(p.v.photoUrl, p.v.name, 'tsph', p.v.cuisine || '') + '></span>'
        + '<span class="tsct"><b>' + e(p.v.name) + '</b><span>' + e([p.dish ? 'Try the ' + p.dish : '', p.v.cuisine, shortArea(p.v.address)].filter(Boolean).join(' · ')) + '</span></span>'
        + '</button>').join('') + '</div>'
    : '';
  const cands = multi ? multi : candidates.length
    ? '<p class="tslbl">' + (candidates.length > 1 ? 'Which place is it?' : 'The place') + '</p><div class="tscands" role="radiogroup" aria-label="The place">'
      + candidates.map((v, i) => '<button type="button" class="tscand" role="radio" data-c="' + i + '" aria-checked="' + (v === chosen) + '">'
        + '<span ' + D.phAttrs(v.photoUrl, v.name, 'tsph', v.cuisine || '') + '></span>'
        + '<span class="tsct"><b>' + e(v.name) + '</b><span>' + e([v.cuisine, shortArea(v.address)].filter(Boolean).join(' · ')) + '</span></span>'
        + '</button>').join('') + '</div>'
    : '';
  const typed = '<div class="tstype"><label class="tslbl" for="tipname">' + (picks.length > 1 ? 'Missing one? Type the place' : candidates.length ? 'Not one of these? Type the place' : 'Which place is it?') + '</label>'
    + '<input id="tipname" autocomplete="off" spellcheck="false" placeholder="The place’s name" value="' + e(typedName) + '">'
    + '<div class="tssug" id="tipsug"></div></div>';
  const occ = '<p class="tslbl">What’s it good for?</p><div class="tsocc">'
    + OCCASIONS.map((o) => '<button type="button" class="tsoc" data-o="' + o.k + '" aria-pressed="' + (o.k === occasion) + '">' + o.n + '</button>').join('') + '</div>';
  const who = '<div class="tswho"><label class="tslbl" for="tipfrom">Who told you?</label>'
    + '<input id="tipfrom" autocomplete="off" placeholder="A friend, a creator, your mom" value="' + e(r.from || '') + '"></div>';
  const html = (append ? '' : '<div class="tschips">' + chips.join('') + '</div>') + reelNote + noCity + cands + typed + occ + who
    + '<button type="button" class="tssave" id="tipsave">' + (picks.length > 1 ? 'Save these to my guide' : 'Save to my guide') + '</button>'
    + (isExample ? '<p class="tsnote">Example message. The place is real; Thandi and the words are a sample.</p>' : '');
  if (append) (document.getElementById('tsrest') as HTMLElement).innerHTML = html;
  else out().innerHTML = html;
  wire();
}

function shortArea(a = ''): string {
  const parts = a.split(',').map((s) => s.trim()).filter(Boolean);
  return (parts.length > 2 ? parts[parts.length - 2] : parts[0] || '').replace(/^shop\s*\d+\s*/i, '');
}

function wire() {
  const o = out();
  o.querySelectorAll<HTMLElement>('[data-c]').forEach((b) => (b.onclick = () => {
    chosen = candidates[Number(b.dataset.c)];
    typedName = '';
    (o.querySelector('#tipname') as HTMLInputElement).value = '';
    o.querySelectorAll('[data-c]').forEach((x) => x.setAttribute('aria-checked', String(x === b)));
  }));
  o.querySelectorAll<HTMLElement>('[data-m]').forEach((b) => (b.onclick = () => {
    const p = picks[Number(b.dataset.m)];
    p.on = !p.on;
    b.setAttribute('aria-checked', String(p.on));
  }));
  o.querySelectorAll<HTMLElement>('[data-o]').forEach((b) => (b.onclick = () => {
    occasion = occasion === b.dataset.o ? undefined : b.dataset.o;
    o.querySelectorAll('[data-o]').forEach((x) => x.setAttribute('aria-pressed', String((x as HTMLElement).dataset.o === occasion)));
  }));
  const nm = o.querySelector('#tipname') as HTMLInputElement;
  const sug = o.querySelector('#tipsug') as HTMLElement;
  let t: number | undefined;
  nm.oninput = () => {
    typedName = nm.value;
    if (nm.value.trim()) { chosen = null; o.querySelectorAll('[data-c]').forEach((x) => x.setAttribute('aria-checked', 'false')); }
    clearTimeout(t);
    t = window.setTimeout(async () => {
      if (!slug || nm.value.trim().length < 2) { sug.innerHTML = ''; return; }
      const list = await searchPlaceNames(slug, nm.value, 5);
      sug.innerHTML = list.map((v, i) => '<button type="button" data-s="' + i + '"><b>' + D.esc(v.name) + '</b><span>'
        + D.esc(shortArea(v.address)) + '</span></button>').join('');
      sug.querySelectorAll<HTMLElement>('[data-s]').forEach((b) => (b.onclick = () => {
        const v = list[Number(b.dataset.s)];
        if (picks.length > 1) {
          if (!picks.some((p) => p.v.id === v.id)) picks.push({ v, on: true });
          typedName = ''; draw(false); return;
        }
        candidates = [v, ...candidates.filter((c) => c.id !== v.id)].slice(0, 4);
        chosen = v; typedName = '';
        draw(false);
      }));
    }, 160);
  };
  (o.querySelector('#tipsave') as HTMLButtonElement).onclick = save;
}

function save() {
  const from = ((out().querySelector('#tipfrom') as HTMLInputElement)?.value || '').trim().slice(0, 40) || undefined;
  if (picks.length > 1) return saveMany(from);
  const name = chosen?.name || typedName.trim();
  const msg = out().querySelector('.tserr') || document.createElement('p');
  if (!name) {
    msg.className = 'tsnote tserr';
    msg.textContent = 'Pick the place, or type its name, and it’s saved.';
    (out().querySelector('#tipsave') as HTMLElement).before(msg);
    (out().querySelector('#tipname') as HTMLInputElement)?.focus();
    return;
  }
  count('tip_paste');
  const ref = chosen ? placeRef(chosen) : undefined;
  const tip: Tip = {
    name, ref, from, dish: read?.dish, occasion, source: read?.source || 'message', url: read?.url,
    lat: chosen?.latitude, lon: chosen?.longitude, area: chosen ? shortArea(chosen.address) : undefined, at: Date.now(),
  };
  keepTip(tip);
  D.save(name, { subtitle: [occasionName(occasion), chosen?.cuisine].filter(Boolean).join(' · ') || 'From a tip', image: chosen?.photoUrl, ref });
  D.changed();
  out().innerHTML = '<div class="tsdone"><p class="tsk">Saved to your guide</p><h3>' + D.esc(name) + '</h3>'
    + '<p>' + D.esc([from ? 'From ' + from : '', occasionName(occasion) || ''].filter(Boolean).join(' · ') || 'Kept with today’s date')
    + '</p>'
    + '<div class="tsacts"><button type="button" class="tssave" id="tipmore">Paste another</button>'
    + '<button type="button" class="tsghost" id="tiplist">Add to a list</button>'
    + '<button type="button" class="tsghost" id="tipsee">See my saves</button></div>'
    + '<p class="tsnote">Saved places are only for you. Put it in a list when you want to send it.</p></div>';
  (sheet!.querySelector('#tipin') as HTMLTextAreaElement).value = '';
  (out().querySelector('#tipmore') as HTMLButtonElement).onclick = () => { reset(); (sheet!.querySelector('#tipin') as HTMLElement).focus(); };
  (out().querySelector('#tipsee') as HTMLButtonElement).onclick = () => { closeTipSheet(); D.showGuide(); };
  (out().querySelector('#tiplist') as HTMLButtonElement).onclick = () => {
    closeTipSheet();
    D.addToList({ name, ref, image: chosen?.photoUrl, sub: chosen?.cuisine || shortArea(chosen?.address) || undefined });
  };
  (out().querySelector('#tipmore') as HTMLElement).focus({ preventScroll: true });
}

function saveMany(from?: string) {
  const on = picks.filter((p) => p.on);
  if (typedName.trim() && !on.some((p) => p.v.name.toLowerCase() === typedName.trim().toLowerCase())) {
    on.push({ v: { name: typedName.trim() } as Venue, on: true });
  }
  if (!on.length) {
    const msg = out().querySelector('.tserr') || document.createElement('p');
    msg.className = 'tsnote tserr';
    msg.textContent = 'Tick at least one place, and it’s saved.';
    (out().querySelector('#tipsave') as HTMLElement).before(msg);
    return;
  }
  count('tip_paste', { n: on.length });
  for (const { v, dish } of on) {
    const real = !!v.id;
    const ref = real ? placeRef(v) : undefined;
    keepTip({
      name: v.name, ref, from, dish, occasion, source: read?.source || 'message', url: read?.url,
      lat: v.latitude, lon: v.longitude, area: real ? shortArea(v.address) : undefined, at: Date.now(),
    });
    D.save(v.name, { subtitle: [occasionName(occasion), dish ? 'try the ' + dish : '', v.cuisine].filter(Boolean).join(' · ') || 'From a tip', image: v.photoUrl, ref });
  }
  D.changed();
  out().innerHTML = '<div class="tsdone"><p class="tsk">Saved ' + on.length + ' places to your guide</p>'
    + '<ul class="tsmany">' + on.map((p) => '<li><b>' + D.esc(p.v.name) + '</b>' + (p.dish ? '<span>Try the ' + D.esc(p.dish) + '</span>' : '') + '</li>').join('') + '</ul>'
    + '<p>' + D.esc([from ? 'From ' + from : '', occasionName(occasion) || ''].filter(Boolean).join(' · ') || 'Kept with today’s date') + '</p>'
    + '<div class="tsacts"><button type="button" class="tssave" id="tipmore">Paste another</button>'
    + '<button type="button" class="tsghost" id="tipsee">See my saves</button></div>'
    + '<p class="tsnote">Saved places are only for you. Put them in a list when you want to send them.</p></div>';
  (sheet!.querySelector('#tipin') as HTMLTextAreaElement).value = '';
  (out().querySelector('#tipmore') as HTMLButtonElement).onclick = () => { reset(); (sheet!.querySelector('#tipin') as HTMLElement).focus(); };
  (out().querySelector('#tipsee') as HTMLButtonElement).onclick = () => { closeTipSheet(); D.showGuide(); };
  (out().querySelector('#tipmore') as HTMLElement).focus({ preventScroll: true });
}

/* ── the guide ─────────────────────────────────────────────────────────────── */
function kmTo(a: [number, number], lat?: number, lon?: number): number | undefined {
  if (typeof lat !== 'number' || typeof lon !== 'number') return undefined;
  const r = Math.PI / 180, dLat = (lat - a[0]) * r, dLon = (lon - a[1]) * r;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a[0] * r) * Math.cos(lat * r) * Math.sin(dLon / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
}

/** Draws the guide into `host`. Only tips whose place is still saved are shown. */
export function renderGuide(host: HTMLElement, details: Record<string, { image?: string; subtitle?: string }>): void {
  const e = D.esc;
  const tips = readTips().filter((t) => D.isSaved(t.name));
  if (!tips.length) {
    host.innerHTML = '<div class="gempty"><div><p class="tsk">Your guide</p>'
      + '<h3>It starts with one tip.</h3><p>Paste the last place someone told you about: the message, the Maps link, the reel or a screenshot. '
      + 'Your guide sorts them by what’s near you, the occasion, and who told you.</p></div>'
      + '<button type="button" class="tssave" id="gpaste">Paste a tip</button></div>';
    (host.querySelector('#gpaste') as HTMLButtonElement).onclick = () => openTipSheet();
    return;
  }
  const here = D.here();
  let groups: { title: string; share: string; items: { t: Tip; d?: number }[] }[] = [];
  const city = D.city();
  if (mode === 'near') {
    const items = tips.map((t) => ({ t, d: here ? kmTo(here, t.lat, t.lon) : undefined }))
      .sort((a, b) => (a.d ?? 1e9) - (b.d ?? 1e9) || b.t.at - a.t.at);
    groups = [{ title: here ? 'Closest first' : 'Newest first', share: 'Near me in ' + city, items }];
  } else if (mode === 'occasion') {
    const by = new Map<string, Tip[]>();
    tips.forEach((t) => { const k = t.occasion || ''; by.set(k, [...(by.get(k) || []), t]); });
    groups = [...OCCASIONS.map((o) => o.k), '']
      .filter((k) => by.has(k))
      .map((k) => ({ title: occasionName(k) || 'Anytime', share: (occasionName(k) || 'My places') + (city ? ' in ' + city : ''),
        items: by.get(k)!.map((t) => ({ t })) }));
  } else {
    const by = new Map<string, Tip[]>();
    tips.forEach((t) => { const k = t.from || ''; by.set(k, [...(by.get(k) || []), t]); });
    groups = [...by.entries()].sort((a, b) => (a[0] ? 0 : 1) - (b[0] ? 0 : 1) || b[1].length - a[1].length)
      .map(([k, list]) => ({ title: k ? 'From ' + k : 'No name kept', share: k ? k + '’s picks' : 'My picks', items: list.map((t) => ({ t })) }));
  }
  host.innerHTML = '<div class="ghead"><div><p class="tsk">Your guide</p><h3>' + tips.length + (tips.length === 1 ? ' place' : ' places')
    + ' people told you about</h3></div><button type="button" class="tssave sm" id="gpaste">Paste a tip</button></div>'
    + '<div class="segs gsegs" role="group" aria-label="Sort your guide">'
    + [['near', 'Near me now'], ['occasion', 'By occasion'], ['who', 'Who told me']]
      .map(([k, n]) => '<button type="button" class="seg" data-g="' + k + '" aria-pressed="' + (mode === k) + '">' + n + '</button>').join('')
    + '</div>'
    + (mode === 'near' && !here ? '<p class="gnote">Turn on location to sort by distance. <button type="button" class="tslink" id="gloc">Use my location</button></p>' : '')
    + groups.map((g, gi) => '<section class="ggroup"><div class="gtitle"><h4>' + e(g.title) + ' <span>' + g.items.length + '</span></h4>'
      + (g.items.length > 1 ? '<button type="button" class="tslink" data-mk="' + gi + '">Make this a list</button>' : '')
      + '</div><div class="grid">'
      + g.items.map(({ t, d }) => {
        const dt = details[t.name] || {};
        const line = [t.from && mode !== 'who' ? 'From ' + t.from : '', t.dish ? 'try the ' + t.dish : '',
          mode !== 'occasion' ? occasionName(t.occasion) : ''].filter(Boolean).join(' · ');
        return '<div class="gcard"><button class="tile in" type="button" data-tip="' + e(t.name) + '">'
          + '<span ' + D.phAttrs(dt.image, t.name) + '></span>'
          + (typeof d === 'number' ? '<span class="gdist">' + formatDistance(d) + '</span>' : '')
          + '<span class="bd"><span><span class="nm">' + e(t.name) + '</span><span class="ds">'
          + e(line || t.area || SOURCE_NAME[t.source]) + '</span></span></span></button>'
          + (t.url ? '<a class="gsrc" href="' + e(t.url) + '" target="_blank" rel="noopener noreferrer">' + (t.source === 'reel' ? 'Watch the reel' : 'Open the link') + '</a>' : '')
          + '<span class="gacts"><button type="button" class="gadd" data-add="' + e(t.name) + '">' + listLabel(D.listCount(t.name)) + '</button>'
          + '<button type="button" class="gdrop" data-drop="' + e(t.name) + '" aria-label="Remove ' + e(t.name) + ' from your saves">Remove</button></span></div>';
      }).join('') + '</div></section>').join('');

  (host.querySelector('#gpaste') as HTMLButtonElement).onclick = () => openTipSheet();
  host.querySelectorAll<HTMLElement>('[data-g]').forEach((b) => (b.onclick = () => {
    mode = b.dataset.g as typeof mode;
    renderGuide(host, details);
  }));
  const loc = host.querySelector('#gloc') as HTMLButtonElement | null;
  if (loc) loc.onclick = async () => { loc.textContent = 'Asking your browser…'; await D.locate(); renderGuide(host, details); };
  host.querySelectorAll<HTMLElement>('[data-tip]').forEach((b) => (b.onclick = async () => {
    const t = tips.find((x) => x.name === b.dataset.tip);
    if (!t) return;
    if (t.ref) { const [v] = await venuesByRef([t.ref]); if (v) { D.open(v); return; } }
    if (t.url) window.open(t.url, '_blank', 'noopener');
  }));
  /* Removing drops who told you and what to order, which can't be typed back from memory,
     so it takes a second tap. */
  host.querySelectorAll<HTMLElement>('[data-drop]').forEach((b) => (b.onclick = () => {
    if (!b.dataset.arm) {
      b.dataset.arm = '1';
      b.textContent = 'Tap again to remove';
      setTimeout(() => { if (b.isConnected) { delete b.dataset.arm; b.textContent = 'Remove'; } }, 3200);
      return;
    }
    const n = b.dataset.drop!;
    dropTip(n);
    if (D.isSaved(n)) D.unsave(n);
    D.changed();
  }));
  const itemOf = (t: Tip) => ({ name: t.name, ref: t.ref, image: details[t.name]?.image, sub: details[t.name]?.subtitle || t.area });
  host.querySelectorAll<HTMLElement>('[data-mk]').forEach((b) => (b.onclick = () => {
    const g = groups[Number(b.dataset.mk)];
    D.makeList(g.share, g.items.map((x) => itemOf(x.t)));
  }));
  host.querySelectorAll<HTMLElement>('[data-add]').forEach((b) => (b.onclick = () => {
    const t = tips.find((x) => x.name === b.dataset.add);
    if (t) D.addToList(itemOf(t));
  }));
}

/** The label on a place's list button says where it already is, so nobody has to open it to check. */
export const listLabel = (n: number) => (n ? 'In ' + n + (n === 1 ? ' list' : ' lists') : 'Add to list');
