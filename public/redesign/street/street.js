import { CITIES, MOODS, moodById, loadCity, whereAmI, remember, locateMe, moodForNow, nearby, directions, telHref, esc, reducedMotion, theirWords, cityNow } from '../shared/engine.js';

const $ = (id) => document.getElementById(id);
const safe = (u) => /^https?:\/\//i.test(u || '') ? u : '';
const initial = (n) => esc((n.match(/[A-Za-z0-9À-ÿ]/) || ['·'])[0].toUpperCase());
const S = { place: null, city: null, results: {}, token: 0, opener: null };

const pic = (v, alt) => safe(v.photo)
  ? `<img src="${esc(safe(v.photo))}" alt="${alt ? esc(alt) : ''}" loading="lazy" decoding="async" referrerpolicy="no-referrer" data-i="${initial(v.name)}">`
  : `<span aria-hidden="true">${initial(v.name)}</span>`;
function fixPhotos(root) {
  root.querySelectorAll('img[data-i]').forEach(img => img.addEventListener('error', () => {
    const box = img.parentElement; if (box.tagName === 'FIGURE' && box.classList.contains('hero')) { box.querySelector('figcaption')?.remove(); }
    img.replaceWith(Object.assign(document.createElement('span'), { textContent: img.dataset.i }));
  }, { once: true }));
}
const ARROW = (d) => `<svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true"><path d="${d > 0 ? 'M6 3l6 6-6 6' : 'M12 3L6 9l6 6'}" fill="none" stroke="currentColor" stroke-width="1.5"/></svg>`;

/* ---------- the street: one band per mood, the mood for now first ---------- */
function order(city) {
  const now = moodForNow(city.tz);
  const rows = MOODS.map(m => ({ m, r: nearby(city, S.place, m.id) }));
  const within = (x) => x.r.list.filter(v => v.walk <= 20).length;
  rows.forEach(x => { x.n = within(x); });
  // the mood for the hour leads, unless it has to reach across the city; then the fullest nearby mood leads
  let first = rows.find(x => x.m.id === now);
  if (!first || first.r.wide) first = rows.filter(x => !x.r.wide).sort((a, b) => b.n - a.n)[0] || first;
  const rest = rows.filter(x => x !== first && x.r.list.length).sort((a, b) => b.n - a.n);
  return [first, ...rest].filter(Boolean);
}
function band(x, i) {
  const { m, r, n } = x;
  const lead = r.list.find(v => safe(v.photo)) || r.list[0];
  const items = r.list.slice(0, 12);
  const countText = r.wide ? `The ${r.list.length} nearest in ${esc(S.city.name)}` : `<b>${n}</b> within a 20-minute walk`;
  return `<section class="band enter" id="m-${m.id}" data-mood="${m.id}" aria-labelledby="h-${m.id}" style="animation-delay:${Math.min(i, 3) * 80}ms">
    <figure class="hero">${lead ? pic(lead, `Photo from ${lead.name}'s website`) : ''}${lead && safe(lead.photo) ? `<figcaption>${esc(lead.name)}, ${lead.walk} min walk</figcaption>` : ''}</figure>
    <div class="bhead"><h2 class="bname" id="h-${m.id}">${esc(m.name)}</h2><p class="bcount">${countText}</p>
      <div class="nav"><button type="button" data-dir="-1" aria-label="Earlier places for ${esc(m.name.toLowerCase())}">${ARROW(-1)}</button><button type="button" data-dir="1" aria-label="More places for ${esc(m.name.toLowerCase())}">${ARROW(1)}</button></div></div>
    <p class="bline">${esc(m.line)}${r.wide ? '. Few places near here, so this reaches further.' : ''}</p>
    <div class="strip">
      <ol class="track" aria-label="${esc(m.name)}" tabindex="0">${items.map(v => `<li class="card"><a href="#v=${encodeURIComponent(v.id)}" data-id="${esc(v.id)}" data-mood="${m.id}">
        <span class="pic">${pic(v)}</span>
        <h3 class="cname">${esc(v.name)}</h3>
        <p class="cmeta"><span class="w">${v.walk} min</span> away. ${esc(v.kind)}.<br><span class="${v.state.open ? 'o' : ''}">${esc(v.state.text)}</span></p>
      </a></li>`).join('')}</ol>
    </div>
  </section>`;
}
function render() {
  const rows = order(S.city);
  if (!rows.length) { $('bands').innerHTML = ''; $('index').innerHTML = ''; $('now').textContent = ''; const n = $('note'); n.hidden = false; n.textContent = `No places listed for ${S.city.name} yet. Pick another city above.`; return; }
  S.results = Object.fromEntries(rows.map(x => [x.m.id, x.r]));
  const t = cityNow(S.city.tz);
  const hh = String(Math.floor(t.mins / 60)).padStart(2, '0'), mm = String(t.mins % 60).padStart(2, '0');
  $('now').textContent = `It's ${hh}:${mm} in ${S.city.name}. Walking times are from ${S.place.from === 'you' ? 'where you are' : 'the centre'}.`;
  $('index').innerHTML = rows.map((x, i) => `<li><a href="#m-${x.m.id}" data-mood="${x.m.id}" aria-current="${i === 0}">${esc(x.m.short)}</a></li>`).join('');
  $('bands').innerHTML = rows.map(band).join('');
  fixPhotos($('bands'));
  watchBands(); updateNav();
}

