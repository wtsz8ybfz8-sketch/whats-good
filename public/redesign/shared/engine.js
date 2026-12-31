/* What's Good redesign engine, shared by The Dial, The Street and The Call.
   One job: given where you are and a mood, return real places nearby, with honest labels.
   Data: /data/<city>.json (Overture Maps Places, refreshed 16 Dec 2026, venues' own photos).
   Nothing here is invented: every label below names the real filter it applies. */

export const CITIES = {
  accra:['Accra',5.5639,-0.1763,'Africa/Accra'],amsterdam:['Amsterdam',52.3714,4.8894,'Europe/Amsterdam'],athens:['Athens',37.9799,23.7324,'Europe/Athens'],auckland:['Auckland',-36.8512,174.7641,'Pacific/Auckland'],austin:['Austin',30.2653,-97.7429,'America/Chicago'],bangalore:['Bangalore',12.9684,77.6028,'Asia/Kolkata'],bangkok:['Bangkok',13.7345,100.5638,'Asia/Bangkok'],barcelona:['Barcelona',41.3853,2.1716,'Europe/Madrid'],berlin:['Berlin',52.5235,13.4003,'Europe/Berlin'],bogota:['Bogotá',4.6609,-74.0564,'America/Bogota'],'buenos-aires':['Buenos Aires',-34.5862,-58.4282,'America/Argentina/Buenos_Aires'],cairo:['Cairo',30.0485,31.2386,'Africa/Cairo'],'cape-town':['Cape Town',-33.9254,18.4157,'Africa/Johannesburg'],chicago:['Chicago',41.888,-87.6309,'America/Chicago'],copenhagen:['Copenhagen',55.6781,12.5781,'Europe/Copenhagen'],delhi:['Delhi',28.6339,77.2171,'Asia/Kolkata'],dubai:['Dubai',25.192,55.275,'Asia/Dubai'],dublin:['Dublin',53.3423,-6.2628,'Europe/Dublin'],durban:['Durban',-29.8345,31.0158,'Africa/Johannesburg'],edinburgh:['Edinburgh',55.9476,-3.1965,'Europe/London'],gqeberha:['Gqeberha',-33.9621,25.6136,'Africa/Johannesburg'],'hong-kong':['Hong Kong',22.3009,114.1721,'Asia/Hong_Kong'],istanbul:['Istanbul',41.0295,28.9756,'Europe/Istanbul'],johannesburg:['Johannesburg',-26.1021,28.0568,'Africa/Johannesburg'],lagos:['Lagos',6.4299,3.4214,'Africa/Lagos'],lima:['Lima',-12.1239,-77.0278,'America/Lima'],lisbon:['Lisbon',38.7134,-9.141,'Europe/Lisbon'],london:['London',51.514,-0.1322,'Europe/London'],'los-angeles':['Los Angeles',34.0688,-118.3009,'America/Los_Angeles'],madrid:['Madrid',40.4181,-3.7024,'Europe/Madrid'],manchester:['Manchester',53.4788,-2.2407,'Europe/London'],marrakech:['Marrakech',31.6282,-7.9946,'Africa/Casablanca'],melbourne:['Melbourne',-37.8154,144.9633,'Australia/Melbourne'],'mexico-city':['Mexico City',19.4209,-99.167,'America/Mexico_City'],miami:['Miami',25.7833,-80.1326,'America/New_York'],milan:['Milan',45.4812,9.2089,'Europe/Rome'],montreal:['Montréal',45.5021,-73.5667,'America/Toronto'],mumbai:['Mumbai',19.0616,72.8301,'Asia/Kolkata'],nairobi:['Nairobi',-1.2829,36.8218,'Africa/Nairobi'],'new-york':['New York',40.7538,-73.9843,'America/New_York'],osaka:['Osaka',34.7028,135.5035,'Asia/Tokyo'],paris:['Paris',48.8667,2.3473,'Europe/Paris'],prague:['Prague',50.0835,14.4269,'Europe/Prague'],pretoria:['Pretoria',-25.7859,28.2805,'Africa/Johannesburg'],'rio-de-janeiro':['Rio de Janeiro',-22.9095,-43.1814,'America/Sao_Paulo'],rome:['Rome',41.9002,12.4823,'Europe/Rome'],'san-francisco':['San Francisco',37.7932,-122.4142,'America/Los_Angeles'],'sao-paulo':['São Paulo',-23.5622,-46.6884,'America/Sao_Paulo'],seoul:['Seoul',37.5214,127.0322,'Asia/Seoul'],singapore:['Singapore',1.2852,103.8459,'Asia/Singapore'],stellenbosch:['Stellenbosch',-33.9379,18.8583,'Africa/Johannesburg'],stockholm:['Stockholm',59.3373,18.0649,'Europe/Stockholm'],sydney:['Sydney',-33.8717,151.2064,'Australia/Sydney'],tokyo:['Tokyo',35.6748,139.7673,'Asia/Tokyo'],toronto:['Toronto',43.6499,-79.3857,'America/Toronto'],vienna:['Vienna',48.205,16.3693,'Europe/Vienna']
};

