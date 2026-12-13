/**
 * The city's own clock. The app used to read the phone's clock and print the city's zone
 * beside it, so a laptop on UTC showed 18:00 SAST at 20:06 in Cape Town, and Paris "open
 * now" was worked out on South African time. Every "now" in the app comes from here.
 */
const ZONE: Record<string, string> = {
  'cape-town': 'Africa/Johannesburg', johannesburg: 'Africa/Johannesburg', durban: 'Africa/Johannesburg',
  pretoria: 'Africa/Johannesburg', gqeberha: 'Africa/Johannesburg', stellenbosch: 'Africa/Johannesburg',
  london: 'Europe/London', 'new-york': 'America/New_York', lisbon: 'Europe/Lisbon', nairobi: 'Africa/Nairobi',
  melbourne: 'Australia/Melbourne', 'mexico-city': 'America/Mexico_City', tokyo: 'Asia/Tokyo', berlin: 'Europe/Berlin',
  paris: 'Europe/Paris', amsterdam: 'Europe/Amsterdam', barcelona: 'Europe/Madrid', madrid: 'Europe/Madrid',
  rome: 'Europe/Rome', milan: 'Europe/Rome', dublin: 'Europe/Dublin', edinburgh: 'Europe/London',
  manchester: 'Europe/London', copenhagen: 'Europe/Copenhagen', stockholm: 'Europe/Stockholm', vienna: 'Europe/Vienna',
  prague: 'Europe/Prague', istanbul: 'Europe/Istanbul', athens: 'Europe/Athens', dubai: 'Asia/Dubai',
  cairo: 'Africa/Cairo', lagos: 'Africa/Lagos', accra: 'Africa/Accra', marrakech: 'Africa/Casablanca',
  mumbai: 'Asia/Kolkata', delhi: 'Asia/Kolkata', bangalore: 'Asia/Kolkata', singapore: 'Asia/Singapore',
  bangkok: 'Asia/Bangkok', 'hong-kong': 'Asia/Hong_Kong', seoul: 'Asia/Seoul', osaka: 'Asia/Tokyo',
  sydney: 'Australia/Sydney', auckland: 'Pacific/Auckland', 'san-francisco': 'America/Los_Angeles',
  'los-angeles': 'America/Los_Angeles', chicago: 'America/Chicago', toronto: 'America/Toronto',
  montreal: 'America/Toronto', miami: 'America/New_York', austin: 'America/Chicago', 'sao-paulo': 'America/Sao_Paulo',
  'rio-de-janeiro': 'America/Sao_Paulo', 'buenos-aires': 'America/Argentina/Buenos_Aires', bogota: 'America/Bogota',
  lima: 'America/Lima',
  /* Places a reader may type that have no city file but do have an OpenStreetMap fallback. */
  kigali: 'Africa/Kigali', kampala: 'Africa/Kampala', windhoek: 'Africa/Windhoek', harare: 'Africa/Harare',
  lusaka: 'Africa/Lusaka', gaborone: 'Africa/Gaborone', maputo: 'Africa/Maputo', 'addis-ababa': 'Africa/Addis_Ababa',
  'dar-es-salaam': 'Africa/Dar_es_Salaam', zanzibar: 'Africa/Dar_es_Salaam', bloemfontein: 'Africa/Johannesburg',
  'east-london': 'Africa/Johannesburg', polokwane: 'Africa/Johannesburg', mbombela: 'Africa/Johannesburg',
  nelspruit: 'Africa/Johannesburg', pietermaritzburg: 'Africa/Johannesburg', george: 'Africa/Johannesburg',
  knysna: 'Africa/Johannesburg', hermanus: 'Africa/Johannesburg', paarl: 'Africa/Johannesburg',
  franschhoek: 'Africa/Johannesburg', kimberley: 'Africa/Johannesburg', rustenburg: 'Africa/Johannesburg',
  'los-angeles-ca': 'America/Los_Angeles', glasgow: 'Europe/London', birmingham: 'Europe/London', bristol: 'Europe/London',
  brighton: 'Europe/London', liverpool: 'Europe/London', leeds: 'Europe/London', brussels: 'Europe/Brussels',
  zurich: 'Europe/Zurich', munich: 'Europe/Berlin', hamburg: 'Europe/Berlin', porto: 'Europe/Lisbon',
  florence: 'Europe/Rome', naples: 'Europe/Rome', venice: 'Europe/Rome', oslo: 'Europe/Oslo', helsinki: 'Europe/Helsinki',
  warsaw: 'Europe/Warsaw', budapest: 'Europe/Budapest', 'tel-aviv': 'Asia/Jerusalem', doha: 'Asia/Qatar',
  'abu-dhabi': 'Asia/Dubai', 'kuala-lumpur': 'Asia/Kuala_Lumpur', jakarta: 'Asia/Jakarta', bali: 'Asia/Makassar',
  manila: 'Asia/Manila', taipei: 'Asia/Taipei', shanghai: 'Asia/Shanghai', beijing: 'Asia/Shanghai',
  'ho-chi-minh-city': 'Asia/Ho_Chi_Minh', hanoi: 'Asia/Bangkok', perth: 'Australia/Perth', brisbane: 'Australia/Brisbane',
  vancouver: 'America/Vancouver', seattle: 'America/Los_Angeles', boston: 'America/New_York', washington: 'America/New_York',
  'new-orleans': 'America/Chicago', denver: 'America/Denver', santiago: 'America/Santiago', havana: 'America/Havana',
};

