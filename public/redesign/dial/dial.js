import { CITIES, MOODS, moodById, loadCity, whereAmI, remember, locateMe, moodForNow, nearby, moodCounts, directions, telHref, esc, reducedMotion, theirWords } from '../shared/engine.js';

const $ = (id) => document.getElementById(id);
const safe = (u) => /^https?:\/\//i.test(u || '') ? u : '';
const NS = 'http://www.w3.org/2000/svg';
const R = (walk) => walk <= 20 ? 50 + walk / 20 * 190 : Math.min(252, 240 + (walk - 20) * 1.2);
const LABEL_R = 275, STEP = 360 / MOODS.length;

const S = { place: null, city: null, mood: null, res: null, rot: -90, counts: {}, opener: null, token: 0 };

/* ---------- the instrument: rings, bezel and the mood ring ---------- */
function drawFace() {
  let h = `<circle class="bezel" r="${LABEL_R}" stroke-width="40"/>`;
  for (let a = 0; a < 360; a += 5) {
    const long = a % 45 === 0, r1 = 255, r2 = long ? 264 : 259, t = a * Math.PI / 180;
    h += `<line class="tick" x1="${(r1 * Math.sin(t)).toFixed(1)}" y1="${(-r1 * Math.cos(t)).toFixed(1)}" x2="${(r2 * Math.sin(t)).toFixed(1)}" y2="${(-r2 * Math.cos(t)).toFixed(1)}"/>`;
  }
  for (const m of [5, 10, 15, 20]) h += `<circle class="ring" r="${R(m)}"/><text class="ringlab" x="6" y="${-R(m) + 15}">${m} min</text>`;
  h += `<path class="pointer" d="M0 -250 l-6 -9 h12 z"/>`;
  $('rings').innerHTML = h;
  $('moods').innerHTML = MOODS.map((m, i) => `<button type="button" class="mood" role="radio" data-id="${m.id}" aria-checked="false" tabindex="-1" aria-label="${esc(m.name)}">${esc(m.short)}<span class="n" aria-hidden="true"></span></button>`).join('');
}
function placeLabels(rot) {
  document.querySelectorAll('.mood').forEach((b, i) => {
    const t = (i * STEP + rot) * Math.PI / 180, k = LABEL_R / 600 * 100;
    b.style.left = (50 + k * Math.cos(t)) + '%';
    b.style.top = (50 + k * Math.sin(t)) + '%';
  });
}
/* Arc path: the ring turns the shortest way to put the chosen mood under the notch. */
function turnTo(idx) {
  let target = -90 - idx * STEP;
  let d = ((target - S.rot) % 360 + 540) % 360 - 180;
  const from = S.rot, to = S.rot + d;
  if (reducedMotion() || Math.abs(d) < 0.5) { S.rot = to; placeLabels(to); return; }
  const t0 = performance.now(), dur = 280, tok = ++S.turnTok;
  const ease = (x) => 1 - Math.pow(1 - x, 3);
  const f = (now) => {
    if (tok !== S.turnTok) return;
    const p = Math.min(1, (now - t0) / dur); S.rot = from + d * ease(p); placeLabels(S.rot);
    if (p < 1) requestAnimationFrame(f);
  };
  requestAnimationFrame(f);
}
S.turnTok = 0;

/* ---------- readout ---------- */
function morph(el, text) {
  if (el.textContent === text) return;
  if (reducedMotion()) { el.textContent = text; return; }
  el.classList.add('swap');
  setTimeout(() => { el.textContent = text; el.classList.remove('swap'); }, 150);
}
function odometer(el, n) {
  const s = String(n);
  el.querySelector('.vh').textContent = s;
  let wrap = el.querySelector('.digits');
  if (!wrap || wrap.children.length !== s.length) {
    el.querySelector('.digits')?.remove();
    wrap = document.createElement('span'); wrap.className = 'digits'; wrap.setAttribute('aria-hidden', 'true');
    wrap.innerHTML = [...s].map(() => `<span class="dg"><span class="col">${'0123456789'.split('').map(x => `<span>${x}</span>`).join('')}</span></span>`).join('');
    el.appendChild(wrap);
    wrap.getBoundingClientRect();
  }
  [...wrap.children].forEach((dg, i) => { dg.firstChild.style.transform = `translateY(-${Number(s[i]) * 10}%)`; });
}

