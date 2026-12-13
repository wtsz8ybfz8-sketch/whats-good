/**
 * Lists: the part of What's Good that is for other people.
 *
 * The rule the whole Saved tab now rests on: SAVING IS PRIVATE, A LIST IS WHAT YOU SEND.
 * Before this, the only way to share was "send everything I've saved", so the place you
 * saved for a work lunch went to the friend you were planning a date with. A save is a
 * note to yourself and never leaves the phone by itself. A list is a named, curated
 * selection, made on purpose, and only lists have a Send button.
 *
 * A place can sit in any number of lists, and a list keeps its own copy of each place
 * (name, short key, picture), so tidying your saves never breaks a list you already sent.
 * Lists live on this device. A sent list is a link, so it needs no account to open.
 */

export interface ListItem { name: string; ref?: string; image?: string; sub?: string }
export interface PlaceList {
  id: string;
  title: string;
  items: ListItem[];
  created: number;
  /** Set when the list came from someone else's link and was kept. */
  from?: string;
}

const KEY = 'wg_lists';
export const LISTS_MAX = 40;

export function readLists(): PlaceList[] {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) || '[]');
    if (!Array.isArray(raw)) return [];
    return raw.filter((l) => l && typeof l.id === 'string' && Array.isArray(l.items))
      .map((l) => ({ ...l, title: String(l.title || 'A list').slice(0, 60) }));
  } catch { return []; }
}
function write(lists: PlaceList[]) {
  try { localStorage.setItem(KEY, JSON.stringify(lists.slice(0, LISTS_MAX))); } catch { /* private mode */ }
}
const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

export function makeList(title: string, items: ListItem[] = [], from?: string): PlaceList {
  const list: PlaceList = { id: newId(), title: title.trim().slice(0, 60) || 'A new list', items: dedupe(items), created: Date.now(), from };
  write([list, ...readLists()]);
  return list;
}
function dedupe(items: ListItem[]): ListItem[] {
  const seen = new Set<string>();
  return items.filter((i) => { const k = i.name.toLowerCase(); if (seen.has(k)) return false; seen.add(k); return true; });
}
function update(id: string, fn: (l: PlaceList) => void) {
  const all = readLists();
  const l = all.find((x) => x.id === id);
  if (!l) return;
  fn(l);
  write(all);
}
export const renameList = (id: string, title: string) => update(id, (l) => { l.title = title.trim().slice(0, 60) || l.title; });
export const deleteList = (id: string) => write(readLists().filter((l) => l.id !== id));
export const inList = (l: PlaceList, name: string) => l.items.some((i) => i.name.toLowerCase() === name.toLowerCase());
export function setInList(id: string, item: ListItem, on: boolean) {
  update(id, (l) => {
    l.items = on ? dedupe([...l.items, item]) : l.items.filter((i) => i.name.toLowerCase() !== item.name.toLowerCase());
  });
}
/** How many of your lists a place is in, for the small count on its card. */
export const listsWith = (name: string) => readLists().filter((l) => inList(l, name)).length;

/* ── the picker ─────────────────────────────────────────────────────────────
   One sheet, two directions. From a place: which lists should it be in? From a list:
   which of your saved places belong in it? Ticking is instant and undoable, so there is
   no Save button to forget. */
export interface PickerDeps {
  esc: (s: string) => string;
  phAttrs: (url?: string, name?: string, extra?: string, kind?: string) => string;
  /** The places you have saved, with what we know about each. */
  places: () => ListItem[];
  /** Called after anything changes, so the screen behind can redraw. */
  changed: () => void;
}
let P: PickerDeps;
let el: HTMLElement | null = null;
let back: HTMLElement | null = null;

export function initPicker(deps: PickerDeps) { P = deps; }

function shell(): HTMLElement {
  if (el) return el;
  el = document.createElement('div');
  el.id = 'lpick';
  el.className = 'tsheet';
  el.innerHTML = '<div class="tscrim" data-x></div><div class="tspanel lppanel" role="dialog" aria-modal="true" aria-labelledby="lph"><div id="lpbody"></div></div>';
  document.body.appendChild(el);
  el.querySelector('[data-x]')!.addEventListener('click', closePicker);
  el.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { e.preventDefault(); closePicker(); return; }
    if (e.key !== 'Tab') return;
    const f = [...el!.querySelectorAll<HTMLElement>('button,input')].filter((x) => !x.hidden && x.offsetParent !== null);
    if (!f.length) return;
    const first = f[0], last = f[f.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  });
  return el;
}
function open() {
  back = document.activeElement as HTMLElement | null;
  const s = shell();
  s.classList.add('on');
  document.documentElement.classList.add('locked');
  setTimeout(() => (s.querySelector<HTMLElement>('[data-first]') || s.querySelector<HTMLElement>('input,button'))?.focus({ preventScroll: true }), 40);
}
export function closePicker() {
  if (!el) return;
  el.classList.remove('on');
  document.documentElement.classList.remove('locked');
  P.changed();
  back?.focus({ preventScroll: true });
}