/* Each mood is a real filter on the venue's category (and, for green plates, its diet tags).
   `line` says exactly what the filter is, so the label can never promise more than the data holds. */
export const MOODS = [
  { id:'morning', name:'Slow morning', short:'Morning', line:'Cafés, bakeries and breakfast rooms', cats:['coffee','cafe','bakery','breakfast','brunch','tea_room','tea_house'] },
  { id:'lunch', name:'Lunch, quickly', short:'Lunch', line:'Delis, noodle bars, tacos, pizza and burgers', cats:['sandwich','deli','delicatessen','noodle','ramen','pizza','burger','taco','poke','bagel','food_court','falafel','kebab','salad'] },
  { id:'dinner', name:'A proper dinner', short:'Dinner', line:'French, Italian, Japanese, seafood and steak kitchens', cats:['french','italian','japanese','sushi','seafood','steak','fine_dining','bistro','mediterranean','spanish','portuguese','greek','korean','peruvian','lebanese','european','argentine','brazilian'] },
  { id:'comfort', name:'Comfort food', short:'Comfort', line:'Indian, Thai, Chinese, Vietnamese, Mexican and Turkish kitchens', cats:['indian','thai','chinese','vietnamese','turkish','malaysian','indonesian','ethiopian','african','mexican','caribbean','persian','moroccan','pakistani','nepalese','sri_lankan','filipino','cantonese','szechuan','dim_sum'] },
  { id:'drink', name:'One good drink', short:'A drink', line:'Cocktail bars, wine bars and lounges', cats:['cocktail','wine_bar','lounge','whisky','champagne','speakeasy','bar'] , exclude:['sports_bar','beer_bar','snack_bar','juice_bar'] },
  { id:'pub', name:'The pub', short:'Pub', line:'Pubs, gastropubs and beer bars', cats:['pub','gastropub','beer','brewery','tavern'] },
  { id:'sweet', name:'Something sweet', short:'Sweet', line:'Dessert, ice cream, gelato and pastry', cats:['dessert','ice_cream','gelato','patisserie','chocolate','cake','donut','creperie','frozen_yogurt'] },
  { id:'green', name:'Green plates', short:'Green', line:'Vegetarian and vegan kitchens, juice bars, and places tagged fully vegan', cats:['vegetarian','vegan','juice','smoothie'], diet:true },
];

export const moodById = (id) => MOODS.find(m => m.id === id) || MOODS[0];