function fromText() {
  if (!S.city) return '';
  return S.place.from === 'you' ? 'From where you are' : `From central ${S.city.name}`;
}

/* ---------- list and dots ---------- */
function thumb(v, cls) {
  const initial = esc((v.name.match(/[A-Za-z0-9À-ÿ]/) || ['·'])[0].toUpperCase());
  return safe(v.photo)
    ? `<span class="${cls}"><img src="${esc(v.photo)}" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer" data-i="${initial}"></span>`
    : `<span class="${cls}" aria-hidden="true">${initial}</span>`;
}
function fixBrokenPhotos(root) {
  root.querySelectorAll('img[data-i]').forEach(img => img.addEventListener('error', () => { const p = img.parentElement; p.textContent = img.dataset.i; }, { once: true }));
}

function renderList() {
  const { list, wide, mood } = S.res;
  const ol = $('list');
  ol.innerHTML = list.map((v, i) => `<li class="row enter" data-id="${esc(v.id)}" style="animation-delay:${Math.min(i, 10) * 40}ms">
    <a href="#v=${encodeURIComponent(v.id)}" data-id="${esc(v.id)}">
      ${thumb(v, 'thumb')}
      <span class="tx"><span class="nm">${esc(v.name)}</span><span class="meta">${esc(v.kind)}</span><span class="st${v.state.open ? ' open' : ''}">${esc(v.state.text)}</span></span>
      <span class="walk"><b>${v.walk}</b>min walk</span>
    </a></li>`).join('');
  fixBrokenPhotos(ol);
  const note = $('note');
  if (wide) { note.hidden = false; note.textContent = `Only a few places for ${mood.name.toLowerCase()} near here, so this list reaches further across ${S.city.name}.`; }
  else note.hidden = true;
}
function renderDots() {
  const g = $('dots'); g.innerHTML = '';
  const rm = reducedMotion();
  S.res.list.forEach((v, i) => {
    const r = R(v.walk), t = v.bearing * Math.PI / 180, x = r * Math.sin(t), y = -r * Math.cos(t);
    const outer = document.createElementNS(NS, 'g');
    outer.setAttribute('transform', `translate(${x.toFixed(1)} ${y.toFixed(1)})`);
    const left = x > 120;
    outer.innerHTML = `<g class="dot${v.state.open ? ' open' : ''}${rm ? '' : ' enter'}" data-id="${esc(v.id)}" style="--fx:${(-x).toFixed(1)}px;--fy:${(-y).toFixed(1)}px;animation-delay:${Math.min(i, 12) * 30}ms"><circle class="hit" r="16"/><circle class="p" r="6"/><text x="${left ? -12 : 12}" y="4" text-anchor="${left ? 'end' : 'start'}">${esc(v.name)}</text></g>`;
    g.appendChild(outer);
  });
}
function highlight(id, on) {
  document.querySelectorAll(`[data-id="${CSS.escape(id)}"]`).forEach(el => { if (el.classList.contains('dot') || el.classList.contains('row')) el.classList.toggle('on', on); });
}

/* ---------- picking a mood ---------- */
function pick(id, focus) {
  const mood = moodById(id); S.mood = mood.id;
  const idx = MOODS.indexOf(mood);
  document.querySelectorAll('.mood').forEach((b, i) => { const on = i === idx; b.setAttribute('aria-checked', on); b.tabIndex = on ? 0 : -1; if (on && focus) b.focus(); });
  turnTo(idx);
  morph($('moodname'), mood.name);
  $('moodline').textContent = mood.line;
  const u = new URL(location.href); u.searchParams.set('mood', mood.id); history.replaceState(history.state, '', u);
  if (!S.city) return;
  S.res = nearby(S.city, S.place, mood.id);
  const within = S.counts[mood.id] || 0;
  odometer($('count'), S.res.wide ? S.res.list.length : within);
  $('countword').textContent = S.res.wide ? (S.res.list.length === 1 ? 'nearest place in the city' : 'nearest places in the city') : (within === 1 ? 'place within a 20-minute walk' : 'places within a 20-minute walk');
  renderList(); renderDots();
}