/* ---------- loading ---------- */
function skeleton() {
  $('bands').innerHTML = [0, 1].map(() => `<section class="band sk" aria-hidden="true"><div class="hero"></div><div class="bhead"><div class="bname">&nbsp;</div></div></section>`).join('');
  $('index').innerHTML = ''; $('note').hidden = true; $('now').textContent = 'Finding places';
}
async function go(place) {
  S.place = place; const tok = ++S.token;
  $('city').value = place.slug; skeleton();
  try {
    const city = await loadCity(place.slug);
    if (tok !== S.token) return;
    S.city = city; render(); openFromHash();
  } catch {
    if (tok !== S.token) return;
    $('bands').innerHTML = ''; $('now').textContent = '';
    const n = $('note'); n.hidden = false;
    n.innerHTML = `The places for ${esc(CITIES[place.slug][0])} didn't load. <button type="button" id="retry">Try again</button>`;
    $('retry').onclick = () => go(place);
  }
}

/* ---------- index follows the scroll ---------- */
let io;
function watchBands() {
  io?.disconnect();
  io = new IntersectionObserver(es => {
    es.forEach(e => { if (e.isIntersecting) document.querySelectorAll('#index a').forEach(a => a.setAttribute('aria-current', a.dataset.mood === e.target.dataset.mood)); });
  }, { rootMargin: '-40% 0px -55% 0px' });
  document.querySelectorAll('.band[data-mood]').forEach(b => io.observe(b));
}
function updateNav(track) {
  (track ? [track] : document.querySelectorAll('.track')).forEach(t => {
    const nav = t.closest('.band').querySelector('.nav'); if (!nav) return;
    const [p, n] = nav.querySelectorAll('button');
    p.disabled = t.scrollLeft < 4; n.disabled = t.scrollLeft + t.clientWidth >= t.scrollWidth - 4;
  });
}

