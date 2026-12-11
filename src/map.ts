/**
 * The results map: the desktop half of "list beside a map", which is how every serious
 * place-finding site reads on a wide screen (list on one side, the same places pinned on
 * the other, hover one and the other answers).
 *
 * Deliberately dependency-free. It is a slippy map in ~200 lines: Web Mercator maths,
 * raster tiles from CARTO's basemaps (built on OpenStreetMap data, attribution shown in
 * the corner as both licences require), numbered pins, drag to pan, wheel / buttons /
 * double-click to zoom. No tracking, no key, no SDK.
 *
 * The page talks to it through three calls: mountMap, setPins, hiPin.
 */

export interface Pin { i: number; lat: number; lon: number; name: string }

const TILE = 256;
let root: HTMLElement | null = null;
let tileLayer: HTMLElement;
let pinLayer: HTMLElement;
let z = 13;
/** Centre in world pixels at zoom z. */
let cx = 0;
let cy = 0;
let pins: Pin[] = [];
let onPick: (i: number) => void = () => {};
let lit: number | null = null;

const clampLat = (lat: number) => Math.max(-85, Math.min(85, lat));
const wx = (lon: number, zz: number) => ((lon + 180) / 360) * TILE * 2 ** zz;
const wy = (lat: number, zz: number) => {
  const r = (clampLat(lat) * Math.PI) / 180;
  return ((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * TILE * 2 ** zz;
};

const dark = () => document.documentElement.dataset.theme === 'dark';

function draw() {
  if (!root) return;
  const w = root.clientWidth;
  const h = root.clientHeight;
  if (!w || !h) return;
  const left = cx - w / 2;
  const top = cy - h / 2;
  const n = 2 ** z;
  const style = dark() ? 'dark_all' : 'light_all';
  const want = new Set<string>();
  const x0 = Math.floor(left / TILE);
  const x1 = Math.floor((left + w) / TILE);
  const y0 = Math.max(0, Math.floor(top / TILE));
  const y1 = Math.min(n - 1, Math.floor((top + h) / TILE));
  const frag = document.createDocumentFragment();
  const have = new Map<string, HTMLImageElement>();
  tileLayer.querySelectorAll('img').forEach((im) => have.set(im.dataset.k!, im as HTMLImageElement));
  for (let tx = x0; tx <= x1; tx++) {
    for (let ty = y0; ty <= y1; ty++) {
      const wrapX = ((tx % n) + n) % n;
      const k = style + '/' + z + '/' + wrapX + '/' + ty + '@' + tx;
      want.add(k);
      let im = have.get(k);
      if (!im) {
        im = document.createElement('img');
        im.alt = '';
        im.draggable = false;
        im.decoding = 'async';
        im.dataset.k = k;
        im.src = 'https://' + 'abcd'[(wrapX + ty) % 4] + '.basemaps.cartocdn.com/' + style + '/'
          + z + '/' + wrapX + '/' + ty + '@2x.png';
        frag.appendChild(im);
      }
      im.style.left = Math.round(tx * TILE - left) + 'px';
      im.style.top = Math.round(ty * TILE - top) + 'px';
    }
  }
  have.forEach((im, k) => { if (!want.has(k)) im.remove(); });
  tileLayer.appendChild(frag);

  pinLayer.querySelectorAll<HTMLElement>('.pin').forEach((el) => {
    const p = pins[+el.dataset.n!];
    el.style.left = Math.round(wx(p.lon, z) - left) + 'px';
    el.style.top = Math.round(wy(p.lat, z) - top) + 'px';
  });
}

function zoomTo(nz: number, ax?: number, ay?: number) {
  nz = Math.max(3, Math.min(18, nz));
  if (nz === z || !root) return;
  const w = root.clientWidth;
  const h = root.clientHeight;
  /* Keep the point under the cursor still: zoom about (ax, ay), not the centre. */
  const px = ax === undefined ? w / 2 : ax;
  const py = ay === undefined ? h / 2 : ay;
  const f = 2 ** (nz - z);
  const ptx = cx - w / 2 + px;
  const pty = cy - h / 2 + py;
  cx = ptx * f - px + w / 2;
  cy = pty * f - py + h / 2;
  z = nz;
  draw();
}

/** Frame every pin, with room for the pin heads at the top edge. */
function fit() {
  if (!root || !pins.length) return;
  const w = root.clientWidth || 600;
  const h = root.clientHeight || 600;
  const lats = pins.map((p) => p.lat);
  const lons = pins.map((p) => p.lon);
  const minLat = Math.min(...lats); const maxLat = Math.max(...lats);
  const minLon = Math.min(...lons); const maxLon = Math.max(...lons);
  let nz = 16;
  for (; nz > 3; nz--) {
    const bw = wx(maxLon, nz) - wx(minLon, nz);
    const bh = wy(minLat, nz) - wy(maxLat, nz);
    if (bw <= w - 120 && bh <= h - 140) break;
  }
  z = nz;
  cx = (wx(minLon, z) + wx(maxLon, z)) / 2;
  cy = (wy(minLat, z) + wy(maxLat, z)) / 2 - 14;
  draw();
}

export function mountMap(el: HTMLElement) {
  if (root) return;
  root = el;
  el.innerHTML = '<div class="tiles"></div><div class="pins"></div>'
    + '<div class="zoom"><button type="button" data-z="1" aria-label="Zoom in">+</button>'
    + '<button type="button" data-z="-1" aria-label="Zoom out">&minus;</button></div>'
    + '<p class="credit">&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a>'
    + ' &copy; <a href="https://carto.com/attributions" target="_blank" rel="noopener noreferrer">CARTO</a></p>';
  tileLayer = el.querySelector('.tiles')!;
  pinLayer = el.querySelector('.pins')!;
  el.querySelectorAll<HTMLButtonElement>('.zoom button').forEach((b) => {
    b.onclick = () => zoomTo(z + +b.dataset.z!);
  });

  let drag: { x: number; y: number; cx: number; cy: number; moved: boolean } | null = null;
  el.addEventListener('pointerdown', (e) => {
    if ((e.target as HTMLElement).closest('button,a')) return;
    drag = { x: e.clientX, y: e.clientY, cx, cy, moved: false };
    el.setPointerCapture(e.pointerId);
    el.classList.add('grab');
  });
  el.addEventListener('pointermove', (e) => {
    if (!drag) return;
    const dx = e.clientX - drag.x;
    const dy = e.clientY - drag.y;
    if (Math.abs(dx) + Math.abs(dy) > 3) drag.moved = true;
    cx = drag.cx - dx;
    cy = drag.cy - dy;
    draw();
  });
  const end = () => { drag = null; el.classList.remove('grab'); };
  el.addEventListener('pointerup', end);
  el.addEventListener('pointercancel', end);
  el.addEventListener('dblclick', (e) => {
    const r = el.getBoundingClientRect();
    zoomTo(z + 1, e.clientX - r.left, e.clientY - r.top);
  });
  let wheelAt = 0;
  el.addEventListener('wheel', (e) => {
    e.preventDefault();
    const now = performance.now();
    if (now - wheelAt < 220) return;
    wheelAt = now;
    const r = el.getBoundingClientRect();
    zoomTo(z + (e.deltaY < 0 ? 1 : -1), e.clientX - r.left, e.clientY - r.top);
  }, { passive: false });

  new ResizeObserver(() => draw()).observe(el);
  /* The basemap follows the app's own theme toggle, not just the system setting. */
  new MutationObserver(() => {
    tileLayer.innerHTML = '';
    draw();
  }).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
}

export function setPins(next: Pin[], pick: (i: number) => void) {
  if (!root) return;
  pins = next.filter((p) => Number.isFinite(p.lat) && Number.isFinite(p.lon));
  onPick = pick;
  lit = null;
  pinLayer.innerHTML = pins.map((p, n) =>
    '<button type="button" class="pin' + (p.i === 0 ? ' lead' : '') + '" data-n="' + n + '" data-i="' + p.i
    + '" aria-label="' + p.name.replace(/"/g, '&quot;') + '"><b>' + (p.i + 1) + '</b><span>'
    + p.name.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c] as string))
    + '</span></button>').join('');
  pinLayer.querySelectorAll<HTMLButtonElement>('.pin').forEach((b) => {
    b.onclick = () => onPick(+b.dataset.i!);
    b.onmouseenter = () => hiPin(+b.dataset.i!, true);
    b.onmouseleave = () => hiPin(null, true);
  });
  root.classList.toggle('empty', !pins.length);
  fit();
}

/** Light one pin (and, from the map side, its card in the list). */
export function hiPin(i: number | null, fromMap = false) {
  if (!root || lit === i) return;
  lit = i;
  pinLayer.querySelectorAll<HTMLElement>('.pin').forEach((el) =>
    el.classList.toggle('on', i !== null && +el.dataset.i! === i));
  if (fromMap) {
    document.querySelectorAll<HTMLElement>('#list .card').forEach((c) =>
      c.classList.toggle('lit', i !== null && c.dataset.i === String(i)));
  }
}

/** Re-frame after the map column changes size (opening it on a phone). */
export function refit() { fit(); }