/* ---------- loading a city ---------- */
function skeleton() {
  $('list').innerHTML = Array.from({ length: 6 }, () => `<li class="row sk" aria-hidden="true"><a tabindex="-1"><span class="thumb"></span><span class="tx"><span class="nm">&nbsp;</span><span class="meta">&nbsp;</span></span><span class="walk"></span></a></li>`).join('');
  $('dots').innerHTML = '';
  $('note').hidden = true;
  $('countword').textContent = 'Finding places';
  $('count').querySelector('.digits')?.remove(); $('count').querySelector('.vh').textContent = '';
}
async function go(place) {
  S.place = place; const tok = ++S.token;
  $('city').value = place.slug;
  S.city = null; skeleton();
  $('fromline').textContent = `From central ${CITIES[place.slug][0]}`;
  try {
    const city = await loadCity(place.slug);
    if (tok !== S.token) return;
    S.city = city;
    $('fromline').textContent = fromText();
    S.counts = moodCounts(city, place);
    document.querySelectorAll('.mood').forEach(b => { b.querySelector('.n').textContent = S.counts[b.dataset.id] || ''; });
    const q = new URLSearchParams(location.search).get('mood');
    pick(S.mood && S.place.keepMood ? S.mood : (q && MOODS.some(m => m.id === q) ? q : (S.mood || moodForNow(city.tz))));
    openFromHash();
  } catch (e) {
    if (tok !== S.token) return;
    $('list').innerHTML = '';
    $('countword').textContent = '';
    const n = $('note'); n.hidden = false;
    n.innerHTML = `The places for ${esc(CITIES[place.slug][0])} didn't load. <button type="button" id="retry">Try again</button>`;
    $('retry').onclick = () => go(place);
  }
}