/* ---------- the place page: the card's photo travels on a slight arc into place ---------- */
function find(id) { for (const r of Object.values(S.results)) { const v = r.list.find(x => x.id === id); if (v) return v; } }
function openDetail(id, fromEl, push) {
  const v = find(id); if (!v) return;
  $('dphoto').innerHTML = pic(v, `Photo from ${v.name}'s website`); fixPhotos($('dphoto'));
  $('dkind').textContent = v.kind + (v.price ? `, ${v.price}` : '');
  $('dname').textContent = v.name;
  $('dstate').innerHTML = `<b>${v.walk} min walk</b> ${S.place.from === 'you' ? 'from you' : 'from central ' + esc(S.city.name)}. <span class="${v.state.open ? 'o' : ''}">${esc(v.state.text)}</span>.`;
  const words = theirWords(v.about); const q = $('dwords'); q.hidden = !words;
  q.innerHTML = words ? `${esc(words)}<cite>From their website</cite>` : '';
  $('daddr').textContent = v.address || '';
  const a = [];
  if (v.books && safe(v.website)) a.push(`<a class="primary" href="${esc(safe(v.website))}" target="_blank" rel="noopener">Book on their website</a>`);
  a.push(`<a class="${a.length ? '' : 'primary'}" href="${directions(v)}" target="_blank" rel="noopener">Walk there</a>`);
  if (v.phone) a.push(`<a href="${telHref(v.phone)}">Call ${esc(v.phone)}</a>`);
  if (safe(v.menu)) a.push(`<a href="${esc(safe(v.menu))}" target="_blank" rel="noopener">Menu</a>`);
  if (safe(v.website) && !v.books) a.push(`<a href="${esc(safe(v.website))}" target="_blank" rel="noopener">Website</a>`);
  $('dact').innerHTML = a.join('');
  $('dfine').textContent = `Walking time is an estimate. ${v.state.known ? 'Hours as listed publicly, so worth a call before a special night.' : 'This place has not listed its hours.'}`;
  S.opener = document.activeElement;
  const d = $('detail'); d.hidden = false; d.scrollTop = 0; document.documentElement.style.overflow = 'hidden';
  const src = fromEl?.querySelector('.pic'), dst = $('dphoto');
  if (src && !reducedMotion()) {
    const a1 = src.getBoundingClientRect(), b1 = dst.getBoundingClientRect();
    const dx = a1.left - b1.left, dy = a1.top - b1.top, sx = a1.width / b1.width, sy = a1.height / b1.height;
    dst.style.transformOrigin = '0 0';
    dst.animate([
      { transform: `translate(${dx}px,${dy}px) scale(${sx},${sy})` },
      { transform: `translate(${dx * 0.35}px,${dy * 0.55 - 24}px) scale(${(sx + 1) / 2},${(sy + 1) / 2})`, offset: 0.55 },
      { transform: 'none' }
    ], { duration: 320, easing: 'cubic-bezier(.2,.7,.2,1)' });
    d.querySelector('.dbody').animate([{ opacity: 0, transform: 'translateY(8px)' }, { opacity: 1, transform: 'none' }], { duration: 260, delay: 120, fill: 'backwards' });
  }
  $('back').focus();
  if (push) history.pushState({ v: id }, '', '#v=' + encodeURIComponent(id));
}
function closeDetail(fromPop) {
  const d = $('detail'); if (d.hidden) return;
  d.hidden = true; document.documentElement.style.overflow = '';
  if (!fromPop && location.hash.startsWith('#v=')) history.back();
  if (S.opener && document.contains(S.opener)) S.opener.focus({ preventScroll: true });
}
function openFromHash() {
  const m = location.hash.match(/^#v=(.+)$/);
  if (m) openDetail(decodeURIComponent(m[1]), null, false); else closeDetail(true);
}

/* ---------- wiring ---------- */
const sel = $('city');
sel.innerHTML = Object.entries(CITIES).sort((a, b) => a[1][0].localeCompare(b[1][0])).map(([s, c]) => `<option value="${s}">${esc(c[0])}</option>`).join('');
sel.addEventListener('change', () => {
  const place = { slug: sel.value, from: 'centre' }; remember(place);
  const u = new URL(location.href); u.searchParams.set('city', sel.value); u.hash = ''; history.replaceState(null, '', u);
  scrollTo({ top: 0 }); go(place);
});
const me = $('me');
me.addEventListener('click', async () => {
  me.disabled = true; me.textContent = 'Finding you';
  try {
    const p = await locateMe(); await go(p);
    if (p.far) { const n = $('note'); n.hidden = false; n.textContent = `You're about ${p.km} km from ${CITIES[p.slug][0]}, the nearest city covered, so the street starts at its centre.`; }
  } catch (e) { const n = $('note'); n.hidden = false; n.textContent = e.message + ' Pick a city above instead.'; }
  me.disabled = false; me.textContent = 'Near me';
});
$('index').addEventListener('click', e => {
  const a = e.target.closest('a[data-mood]'); if (!a) return; e.preventDefault();
  document.getElementById('m-' + a.dataset.mood)?.scrollIntoView({ behavior: reducedMotion() ? 'auto' : 'smooth' });
});
$('bands').addEventListener('click', e => {
  const b = e.target.closest('.nav button');
  if (b) { const t = b.closest('.band').querySelector('.track'); t.scrollBy({ left: b.dataset.dir * t.clientWidth * 0.75, behavior: reducedMotion() ? 'auto' : 'smooth' }); return; }
  const a = e.target.closest('a[data-id]'); if (!a) return;
  e.preventDefault(); openDetail(a.dataset.id, a, true);
});
$('bands').addEventListener('scroll', e => { if (e.target.classList?.contains('track')) updateNav(e.target); }, true);
$('back').addEventListener('click', () => closeDetail(false));
document.addEventListener('keydown', e => {
  if ($('detail').hidden) return;
  if (e.key === 'Escape') return closeDetail(false);
  if (e.key === 'Tab') {
    const f = [...$('detail').querySelectorAll('a[href],button')].filter(x => x.offsetParent);
    const a = f[0], z = f[f.length - 1];
    if (e.shiftKey && document.activeElement === a) { e.preventDefault(); z.focus(); }
    else if (!e.shiftKey && document.activeElement === z) { e.preventDefault(); a.focus(); }
  }
});
addEventListener('popstate', openFromHash);
whereAmI().then(go);