const slugOf = (city: string) => city.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
  .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

function browserZone(): string {
  try { return Intl.DateTimeFormat().resolvedOptions().timeZone || ''; } catch { return ''; }
}

/** The IANA zone for a city name or file slug. Unknown → the phone's own zone, flagged. */
export function zoneFor(city: string): { zone: string; known: boolean } {
  const s = slugOf(city);
  if (ZONE[s]) return { zone: ZONE[s], known: true };
  const b = browserZone();
  const leaf = slugOf((b.split('/').pop() || '').replace(/_/g, ' '));
  return { zone: b, known: !!leaf && leaf === s };
}

/** Wall-clock parts in a zone: hour, minute and weekday (0 = Sunday). */
export function nowIn(zone: string, at = new Date()): { h: number; m: number; dow: number } {
  try {
    const parts = new Intl.DateTimeFormat('en-GB', { timeZone: zone || undefined, hour: '2-digit', minute: '2-digit', weekday: 'short', hourCycle: 'h23' })
      .formatToParts(at);
    const get = (t: string) => parts.find((p) => p.type === t)?.value || '';
    const dow = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(get('weekday'));
    return { h: +get('hour') % 24, m: +get('minute'), dow: dow < 0 ? at.getDay() : dow };
  } catch {
    return { h: at.getHours(), m: at.getMinutes(), dow: at.getDay() };
  }
}

/** A Date whose local getters (getHours, getDay, getDate) read as the city's wall clock. */
export function wallDate(zone: string, at = new Date()): Date {
  try {
    const p = new Intl.DateTimeFormat('en-GB', { timeZone: zone || undefined, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' })
      .formatToParts(at);
    const g = (t: string) => +(p.find((x) => x.type === t)?.value || 0);
    return new Date(g('year'), g('month') - 1, g('day'), g('hour') % 24, g('minute'), g('second'));
  } catch { return new Date(at); }
}

/** The zone's short name as people read it ("SAST", "CET", "GMT+3"). Curated wins. */
export function zoneLabel(zone: string, curated?: string): string {
  if (curated) return curated;
  try {
    const p = new Intl.DateTimeFormat('en-GB', { timeZone: zone, timeZoneName: 'short' }).formatToParts(new Date());
    return p.find((x) => x.type === 'timeZoneName')?.value || '';
  } catch { return ''; }
}

export const cityNow = (city: string) => nowIn(zoneFor(city).zone);