/* ---------- the detail sheet (genie from the dot or row) ---------- */
function find(id) { return S.res && S.res.list.find(v => v.id === id); }
function openSheet(id, origin, push) {
  const v = find(id); if (!v) return;
  const sheet = $('sheet'), inner = sheet.querySelector('.sheetin');
  const ph = $('vphoto');
  const initial = esc((v.name.match(/[A-Za-z0-9À-ÿ]/) || ['·'])[0].toUpperCase());
  ph.innerHTML = safe(v.photo) ? `<img src="${esc(v.photo)}" alt="Photo from ${esc(v.name)}'s website" referrerpolicy="no-referrer" data-i="${initial}">` : `<span aria-hidden="true">${initial}</span>`;
  fixBrokenPhotos(ph);
  $('vkind').textContent = v.kind + (v.price ? `, ${v.price}` : '');
  $('vname').textContent = v.name;
  $('vstate').innerHTML = `<b>${v.walk} min walk</b> ${S.place.from === 'you' ? 'from you' : 'from central ' + esc(S.city.name)}. ${esc(v.state.text)}.`;
  const words = theirWords(v.about);
  const bq = $('vwords'); bq.hidden = !words;
  bq.innerHTML = words ? `${esc(words)}<cite>From their website</cite>` : '';
  $('vaddr').textContent = v.address || '';
  const acts = [];
  if (v.books && safe(v.website)) acts.push(`<a class="primary" href="${esc(safe(v.website))}" target="_blank" rel="noopener">Book on their website</a>`);
  acts.push(`<a class="${acts.length ? '' : 'primary'}" href="${directions(v)}" target="_blank" rel="noopener">Directions</a>`);
  if (v.phone) acts.push(`<a href="${telHref(v.phone)}">Call ${esc(v.phone)}</a>`);
  if (safe(v.menu)) acts.push(`<a href="${esc(safe(v.menu))}" target="_blank" rel="noopener">Menu</a>`);
  if (safe(v.website) && !v.books) acts.push(`<a href="${esc(safe(v.website))}" target="_blank" rel="noopener">Website</a>`);
  $('vact').innerHTML = acts.join('');
  $('vfine').textContent = `Walking time is an estimate. ${v.state.known ? 'Hours as listed publicly, so worth a call before a special night.' : 'This place has not listed its hours.'}`;
  S.opener = document.activeElement;
  sheet.hidden = false; document.documentElement.style.overflow = 'hidden';
  const r = inner.getBoundingClientRect();
  if (origin) { inner.style.setProperty('--ox', (origin.x - r.left) + 'px'); inner.style.setProperty('--oy', (origin.y - r.top) + 'px'); }
  inner.style.animation = 'none'; inner.offsetWidth; inner.style.animation = '';
  inner.scrollTop = 0;
  $('close').focus();
  highlight(id, true);
  if (push) history.pushState({ v: id }, '', '#v=' + encodeURIComponent(id));
}
function closeSheet(fromPop) {
  const sheet = $('sheet'); if (sheet.hidden) return;
  sheet.hidden = true; document.documentElement.style.overflow = '';
  document.querySelectorAll('.on').forEach(el => el.classList.remove('on'));
  if (!fromPop && location.hash.startsWith('#v=')) history.back();
  if (S.opener && document.contains(S.opener)) S.opener.focus();
}
function openFromHash() {
  const m = location.hash.match(/^#v=(.+)$/);
  if (m) openSheet(decodeURIComponent(m[1]), null, false); else closeSheet(true);
}

/* ---------- wiring ---------- */
function wire() {
  const sel = $('city');
  sel.innerHTML = Object.entries(CITIES).sort((a, b) => a[1][0].localeCompare(b[1][0])).map(([slug, c]) => `<option value="${slug}">${esc(c[0])}</option>`).join('');
  sel.addEventListener('change', () => {
    const place = { slug: sel.value, from: 'centre', keepMood: true }; remember(place);
    const u = new URL(location.href); u.searchParams.set('city', sel.value); history.replaceState(null, '', u);
    go(place);
  });
  const me = $('me');
  me.addEventListener('click', async () => {
    me.disabled = true; me.textContent = 'Finding you';
    try {
      const p = await locateMe(); p.keepMood = true;
      await go(p);
      if (p.far) { const n = $('note'); n.hidden = false; n.textContent = `You're about ${p.km} km from ${CITIES[p.slug][0]}, the nearest city covered, so this is its centre.`; }
    } catch (e) { const n = $('note'); n.hidden = false; n.textContent = e.message + ' Pick a city above instead.'; }
    me.disabled = false; me.textContent = 'Use where I am';
  });
  const moods = $('moods');
  moods.addEventListener('click', e => { const b = e.target.closest('.mood'); if (b) pick(b.dataset.id); });
  moods.addEventListener('keydown', e => {
    const k = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key]; if (!k) return;
    e.preventDefault(); const i = MOODS.findIndex(m => m.id === S.mood);
    pick(MOODS[(i + k + MOODS.length) % MOODS.length].id, true);
  });
  $('list').addEventListener('click', e => {
    const a = e.target.closest('a[data-id]'); if (!a) return;
    e.preventDefault(); openSheet(a.dataset.id, { x: e.clientX || a.getBoundingClientRect().left + 40, y: e.clientY || a.getBoundingClientRect().top + 40 }, true);
  });
  const dots = $('dots');
  dots.addEventListener('click', e => { const d = e.target.closest('.dot'); if (d) openSheet(d.dataset.id, { x: e.clientX, y: e.clientY }, true); });
  const hov = (on) => (e) => { const t = e.target.closest('.dot,.row'); if (t) highlight(t.dataset.id, on); };
  dots.addEventListener('pointerover', hov(true)); dots.addEventListener('pointerout', hov(false));
  $('list').addEventListener('pointerover', hov(true)); $('list').addEventListener('pointerout', hov(false));
  $('list').addEventListener('focusin', hov(true)); $('list').addEventListener('focusout', hov(false));
  $('close').addEventListener('click', () => closeSheet(false));
  $('sheet').addEventListener('click', e => { if (e.target === $('sheet')) closeSheet(false); });
  document.addEventListener('keydown', e => {
    if ($('sheet').hidden) return;
    if (e.key === 'Escape') { closeSheet(false); return; }
    if (e.key === 'Tab') {
      const f = [...$('sheet').querySelectorAll('a[href],button')].filter(x => x.offsetParent);
      if (!f.length) return; const a = f[0], z = f[f.length - 1];
      if (e.shiftKey && document.activeElement === a) { e.preventDefault(); z.focus(); }
      else if (!e.shiftKey && document.activeElement === z) { e.preventDefault(); a.focus(); }
    }
  });
  addEventListener('popstate', openFromHash);
}

drawFace(); placeLabels(S.rot); wire();
whereAmI().then(go);