/* ---------- photos: the same trust rules as the live app (src/photoTrust.ts) ---------- */
const fileName = (u) => { try { return decodeURIComponent(new URL(u).pathname.split('/').pop() || ''); } catch { return ''; } };
const STORE = /\/cdn\/shop\/|cdn\.shopify\.com|\/products?\//i;
const FLYER = /(^|[-_ .])(\d+-?for-?\d+|two-?for-?one|bogo|specials?|promos?|promotion|deals?|offers?|flyer|poster|voucher|discount|combo|menus?|price-?list|pricelist|banner|sale|special-?offer|competition|giveaway|hiring|vacancy|closed|notice|qr|off|bill|get)([-_ .]|$)/i;
const SPAM = /gacor|togel|judi|bahis|casino|kasino|1xbet|sbobet|toto-?4d|toto-?macau|slot-?online|situs|maxwin|megabet|bandar/i;
const NOTPLACE = /(^cropped-|(^|[-_ .])(our-?story|history|faqs?|customer-?care|contact(-?us)?|careers?|franchis\w*|logos?|favicon|icon|untitled(-?design)?|awards?|badges?|winners?|recommended|team|staff|opengraph|og-?image|share-?image|chatgpt(-?image)?|dall-?e|midjourney|ai-?generated|type|title|wordmark|symbol|signage|deliveroo|ubereats|btn)([-_ .\d]|$))/i;
const trustedPhoto = (u) => !!u && /^https:\/\//.test(u) && !STORE.test(u) && !SPAM.test(u) && !FLYER.test(fileName(u)) && !NOTPLACE.test(fileName(u)) && !/\.(svg|gif)(\?|$)/i.test(u);

