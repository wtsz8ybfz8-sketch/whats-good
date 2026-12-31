import { CITIES, MOODS, moodById, loadCity, whereAmI, remember, locateMe, moodForNow, nearby, directions, telHref, esc, reducedMotion, theirWords } from '../shared/engine.js';

const $ = (id) => document.getElementById(id);
const safe = (u) => /^https?:\/\//i.test(u || '') ? u : '';
const PHRASE = { morning: 'a slow morning', lunch: 'a quick lunch', dinner: 'a proper dinner', comfort: 'comfort food', drink: 'one good drink', pub: 'a pub', sweet: 'something sweet', green: 'green plates' };
const WITHIN = [[5, 'five minutes'], [10, 'ten minutes'], [15, 'fifteen minutes'], [20, 'twenty minutes']];
const q = new URLSearchParams(location.search);
const S = { place: null, city: null, mood: q.get('mood'), within: [5, 10, 15, 20].includes(+q.get('within')) ? +q.get('within') : 10, open: q.get('open') !== 'any', token: 0, changed: null };

/* ---------- the sentence ---------- */
function word(key, text) { return `<button type="button" class="w${S.changed === key ? ' swap' : ''}" data-k="${key}" aria-haspopup="dialog">${esc(text)}</button>`; }
function sentence() {
  const where = S.place.from === 'you' ? 'where I am' : 'central ' + S.city.name;
  const within = WITHIN.find(w => w[0] === S.within)[1];
  $('ask').innerHTML = `I want ${word('mood', PHRASE[S.mood])} within ${word('within', within)} of <span class="nw">${word('where', where)},</span> <span class="nw">${word('open', S.open ? 'open now' : 'open or not')}.</span>`;
  S.changed = null;
}

/* ---------- the dockets ---------- */
function action(v) {
  if (v.books && safe(v.website)) return `<a class="go" href="${esc(safe(v.website))}" target="_blank" rel="noopener">Book on their website</a>`;
  if (v.phone) return `<a class="go" href="${telHref(v.phone)}">Call ${esc(v.phone)}</a>`;
  return `<a class="go" href="${directions(v)}" target="_blank" rel="noopener">Walk there</a>`;
}
function docket(v, i) {
  const words = theirWords(v.about);
  const extra = [];
  if ((v.books && safe(v.website)) || v.phone) extra.push(`<a href="${directions(v)}" target="_blank" rel="noopener">Walk there</a>`);
  if (v.phone && v.books && safe(v.website)) extra.push(`<a href="${telHref(v.phone)}">Call ${esc(v.phone)}</a>`);
  if (safe(v.menu)) extra.push(`<a href="${esc(safe(v.menu))}" target="_blank" rel="noopener">Menu</a>`);
  if (safe(v.website) && !v.books) extra.push(`<a href="${esc(safe(v.website))}" target="_blank" rel="noopener">Website</a>`);
  return `<li class="dock in" style="animation-delay:${i * 50}ms">
    <p class="dno"><span>No. ${i + 1}</span><span class="t">${v.walk} min walk</span></p>
    ${safe(v.photo) ? `<img class="dph" src="${esc(safe(v.photo))}" alt="Photo from ${esc(v.name)}'s website" loading="lazy" decoding="async" onerror="this.remove()">` : ''}
    <h2 class="dname">${esc(v.name)}</h2>
    <p class="dkind">${esc(v.kind)}${v.price ? ', ' + esc(v.price) : ''}</p>
    <p class="dstate"><span class="${v.state.open ? 'o' : ''}">${esc(v.state.text)}</span></p>
    <div class="dact">${action(v)}<button type="button" class="tog" aria-expanded="false" aria-controls="m${i}">More about it</button></div>
    <div class="more" id="m${i}" hidden>
      ${words ? `<q>${esc(words)}</q><span class="src">From their website</span>` : ''}
      ${v.address ? `<p class="addr">${esc(v.address)}</p>` : ''}
      ${extra.length ? `<div class="dact">${extra.join('')}</div>` : ''}
      <p class="fine">Walking time is an estimate. ${v.state.known ? 'Hours as listed publicly.' : 'This place has not listed its hours.'}</p>
    </div>
  </li>`;
}
function render() {
  sentence();
  const r = nearby(S.city, S.place, S.mood, { within: S.within, max: 999 });
  const inReach = r.list.filter(v => v.walk <= S.within);
  const fits = inReach.filter(v => !S.open || v.state.open);
  const unknown = S.open ? inReach.filter(v => !v.state.known).length : 0;
  const shown = fits.slice(0, 6).sort((a, b) => a.walk - b.walk);
  const n = $('note'); n.hidden = true;
  if (!shown.length) {
    $('rail').innerHTML = '';
    $('sum').textContent = '';
    n.hidden = false;
    const wider = WITHIN.find(w => w[0] > S.within);
    const offers = [];
    if (S.open && inReach.length) offers.push(`<button type="button" data-set="open">Include places that may be closed</button>`);
    if (wider) offers.push(`<button type="button" data-set="within" data-v="${wider[0]}">Make it ${wider[1]}</button>`);
    n.innerHTML = `Nothing fits that. ${offers.join(' or ') || 'Try another mood.'}`;
  } else {
    const more = fits.length - shown.length;
    let line = `${fits.length === 1 ? 'One place fits' : fits.length + ' places fit'}${more > 0 ? `, here are the nearest ${shown.length}` : ''}.`;
    $('sum').innerHTML = esc(line) + (unknown ? (unknown === 1 ? ' One more in reach doesn\'t list its hours. <button type="button" class="inl" data-set="open">Show it too</button>' : ` ${unknown} more in reach don't list their hours. <button type="button" class="inl" data-set="open">Show them too</button>`) : '');
    $('rail').innerHTML = shown.map(docket).join('');
  }
  const u = new URL(location.href);
  u.searchParams.set('city', S.city.slug); u.searchParams.set('mood', S.mood); u.searchParams.set('within', S.within); u.searchParams.set('open', S.open ? 'now' : 'any');
  history.replaceState(null, '', u);
}