/** From a place: tick the lists it belongs in, or start a new one with it. */
export function pickListsFor(item: ListItem) {
  const e = P.esc;
  const draw = () => {
    const lists = readLists();
    $('lpbody').innerHTML = '<div class="tshead"><div><p class="tsk">Add to a list</p><h2 id="lph">' + e(item.name) + '</h2></div>'
      + '<button type="button" class="tsx" data-done>Done</button></div>'
      + '<p class="tssub">It stays in your saves either way. Lists are what you send.</p>'
      + (lists.length ? '<div class="lprows">' + lists.map((l) => '<label class="lprow"><input type="checkbox" data-l="' + l.id + '"' + (inList(l, item.name) ? ' checked' : '') + '>'
        + '<span><b>' + e(l.title) + '</b><i>' + l.items.length + (l.items.length === 1 ? ' place' : ' places') + (l.from ? ' · from ' + e(l.from) : '') + '</i></span></label>').join('') + '</div>' : '')
      + '<form class="lpnew" data-new><label class="tslbl" for="lpnl">' + (lists.length ? 'Or start a new list' : 'Name your first list') + '</label>'
      + '<div class="lpnewrow"><input id="lpnl" maxlength="60" autocomplete="off" placeholder="Sunday brunch, Mum’s birthday…"' + (lists.length ? '' : ' data-first') + '>'
      + '<button type="submit" class="tssave sm">Start it</button></div></form>';
    wire();
  };
  const wire = () => {
    const b = $('lpbody');
    b.querySelector<HTMLElement>('[data-done]')!.onclick = closePicker;
    b.querySelectorAll<HTMLInputElement>('[data-l]').forEach((c) => (c.onchange = () => setInList(c.dataset.l!, item, c.checked)));
    (b.querySelector('[data-new]') as HTMLFormElement).onsubmit = (ev) => {
      ev.preventDefault();
      const t = ($('lpnl') as HTMLInputElement).value.trim();
      if (!t) { ($('lpnl') as HTMLInputElement).focus(); return; }
      makeList(t, [item]);
      draw();
    };
  };
  shell();
  draw();
  open();
}

/** From a list: tick which saved places belong in it. */
export function pickPlacesFor(id: string) {
  const e = P.esc;
  const l = readLists().find((x) => x.id === id);
  if (!l) return;
  const places = P.places();
  const extra = l.items.filter((i) => !places.some((p) => p.name.toLowerCase() === i.name.toLowerCase()));
  const all = [...places, ...extra];
  shell();
  $('lpbody').innerHTML = '<div class="tshead"><div><p class="tsk">Choose places</p><h2 id="lph">' + e(l.title) + '</h2></div>'
    + '<button type="button" class="tsx" data-done data-first>Done</button></div>'
    + (all.length
      ? '<p class="tssub">Pick from what you’ve saved. Only what you tick goes in this list.</p><div class="lpgrid">'
        + all.map((p, i) => '<label class="lpplace"><input type="checkbox" data-i="' + i + '"' + (inList(l, p.name) ? ' checked' : '') + '>'
          + '<span ' + P.phAttrs(p.image, p.name, 'lpph') + '></span><span class="lpnm"><b>' + e(p.name) + '</b>'
          + (p.sub ? '<i>' + e(p.sub) + '</i>' : '') + '</span></label>').join('') + '</div>'
      : '<p class="tssub">Save a few places first, from a city’s lists or a tip someone sent you. Then come back and pick the ones for this list.</p>');
  const b = $('lpbody');
  b.querySelector<HTMLElement>('[data-done]')!.onclick = closePicker;
  b.querySelectorAll<HTMLInputElement>('[data-i]').forEach((c) => (c.onchange = () => setInList(id, all[Number(c.dataset.i)], c.checked)));
  open();
}

function $(id: string): HTMLElement { return document.getElementById(id)!; }