/* ---------- geometry ---------- */
const R = 6371000;
export const metres = (a, b) => {
  const t = Math.PI / 180, dLa = (b.lat - a.lat) * t, dLo = (b.lon - a.lon) * t;
  const h = Math.sin(dLa / 2) ** 2 + Math.cos(a.lat * t) * Math.cos(b.lat * t) * Math.sin(dLo / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
};
export const bearing = (a, b) => {
  const t = Math.PI / 180, y = Math.sin((b.lon - a.lon) * t) * Math.cos(b.lat * t);
  const x = Math.cos(a.lat * t) * Math.sin(b.lat * t) - Math.sin(a.lat * t) * Math.cos(b.lat * t) * Math.cos((b.lon - a.lon) * t);
  return (Math.atan2(y, x) / t + 360) % 360;
};
/* Walking time: straight line x 1.3 for streets, at 80 m a minute. Said as an estimate everywhere it shows. */
export const walkMin = (m) => Math.max(1, Math.round(m * 1.3 / 80));

/* ---------- city clock and opening hours ---------- */
const DAYS = ['Su','Mo','Tu','We','Th','Fr','Sa'];
export function cityNow(tz) {
  const p = new Intl.DateTimeFormat('en-GB', { timeZone: tz, weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date());
  const g = (k) => (p.find(x => x.type === k) || {}).value;
  const wd = ['Sun','Mon','Tue','Wed','Thu','Fri','Sat'].indexOf(g('weekday'));
  return { day: wd < 0 ? new Date().getDay() : wd, mins: (+g('hour')) * 60 + (+g('minute')) };
}
const toMin = (s) => { const [h, m] = s.split(':').map(Number); return h * 60 + (m || 0); };
function expandDays(spec) {
  const out = new Set();
  for (const part of spec.split(',')) {
    const [a, b] = part.split('-').map(s => s.trim());
    const ia = DAYS.indexOf(a), ib = b ? DAYS.indexOf(b) : ia;
    if (ia < 0 || ib < 0) return null;
    for (let i = ia; ; i = (i + 1) % 7) { out.add(i); if (i === ib) break; }
  }
  return out;
}
/* Parses the common OpenStreetMap forms ("Mo-Fr 08:00-17:00; Sa 09:00-14:00", "24/7", "Su off").
   Anything it can't read returns null and the place shows "Hours not listed", never a guess. */
export function parseHours(str) {
  if (!str || typeof str !== 'string') return null;
  if (str.trim() === '24/7') return Array.from({ length: 7 }, () => [[0, 1440]]);
  const week = Array.from({ length: 7 }, () => null);
  for (const rule of str.split(';').map(s => s.trim()).filter(Boolean)) {
    if (/^PH|^SH/.test(rule)) continue;
    const m = rule.match(/^([A-Za-z,\- ]+?)\s+(off|closed|\d.*)$/);
    if (!m) { if (/^\d/.test(rule)) { const all = new Set([0,1,2,3,4,5,6]); apply(all, rule); continue; } return null; }
    const days = expandDays(m[1].replace(/\s/g, ''));
    if (!days) return null;
    if (/off|closed/.test(m[2])) { days.forEach(d => week[d] = []); continue; }
    if (!apply(days, m[2])) return null;
  }
  function apply(days, times) {
    const spans = [];
    for (const t of times.split(',')) {
      const mm = t.trim().match(/^(\d{1,2}:\d{2})-(\d{1,2}:\d{2})\+?$/);
      if (!mm) return false;
      let a = toMin(mm[1]), b = toMin(mm[2]); if (b <= a) b += 1440; spans.push([a, b]);
    }
    days.forEach(d => { week[d] = (week[d] || []).concat(spans); });
    return true;
  }
  return week.some(Boolean) ? week.map(d => d || []) : null;
}
const hhmm = (m) => { m = ((m % 1440) + 1440) % 1440; return String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0'); };
export function openState(week, now) {
  if (!week) return { known: false, open: null, text: 'Hours not listed' };
  const y = (now.day + 6) % 7;
  for (const [a, b] of week[y]) if (b > 1440 && now.mins < b - 1440) return { known: true, open: true, closes: b - 1440, text: 'Open until ' + hhmm(b) };
  const on = week[now.day].filter(([a, b]) => now.mins >= a && now.mins < b).sort((p, q) => q[1] - p[1])[0];
  if (on) return { known: true, open: true, closes: on[1], text: on[1] === 1440 ? 'Open until midnight' : 'Open until ' + hhmm(on[1]) };
  const later = week[now.day].filter(([a]) => a > now.mins).sort((p, q) => p[0] - q[0])[0];
  if (later) return { known: true, open: false, opens: later[0], text: 'Opens at ' + hhmm(later[0]) };
  for (let i = 1; i < 7; i++) { const d = (now.day + i) % 7; if (week[d].length) return { known: true, open: false, text: 'Closed now, opens ' + ['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'][d] + ' ' + hhmm(week[d][0][0]) }; }
  return { known: true, open: false, text: 'Closed' };
}

/* ---------- labels ---------- */
const NICE = { coffee_shop:'Coffee', cafe:'Café', tea_room:'Tea room', bar:'Bar', pub:'Pub', gastropub:'Gastropub', wine_bar:'Wine bar', cocktail_bar:'Cocktail bar', bakery:'Bakery', delicatessen:'Deli', ice_cream_shop:'Ice cream', dessert_shop:'Dessert', breakfast_and_brunch_restaurant:'Breakfast and brunch', steakhouse:'Steakhouse', lounge:'Lounge', beer_bar:'Beer bar', brewery:'Brewery', juice_bar:'Juice bar', smoothie_juice_bar:'Juice bar' };
export const kindLabel = (c) => NICE[c] || (c.replace(/_restaurant$/, '').replace(/_/g, ' ').replace(/^./, s => s.toUpperCase()) + (/_restaurant$/.test(c) ? '' : ''));
const host = (u) => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return ''; } };

function matches(mood, v) {
  const c = v.category || '';
  if (mood.exclude && mood.exclude.includes(c)) return false;
  if (mood.cats.some(k => c === k || c.includes(k))) return true;
  if (mood.diet && v.osm && v.osm['diet:vegan'] === 'only') return true;
  return false;
}

/* ---------- loading a city ---------- */
const cache = new Map();
const tidyAddr = (a) => !a ? '' : a !== a.toUpperCase() ? a : a.toLowerCase().replace(/(^|[\s,(/-])([a-zà-ÿ])/g, (m, p, c) => p + c.toUpperCase());
export async function loadCity(slug) {
  if (cache.has(slug)) return cache.get(slug);
  const p = (async () => {
    const r = await fetch('/data/' + slug + '.json', { cache: 'force-cache' });
    if (!r.ok) throw new Error('city ' + r.status);
    const d = await r.json();
    const vs = d.venues || [];
    const nameCount = new Map(), photoCount = new Map();
    /* brand key: first two words, so "Pizza Hut Restaurants Strand" and "Pizza Hut St James" count as one chain */
    /* pubs keep their exact name: many separate pubs share one (Red Lion, Duke of York) */
    const brand = (v) => {
      const n = v.name.trim().toLowerCase();
      if (/pub/.test(v.category || '')) return n;
      const w = n.replace(/^(the|ye)\s+/, '').split(/[\s,\-]+/);
      return w.slice(0, /^(of|&|and|a|at|e|de|la|le)$/.test(w[1] || '') ? 3 : 2).join(' ');
    };
    for (const v of vs) {
      const n = brand(v); nameCount.set(n, (nameCount.get(n) || 0) + 1);
      if (v.photo) photoCount.set(v.photo, (photoCount.get(v.photo) || 0) + 1);
    }
    const tz = CITIES[slug][3];
    const venues = vs
      .filter(v => (nameCount.get(brand(v)) || 0) < 3)   /* chains with 3+ branches are left out, and the page says so */
      .map(v => {
        const photo = trustedPhoto(v.photo) && (photoCount.get(v.photo) === 1 || v.pf === 's') ? v.photo : null;
        const hoursRaw = (v.osm && v.osm.opening_hours) || v.hours || null;
        return {
          id: v.id, name: v.name.trim(), category: v.category, kind: kindLabel(v.category || 'restaurant'),
          lat: v.lat, lon: v.lon, address: tidyAddr(v.address), phone: v.phone || '', website: v.website || '',
          menu: v.menu || '', books: !!v.bookings, price: ((p) => /^[A-Z]{3}$/.test(p) ? '' : p)(String(v.price || v.spend || '').replace(/\\/g, '').trim()),
          about: (v.about || '').replace(/\s+/g, ' ').trim(), photo, photoFrom: photo ? host(photo) : '',
          week: parseHours(hoursRaw), osm: v.osm || {}, tz,
        };
      });
    return { slug, name: CITIES[slug][0], tz, source: d.source || 'Overture Maps Places', venues, dropped: vs.length - venues.length };
  })();
  cache.set(slug, p);
  p.catch(() => cache.delete(slug));
  return p;
}

/* ---------- where you are ---------- */
export function nearestCity(lat, lon) {
  let best = null, bd = Infinity;
  for (const [slug, c] of Object.entries(CITIES)) { const d = metres({ lat, lon }, { lat: c[1], lon: c[2] }); if (d < bd) { bd = d; best = slug; } }
  return { slug: best, km: bd / 1000 };
}
const KEY = 'wg-redesign-place';
export async function whereAmI() {
  const q = new URLSearchParams(location.search);
  if (q.get('city') && CITIES[q.get('city')]) return { slug: q.get('city'), from: 'centre' };
  try { const s = JSON.parse(localStorage.getItem(KEY) || 'null'); if (s && CITIES[s.slug]) return s; } catch {}
  try {
    const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 2500);
    const r = await fetch('/api/geo', { signal: ctl.signal }); clearTimeout(t);
    if (r.ok) { const g = await r.json(); if (g.lat != null) { const n = nearestCity(g.lat, g.lon); return { slug: n.slug, from: 'centre', guessed: true, far: n.km > 60 }; } }
  } catch {}
  /* No location at all: the city whose clock matches the phone's time zone, else London. */
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const byTz = Object.entries(CITIES).find(([, c]) => c[3] === tz);
  return { slug: byTz ? byTz[0] : 'london', from: 'centre', guessed: true };
}
export function remember(place) { try { localStorage.setItem(KEY, JSON.stringify({ slug: place.slug, from: 'centre' })); } catch {} }

/* Precise location, only when asked. Resolves to {slug, lat, lon, from:'you'} or rejects with a plain reason. */
export function locateMe() {
  return new Promise((ok, no) => {
    if (!navigator.geolocation) return no(new Error('This browser does not share location.'));
    navigator.geolocation.getCurrentPosition(p => {
      const { latitude: lat, longitude: lon } = p.coords; const n = nearestCity(lat, lon);
      if (n.km > 40) return ok({ slug: n.slug, from: 'centre', far: true, km: Math.round(n.km) });
      ok({ slug: n.slug, lat, lon, from: 'you' });
    }, e => no(new Error(e.code === 1 ? 'Location is switched off for this site.' : 'Your location could not be found just now.')), { enableHighAccuracy: false, timeout: 8000, maximumAge: 300000 });
  });
}

/* ---------- the one question: this mood, near here, now ---------- */
export function moodForNow(tz) {
  const h = Math.floor(cityNow(tz).mins / 60);
  return h < 11 ? 'morning' : h < 15 ? 'lunch' : h < 17 ? 'sweet' : h < 22 ? 'dinner' : 'drink';
}

/* Returns places for the mood, nearest first, open ones lifted, never an empty screen:
   if the mood has nothing within 30 minutes, the nearest matches anywhere in the city come back with `wide: true`. */
export function nearby(city, place, moodId, opts = {}) {
  const mood = moodById(moodId), now = cityNow(city.tz);
  const origin = place.from === 'you' ? { lat: place.lat, lon: place.lon } : { lat: CITIES[city.slug][1], lon: CITIES[city.slug][2] };
  const limitMin = opts.within || 20;
  const all = city.venues.filter(v => matches(mood, v)).map(v => {
    const m = metres(origin, v), st = openState(v.week, now);
    return { ...v, m, walk: walkMin(m), bearing: bearing(origin, v), state: st };
  });
  const rank = (v) => v.walk + (v.state.open ? 0 : v.state.known ? 12 : 4) - (v.photo ? 3 : 0) - (v.books ? 1 : 0);
  let list = all.filter(v => v.walk <= limitMin).sort((a, b) => rank(a) - rank(b));
  let wide = false;
  if (list.length < 4) { list = all.filter(v => v.walk <= 30).sort((a, b) => rank(a) - rank(b)); }
  if (list.length < 4) {   /* reach further, but not across the city: an hour's walk at most, else the three nearest */
    const near = all.sort((a, b) => a.m - b.m);
    list = near.filter(v => v.walk <= 60).slice(0, 12);
    if (list.length < 3) list = near.slice(0, 3);
    wide = true;
  }
  return { mood, origin, list: list.slice(0, opts.max || 24), total: all.length, wide, now };
}

/* Counts per mood within 20 minutes, for showing which moods have something before you pick. */
export function moodCounts(city, place) {
  const out = {};
  for (const m of MOODS) out[m.id] = nearby(city, place, m.id, { max: 999 }).list.filter(v => v.walk <= 20).length;
  return out;
}

export const directions = (v) => 'https://www.google.com/maps/dir/?api=1&destination=' + v.lat + ',' + v.lon + '&travelmode=walking';
export const telHref = (p) => 'tel:' + p.replace(/[^\d+]/g, '');
export const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[c]));
export const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
/* "About" text is the venue's own words from its website; trimmed to two sentences and labelled as theirs. */
export const theirWords = (s) => { if (!s) return ''; const parts = s.split(/(?<=[.!?])\s+/).slice(0, 2).join(' '); return parts.length > 220 ? parts.slice(0, 217).replace(/\s\S*$/, '') + '…' : parts; };