/* ---------- loading ---------- */
async function go(place) {
  S.place = place; const tok = ++S.token;
  $('rail').innerHTML = '<li class="sk"></li><li class="sk"></li><li class="sk"></li>';
  $('sum').textContent = 'Finding places';
  try {
    const city = await loadCity(place.slug);
    if (tok !== S.token) return;
    S.city = city;
    if (!MOODS.some(m => m.id === S.mood)) S.mood = moodForNow(city.tz);
    render();
  } catch {
    if (tok !== S.token) return;
    $('rail').innerHTML = ''; $('sum').textContent = '';
    const n = $('note'); n.hidden = false;
    n.innerHTML = `The places for ${esc(CITIES[place.slug][0])} didn't load. <button type="button" id="retry">Try again</button>`;
    $('retry').onclick = () => go(place);
  }
}

/* ---------- the chooser ---------- */
let opener = null, current = null;
function options(k) {
  if (k === 'mood') return MOODS.map(m => ({ v: m.id, t: PHRASE[m.id], s: m.line.split(',').slice(0, 2).join(','), on: m.id === S.mood }));
  if (k === 'within') return WITHIN.map(([v, t]) => ({ v, t, on: v === S.within }));
  if (k === 'open') return [{ v: 'now', t: 'open now', s: 'Only places whose listed hours say so', on: S.open }, { v: 'any', t: 'open or not', on: !S.open }];
  const list = Object.entries(CITIES).sort((a, b) => a[1][0].localeCompare(b[1][0])).map(([v, c]) => ({ v, t: 'central ' + c[0], on: S.place.from !== 'you' && v === S.place.slug }));
  return [{ v: '@me', t: 'where I am', s: 'Asks for your location', on: S.place.from === 'you' }, ...list];
}
const QUESTION = { mood: 'What are you after?', within: 'How far will you walk?', where: 'Starting from', open: 'Open now?' };
function openPick(k, btn) {
  opener = btn; current = k;
  $('pickq').textContent = QUESTION[k];
  $('picklist').innerHTML = options(k).map(o => `<li><button type="button" role="option" data-v="${esc(o.v)}" aria-selected="${o.on}">${esc(o.t)}${o.s ? `<span>${esc(o.s)}</span>` : ''}</button></li>`).join('');
  $('pick').hidden = false; document.documentElement.style.overflow = 'hidden';
  ($('picklist').querySelector('[aria-selected="true"]') || $('picklist').querySelector('button')).focus();
}
function closePick() {
  $('pick').hidden = true; document.documentElement.style.overflow = '';
  const k = current; current = null;
  const again = k && $('ask').querySelector(`[data-k="${k}"]`);
  (again || opener)?.focus({ preventScroll: true });
}
async function choose(k, v) {
  S.changed = k;
  if (k === 'mood') S.mood = v;
  if (k === 'within') S.within = +v;
  if (k === 'open') S.open = v === 'now';
  if (k === 'where') {
    if (v === '@me') return useMe();
    const place = { slug: v, from: 'centre' }; remember(place); closePick(); await go(place); return;
  }
  closePick(); render();
}
async function useMe() {
  closePick();
  const me = $('me'); me.disabled = true; me.textContent = 'Finding you';
  try {
    S.changed = 'where';
    const p = await locateMe(); await go(p);
    if (p.far) { const n = $('note'); n.hidden = false; n.textContent = `You're about ${p.km} km from ${CITIES[p.slug][0]}, the nearest city covered, so this starts at its centre.`; }
  } catch (e) { const n = $('note'); n.hidden = false; n.textContent = e.message + ' Tap the place in the sentence to pick a city.'; }
  me.disabled = false; me.textContent = 'Start from where I am';
}

/* ---------- wiring ---------- */
$('ask').addEventListener('click', e => { const b = e.target.closest('.w'); if (b) openPick(b.dataset.k, b); });
$('picklist').addEventListener('click', e => { const b = e.target.closest('button[data-v]'); if (b) choose(current, b.dataset.v); });
$('pickx').addEventListener('click', closePick);
$('pick').addEventListener('click', e => { if (e.target === $('pick')) closePick(); });
$('picklist').addEventListener('keydown', e => {
  if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
  const all = [...$('picklist').querySelectorAll('button')], i = all.indexOf(document.activeElement);
  if (i < 0) return; e.preventDefault();
  all[Math.max(0, Math.min(all.length - 1, i + (e.key === 'ArrowDown' ? 1 : -1)))].focus();
});
document.addEventListener('keydown', e => {
  if ($('pick').hidden) return;
  if (e.key === 'Escape') return closePick();
  if (e.key === 'Tab') {
    const f = [...$('pick').querySelectorAll('button')], a = f[0], z = f[f.length - 1];
    if (e.shiftKey && document.activeElement === a) { e.preventDefault(); z.focus(); }
    else if (!e.shiftKey && document.activeElement === z) { e.preventDefault(); a.focus(); }
  }
});
$('rail').addEventListener('click', e => {
  const t = e.target.closest('.tog'); if (!t) return;
  const box = $(t.getAttribute('aria-controls')), open = t.getAttribute('aria-expanded') === 'true';
  t.setAttribute('aria-expanded', String(!open)); t.textContent = open ? 'More about it' : 'Less';
  box.hidden = open;
  if (!open && !reducedMotion()) box.animate([{ opacity: 0, transform: 'translateY(-4px)' }, { opacity: 1, transform: 'none' }], { duration: 200, easing: 'cubic-bezier(.2,.7,.2,1)' });
});
const setFrom = e => {
  const b = e.target.closest('button[data-set]'); if (!b) return;
  if (b.dataset.set === 'open') { S.open = false; S.changed = 'open'; }
  if (b.dataset.set === 'within') { S.within = +b.dataset.v; S.changed = 'within'; }
  render();
};
$('note').addEventListener('click', setFrom);
$('sum').addEventListener('click', setFrom);
$('me').addEventListener('click', useMe);
whereAmI().then(go);
