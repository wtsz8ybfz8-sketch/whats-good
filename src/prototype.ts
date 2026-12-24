/**
 * docs/design/occasion-prototype.html — its <script> block, as the application.
 *
 * The prototype IS the product now. Its markup lives verbatim in index.html, its CSS
 * verbatim in prototype.css, and its logic verbatim below. Every structure the prototype
 * had — the four tabs, the three periods, the six occasions per period per tab, the
 * sliding time pill, the freeform parse line, the area chips, the sliders, the results
 * column, the venue detail with its gallery/facts/hours/socials, the Saved email gate —
 * is here and working.
 *
 * WHAT IS DIFFERENT, AND ONLY THIS:
 *
 * 1. Venues are REAL. `NAMES`/`BLURB` were fourteen invented restaurants; the results
 *    column and the detail view now come from Google Places via `fetchVenues`, using the
 *    key this project already pays for.
 * 2. Photographs are REAL. `.ph` panels were procedural gradients standing in for
 *    photography. They now carry Places photos, and fall back to the prototype's own
 *    neutral panel when Google has no image for a venue.
 * 3. Recipes are REAL, lifted server-side from publishers' own schema.org Recipe JSON-LD
 *    (see api/recipes.ts) — keyless, unlimited, with the publisher's own photography.
 * 4. Two invented-fact blocks are rendered ONLY from confirmed data, and omitted
 *    entirely when it is absent, rather than being filled in: the "Known for" dish list
 *    (the prototype hardcoded four dishes WITH PRICES) and the "Plan B" line (the
 *    prototype asserted "usually full by 20:00" about places it invented). A fake price
 *    sends someone across town for something that does not exist — that is the one rule
 *    in this codebase that outranks matching the prototype pixel for pixel, and the
 *    prototype's own note calls its content "illustrative only".
 */
import './prototype.css';
import { fetchVenues, detectCityFromCoords } from './placesService';
/*
 * The app reads numbers to a person, so it never serialises one by hand.
 *
 * `toFixed` is a serialiser: it always emits a `.` and always pads to a fixed width.
 * The distance readout under the slider said "2.0 km" to every reader on earth,
 * including the half who write "2,0", and it said kilometres to readers who think in
 * miles. Both of these helpers already existed in locale.ts, fully tested — nothing
 * imported them, which is the only reason the bug survived (CLAUDE.md §6).
 */
import { formatDistance, formatQuantity } from './locale';
import { initTable, tableOwnsPop } from './table';
import { ratingRef, countsFor, cached, rate, cardLine, pageLine } from './ratings';
import {
  isAuthConfigured, sendMagicLink, captureSessionFromUrl, restoreSession, signOut,
  takeAuthErrorFromUrl,
  signInWithGoogle,
  type AuthSession,
} from './auth';
import {
  readLocal, writeLocal, addRemote, removeRemote, mergeLocalIntoRemote,
  readDetails, rememberDetail, type SavedDetail,
} from './savedStore';
import type { Venue } from './venue';
import {
  placePath, parsePlacePath, placeRef, venuesByRef, refByName, fileFor, CITY_NAMES,
  cityAt, fetchCityVenues,
} from './cityData';

/* ── verbatim: brand glyph paths ─────────────────────────────────────────────── */
const IG = "M7.0301.084c-1.2768.0602-2.1487.264-2.911.5634-.7888.3075-1.4575.72-2.1228 1.3877-.6652.6677-1.075 1.3368-1.3802 2.127-.2954.7638-.4956 1.6365-.552 2.914-.0564 1.2775-.0689 1.6882-.0626 4.947.0062 3.2586.0206 3.6671.0825 4.9473.061 1.2765.264 2.1482.5635 2.9107.308.7889.72 1.4573 1.388 2.1228.6679.6655 1.3365 1.0743 2.1285 1.38.7632.295 1.6361.4961 2.9134.552 1.2773.056 1.6884.069 4.9462.0627 3.2578-.0062 3.668-.0207 4.9478-.0814 1.28-.0607 2.147-.2652 2.9098-.5633.7889-.3086 1.4578-.72 2.1228-1.3881.665-.6682 1.0745-1.3378 1.3795-2.1284.2957-.7632.4966-1.636.552-2.9124.056-1.2809.0692-1.6898.063-4.948-.0063-3.2583-.021-3.6668-.0817-4.9465-.0607-1.2797-.264-2.1487-.5633-2.9117-.3084-.7889-.72-1.4568-1.3876-2.1228C21.2982 1.33 20.628.9208 19.8378.6165 19.074.321 18.2017.1197 16.9244.0645 15.6471.0093 15.236-.005 11.977.0014 8.718.0076 8.31.0215 7.0301.0839m.1402 21.6932c-1.17-.0509-1.8053-.2453-2.2287-.408-.5606-.216-.96-.4771-1.3819-.895-.422-.4178-.6811-.8186-.9-1.378-.1644-.4234-.3624-1.058-.4171-2.228-.0595-1.2645-.072-1.6442-.079-4.848-.007-3.2037.0053-3.583.0607-4.848.05-1.169.2456-1.805.408-2.2282.216-.5613.4762-.96.895-1.3816.4188-.4217.8184-.6814 1.3783-.9003.423-.1651 1.0575-.3614 2.227-.4171 1.2655-.06 1.6447-.072 4.848-.079 3.2033-.007 3.5835.005 4.8495.0608 1.169.0508 1.8053.2445 2.228.408.5608.216.96.4754 1.3816.895.4217.4194.6816.8176.9005 1.3787.1653.4217.3617 1.056.4169 2.2263.0602 1.2655.0739 1.645.0796 4.848.0058 3.203-.0055 3.5834-.061 4.848-.051 1.17-.245 1.8055-.408 2.2294-.216.5604-.4763.96-.8954 1.3814-.419.4215-.8181.6811-1.3783.9-.4224.1649-1.0577.3617-2.2262.4174-1.2656.0595-1.6448.072-4.8493.079-3.2045.007-3.5825-.006-4.848-.0608M16.953 5.5864A1.44 1.44 0 1 0 18.39 4.144a1.44 1.44 0 0 0-1.437 1.4424M5.8385 12.012c.0067 3.4032 2.7706 6.1557 6.173 6.1493 3.4026-.0065 6.157-2.7701 6.1506-6.1733-.0065-3.4032-2.771-6.1565-6.174-6.1498-3.403.0067-6.156 2.771-6.1496 6.1738M8 12.0077a4 4 0 1 1 4.008 3.9921A3.9996 3.9996 0 0 1 8 12.0077";
const WA = "M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413Z";
const GM = "M19.527 4.799c1.212 2.608.937 5.678-.405 8.173-1.101 2.047-2.744 3.74-4.098 5.614-.619.858-1.244 1.75-1.669 2.727-.141.325-.263.658-.383.992-.121.333-.224.673-.34 1.008-.109.314-.236.684-.627.687h-.007c-.466-.001-.579-.53-.695-.887-.284-.874-.581-1.713-1.019-2.525-.51-.944-1.145-1.817-1.79-2.671L19.527 4.799zM8.545 7.705l-3.959 4.707c.724 1.54 1.821 2.863 2.871 4.18.247.31.494.622.737.936l4.984-5.925-.029.01c-1.741.601-3.691-.291-4.392-1.987a3.377 3.377 0 0 1-.209-.716c-.063-.437-.077-.761-.004-1.198l.001-.007zM5.492 3.149l-.003.004c-1.947 2.466-2.281 5.88-1.117 8.77l4.785-5.689-.058-.05-3.607-3.035zM14.661.436l-3.838 4.563a.295.295 0 0 1 .027-.01c1.6-.551 3.403.15 4.22 1.626.176.319.323.683.377 1.045.068.446.085.773.012 1.22l-.003.016 3.836-4.561A8.382 8.382 0 0 0 14.67.439l-.009-.003zM9.466 5.868L14.162.285l-.047-.012A8.31 8.31 0 0 0 11.986 0a8.439 8.439 0 0 0-6.169 2.766l-.016.018 3.665 3.084z";
const TA = "M12.006 4.295c-2.67 0-5.338.784-7.645 2.353H0l1.963 2.135a5.997 5.997 0 0 0 4.04 10.43 5.976 5.976 0 0 0 4.075-1.6L12 19.705l1.922-2.09a5.972 5.972 0 0 0 4.072 1.598 6 6 0 0 0 6-5.998 5.982 5.982 0 0 0-1.957-4.432L24 6.648h-4.35a13.573 13.573 0 0 0-7.644-2.353zM12 6.255c1.531 0 3.063.303 4.504.903C13.943 8.138 12 10.43 12 13.1c0-2.671-1.942-4.962-4.504-5.942A11.72 11.72 0 0 1 12 6.256zM6.002 9.157a4.059 4.059 0 1 1 0 8.118 4.059 4.059 0 0 1 0-8.118zm11.992.002a4.057 4.057 0 1 1 .003 8.115 4.057 4.057 0 0 1-.003-8.115zm-11.992 1.93a2.128 2.128 0 0 0 0 4.256 2.128 2.128 0 0 0 0-4.256zm11.992 0a2.128 2.128 0 0 0 0 4.256 2.128 2.128 0 0 0 0-4.256z";

/* ── verbatim: icon set ──────────────────────────────────────────────────────── */
const I: Record<string, string> = {
  cup: '<path d="M4 8h13v5a5 5 0 0 1-10 0V8Z"/><path d="M17 9h2.5a2.5 2.5 0 0 1 0 5H17"/><path d="M6 4c0-.8.8-1 .8-2M10 4c0-.8.8-1 .8-2"/>',
  laptop: '<rect x="4" y="5" width="16" height="10" rx="1.5"/><path d="M2 19h20"/>',
  bowl: '<path d="M3 11h18a9 9 0 0 1-18 0Z"/><path d="M8 7c0-1 1-1.4 1-2.4S8 3 8 3M12 6.5c0-1 1-1.4 1-2.4S12 2.6 12 2.6"/>',
  candle: '<path d="M8 21h8M12 21v-6"/><path d="M9 9.5C9 12 10.3 15 12 15s3-3 3-5.5S12.8 4 12 3c-.8 1-3 4-3 6.5Z"/>',
  spark: '<path d="M12 3v6M12 15v6M3 12h6M15 12h6"/><path d="m6.7 6.7 3 3M14.3 14.3l3 3M17.3 6.7l-3 3M9.7 14.3l-3 3"/>',
  moon: '<path d="M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5Z"/>',
  sun: '<circle cx="12" cy="12" r="4.2"/><path d="M12 2.5v2.2M12 19.3v2.2M2.5 12h2.2M19.3 12h2.2M5.2 5.2l1.6 1.6M17.2 17.2l1.6 1.6M18.8 5.2l-1.6 1.6M6.8 17.2l-1.6 1.6"/>',
  shop: '<path d="M4 9h16v11H4z"/><path d="M3 9l1.5-5h15L21 9"/><path d="M9 20v-6h6v6"/>',
  seed: '<path d="M12 20v-7"/><path d="M12 13c0-3.9 3.1-7 7-7 0 3.9-3.1 7-7 7Z"/><path d="M12 15c0-2.8-2.2-5-5-5 0 2.8 2.2 5 5 5Z"/>',
  glass: '<path d="M5 4h14l-7 8z"/><path d="M12 12v7M8.5 19h7"/>',
  kids: '<circle cx="9" cy="7" r="3"/><path d="M3 20c0-3.3 2.7-6 6-6s6 2.7 6 6"/><circle cx="17" cy="11" r="2.2"/><path d="M14.5 20c0-2 1.1-3.5 2.5-3.5s2.5 1.5 2.5 3.5"/>',
  wallet: '<rect x="3" y="6" width="18" height="13" rx="2"/><path d="M3 10h18"/><circle cx="17" cy="14.5" r="1.2"/>',
  sundown: '<path d="M3 19h18M6.5 19a5.5 5.5 0 0 1 11 0"/><path d="M12 4v2.5M4.9 7.4l1.8 1.8M19.1 7.4l-1.8 1.8"/>',
  fire: '<path d="M12 21c3.3 0 6-2.4 6-5.5 0-4-4-5.5-3-9.5-3 1-6 4.2-6 8 0 1.2.5 2.3 1.3 3-.2-2 .7-3.5 1.7-4.3-.6 3 3 3.6 3 6.3 0 1-.9 2-2 2Z"/>',
  plate: '<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="4"/>',
  note2: '<path d="M9 18V5l10-2v13"/><circle cx="6.5" cy="18" r="2.5"/><circle cx="16.5" cy="16" r="2.5"/>',
  disco: '<circle cx="12" cy="13" r="6.5"/><path d="M12 6.5V3"/><path d="M5.5 13h13M12 6.5c2 2 2 11 0 13M12 6.5c-2 2-2 11 0 13"/>',
  roof: '<path d="M3 20h18"/><path d="M5 20V9l7-5 7 5v11"/><path d="M10 20v-5h4v5"/>',
  quiet: '<path d="M4 8h4l5-4v16l-5-4H4z"/><path d="M17 9.5a4 4 0 0 1 0 5"/>',
  pot: '<path d="M4 9h16v7a4 4 0 0 1-4 4H8a4 4 0 0 1-4-4V9Z"/><path d="M2 11h2M20 11h2M9 5.5c0-1 1-1.3 1-2.3M14 5.5c0-1 1-1.3 1-2.3"/>',
  knife: '<path d="M4 20 20 4"/><path d="M14 4h6v6"/><path d="M4 14v6h6"/>',
  clock2: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 1.8"/>',
  leaf: '<path d="M4 20c0-8 6-14 16-14 0 10-6 14-16 14Z"/><path d="M9 15c1.5-3 4-5 7-6"/>',
  book: '<path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v15H6.5A2.5 2.5 0 0 0 4 20.5Z"/><path d="M4 5.5v15"/>',
  heart: '<path d="M12 20s-7-4.5-7-9.5A3.9 3.9 0 0 1 12 7a3.9 3.9 0 0 1 7 3.5C19 15.5 12 20 12 20Z"/>',
  star: '<path d="m12 3.5 2.6 5.6 6 .8-4.4 4.2 1.1 6-5.3-2.9-5.3 2.9 1.1-6L3.4 9.9l6-.8Z"/>',
};

/* ── verbatim: cities, their local words and their neighbourhoods ────────────── */
const CITY: Record<string, { tz: string; areas: string[]; v: Record<string, string> }> = {
  'Cape Town': {
    tz: 'SAST', areas: ['Sea Point', 'Long Street', 'City Bowl', 'Woodstock', 'V&A', 'Observatory'],
    v: { coffee: 'Coffee & a laptop', brunch: 'Slow morning', cheap: 'Cheap & cheerful', drinks: 'Sundowners', local: 'Neighbourhood', lunchdeal: 'Quick lunch', fire: 'Braai', late: 'Late night', happy: 'Sundowner specials' },
  },
  London: {
    tz: 'GMT', areas: ['Soho', 'Shoreditch', 'Peckham', 'Borough', 'Hackney', 'Marylebone'],
    v: { coffee: 'Coffee & a laptop', brunch: 'Slow morning', cheap: 'Cheap & cheerful', drinks: 'After work', local: 'Local', lunchdeal: 'Long lunch', fire: 'Sunday roast', late: 'Late night', happy: 'Happy hour' },
  },
  Paris: {
    tz: 'CET', areas: ['Le Marais', 'Belleville', 'Pigalle', 'Canal St-Martin', 'Bastille', 'Montmartre'],
    v: { coffee: 'Café & travail', brunch: 'Matinée tranquille', cheap: 'Petits prix', drinks: 'Apéro', local: 'Le quartier', lunchdeal: 'Formule midi', fire: 'Terrasse', late: 'Service tardif', happy: "L'apéro" },
  },
  'New York': {
    tz: 'EST', areas: ['Lower East Side', 'Williamsburg', 'West Village', 'Harlem', 'Astoria', 'Bed-Stuy'],
    v: { coffee: 'Coffee & a laptop', brunch: 'Slow morning', cheap: 'Cheap & cheerful', drinks: 'Happy hour', local: 'The neighborhood', lunchdeal: 'Quick lunch', fire: 'Sunday spread', late: 'Late slice', happy: 'Happy hour' },
  },
};

/* ── verbatim: occasion glyph + one-line description ─────────────────────────── */
const D: Record<string, [string, string]> = {
  coffee: ['laptop', 'Wifi, a plug, no rush'], brunch: ['cup', 'Eggs, sun, nowhere to be'],
  cheap: ['wallet', 'Cheap, and still good'], drinks: ['sundown', 'Eat later, maybe'],
  local: ['shop', 'Close, easy, reliable'], lunchdeal: ['plate', 'On the board today'],
  fire: ['fire', 'Long, slow, outdoors'], late: ['moon', "Kitchen's still open"],
  comfort: ['bowl', 'Warm, filling, no fuss'], date: ['candle', 'Low light, worth dressing up'],
  celebrate: ['spark', 'Push the boat out'], nu: ['seed', 'Opened this year'],
  family: ['kids', 'Loud is fine here'], happy: ['clock2', 'On now, ends soon'],
  cocktails: ['glass', 'Made by someone who can'], live: ['note2', 'Playing tonight'],
  dance: ['disco', 'Late, loud, no seats'], quietdrink: ['quiet', 'You can hear each other'],
  roof: ['roof', 'Outside, up high'],
  quick30: ['clock2', 'On the table in 30'], onepot: ['pot', 'One pan, one wash-up'],
  pantry: ['knife', "From what you've got"], veg: ['leaf', 'No meat, no effort'],
  batch: ['plate', 'Cook once, eat thrice'], baking: ['fire', 'Weekend project'],
  recent: ['clock2', 'Seen lately'], loved: ['heart', 'You saved these'],
  lists: ['book', 'Your lists'], been: ['star', 'Been and rated'],
  /* Every line below states the REAL filter, not a mood. Where the tile is a Google
     category it names the category; where it is a phrase (rooftop, live music, dancing)
     it says so, because those three cannot be enforced and must not pretend to be. */
  breakfast: ['cup', 'Breakfast places'], bakery: ['plate', 'Bread, pastry, cake'],
  juice: ['leaf', 'Juice and smoothies'], tea: ['cup', 'Tea houses'],
  deli: ['knife', 'Counter, not a table'], diner: ['plate', 'All-day, no fuss'],
  bistro: ['candle', 'Small, French-ish'], foodcourt: ['shop', 'Many kitchens, one room'],
  buffet: ['plate', 'Help yourself'], steak: ['knife', 'Steakhouses'],
  seafood: ['plate', 'Seafood kitchens'], tapas: ['plate', 'Small plates to share'],
  pizza: ['plate', 'Pizzerias'], sushi: ['plate', 'Sushi counters'],
  ramen: ['bowl', 'Ramen shops'], burger: ['plate', 'Burger joints'],
  vegan: ['leaf', 'Fully vegan kitchens'], halal: ['plate', 'Halal kitchens'],
  dessert: ['spark', 'Dessert and pudding'], icecream: ['spark', 'Ice cream'],
  wine: ['glass', 'Wine bars'], beer: ['glass', 'Beer gardens'], pub: ['glass', 'Pubs'],
  sports: ['disco', "It'll be on"], gastropub: ['glass', 'A pub that cooks'],
  chicken: ['plate', 'Chicken dishes'], beef: ['plate', 'Beef dishes'],
  fish: ['plate', 'Fish dishes'], pasta: ['bowl', 'Pasta dishes'],
  rice: ['bowl', 'Rice dishes'], noodles: ['bowl', 'Noodle dishes'],
  curry: ['pot', 'Curries'], stew: ['pot', 'Stews'], soup: ['bowl', 'Soups'],
  salad: ['leaf', 'Salads'], bread: ['fire', 'Breads'], pie: ['plate', 'Pies'],
  cake: ['fire', 'Cakes'],
};

/**
 * WHAT AN OCCASION ACTUALLY IS.
 *
 * It used to be a STRING handed to Text Search. `QUERY.local` was "neighbourhood
 * restaurant", which returned a cafe with "Neighbour" in its NAME; `QUERY.family` was
 * "family friendly restaurant", which is not a thing Google records, so it matched on
 * words in reviews and names and returned anything. The tile looked like a filter and
 * behaved like a guess. That is what "random locations" and "why am I still seeing with
 * the kids" describe, and both were true.
 *
 * Read this session, primary sources: Google Places API (New) — Place Types, Table A
 * (developers.google.com/maps/documentation/places/web-service/place-types) and Text
 * Search (New) request body (.../web-service/text-search). Table A carries, as real
 * first-class types: brunch_restaurant, breakfast_restaurant, coffee_shop, bakery,
 * fine_dining_restaurant, family_restaurant, vegan_restaurant, vegetarian_restaurant,
 * steak_house, barbecue_restaurant, seafood_restaurant, dessert_shop, ice_cream_shop,
 * cocktail_bar, wine_bar, sports_bar, irish_pub, pub, gastropub, beer_garden, lounge_bar,
 * tea_house, juice_shop, diner, bistro, deli, sandwich_shop, buffet_restaurant,
 * food_court, pizza_restaurant, sushi_restaurant, ramen_restaurant, hamburger_restaurant,
 * tapas_restaurant, halal_restaurant. Text Search accepts `includedType` with
 * `strictTypeFiltering`, and `openNow`.
 *
 * So every tile is now exactly one of two honest things:
 *   `type`  — a hard, Google-ENFORCED category. The tile cannot lie.
 *   `q`     — a phrase, used ONLY where Table A has no type for the idea (a rooftop is
 *             not a Google category). Marked as such, so the two are never confused.
 * Plus `openNow`, which is a real request field rather than an adjective.
 */
interface Occasion {
  /** Table A type. When present the result set is strictly filtered to it. */
  type?: string;
  /** Free text. Only for ideas Table A genuinely does not model. */
  q?: string;
  /** The real `openNow` request field. */
  openNow?: boolean;
  /** Bars rather than restaurants — changes the phrasing of the query. */
  bar?: boolean;
}

const OCC: Record<string, Occasion> = {
  /* Morning */
  brunch: { type: 'brunch_restaurant' },
  breakfast: { type: 'breakfast_restaurant' },
  coffee: { type: 'coffee_shop' },
  bakery: { type: 'bakery' },
  juice: { type: 'juice_shop' },
  tea: { type: 'tea_house' },
  /* Daytime */
  lunchdeal: { type: 'sandwich_shop' },
  deli: { type: 'deli' },
  diner: { type: 'diner' },
  bistro: { type: 'bistro' },
  foodcourt: { type: 'food_court' },
  buffet: { type: 'buffet_restaurant' },
  /* Evening */
  celebrate: { type: 'fine_dining_restaurant' },
  steak: { type: 'steak_house' },
  seafood: { type: 'seafood_restaurant' },
  fire: { type: 'barbecue_restaurant' },
  tapas: { type: 'tapas_restaurant' },
  family: { type: 'family_restaurant' },
  pizza: { type: 'pizza_restaurant' },
  sushi: { type: 'sushi_restaurant' },
  ramen: { type: 'ramen_restaurant' },
  burger: { type: 'hamburger_restaurant' },
  veg: { type: 'vegetarian_restaurant' },
  vegan: { type: 'vegan_restaurant' },
  halal: { type: 'halal_restaurant' },
  dessert: { type: 'dessert_shop' },
  icecream: { type: 'ice_cream_shop' },
  /* Drinks */
  drinks: { type: 'bar', bar: true },
  cocktails: { type: 'cocktail_bar', bar: true },
  wine: { type: 'wine_bar', bar: true },
  beer: { type: 'beer_garden', bar: true },
  pub: { type: 'pub', bar: true },
  sports: { type: 'sports_bar', bar: true },
  gastropub: { type: 'gastropub', bar: true },
  quietdrink: { type: 'lounge_bar', bar: true },
  /* "Open right now" is not a category, it is a request field — and these are the only
     two tiles allowed to claim it. */
  late: { type: 'restaurant', openNow: true },
  happy: { type: 'bar', openNow: true, bar: true },
  /* The only phrases left. Table A has no rooftop, no live music, no nightclub-as-food,
     and no "opened this year" — so these say what they are and nothing more. */
  roof: { q: 'rooftop bar', bar: true },
  live: { q: 'live music venue', bar: true },
  dance: { q: 'nightclub', bar: true },
  local: { type: 'restaurant' },
  cheap: { type: 'restaurant' },
  comfort: { type: 'restaurant' },
  date: { type: 'restaurant' },
  nu: { type: 'restaurant' },
};

/** Which occasions are bars rather than restaurants — drives `fetchVenues`' phrasing. */
const BAR_KEYS = new Set(Object.keys(OCC).filter((k) => OCC[k].bar));

/* ── verbatim: tabs, their heroes, their periods and their occasions ─────────── */
const TABS = [
  {
    k: 'eat', n: 'Out', h: "What's <em>good</em> right now?", s: 'Pick the occasion, or just tell us what you\'re after.',
    /* THE WHOLE SET, always reachable. Six tiles per time-of-day period meant that at
       14:00 there was NO route to Brunch — the tile existed only in the 05–11 period and
       nothing on the screen could reach it. The user wanted brunch and the app had no
       way to be asked. The period now decides the ORDER; it never decides the menu. */
    all: ['brunch', 'breakfast', 'coffee', 'bakery', 'lunchdeal', 'deli', 'diner',
      'bistro', 'local', 'cheap', 'pizza', 'burger', 'sushi', 'ramen', 'seafood',
      'steak', 'fire', 'tapas', 'veg', 'vegan', 'halal', 'buffet', 'foodcourt',
      'dessert', 'icecream', 'juice', 'tea', 'family', 'celebrate', 'date', 'comfort',
      'nu', 'late'],
    per: [{ k: 'am', n: 'Morning', t: '05–11', keys: ['brunch', 'breakfast', 'coffee', 'bakery', 'juice', 'local'] },
      { k: 'mid', n: 'Midday', t: '11–17', keys: ['lunchdeal', 'local', 'fire', 'cheap', 'family', 'coffee'] },
      { k: 'pm', n: 'Evening', t: '17–late', keys: ['date', 'comfort', 'drinks', 'celebrate', 'local', 'late'] }],
  },
  {
    k: 'cook', n: 'Stay in', h: "What's <em>good</em> to cook?", s: "By how much time and effort you've actually got.",
    /* These six and ONLY these six: `api/recipes.ts` keys its curated corpus on exactly
       these strings and answers 400 "Unknown occasion" for anything else. Changing them
       here without changing the corpus would take the whole Cook tab offline. What
       changes is reachability — all six now appear under every period instead of a
       reshuffled subset. */
    all: ['quick30', 'onepot', 'pantry', 'veg', 'batch', 'baking'],
    per: [{ k: 'am', n: 'Breakfast', t: '05–11', keys: ['quick30', 'baking', 'pantry'] },
      { k: 'mid', n: 'Lunch', t: '11–17', keys: ['quick30', 'pantry', 'veg'] },
      { k: 'pm', n: 'Dinner', t: '17–late', keys: ['onepot', 'batch', 'veg'] }],
  },
  {
    k: 'out', n: 'Happy hour', h: "Where's <em>good</em> tonight?", s: 'Same idea, different night. Pick the kind of evening.',
    all: ['drinks', 'cocktails', 'wine', 'beer', 'pub', 'gastropub', 'sports',
      'quietdrink', 'roof', 'live', 'dance', 'happy', 'late'],
    per: [{ k: 'am', n: 'Early', t: '12–17', keys: ['quietdrink', 'wine', 'roof', 'pub', 'gastropub', 'beer'] },
      { k: 'mid', n: 'Sundown', t: '17–21', keys: ['happy', 'drinks', 'roof', 'cocktails', 'live', 'quietdrink'] },
      { k: 'pm', n: 'Late', t: '21–late', keys: ['cocktails', 'late', 'live', 'drinks', 'dance', 'quietdrink'] }],
  },
  {
    k: 'saved', n: 'Saved', h: 'What you <em>kept</em>.', s: 'The places you keep for yourself, and the lists you make to send.',
    per: [{ k: 'am', n: 'Recent', t: '7 days', keys: ['recent', 'loved', 'lists', 'been', 'local', 'nu'] },
      { k: 'mid', n: 'Lists', t: 'all', keys: ['lists', 'loved', 'been', 'recent', 'local', 'nu'] },
      { k: 'pm', n: 'Been', t: 'history', keys: ['been', 'loved', 'lists', 'recent', 'local', 'nu'] }],
  },
];

/* ── verbatim: freeform intent parsing ───────────────────────────────────────── */
const RULES: [RegExp, { occ: string; price?: number; note: string }][] = [
  [/stag|bachelor|hen|bucks/i, { occ: 'drinks', note: 'drinks · late' }],
  [/hotel/i, { occ: 'cocktails', note: 'hotel bars' }],
  [/park|garden|outside|outdoor|terrace/i, { occ: 'local', note: 'outdoor seating' }],
  [/vegan|vegetarian|plant/i, { occ: 'veg', note: 'vegan · vegetarian' }],
  [/ramen|noodle|sushi|japanese/i, { occ: 'comfort', note: 'japanese' }],
  [/cheap|budget|broke|affordable/i, { occ: 'cheap', price: 0, note: 'low spend' }],
  [/birthday|anniversary|celebrat/i, { occ: 'celebrate', note: 'celebrating' }],
  [/quiet|talk|catch up/i, { occ: 'quietdrink', note: 'quiet enough to talk' }],
  [/late|after midnight|2am/i, { occ: 'late', note: 'open late' }],
  [/kid|child|family|baby/i, { occ: 'family', note: 'family friendly' }],
  [/date|romantic/i, { occ: 'date', note: 'date night' }],
  [/work|laptop|wifi/i, { occ: 'coffee', note: 'laptop friendly' }],
  [/coffee|espresso|flat white|latte|cappuccino|cortado/i, { occ: 'coffee', note: 'coffee' }],
];

const $ = (id: string) => document.getElementById(id)!;
const LS = {
  get: (k: string) => { try { return JSON.parse(localStorage.getItem('wg_' + k) || 'null'); } catch { return null; } },
  set: (k: string, v: unknown) => { try { localStorage.setItem('wg_' + k, JSON.stringify(v)); } catch { /* private mode */ } },
};
/* The list on screen. Its BACKING STORE depends on whether anyone is signed in: this
   browser's localStorage when they are not, their account when they are (see
   savedStore.ts). The variable is the same either way so every Save button stays one
   line of code. */
const saved: { places: string[]; recipes: string[] } = readLocal();
/** Null until a session is restored or a magic link is followed. */
const LOOKING = '<div class="lsk" role="status"><span class="visually-hidden">Looking…</span><i class="lsk-pick"></i><i></i><i></i><i></i></div>';
let session: AuthSession | null = null;
/* A failed provider sign-in used to land back on the page with nothing said at all. */
let justSignedIn = false;
let syncFailed = false;
let authNote: string | null = null;
let savedSeg: 'places' | 'lists' | 'recipes' = 'places';
const isSaved = (t: 'places' | 'recipes', n: string) => saved[t].includes(n);
const saveBtn = (t: 'places' | 'recipes', n: string) => {
  const on = isSaved(t, n);
  return '<button type="button" class="savebtn" data-t="' + t + '" data-n="' + esc(n) + '" aria-pressed="' + on + '">' + (on ? 'Saved' : 'Save') + '</button>';
};
/* A save made on a place's page now shows on its card when you come back to the list. */
function syncSaveBtns() {
  document.querySelectorAll<HTMLElement>('.savebtn[data-n]').forEach((b) => {
    const on = isSaved(b.dataset.t as 'places' | 'recipes', b.dataset.n || '');
    b.setAttribute('aria-pressed', String(on));
    b.textContent = on ? 'Saved' : 'Save';
  });
}
/* A card's address as street and area, one line: no unit or shop numbers, no postcode, and
   not the city again (the page already names it). The full address is on the place's page. */
function shortAddr(a = ''): string {
  const here = (city || '').toLowerCase().trim();
  const parts = a.split(/\s*,\s*/).map((p) => p.trim()).filter(Boolean);
  const keep = parts.filter((p) => !/^\d{4,6}$/.test(p) && p.toLowerCase() !== here
    && !/^(shop|unit|suite|gate|floor|level|flat|balcony|by the|and)\b/i.test(p)
    && !/(\band|&)$/i.test(p) && p.length > 1);
  if (!keep.length) return parts[0] || '';
  const road = /\b(st|street|rd|road|ave|avenue|dr|drive|blvd|boulevard|way|lane|ln|square|sq|main)\b/i;
  const street = keep.find((p) => /^\d+[a-z]?\s+\S/i.test(p))
    || keep.find((p) => road.test(p) && !/^(cnr|corner)\b/i.test(p)) || keep[0];
  const tail = keep[keep.length - 1];
  /* "Beach Blvd, Beach Blvd" and "98 Tokai Rd, Tokai Rd": one says it already. */
  const bare = (x: string) => x.toLowerCase().replace(/^\d+[a-z]?\s+/, '').trim();
  if (street === tail || bare(street) === bare(tail) || bare(street).includes(bare(tail)) || bare(tail).includes(bare(street))) return street;
  return street + ', ' + tail;
}
function toggleSave(t: 'places' | 'recipes', n: string, el?: HTMLElement, detail?: SavedDetail) {
  /* Saving used to bounce you to a sign-in gate that could not save anything anywhere.
     It saves. */
  const i = saved[t].indexOf(n);
  const adding = i < 0;
  if (adding) saved[t].push(n); else saved[t].splice(i, 1);
  writeLocal(saved);
  /* Keep what it LOOKED like, not just what it was called. The Saved tab used to be a
     wall of monogram plates because a name was all that was ever stored — on a product
     whose pitch is photography, on the exact items the reader chose to keep. */
  if (adding && detail) rememberDetail(n, detail);
  if (adding && t === 'places') count('place_save', listOpen && listLanding ? { lid: listId(listLanding.refs) } : {});
  if (t === 'places') queueMicrotask(updateTray);
  if (el) {
    el.setAttribute('aria-pressed', String(adding));
    /* The word says the state too, not only the colour. */
    if (/^Saved?$/.test((el.textContent || '').trim())) el.textContent = adding ? 'Saved' : 'Save';
  }
  /* Optimistic: the button flips now and the account catches up. A save that waits on a
     round trip on a phone outside a restaurant feels broken. */
  if (session) {
    (adding ? addRemote(session, t, n, detail || readDetails()[n]) : removeRemote(session, t, n))
      .catch(() => { /* the local copy still holds it; the next sign-in merges it up */ });
  }
}
/*
 * THE DISTANCE SLIDER WAS DECORATION, AND THE CARDS COULD NOT HAVE SHOWN A DISTANCE
 * EITHER.
 *
 * `render()` read `d`, wrote "2.0 km" into `#o-dist`, and passed only the price tier to
 * `fetchVenues`. Nothing downstream ever saw the radius. And `fallbackDistance` — the one
 * field on a card that could carry a distance — is hardcoded to the empty string in BOTH
 * placesService.ts and osmFallback.ts, so no card has ever printed one.
 *
 * It costs no extra request to fix: `places.location` is already in the field mask and
 * already mapped onto `Venue.latitude/longitude`. The radius is applied here, against
 * coordinates we are already paying for.
 */
/** The reader's own position once `locateMe()` has it, else null. */
let here: [number, number] | null = null;
/** The city `here` was measured in — coordinates are only sent when searching that city. */
let hereCity: string | null = null;

/** Great-circle kilometres — which is what a radius means. */
function kmBetween(a: [number, number], b: [number, number]): number {
  const R = 6371, rad = Math.PI / 180;
  const dLat = (b[0] - a[0]) * rad, dLng = (b[1] - a[1]) * rad;
  const x = Math.sin(dLat / 2) ** 2
    + Math.cos(a[0] * rad) * Math.cos(b[0] * rad) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(x)));
}

/** Kilometres from the reader, or undefined when either end has no coordinates. */
function venueKm(v: Venue): number | undefined {
  if (!here || typeof v.latitude !== 'number' || typeof v.longitude !== 'number') return undefined;
  /* Distance from a phone in another city is not a fact about this venue. */
  if (!hereCity || hereCity.toLowerCase() !== city.toLowerCase()) return undefined;
  return kmBetween(here, [v.latitude, v.longitude]);
}

const PR = ['Low', 'Mid', 'High', 'Top'];
const DIST: (number | 'any')[] = [0.5, 1, 2, 3, 5, 8, 'any'];

/* The prototype hardcoded `hour=19` so it could be demoed at any time of day. The select
   stays exactly as it was — it is one of the parts — but it now OPENS on the real local
   hour, because an app that always thinks it is 19:00 is not working. */
let hour = 0; /* set from the city's own clock once the city is known, below */
/* ── where the reader actually is ─────────────────────────────────────────────
   The city defaulted to the literal string 'Cape Town', so someone opening this in
   Johannesburg was told what was good 1,400km away. The browser already knows: its IANA
   timezone names the nearest major city, and reading it costs nothing — no geolocation
   prompt, no IP lookup, no API call.

   The same signal fixes the units. formatDistance was keyed off navigator.language, which
   is the reader's LANGUAGE, not their LOCATION — an en-GB Mac in Cape Town got miles on
   every card. Road distance follows the ground you are standing on, so the region comes
   from the timezone too. */
function tzCity(): string {
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || '';
    /* "UTC", "Etc/GMT+2" and friends name no city: a server's clock, not a place. */
    if (!tz.includes('/') || tz.startsWith('Etc/')) return '';
    const leaf = tz.split('/').pop() || '';
    return leaf.replace(/_/g, ' ').trim();
  } catch { return ''; }
}
function tzZone(): string {
  try { return Intl.DateTimeFormat().resolvedOptions().timeZone || ''; } catch { return ''; }
}
/** Miles are read in the US, the UK, Liberia and Myanmar — everywhere else, kilometres. */
function distanceLocale(): string {
  const z = tzZone();
  const miles = z.startsWith('America/') || z === 'Europe/London' || z === 'Africa/Monrovia' || z === 'Asia/Yangon';
  return miles ? 'en-US' : 'en-ZA';
}
/** Curated spelling wins when we hold local knowledge, otherwise the timezone's own name. */
function startingCity(): string {
  const guess = tzCity();
  if (!guess) return 'Cape Town';
  const curated = Object.keys(CITY).find((c) => c.toLowerCase() === guess.toLowerCase());
  return curated || guess;
}

/* A city the reader chose themselves outranks every guess. Without this, someone in
   Cape Town who typed their city was re-guessed on every visit. */
const CHOSEN_KEY = 'wg_chosen_city';
function chosenCity(): string {
  try { return (localStorage.getItem(CHOSEN_KEY) || '').trim(); } catch { return ''; }
}
let city = chosenCity() || startingCity(), tab = 'eat', period = 'pm', picked: string | null = null,
  manual = false;
/* Whether the reader typed their city. Kept apart from `manual`, which is only about the
   time: a remembered city used to make the mood say "you chose this" on every visit. */
let cityChosen = !!chosenCity();
hour = cityNow(city).h;
/* First paint waits (briefly) for the IP city — see the boot sequence at the foot. */
let booted = false;
/** True when the page was opened from a shared place or list link: that city stands. */
let cityFromLink = false;
/** The shared-list page is open, and which page a place opened from it returns to. */
let listOpen = false;
let returnView: 'browse' | 'list' = 'browse';
let toastTimer = 0;

/* The timezone is a good guess and a bad answer: it names the nearest big city, so a
   whole province collapses onto one name. If the reader will tell us where they are, ask
   once and use it. The permission prompt only appears because they opened a "what's near
   me" product, the coordinates never leave the request that resolves them to a city name,
   and a refusal is silent — the timezone guess simply stands. */
async function locateMe() {
  if (!navigator.geolocation) return;
  const pos = await new Promise<GeolocationPosition | null>((resolve) => {
    navigator.geolocation.getCurrentPosition(
      (p) => resolve(p),
      () => resolve(null),
      { timeout: 8000, maximumAge: 600_000 },
    );
  });
  if (!pos) return;
  /* These coordinates were already fetched and then discarded after resolving a city
     name. Keeping them is what makes the distance slider able to mean "from me". */
  here = [pos.coords.latitude, pos.coords.longitude];
  hereCity = cityFromLink ? null : city;
  /* Try to NAME the precise city too, but a failure must not stop the re-search: the
     coordinates alone already make "near me" correct via the radius sweep. */
  const boxed = cityAt(pos.coords.latitude, pos.coords.longitude);
  const found = boxed ? { city: boxed } : await detectCityFromCoords(pos.coords.latitude, pos.coords.longitude).catch(() => null);
  const typed = ($('city') as HTMLInputElement).value.trim();
  if (found?.city) hereCity = found.city;
  if (found?.city && found.city !== city && !cityChosen && !cityFromLink && (!typed || typed === city)) {
    city = found.city;
    ($('city') as HTMLInputElement).value = city;
    rememberCity(city);
  }
  if (!cityFromLink) build();
}

/* Open on the reader's own city, ANYWHERE, with no permission prompt: the edge derived it
   from their IP (see api/geo.ts). This replaces the old default where everyone sharing a
   timezone — a whole country — collapsed onto one city (every South African got
   Johannesburg). Precise geolocation, if granted, refines it afterwards via locateMe(). */
async function locateFromIp() {
  try {
    const r = await fetch('/api/geo');
    if (!r.ok) return;
    const g = (await r.json()) as { city?: string | null; lat?: number | null; lon?: number | null };
    if (typeof g.lat === 'number' && typeof g.lon === 'number') here = [g.lat, g.lon];
    const typed = ($('city') as HTMLInputElement).value.trim();
    if (cityFromLink) return;
    /* A district name ("Sandton", "Westminster") becomes the city we hold a file for. */
    const best = (typeof g.lat === 'number' && typeof g.lon === 'number' && cityAt(g.lat, g.lon)) || g.city;
    if (best && !cityChosen && (!typed || typed === city)) {
      city = best;
      ($('city') as HTMLInputElement).value = city;
      rememberCity(city);
    }
    /* Before boot, the boot sequence does the one build. After it (the IP answered later
       than the cap), rebuild so the late answer still lands. */
    if (booted) build();
  } catch {
    /* No edge location — the timezone guess stands. */
  }
}

/** Live venues for the current query. The prototype's `NAMES`/`BLURB` arrays are gone. */
let venues: Venue[] = [];
/** The recipes behind the cards on screen. `/api/recipes` assembles these server-side from
 *  publishers' own schema.org Recipe JSON-LD (see api/recipes.ts), so opening a card costs
 *  no second request — the full recipe is already in hand. Mirrors the endpoint's `Recipe`
 *  shape; kept local so src/ takes no build-time dependency on api/. */
interface Recipe {
  title: string; image: string; source: string; publisher: string;
  cuisine?: string; category?: string; timeLabel?: string;
  ingredients: string[]; steps?: string[]; nsteps?: number; tags: string[]; video?: string;
  serves?: string; rating?: number; ratings?: number; o?: string[];
}
let recipes: Recipe[] = [];
/* The weekly-built corpus (scripts/build_recipes.py): a few hundred recipes from publishers
   across several continents, each already sorted into the Stay in occasions. */
let corpus: Promise<Recipe[]> | null = null;
const loadCorpus = () => (corpus ??= fetch('/data/recipes.json')
  .then((r) => (r.ok ? r.json() : { recipes: [] }))
  .then((d: { recipes?: Recipe[] }) => d.recipes || [])
  .catch(() => []));
/** One from each publisher in turn, so no single blog fills the screen. */
function spread(list: Recipe[], n: number): Recipe[] {
  const by = new Map<string, Recipe[]>();
  list.forEach((r) => { const k = r.publisher || ''; by.set(k, [...(by.get(k) || []), r]); });
  const day = Math.floor(Date.now() / 864e5);
  const queues = [...by.values()].map((q) => q.slice(day % q.length).concat(q.slice(0, day % q.length)));
  const out: Recipe[] = [];
  while (out.length < n && queues.some((q) => q.length)) queues.forEach((q) => { if (q.length && out.length < n) out.push(q.shift()!); });
  return out;
}
let loadSeq = 0;

/* ── any city, not the four that shipped ──────────────────────────────────────
   CITY is no longer the list of cities the app supports. It is the list of cities the
   app has LOCAL KNOWLEDGE about — the neighbourhood chips and the words ("Braai" in Cape
   Town, "Sunday roast" in London). Everything else already worked anywhere: Places is
   asked for "<terms> in <city>" as plain text and geocodes the name itself, and
   osmFallback already falls back to a name search when it holds no centre point. The only
   thing making this a four-city app was the <select> that could not express a fifth.
   So: a free-text field, curated cities as suggestions, and a graceful degrade to generic
   English plus no chips for anywhere we have not written words for. */
const BLANK_CITY = { tz: '', areas: [] as string[], v: {} as Record<string, string> };
const cityMeta = (c: string) => CITY[c] || BLANK_CITY;

/** Cities the user has typed, kept so their own list grows instead of resetting. */
const RECENT_KEY = 'wg.cities';
function recentCities(): string[] {
  try { return JSON.parse(localStorage.getItem(RECENT_KEY) || '[]') as string[]; } catch { return []; }
}
function rememberCity(c: string) {
  if (!c || CITY[c]) return;
  const next = [c, ...recentCities().filter((x) => x !== c)].slice(0, 12);
  try { localStorage.setItem(RECENT_KEY, JSON.stringify(next)); } catch { /* private mode */ }
  citySuggestions();
}
function citySuggestions() {
  const dl = document.getElementById('citylist');
  if (!dl) return;
  dl.innerHTML = '';
  [...recentCities(), ...Object.keys(CITY)].forEach((c) => {
    const o = document.createElement('option'); o.value = c; dl.appendChild(o);
  });
}
citySuggestions();
($('city') as HTMLInputElement).value = city;
for (let h = 0; h < 24; h++) {
  const o = document.createElement('option');
  o.value = String(h);
  o.textContent = String(h).padStart(2, '0') + ':00';
  if (h === hour) o.selected = true;
  $('hour').appendChild(o);
}

/* Each tab's own periods: Happy hour runs 12–17, 17–21 and 21–late, so 18:00 there is
   Sundown, not Late (it used to borrow Out's 17:00 line and open on Dancing). */
const auto = (h: number) => (tab === 'out'
  ? (h >= 21 || h < 5 ? 'pm' : h >= 17 ? 'mid' : 'am')
  : (h < 11 ? 'am' : h < 17 ? 'mid' : 'pm'));
const T = () => TABS.find((t) => t.k === tab)!;
const icon = (k: string) => '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true">' + I[k] + '</svg>';
const FALL: Record<string, string> = {
  any: 'All recipes',
  /* Generic English for every occasion key, and each label names the Google category
     behind it. "With the kids" was a MOOD over a search for the words "family friendly
     restaurant" — a phrase Google does not record, so it matched names and reviews and
     returned anything. `family_restaurant` is a real type; the label says which it is. */
  coffee: 'Coffee', brunch: 'Brunch', cheap: 'Cheap & cheerful', drinks: 'Bars',
  local: 'Anything nearby', lunchdeal: 'Sandwiches', fire: 'Barbecue', late: 'Open right now',
  happy: 'Bars open now', comfort: 'Comfort', date: 'Date night', celebrate: 'Celebrating',
  nu: 'Something new', family: 'Family restaurants', cocktails: 'Cocktails',
  live: 'Live music', dance: 'Dancing', quietdrink: 'Quiet drink', roof: 'Rooftop',
  quick30: 'Under 30 min', onepot: 'One pot', pantry: 'Pantry raid', veg: 'Vegetarian',
  batch: 'Batch cook', baking: 'Baking', recent: 'Recent', loved: 'Loved', lists: 'Lists',
  been: 'Been', breakfast: 'Breakfast', bakery: 'Bakery', juice: 'Juice bar', tea: 'Tea house',
  deli: 'Deli', diner: 'Diner', bistro: 'Bistro', foodcourt: 'Food hall', buffet: 'Buffet',
  steak: 'Steakhouse', seafood: 'Seafood', tapas: 'Small plates', pizza: 'Pizza',
  sushi: 'Sushi', ramen: 'Ramen', burger: 'Burgers', vegan: 'Vegan', halal: 'Halal',
  dessert: 'Dessert', icecream: 'Ice cream', wine: 'Wine bar', beer: 'Beer garden', pub: 'Pub',
  sports: 'Sports bar', gastropub: 'Gastropub', chicken: 'Chicken', beef: 'Beef', fish: 'Fish',
  pasta: 'Pasta', rice: 'Rice', noodles: 'Noodles', curry: 'Curry', stew: 'Stew', soup: 'Soup',
  salad: 'Salad', bread: 'Bread', pie: 'Pie', cake: 'Cake'
};
const label = (k: string) => cityMeta(city).v[k] || FALL[k] || k;
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c] as string));

/** A `.ph` that carries a real photograph, or the prototype's neutral panel if none. */
/* The URL sits inside a double-quoted style attribute, so it MUST be wrapped in single
   quotes — JSON.stringify used double quotes, which closed the attribute at the first
   character of the URL. Every photo in the app rendered as an empty grey panel because
   of it: the class landed (so the "Image" caption was suppressed) but the
   background-image never did. Percent-encode the two characters that could still break
   out. */
const phStyle = (url?: string) =>
  (url ? " has-photo\" style=\"background-image:url('" + url.replace(/'/g, '%27').replace(/"/g, '%22') + "')" : '');

/* The no-photo state. Google returns venues with no photograph at all, and TheMealDB has
   gaps too — so this is a state the product is in regularly, not an edge case. The old
   answer was the word "Image", which reads as an unfinished build. Gradients are banned
   (§7) and documentation shots from OSM/Wikimedia were rejected by name, so the honest
   move is typographic: the venue's own monogram, set in the neutral palette, treated as
   a deliberate plate rather than a hole where a picture failed. */
const monogram = (name?: string) => (name || '')
  .replace(/^(the|le|la|el)\s+/i, '')
  .split(/[\s&·-]+/).filter(Boolean).slice(0, 2)
  .map((w) => w[0]).join('').toUpperCase() || '·';

/* The landing screen used to be the ONE screen with no photograph — the hero only took
   one once results arrived, so the first impression of a product whose whole pitch is
   photography was a flat dark box. One Places search per city, cached for the session, is
   enough to dress it: a real place in the city you are actually in, not stock. */
/* The same search dresses the occasion tiles. Those plates used to hold a monogram until
   the user picked something, so the first thing anyone saw on a photography-led product
   was a grid of grey boxes — the monogram is the no-photo fallback, and it was being used
   as the default state. Reusing this one response costs no extra Places call, so the grid
   is alive on arrival for the price we were already paying for the hero. */
import { assignTilePhotos } from './tilePhotos';
import { initTips, renderGuide, listLabel } from './tipsUi';
import { readTips } from './tips';
import {
  readLists, makeList, deleteList, renameList, listsWith, initPicker, pickListsFor, pickPlacesFor,
  type ListItem, type PlaceList,
} from './lists';
import { mountMap, setPins, hiPin, refit } from './map';
import { richFor, type Rich } from './enrich';
import { count, countVisit, listId, listIdFromUrl } from './loop';
import { cityNow, nowIn, zoneFor, zoneLabel } from './cityClock';

const heroCache: Record<string, string[]> = {};
async function heroPreview() {
  const k = city + '|' + tab;
  if (heroCache[k]) { heroPhoto(heroCache[k][0]); dressTiles(heroCache[k].slice(1)); return; }
  /* Dressing the page is not a search: it reads the city's own file and nothing else. This
     used to go through fetchVenues, which falls through to Google Places for any city without
     a file — a billed call on every first load that failed about 480 times a week. A city
     with no file simply keeps its plain hero. */
  const own = await fetchCityVenues('', city, tab === 'out' ? 'bar' : 'restaurant').catch(() => []);
  const urls = own.map((v) => v.photoUrl).filter((u): u is string => !!u);
  if (!urls.length) return;
  heroCache[k] = urls;
  savePhotos(k, urls);
  /* The design's hero is a full-bleed restaurant photo that is always present — the board
     auto-picks the lead occasion on arrival, so gating this on `!picked` left the hero a
     grey plate. Always dress it. */
  heroPhoto(urls[0]);
  /* Tiles draw from the photos the hero did NOT take, so the hero image is never also
     tiled below it — the single-photo city used to show one KFC on the hero and again on
     every plate. */
  dressTiles(urls.slice(1));
}

/** Dresses the hero with a photograph (the design's full-bleed restaurant hero), or
 *  returns it to its plain plate when no photo is held. */
function heroPhoto(url?: string) {
  const h = $('hero');
  if (url) {
    h.classList.add('has-photo');
    h.style.backgroundImage = "url('" + url.replace(/'/g, '%27') + "')";
  } else {
    h.classList.remove('has-photo');
    h.style.backgroundImage = '';
  }
}

/* Paints the occasion tiles from photographs we already hold. Skips any plate that has
   its own picture, and leaves the monogram in place when we have nothing — the fallback
   stays a fallback. Cycles the list so a short response still fills the grid. */
/* Photographs survive the session. The tiles could only ever be dressed AFTER a search,
   because dressing them before one would mean a billed Places call on arrival — the exact
   thing that took this app down with "Quota exceeded ... SearchTextRequest per day".
   Keeping the URLs a search already returned means the SECOND visit to a city opens with
   pictures and still costs nothing. Only the very first visit to a city is bare. */
/* Bumped to .v2 (2026-10-08): abandons stale cached Wikimedia documentation URLs from before
   the §7 photo-source filter in osmFallback.ts, so old fake-looking chain shots do not reappear. */
/* .v3 (2026-12-13): drops cached logos and PNG graphics from before heroOk in photoTrust.ts. */
const PHOTO_KEY = 'wg.tilephotos.v3';
function photoStore(): Record<string, string[]> {
  try { return JSON.parse(localStorage.getItem(PHOTO_KEY) || '{}') as Record<string, string[]>; } catch { return {}; }
}
function savePhotos(k: string, urls: string[]) {
  if (!urls.length) return;
  try {
    const all = photoStore();
    all[k] = urls.slice(0, 8);
    localStorage.setItem(PHOTO_KEY, JSON.stringify(all));
  } catch { /* private mode, or quota — the tiles simply stay bare */ }
}
const loadPhotos = (k: string): string[] => photoStore()[k] || [];

function dressTiles(urls: string[]) {
  if (!urls.length) return;
  const plates = [...document.querySelectorAll('#grid .tile .ph, #gridmore .tile .ph')] as HTMLElement[];
  /* A plate that already carries its own venue photo keeps it; the rest draw from the pool.
     assignTilePhotos uses each DISTINCT url at most once (no `i % length` reuse), so one
     venue's photograph can never be smeared across unrelated occasion tiles — plates past
     the supply of distinct photos keep their monogram fallback. */
  const undressed = plates.filter((p) => !p.classList.contains('has-photo'));
  const plan = assignTilePhotos(urls, undressed.length);
  undressed.forEach((p, i) => {
    const u = plan[i];
    if (!u) return;
    p.classList.add('has-photo');
    p.style.backgroundImage = "url('" + u.replace(/'/g, '%27') + "')";
    p.removeAttribute('data-mono');
  });
}

/** Every `.ph` panel in the app: a real photograph, or its monogram plate. */
/* A venue card with no photo gets the plate for its kind of place (cafe, bar, bakery or any
   other place to eat), drawn in line, instead of initials. */
const plateKind = (c = '') => /caf|coffee|tea\b|espresso|roast/i.test(c) ? 'cup'
  : /\bbar\b|pub|wine|beer|brew|cocktail|lounge|tavern/i.test(c) ? 'glass'
  : /bak|pastr|patisser|dessert|ice.?cream|donut|cake|confection/i.test(c) ? 'bread' : 'plate';
const phAttrs = (url?: string, name?: string, extra = '', kind?: string) =>
  'class="' + (extra ? extra + ' ' : '') + 'ph' + phStyle(url) + '"'
  + (url ? '' : ' data-mono="' + esc(monogram(name)) + '"')
  + (url || kind === undefined ? '' : ' data-kind="' + plateKind(kind) + '"');

function tabs() {
  /* On a phone, "Paste a tip" lives in the middle of the bottom bar, so nothing floats over
     the cards. Keep it across redraws of the tabs. */
  const add = document.getElementById('tipfab');
  $('tabs').innerHTML = '';
  TABS.forEach((t, i) => {
    if (add && i === 2) $('tabs').appendChild(add);
    const b = document.createElement('button');
    b.className = 'tab'; b.type = 'button';
    b.dataset.k = t.k;
    if (t.k === tab) b.setAttribute('aria-current', 'page');
    b.textContent = t.n;
    if (t.k === 'saved') { b.append(Object.assign(document.createElement('span'), { className: 'tabn', id: 'tabn' })); }
    b.onclick = () => {
      tab = t.k; manual = false; period = auto(hour);
      if (listOpen) { listOpen = false; history.replaceState(null, '', '/'); document.title = baseTitle; window.scrollTo(0, 0); }
      build();
    };
    $('tabs').appendChild(b);
  });
}

function periods() {
  const P2 = T().per, now = auto(hour), i = P2.findIndex((p) => p.k === period);
  const el = $('time');
  [...el.querySelectorAll('.per')].forEach((n) => n.remove());
  P2.forEach((p) => {
    const b = document.createElement('button');
    b.className = 'per'; b.type = 'button';
    b.setAttribute('aria-pressed', String(p.k === period));
    b.innerHTML = '<u>' + p.t + '</u><b>' + p.n + (p.k === now ? ' <em>Now</em>' : '') + '</b>';
    b.onclick = () => { period = p.k; manual = (p.k !== now); build(); };
    el.appendChild(b);
  });
  ($('glide') as HTMLElement).style.transform = 'translateX(' + (i * 100) + '%)';
}

function build() {
  const t = T(), C = cityMeta(city);
  let P2 = t.per.find((p) => p.k === period) || t.per[0];
  if (!listOpen) document.body.dataset.view = 'browse';
  document.body.dataset.tab = tab;
  queueMicrotask(updateTray);
  setPins([], () => {});
  /* Two clocks used to disagree on screen: the header select said 23:00 while this line
     said 23:24 — because it spliced the SELECTED hour onto the LIVE minutes. Now it is one
     or the other, and it says which: the live time when the app set the period itself, and
     an explicit "planning for" when the hour was chosen by hand. */
  /* The city's own clock, never the phone's (cityClock.ts). A city whose zone we don't know
     shows the phone's time with no zone beside it, rather than a confident wrong label. */
  const z = zoneFor(city), nowT = nowIn(z.zone);
  if (!manual) {
    hour = nowT.h; period = auto(hour);
    /* The moods follow the period just set: a New York browser opening Cape Town at 20:00
       was shown "Evening" over a list of lunch moods from the phone's 13:00. */
    P2 = t.per.find((p) => p.k === period) || t.per[0];
    const hs = document.getElementById('hour') as HTMLSelectElement | null;
    if (hs) hs.value = String(hour);
  }
  const lab = z.known ? zoneLabel(z.zone, C.tz) : '';
  const tz = lab ? ' ' + lab : '';
  $('ctx').textContent = manual
    ? city + ' · planning for ' + String(hour).padStart(2, '0') + ':00' + tz
    : city + ' · ' + String(nowT.h).padStart(2, '0') + ':'
      + String(nowT.m).padStart(2, '0') + tz;
  /* The mood tabs open on a sentence the reader finishes with a tap (approved 24 Dec):
     "Tonight feels date night". Cook and Saved keep their own headline. */
  $('h1').innerHTML = MOOD_TABS.has(tab)
    ? esc(moodWhen()) + ' feels <em id="flap" class="flap">&hellip;</em>'
    : t.h;
  $('moods').innerHTML = ''; $('moods').hidden = !MOOD_TABS.has(tab);
  $('hsub').textContent = t.s;
  $('why').textContent = manual ? 'you chose this' : 'set by the clock';
  $('geo').textContent = 'detected in ' + city;
  $('lbl').textContent = tab === 'cook' ? 'How much effort' : 'Set the mood';
  tabs();
  /* A hint from another tab ("One pot" on Happy hour) read as a broken search. */
  try { const q = document.getElementById('q') as HTMLInputElement | null; const l = phList(); if (q && !l.includes(q.placeholder)) q.placeholder = l[0]; } catch { /* hints not set up yet */ }
  if (tab === 'saved') { renderSaved(); return; }
  const sw = document.getElementById('savedwrap'); if (sw) sw.style.display = 'none';
  ($('refine') as HTMLElement).style.display = tab === 'cook' ? 'none' : '';
  ($('time') as HTMLElement).style.display = '';
  ($('stage') as HTMLElement).style.display = '';
  (document.querySelector('.search') as HTMLElement).style.display = '';
  ($('parsed') as HTMLElement).style.display = '';
  periods();
  picked = null; venues = []; heroPhoto(undefined);
  /* heroPreview() is DELIBERATELY NOT CALLED ON ARRIVAL any more. It cost one billed
     Places search per tab switch and per city change, purely to dress the hero before the
     user had asked for anything — and on 2026-08-14 the project hit
     "Quota exceeded ... SearchTextRequest per day", which takes the whole app down. A
     decorative request must never compete with the request the user is waiting for. The
     hero still takes a photograph, from the results of the search they actually trigger. */
  $('refine').classList.remove('on');
  $('rt').textContent = 'Nothing picked yet';
  $('rc').textContent = '';
  if (tab === 'cook') {
    /* Venue notes and venue search hints say nothing about recipes. */
    const sn = $('srcnote'); sn.textContent = ''; sn.style.display = 'none';
    ($('q') as HTMLInputElement).placeholder = 'Something with chicken thighs';
  }
  $('list').innerHTML = '<p class="empty">' + (tab === 'cook' ? "Pick how much effort you've got." : "Pick an occasion, or just type what you're after.") + '</p>';
  $('grid').innerHTML = '';
  /* The period's own picks lead — that is what "right now" is worth — and then everything
     else the tab can do. Nothing is behind the clock any more. */
  const T2 = T() as { all?: string[] };
  const ordered = T2.all
    ? [...P2.keys, ...T2.all.filter((k) => !P2.keys.includes(k))]
    : P2.keys;
  /* Six is the menu; the rest is reachable but not shouted. Rendering all 33 at equal
     weight gave the eye nowhere to land and read as a taxonomy, not a recommendation.
     The period's picks lead, the first of them is the featured tile, and everything else
     lives behind one disclosure so nothing is unreachable at any hour. */
  const LEAD = 6;
  const more = $('gridmore');
  const tog = $('moretog') as HTMLButtonElement;
  more.innerHTML = '';
  const rest = ordered.length - LEAD;
  if (rest > 0) {
    tog.style.display = '';
    tog.textContent = 'More occasions (' + rest + ')';
    tog.setAttribute('aria-expanded', 'false');
    (more as HTMLElement).hidden = true;
    tog.onclick = () => {
      const open = (more as HTMLElement).hidden;
      (more as HTMLElement).hidden = !open;
      tog.setAttribute('aria-expanded', String(open));
      tog.textContent = open ? 'Fewer occasions' : 'More occasions (' + rest + ')';
    };
  } else { tog.style.display = 'none'; }
  ordered.forEach((k, i) => {
    const b = document.createElement('button');
    b.className = i === 0 ? 'tile lead' : 'tile'; b.type = 'button'; b.setAttribute('aria-pressed', 'false');
    b.dataset.k = k;
    /* The tile plate carries the occasion's own monogram, so the top half is composed
       rather than void — the same plate the venue cards use, one system. */
    b.innerHTML = '<span ' + phAttrs(undefined, label(k)) + '></span><span class="ring"></span>'
      + '<span class="bd">' + icon(D[k][0]) + '<span><span class="nm">' + esc(label(k)) + '</span><span class="ds">' + esc(D[k][1]) + '</span></span></span>';
    b.onclick = () => { pick(k, b, true); revealResults(); };
    (i < LEAD ? $('grid') : more).appendChild(b);
    setTimeout(() => b.classList.add('in'), 60 + i * 44);
  });
  /* The period's six moods again, as plain words under the headline: the sentence and the
     tiles are two ways into the same pick, so either one marks the other. */
  if (MOOD_TABS.has(tab)) {
    ordered.slice(0, LEAD).forEach((k) => {
      const w = document.createElement('button');
      w.type = 'button'; w.className = 'mood'; w.dataset.k = k;
      w.setAttribute('aria-pressed', 'false');
      w.textContent = moodWord(k);
      w.onclick = () => {
        const tile = document.querySelector<HTMLElement>('.tile[data-k="' + k + '"]');
        if (tile) { pick(k, tile, true); revealResults(); }
      };
      $('moods').appendChild(w);
    });
  }
  /* The grid is rebuilt on every idle render, which throws away the plates heroPreview
     dressed. Re-apply from cache so switching tab or city does not drop back to grey. */
  const pk = city + '|' + tab;
  dressTiles(heroCache[pk] || loadPhotos(pk));
  /* heroPreview() was disabled because it cost a billed Places search per tab switch and
     per city change, and that took the app down with "Quota exceeded ... SearchTextRequest
     per day". That reason is now gone: the search runs through api/places, which caches a
     successful response at the edge for an hour. The first visitor to a city in an hour
     spends one upstream call; everyone after is served by Vercel for free. So the grid can
     be alive on arrival — the thing a photography-led product should never fail at — with
     one shared call per city per hour instead of one per user per switch. */
  if (!heroCache[pk]) void heroPreview();
  /* LOVABLE OPERATING MODE (.claude/rules/lovable-operating-mode.md): the first screen must
     be FULL of real content on arrival — never an empty "pick an occasion" plate. Auto-select
     the period's lead occasion and render its board immediately. This is free now: Places is
     tried first, the OSM fallback answers when it is denied/unconfigured, and the edge cache
     makes it one shared call per city per hour. The user can still tap another tile to reshape
     it; this only decides what fills the screen before they do. */
  if (tab !== 'cook' && ordered.length) {
    const leadTile = $('grid').querySelector('.tile') as HTMLElement | null;
    if (leadTile) pick(ordered[0], leadTile);
  }
  /* Neighbourhood chips are hand-picked per city. For a city we hold none for, hide the
     whole Nearby block — an empty row under a heading reads as a broken feature. */
  const nw = document.getElementById('nearbywrap');
  if (nw) (nw as HTMLElement).style.display = C.areas.length ? '' : 'none';
  const A = $('areas'); A.innerHTML = '';
  C.areas.forEach((a) => {
    const c = document.createElement('button');
    c.className = 'chip'; c.type = 'button';
    c.textContent = a; c.setAttribute('aria-pressed', 'false');
    c.onclick = () => { c.setAttribute('aria-pressed', String(c.getAttribute('aria-pressed') !== 'true')); render(); };
    A.appendChild(c);
  });
}

/** Email sign-in needs a sending address of the site's own (see renderSaved). */
const EMAIL_SIGNIN = import.meta.env.VITE_EMAIL_SIGNIN === '1';

function renderSaved() {
  ($('time') as HTMLElement).style.display = 'none';
  ($('stage') as HTMLElement).style.display = 'none';
  (document.querySelector('.search') as HTMLElement).style.display = 'none';
  ($('parsed') as HTMLElement).style.display = 'none';
  let h = document.getElementById('savedwrap');
  if (!h) { h = document.createElement('div'); h.id = 'savedwrap'; $('stage').parentNode!.insertBefore(h, $('stage')); h.className = 'cx'; }
  h.style.display = '';
  /* Three states, and each one says only what is true of it.
     The old gate said "They stay on your account, on every device" while accepting any
     string with an @ in it and writing to localStorage — an account that did not exist.
     Now: no credentials configured → device-only, said plainly. Configured and signed
     out → a REAL magic link, and saving still works meanwhile. Signed in → the account is
     the source of truth and the list follows you. Signing in is an upgrade, never a toll
     gate: nothing is withheld until you do it. */
  const total = saved.places.length + saved.recipes.length;
  /* Signing in is for carrying saves between devices, so it sits under the list, quietly,
     and never between a person and the thing they came to do. */
  const account = session
    ? '<div class="who"><b>' + esc(session.email) + '</b>'
        + (syncFailed
          ? '<span class="simsg bad" role="status">We couldn’t check your account just now. Your saves are safe on this device and sync next time you open the app.</span>'
          : '<span>' + total + ' saved · on every device you sign in on</span>')
        + '<button class="savebtn" id="so">Sign out</button></div>'
    : isAuthConfigured()
      ? '<div class="who acct"><b>' + (total ? 'Keep these on every device' : 'Saved things on another device?') + '</b>'
          + '<span>' + (total ? 'They’re on this phone for now. Sign in and they follow you.' : 'Sign in to bring them here.') + '</span>'
          /* Google's sign-in branding asks for its four-colour G beside the words. */
          + '<button id="goog" class="gbtn" type="button">'
          + '<svg viewBox="0 0 48 48" aria-hidden="true"><path class="gr" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/><path class="gb" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/><path class="gy" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/><path class="gg" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/></svg>'
          + 'Continue with Google</button>'
          /* Supabase's built-in mailer only delivers to the project's own team, so an email
             box here failed for everyone else. It stays off until the site has its own
             sending address; VITE_EMAIL_SIGNIN=1 turns it back on. */
          + (EMAIL_SIGNIN
            ? '<form id="sif" class="siform"><input id="em" type="email" required '
              + 'placeholder="or your email address" autocomplete="email" aria-label="Email address">'
              + '<button id="si" type="submit">Email me a link</button></form>'
            : '')
          + '<span id="simsg" class="simsg' + (authNote ? ' bad' : '') + '" role="status">'
          + esc(authNote || '') + '</span>'
          + '<a class="silegal" href="/privacy.html">What we keep when you sign in</a></div>'
      : '';
  const details = readDetails();
  const lists = readLists();
  let maker = '';
  try { maker = localStorage.getItem('wg_maker') || ''; } catch { /* private mode */ }
  /* SAVING IS PRIVATE, A LIST IS WHAT YOU SEND. The old Saved tab had one Send button for
     everything kept, so the place saved for a work lunch went to the friend you were
     planning a date with. Saves are notes to yourself and have no Send. Lists are named on
     purpose, a place can sit in several, and only a list goes out as a link. */
  const tipNames = new Set(readTips().map((t) => t.name));
  const card = (n: string, kind: 'places' | 'recipes') => {
    const dt = details[n] || {};
    return '<div class="gcard"><button class="tile in" type="button" data-open="' + esc(n) + '" data-kind="' + kind + '">'
      + '<span ' + phAttrs(dt.image, n) + '></span><span class="ring"></span>'
      + '<span class="bd"><span><span class="nm">' + esc(n) + '</span><span class="ds">'
      + esc(dt.subtitle || (kind === 'places' ? 'Saved place' : 'Saved recipe'))
      + '</span></span></span></button>'
      + (kind === 'places' ? '<span class="gacts"><button type="button" class="gadd" data-add="' + esc(n) + '">' + listLabel(listsWith(n)) + '</button></span>' : '')
      + '</div>';
  };
  const lcard = (l: PlaceList) => {
    /* Only photographs make the mosaic. A list of places with no pictures gets no grey
       plate at all, so the card stays the size of what it has to say. */
    const pics = l.items.filter((i) => i.image).slice(0, 4);
    const names = l.items.map((i) => i.name);
    const named = names.slice(0, 3).join(' · ') + (names.length > 3 ? ' and ' + (names.length - 3) + ' more' : '');
    return '<article class="lcard" data-lid="' + l.id + '">'
      + (pics.length ? '<div class="lcpics" aria-hidden="true">' + pics.map((i) => '<span ' + phAttrs(i.image, i.name, 'lcph') + '></span>').join('') + '</div>' : '')
      + '<div class="lcbody"><p class="tsk">' + (l.from ? 'Sent to you by ' + esc(l.from) : l.items.length + (l.items.length === 1 ? ' place' : ' places')) + '</p>'
      + '<h3 class="lctitle">' + esc(l.title) + '</h3>'
      + '<p class="lcnames">' + (named ? esc(named) : 'Nothing in it yet. Choose places from what you’ve saved.') + '</p>'
      + '<div class="lcacts">'
      + (l.items.length
        ? '<button type="button" class="lvbtn pri" data-send>Send</button><button type="button" class="lvbtn" data-pick>Choose places</button>'
        : '<button type="button" class="lvbtn pri" data-pick>Choose places</button>')
      + '<button type="button" class="gdrop" data-ren>Rename</button><button type="button" class="gdrop" data-del>Delete</button></div>'
      + '<span class="simsg" role="status" data-msg></span></div></article>';
  };
  let body = '';
  if (savedSeg === 'places') {
    const loose = saved.places.filter((n) => !tipNames.has(n));
    body = '<p class="srule"><b>Only you see what you save.</b> A list is what you send.</p>'
      + '<div id="guide" class="guide"></div>'
      + (loose.length ? '<h3 class="gplain">Saved while browsing</h3><div class="grid">' + loose.map((n) => card(n, 'places')).join('') + '</div>' : '')
      + (!saved.places.length ? '<p class="gfind"><button type="button" class="lvbtn" id="gofind">Or find places in ' + esc(city) + '</button></p>' : '');
  } else if (savedSeg === 'lists') {
    body = '<p class="srule"><b>Lists are what you send.</b> Each one goes as a link that opens on any phone, no app needed.</p>'
      + '<form class="lnew" id="lnf"><label class="tslbl" for="nl">Start a list</label><div class="lpnewrow">'
      + '<input id="nl" maxlength="60" autocomplete="off" placeholder="Date night, Mum’s birthday, out-of-towners">'
      + '<button type="submit" class="tssave sm">Start it</button></div></form>'
      + (lists.length ? '<div class="lcards">' + lists.map(lcard).join('') + '</div>'
        : '<div class="start"><h2>Your first <em>list</em></h2><ol class="lsteps">'
          + '<li><span><b>Name</b> it for the occasion or the person, like “Sunday brunch”.</span></li>'
          + '<li><span><b>Pick</b> places from what you’ve saved. The rest stay private.</span></li>'
          + '<li><span><b>Send</b> the link. It opens on any phone, no app needed.</span></li></ol></div>')
      + '<label class="lmaker"><span>Your name on lists you send <i>(optional)</i></span>'
      + '<input id="lby" maxlength="40" autocomplete="given-name" value="' + esc(maker) + '" placeholder="So friends know who it’s from"></label>'
      + '<p class="lnote">Lists are kept on this phone.</p>';
  } else {
    body = saved.recipes.length ? '<div class="grid">' + saved.recipes.map((n) => card(n, 'recipes')).join('') + '</div>'
      : '<div class="start"><h2>No recipes <em>yet</em></h2><p>Tap Save on a recipe and it waits here for the night you cook it.</p>'
        + '<button type="button" class="lvbtn pri" id="gofind">Browse recipes</button></div>';
  }
  h.innerHTML = ''
    + '<div class="segs">'
      + '<button class="seg" data-s="places" aria-pressed="' + (savedSeg === 'places') + '">Saved · ' + saved.places.length + '</button>'
      + '<button class="seg" data-s="lists" aria-pressed="' + (savedSeg === 'lists') + '">Lists · ' + lists.length + '</button>'
      + '<button class="seg" data-s="recipes" aria-pressed="' + (savedSeg === 'recipes') + '">Recipes · ' + saved.recipes.length + '</button></div>'
    + body
    /* Signing in carries saves between devices; lists don't travel yet, so the Lists view
       doesn't offer it, or it would promise something untrue. */
    + (savedSeg === 'lists' ? '' : account);
  const gofind = document.getElementById('gofind');
  if (gofind) gofind.onclick = () => { tab = savedSeg === 'recipes' ? 'cook' : 'eat'; build(); window.scrollTo(0, 0); };
  h.querySelectorAll('.seg').forEach((b) => { (b as HTMLElement).onclick = () => { savedSeg = (b as HTMLElement).dataset.s as typeof savedSeg; renderSaved(); }; });
  /* THE SAVED TILES WERE DEAD. They rendered, they had a pressed state, and nothing was
     bound to them — you could keep a place and then never open it again from the one
     screen built to hold it. A saved place re-searches itself by name in the current city
     and opens its venue page; a saved recipe opens the page it came from. */
  h.querySelectorAll('[data-open]').forEach((b) => {
    (b as HTMLElement).onclick = () => openSaved((b as HTMLElement).dataset.open!);
  });
  h.querySelectorAll<HTMLElement>('[data-add]').forEach((b) => { b.onclick = () => pickListsFor(itemFor(b.dataset.add!)); });
  const guideHost = document.getElementById('guide');
  if (guideHost) renderGuide(guideHost, details);

  const lby = document.getElementById('lby') as HTMLInputElement | null;
  if (lby) lby.onchange = () => { try { localStorage.setItem('wg_maker', lby.value.trim()); } catch { /* private mode */ } };
  const lnf = document.getElementById('lnf') as HTMLFormElement | null;
  if (lnf) lnf.onsubmit = (e) => {
    e.preventDefault();
    const t = ($('nl') as HTMLInputElement).value.trim();
    if (!t) { ($('nl') as HTMLInputElement).focus(); return; }
    const l = makeList(t);
    renderSaved();
    pickPlacesFor(l.id);
  };
  h.querySelectorAll<HTMLElement>('.lcard').forEach((c) => {
    const id = c.dataset.lid!;
    const l = lists.find((x) => x.id === id)!;
    const msg = c.querySelector('[data-msg]') as HTMLElement;
    c.querySelector<HTMLElement>('[data-pick]')!.onclick = () => pickPlacesFor(id);
    const send = c.querySelector<HTMLElement>('[data-send]');
    if (send) send.onclick = async () => {
      const file = fileFor(city);
      const refs: string[] = [];
      let missing = 0;
      for (const i of l.items) {
        const r = i.ref || details[i.name]?.ref || (file ? await refByName(file, i.name) : undefined);
        if (r) refs.push(r); else missing++;
      }
      if (!refs.length) {
        msg.textContent = 'These places came from a live search, so they can’t go in a link yet. Save places from a city’s own list instead.';
        msg.className = 'simsg bad';
        return;
      }
      const by = (lby?.value ?? maker).trim();
      try { localStorage.setItem('wg_maker', by); } catch { /* private mode */ }
      msg.textContent = missing ? missing + (missing === 1 ? ' place' : ' places') + ' from a live search couldn’t be added.' : '';
      msg.className = 'simsg';
      await shareLink(l.title, listLink(l.title, [...new Set(refs)], by), send);
    };
    c.querySelector<HTMLElement>('[data-ren]')!.onclick = () => {
      const h3 = c.querySelector('.lctitle') as HTMLElement;
      const inp = document.createElement('input');
      inp.className = 'lcren';
      inp.maxLength = 60;
      inp.value = l.title;
      inp.setAttribute('aria-label', 'List name');
      h3.replaceWith(inp);
      inp.focus();
      inp.select();
      const done = () => { renameList(id, inp.value); renderSaved(); };
      inp.onblur = done;
      inp.onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); inp.blur(); } if (e.key === 'Escape') { inp.value = l.title; inp.blur(); } };
    };
    /* Two taps, not a dialog: the first says what will happen, the second does it. */
    const del = c.querySelector<HTMLElement>('[data-del]')!;
    del.onclick = () => {
      if (del.dataset.arm) { deleteList(id); renderSaved(); return; }
      del.dataset.arm = '1';
      del.textContent = 'Tap again to delete';
      setTimeout(() => { if (del.isConnected) { delete del.dataset.arm; del.textContent = 'Delete'; } }, 3200);
    };
  });

  /* One Google path for every browser: a full-page redirect through Supabase. Google's own
     popup button is switched off (see auth.ts) because it fails on iPhone. */
  const goog = document.getElementById('goog');
  if (goog) goog.onclick = () => signInWithGoogle();
  const form = document.getElementById('sif') as HTMLFormElement | null;
  if (form) {
    form.onsubmit = async (e) => {
      e.preventDefault();
      const email = ($('em') as HTMLInputElement).value.trim();
      const btn = $('si') as HTMLButtonElement;
      const msg = $('simsg');
      btn.disabled = true; msg.textContent = 'Sending…';
      const out = await sendMagicLink(email);
      btn.disabled = false;
      /* The confirmation names the address, because "check your email" is useless if the
         typo is the reason nothing arrives. */
      msg.textContent = out.ok
        ? 'Link sent to ' + email + '. Open it on any device and your list comes with you.'
        : (out.error || 'That did not send. Try again in a moment.');
      msg.className = 'simsg' + (out.ok ? ' ok' : ' bad');
    };
  }
  const so = document.getElementById('so');
  if (so) {
    so.onclick = () => {
      signOut(); session = null;
      /* The list stays on the device it was signed out on — it is still theirs, and it is
         still on the account. Wiping it here would look like a punishment for signing out. */
      renderSaved();
    };
  }
}

/**
 * Opens a saved item. Places ids are not stable across Places queries (§6), so the name
 * is the only key that survives — which means re-asking for it by name is the honest way
 * back to a venue page, not a lookup we could have cached.
 */
async function openSaved(name: string) {
  if (savedSeg === 'recipes' && saved.recipes.includes(name)) {
    /* `recipe(idx)` renders from the loaded list, so it only works for one already on
       screen. A recipe saved in an earlier session is not in memory, and the Cook tab is
       a curated corpus with no by-name lookup — so rather than a button that silently
       does nothing, the tile re-runs the Cook search that can contain it. */
    const idx = recipes.findIndex((r) => r.title === name);
    if (idx >= 0) { recipe(idx); return; }
    /* Not loaded, and the Cook corpus has no by-name lookup. Saying so beats a button
       that appears broken. */
    const msg = document.createElement('p');
    msg.className = 'empty';
    msg.textContent = 'Open the Cook tab to load ' + name + ' again.';
    document.getElementById('savedwrap')?.appendChild(msg);
    return;
  }
  const wrap = document.getElementById('savedwrap');
  if (wrap) wrap.setAttribute('aria-busy', 'true');
  const out = await fetchVenues(name, city, undefined, undefined, 'restaurant');
  if (wrap) wrap.removeAttribute('aria-busy');
  if (out.status !== 'ok' || !out.venues.length) {
    /* A tap that produces nothing at all reads as a dead app. Say what happened. */
    const msg = document.createElement('p');
    msg.className = 'empty';
    msg.textContent = out.status === 'ok'
      ? 'Could not find ' + name + ' in ' + city + ' any more. It may have closed, or be in another city.'
      : 'Could not reach Google Places just now, so ' + name + ' cannot be opened.';
    wrap?.appendChild(msg);
    return;
  }
  /* Prefer an exact name match; Places will happily return neighbours for a name query. */
  const exact = out.venues.find((v) => v.name.toLowerCase() === name.toLowerCase());
  venues = out.venues;
  venue(venues.indexOf(exact || out.venues[0]));
}

/* On a phone the results sit below the grid and the filters, so a tap changed nothing the
   user could see — it read as a dead button. Bring the answer into view. Only on a user tap
   (the arrival auto-pick must not yank the page), and never on desktop, where the results
   column is already beside the grid. */
function revealResults() {
  if (!matchMedia('(max-width: 959px)').matches) return;
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  document.querySelector('.res')?.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
}

/** True while `parse()` is choosing the tile, so `pick` knows not to clear the query. */
let parseDriven = false;

function pick(k: string, el: HTMLElement, tapped = false) {
  document.querySelectorAll('.tile').forEach((t) => t.setAttribute('aria-pressed', 'false'));
  el.setAttribute('aria-pressed', 'true');
  el.classList.remove('pop'); void (el as HTMLElement).offsetWidth; el.classList.add('pop');
  /* Tapping a tile is a NEW intent. Now that the typed words drive the query, a stale
     search box would silently override the tile the user just chose. Clearing it — unless
     the parse line is what selected this tile in the first place — keeps the two paths
     from fighting. */
  if (!parseDriven) { ($('q') as HTMLInputElement).value = ''; $('parsed').innerHTML = ''; }
  picked = k; $('refine').classList.add('on'); renderDone = render();
  /* After render() has started, so the list never waits on the word. */
  moodHead(k, tapped);
}

/* THE MOOD LINE. The word changes once, when the reader taps a mood, and never by itself:
   one flip of about 300 ms on transform and opacity. With reduced motion it simply
   changes; the stylesheet stops the animation and this stops the class being added. */
const MOOD_TABS = new Set(['eat', 'out']);
/* From the period on screen, not the clock: choosing Morning at 20:00 plans a morning. */
function moodWhen(): string {
  if (tab === 'out') return period === 'am' ? 'This afternoon' : 'Tonight';
  return period === 'am' ? 'This morning' : period === 'mid' ? 'This afternoon' : 'Tonight';
}
/** "Date night" reads as "date night" mid-sentence; an all-capitals label stays as it is. */
const moodWord = (k: string) => { const l = label(k); return /^[A-Z][a-z]/.test(l) ? l[0].toLowerCase() + l.slice(1) : l; };
function moodHead(k: string, animate: boolean) {
  const w = document.getElementById('flap');
  if (!w) return;
  w.textContent = moodWord(k);
  document.querySelectorAll<HTMLElement>('#moods .mood').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.k === k)));
  if (!animate || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  /* On a phone the tap scrolls down to the list, so the list's own heading flips too:
     that is where the eye lands. */
  const rt = document.getElementById('rt');
  for (const el of rt ? [w, rt] : [w]) { el.classList.add('flap'); el.classList.remove('flip'); void el.offsetWidth; el.classList.add('flip'); }
}
/** Settles when the list the last tile asked for has painted. */
let renderDone: Promise<void> = Promise.resolve();

/** Distance and spend read straight off the prototype's sliders. */
const sliderState = () => ({
  d: DIST[+($('dist') as HTMLInputElement).value],
  p: PR[+($('price') as HTMLInputElement).value],
  tier: +($('price') as HTMLInputElement).value + 1,
});

/* "Tonight's pick" at 20:00, "Your pick for lunch" at 13:00: the label follows the clock
   the header already shows, so it never says tonight at breakfast. */
/* "Worth it?" — the reader's own verdict on a place they have been. Kept on this device,
   where it changes the result: a "not for me" place is never the pick and sinks to the end
   of the list; a "worth it" place says so on its row. It is also sent to the shared score
   (ratings.ts), which every card shows once a place has three ratings. */
type Verdict = 'yes' | 'no';
const VERDICT_KEY = 'wg_verdict';
let rateSeq = 0;
function readVerdicts(): Record<string, Verdict> {
  try { return JSON.parse(localStorage.getItem(VERDICT_KEY) || '{}') || {}; } catch { return {}; }
}
function setVerdict(name: string, v: Verdict | null): void {
  const all = readVerdicts();
  if (v) all[name] = v; else delete all[name];
  try { localStorage.setItem(VERDICT_KEY, JSON.stringify(all)); } catch { /* private mode */ }
}
/** DuckDuckGo's backslash operator jumps to the first result, so this lands on the venue's own
 *  page on that site when one exists, and on a plain results page when it does not. A link,
 *  never a crawl: both sites forbid bulk reuse (Dineplan user terms; Eat Out robots.txt). */
function lookUpOn(site: string, v: Venue): string {
  const area = (v.address || '').split(',').slice(-1)[0]?.trim() || '';
  return 'https://duckduckgo.com/?q=' + encodeURIComponent('site:' + site + ' "' + v.name + '" ' + area);
}

function pickLabel(v?: Venue): string {
  /* "Tonight's pick" on a brunch place that shut at three is a promise the card cannot keep.
     When the best fit is not open now, it is the pick, not tonight's. */
  if (v && v.openNow !== true) return 'The pick';
  /* Slow morning at 22:30 said "Tonight's pick": the label described the clock, not the
     mood. A mood that belongs to another part of the day gets the plain label. */
  const homes = T().per.filter((p) => picked && p.keys.includes(picked)).map((p) => p.k);
  if (period !== auto(hour) || (homes.length && !homes.includes(auto(hour)))) return 'The pick';
  const h = hour;
  return h < 11 ? 'This morning’s pick' : h < 17 ? 'This afternoon’s pick' : 'Tonight’s pick';
}
/** One sentence of why, in the venue's own words. Hours and distance already sit on the
 *  status line under it, so repeating them here would be filler. */
function pickReason(v: Venue): string {
  if (!v.about) return '';
  /* Store-locator and welcome lines say nothing about the place. */
  if (/\b(nearest|store locator|find (a|your|us)|click here|welcome to (our|the) (website|site))\b/i.test(v.about)) return '';
  const first = v.about.split(/(?<=[.!?])\s/)[0].slice(0, 140).replace(/[.!?]?$/, '');
  return 'In their words: “' + first + '.”';
}

async function render() {
  if (!picked) return;
  const areas = [...document.querySelectorAll('.chip[aria-pressed="true"]')].map((c) => c.textContent!);
  const { d, p } = sliderState();
  /* Distance needs the reader's real position in this city. Without it the slider used to
     move and filter nothing, which is worse than no slider: now it says what it needs. */
  const located = !!here && !!hereCity && hereCity.toLowerCase() === city.toLowerCase();
  ($('dist') as HTMLInputElement).disabled = !located;
  ($('locbtn') as HTMLButtonElement).hidden = located;
  $('o-dist').textContent = !located ? 'anywhere'
    : d === 'any' ? 'anywhere' : formatDistance(d as number, distanceLocale());
  $('o-price').textContent = p;
  const typedNow = ($('q') as HTMLInputElement).value.trim();
  $('rt').textContent = (typedNow || label(picked))
    + ' · ' + (areas.length ? areas.slice(0, 2).join(', ') : city);

  if (tab === 'cook') return renderRecipes();

  const seq = ++loadSeq;
  $('rc').textContent = '';
  /* Cleared with the list, not after it. A stale "came from OpenStreetMap" sitting over
     a fresh Google result set would be a confident false statement about provenance —
     the one thing this note exists to prevent. */
  $('srcnote').textContent = '';
  ($('srcnote') as HTMLElement).style.display = 'none';
  $('list').innerHTML = LOOKING;

  const kind = BAR_KEYS.has(picked) ? 'bar' : 'restaurant';
  const occ: Occasion = OCC[picked] || {};
  /* What the user TYPED outranks the tile the parse line happened to land on. Typing
     "vegan ramen near a park" used to set the sliders, print "vegan · japanese · outdoor
     seating", then search the occasion label "Neighbourhood" — which returned a café with
     the word Neighbour in its name and no ramen anywhere. The parse line was describing an
     understanding the query never carried. Now the typed words ARE the query, the tile's
     terms only add to it, and the parse line is a readout of a search that really ran. */
  const typed = ($('q') as HTMLInputElement).value.trim();
  /* The tile's CATEGORY now travels as `includedType`, not as words in the query. Only an
     occasion Table A cannot express (rooftop, live music, dancing) contributes a phrase —
     otherwise the words would fight the type filter and re-create the name-matching bug. */
  const terms = [typed, typed ? '' : (occ.q || label(picked)), ...areas].filter(Boolean).join(' ');
  const out = await fetchVenues(terms, city, sliderState().tier, undefined, kind, {
    /* Your position only means something in the city you are standing in. Searching another
       city with it attached sent New York searches to Cape Town venues (and distances). */
    coords: hereCity && hereCity.toLowerCase() === city.toLowerCase() ? here : null,
    includedType: occ.type,
    openNow: occ.openNow,
    strictWords: !!typed,
    occasion: typed ? '' : picked,
  });
  if (seq !== loadSeq) return;

  if (out.status !== 'ok') {
    /* A daily quota cap is NOT a transient network blip, and telling someone to "try
       again in a moment" when the answer is "not until tomorrow" is the Recover stage
       lying to them (§5). Google returns 429 for it, so it gets its own sentence. */
    $('list').innerHTML = '<p class="empty">' + (
      out.status === 'http' && out.code === 429
          ? 'Places for ' + esc(city) + ' are busy right now. Try again in a minute, or cook something tonight.'
          : navigator.onLine === false
            ? 'You’re offline. Your saved places still open from the Saved tab.'
            : 'Couldn’t load places for ' + esc(city) + ' just now. Try again in a moment, or try a nearby city.')
      + '</p><button type="button" class="lvbtn" id="retry">Try again</button>';
    const rt = document.getElementById('retry');
    if (rt) rt.onclick = () => void render();
    return;
  }
  /* Apply the radius the reader actually set. Venues with no coordinates are KEPT, not
     dropped — an unknown distance is not a known-too-far one, and quietly hiding real
     places to make a filter look tidy is the same lie the fake slider was. They sort
     last. When we have no position at all the filter cannot run, and it says so rather
     than pretending to have filtered. */
  const measured = out.venues.map((v) => ({ v, km: venueKm(v) }));
  const inRange = here && d !== 'any'
    ? measured.filter(({ km }) => km === undefined || km <= (d as number))
    : measured;
  /* Open first, then nearest. Sorting on distance alone undid the open-first ranking, and a
     place shut until Tuesday became Sunday's "Tonight's pick" because it was 650 m away. */
  /* "Open" only earns the lead nearby: an open brewery 20 km away is not tonight's answer
     over a place round the corner whose hours we don't know. Closed always sinks. */
  const openRank = (v: Venue) => {
    if (v.openNow === false) return 0;
    const km = venueKm(v);
    return v.openNow === true && (km === undefined || km <= 8) ? 2 : 1;
  };
  /* Fit comes before open. The city file returns the places that match the mood first and
     pads a short list with the rest of the city; sorting the whole list on open-and-near
     threw that order away, so at 21:40 "Slow morning" led with an open curry house and KFC
     while every brunch place sat at the bottom. A place that is open but wrong is not an
     answer. Within each band, open and near still lead. */
  const fitRank = (v: Venue) => v.fit ?? (v.fits === false ? 0 : 1);
  /* A dish mood (Pizza, Sushi) leads with a place that says it is that dish, not a cafe that
     lists it: at 22:30 an open pottery cafe with its own photo led Pizza over NY Slice.
     Meals and occasions (Breakfast, Slow morning) keep photos first, since a cafe that
     serves breakfast is a fair answer and the breakfast chains have no usable photo. */
  const dish = !typed && /^[a-z]+_restaurant$/.test(occ.type || '') && !/^(breakfast|brunch)_/.test(occ.type || '')
    ? (occ.type || '').replace('_restaurant', '') : '';
  const named = (v: Venue) => (dish && (v.cuisine || '').toLowerCase().includes(dish) ? 1 : 0);
  /* Photos first among the places that fit (Lunika's call, 13 Dec). Every brunch chain in
     Cape Town has no usable photo, so ranking strict category matches above cafés that say
     they serve breakfast left Breakfast with 7 blank tiles in its first 12; photos first
     inside the fitting places leaves 1. A place that does not fit never jumps one that does.
     Then how well it fits, then open, then distance. */
  const fits = (v: Venue) => (fitRank(v) > 0 ? 1 : 0);
  const hasPhoto = (v: Venue) => (v.photoUrl ? 1 : 0);
  inRange.sort((a, b) => fits(b.v) - fits(a.v) || named(b.v) - named(a.v) || hasPhoto(b.v) - hasPhoto(a.v) || fitRank(b.v) - fitRank(a.v)
    || openRank(b.v) - openRank(a.v) || (a.km ?? Infinity) - (b.km ?? Infinity));
  venues = inRange.map((x) => x.v);
  /* The first card is the featured one, drawn large. It leads with a photo where any
     place in the list has one, so the biggest tile on the screen is not a grey box. */
  if (!venues[0]?.photoUrl) {
    const at = venues.findIndex((v) => v.photoUrl && fitRank(v) >= fitRank(venues[0]) && openRank(v) >= openRank(venues[0]));
    if (at > 0) venues.unshift(...venues.splice(at, 1));
  }
  /* The big tile carries a photo the place chose to be seen by (its own share image or brand
     photo) over one lifted from its gallery: Lily's gallery gave chicken strips, which then led
     Breakfast. Only among the next few, and only a place that fits and is not known closed. */
  if (venues[0]?.photoPicked) {
    const at = venues.slice(0, 8).findIndex((v) => v.photoUrl && !v.photoPicked && fits(v) >= fits(venues[0]) && openRank(v) > 0);
    if (at > 0) venues.unshift(...venues.splice(at, 1));
  }
  const kmOf = new Map(inRange.map((x) => [x.v.id, x.km]));
  if (!venues.length) {
    /* An empty list clears the map too. It kept the last search's pins, so "No place in Cape
       Town matches" sat beside 40 pizza pins on desktop. */
    setPins([], () => {});
    /* Recover (§5) has to name the constraint that emptied the list, or the reader cannot
       tell which control to move. */
    $('list').innerHTML = out.venues.length
      ? '<p class="empty">' + out.venues.length + ' came back in ' + esc(city)
        + ', but none within ' + esc(formatDistance(d as number, distanceLocale())) + ' of you. Widen the distance.</p>'
      : '<p class="empty">' + (typed
        ? 'No place in ' + esc(city) + ' matches "' + esc(typed) + '" in our data. Try a cuisine, a name or a neighbourhood, or pick an occasion above.'
        : 'Nothing came back for that in ' + esc(city) + '. Try another occasion, or widen the spend.') + '</p>';
    return;
  }
  /* Say where the list came from when it is NOT Google, and SAY WHY.
     The provenance used to be sniffed off `venues[0].id`, which could report the source
     but never the cause — so an unset key, a rejected key, a spent daily quota and a dead
     network all produced one identical screen: real names, no photographs, and an
     occasion filter that barely bit. The owner saw "the restaurants aren't working and
     they're not showing pics" and had no way to tell anyone which of the four it was.
     The reason now travels with the result, so the next diagnosis is a readout. */
  const fromOsm = out.source === 'osm';
  $('rc').textContent = venues.length + (kind === 'bar' ? (venues.length === 1 ? ' bar' : ' bars') : (venues.length === 1 ? ' place' : ' places'))
    + (fromOsm ? ' · from OpenStreetMap' : '');
  const note = $('srcnote');
  /* The footer used to say "powered by Google" on every list, including the ones Google
     never touched. Name the source this list actually came from — and the attribution
     Overture (CDLA) and OpenStreetMap (ODbL) require. */
  const attrib = document.getElementById('attrib');
  if (attrib) attrib.textContent = out.source === 'places' ? 'Place data powered by Google'
    : fromOsm ? 'Place data © OpenStreetMap contributors'
      : 'Place data: Overture Maps Foundation · © OpenStreetMap contributors';
  if (fromOsm) {
    /* Each sentence is the truth about a DIFFERENT thing, and the user acts on each
       differently: the first two are the owner's console, the third is a wait, the
       fourth is a retry. Merging them into "something went wrong" is what cost two
       sessions of guessing. */
    const why = out.reason === 'unconfigured'
      ? 'No Google Places key is set on this deployment'
      : out.reason === 'denied'
        ? 'Google rejected the Places key — check its API and referrer restrictions'
        : out.reason === 'quota'
          ? "Today's Google Places allowance is used up"
          : 'Google Places could not be reached just now';
    /* The reader is choosing dinner, not debugging a key — so the card speaks to them in
       their own terms (what is different about this list), while the engineering reason
       stays in the console for the owner. Still honest about the degrade (§5), just
       addressed to the person who can actually act on it. */
    console.warn('[whats-good] venues via OSM fallback:', why);
    note.textContent = "You're seeing a lighter list right now — real places nearby, "
      + 'but without photos or ratings, and matched on cuisine rather than the full occasion.';
    note.style.display = '';
  } else if (out.source === 'city') {
    /* Our own city file carries real names, phones, websites and the venue's own photo, but
       no published prices or hours — so the price and open-now controls cannot narrow it,
       and the reader is told so rather than shown a filter that silently did nothing (§2B). */
    /* Hours now come from the venue's own site or OpenStreetMap where either publishes
       them. Only when most of the list still has none is the reader warned. */
    const withHours = venues.filter((v) => v.openNow !== undefined).length;
    if (withHours * 2 < venues.length) {
      note.textContent = 'Most of these places don’t publish opening hours online, '
        + 'so tap through to their site or call before you go.';
      note.style.display = '';
    } else {
      note.textContent = '';
      note.style.display = 'none';
    }
  } else {
    note.textContent = '';
    note.style.display = 'none';
  }
  /* The hero was a flat panel on every screen — the single largest surface in the app,
     carrying no photograph, on a product whose selling point is photography. It now
     borrows the top result's own Places photo: real, already fetched for the card below
     it, costs no extra request, and it is a picture OF the thing being recommended
     rather than stock. It changes as the occasion changes, which is the point. */
  /* The pick is the best-evidenced of the nearest few, not simply row one: a place that is
     open now, says what it is in its own words and shows a photograph beats one we know
     nothing about. Distance order is kept everywhere else. */
  /* A place that fits the occasion beats a better-photographed one that does not: a sushi
     bar is not a slow morning however good its picture. */
  const anyFits = venues.some((v) => v.fits);
  /* A photo lifted from the venue's gallery earns nothing here: it is whatever dish came
     first, and it put Lily's chicken strips on the big Breakfast tile at 22:00. */
  const evidence = (v: Venue) => (v.openNow === true ? 3 : v.openNow === false ? -2 : 0)
    + (v.about ? 1 : 0) + (v.photoUrl && !v.photoPicked ? 3 : 0) + (anyFits && v.fits === false ? -10 : 0)
    + (dish && (v.cuisine || '').toLowerCase().includes(dish) ? 4 : 0);
  const verdicts = readVerdicts();
  /* "Not for me" sinks to the end, and can never be the pick. */
  venues = [...venues.filter((v) => verdicts[v.name] !== 'no'), ...venues.filter((v) => verdicts[v.name] === 'no')];
  const score = (v: Venue) => evidence(v) + (verdicts[v.name] === 'yes' ? 2 : verdicts[v.name] === 'no' ? -99 : 0);
  const top = venues.slice(0, 20);
  const best = top.reduce((b, v, i) => (score(v) > score(top[b]) ? i : b), 0);
  if (best) venues = [venues[best], ...venues.slice(0, best), ...venues.slice(best + 1)];
  /* The mood line promises a pick you can walk to (approved 24 Dec). Where the reader's
     position is known, the lead is the best-scored fitting place within a 40-minute walk
     that is not known to be shut, open ones first. The rest keep their order, so a place
     further out with better evidence is still second. */
  if (located && MOOD_TABS.has(tab)) {
    const walkable = (v: Venue) => { const w = walkMin(venueKm(v)); return w !== undefined && w <= 40 && fits(v) === 1 && openRank(v) > 0 && verdicts[v.name] !== 'no'; };
    const near = venues.slice(0, 20).map((v, i) => ({ v, i })).filter(({ v }) => walkable(v));
    const open = near.filter(({ v }) => v.openNow === true);
    const pool = open.length ? open : near;
    const lead = pool.reduce<{ v: Venue; i: number } | null>((b, x) => (!b || score(x.v) > score(b.v) ? x : b), null);
    if (lead && lead.i > 0) venues = [lead.v, ...venues.slice(0, lead.i), ...venues.slice(lead.i + 1)];
  }
  heroPhoto(venues.find((v) => v.photoUrl)?.photoUrl);
  $('list').innerHTML = '';
  /* A new list rises in, card by card. Moving a slider over the same list does not replay it. */
  const listKey = [picked, ($('q') as HTMLInputElement).value.trim(), city, tab].join('|');
  $('list').classList.toggle('enter', listKey !== lastListKey);
  lastListKey = listKey;
  venues.forEach((v, i) => {
    /* A <button>, not the prototype's <div>. The prototype made result cards clickable
       divs, which no keyboard or screen-reader user can reach or activate — the same
       shape its own recipe card (`.rc`) already avoids by being a real button. Identical
       rendering, since `.card` supplies every visual property. */
    const c = document.createElement('button');
    c.type = 'button';
    c.className = 'card';
    c.setAttribute('role', 'button');
    c.dataset.name = v.name;
    /* openNow is compared against undefined, never truthiness: `false` is a real answer
       and a truthy check swallows it (CLAUDE.md §8.3). */
    /* "Open now" on a place that shuts in fifteen minutes is technically true and
       practically a wasted journey. closingSoon is already computed from the hours the
       search returned, so say the more useful thing when it applies. */
    /* No hours published: say nothing, rather than print "Hours unknown" on half the list. */
    const status = v.openNow === undefined
      ? ''
      : v.openNow
        ? (v.closingSoon
            ? '<span class="st w"><i></i>Closing soon' + (v.closesAt ? ' · ' + esc(v.closesAt) : '') + '</span>'
            : '<span class="st"><i></i>' + (v.closesAt ? 'Open till ' + esc(v.closesAt) : 'Open now') + '</span>')
        : '<span class="st w"><i></i>Closed' + (v.opensNext ? ' · opens ' + esc(v.opensNext) : '') + '</span>';
    /* The rating leads the meta line. It is the one signal people actually choose on, it
       is already in the field mask (same Enterprise SKU as the search itself, so it costs
       nothing extra), and it was being fetched and thrown away. Count rides with it
       because a 4.9 from three people is not a 4.9 — the average alone is a half-truth. */
    const stars = typeof v.rating === 'number'
      ? formatQuantity(v.rating, 1) + '★' + (v.userRatingCount ? ' (' + v.userRatingCount.toLocaleString() + ')' : '')
      : null;
    /* The real, measured distance — not `fallbackDistance`, which both data sources set
       to the empty string, so this line has never once carried a distance. */
    const km = kmOf.get(v.id);
    const lead = i === 0;
    const walk = walkMin(km);
    const meta = [stars, km === undefined ? null
      : lead && walk !== undefined && walk <= 40 ? walk + ' min walk' : formatDistance(km, distanceLocale()),
      v.spend ? v.spend + ' a dish' : typeof v.priceTier === 'number' ? PR[v.priceTier - 1] : null]
      .filter(Boolean).join(' · ');
    /* Type AND neighbourhood, not one or the other. "Italian" alone does not tell you
       whether it is worth the trip; "Italian · Sea Point" does, and both were already
       loaded. Falls back cleanly when Google gives us only one of them. */
    const sub = [v.cuisine, shortAddr(v.address)].filter(Boolean).join(' · ');
    /* The first place is the answer, not row one of a directory: a large photograph and
       one sentence of reasons, each clause a real field (kind, area, hours, distance, its
       own words). The rest follow as comparable rows. */
    if (lead) c.classList.add('pick');
    const reason = lead ? pickReason(v) : '';
    const said = verdicts[v.name];
    const rr = ratingRef(placeRef(v), v.id);
    const rline = rr ? cardLine(cached(rr)) : '';
    c.innerHTML = (lead ? '<p class="pk">' + esc(pickLabel(v)) + '</p>' : '')
      + '<div ' + phAttrs(v.photoUrl, v.name, 'th', v.cuisine || '') + '>'
      + (lead && v.photoUrl ? '<span class="ov"><h3>' + esc(v.name) + '</h3></span>' : '') + '</div>'
      + '<div style="min-width:0;flex:1">'
      + (lead && v.photoUrl ? '' : '<h3>' + esc(v.name) + '</h3>') + '<p class="sub">' + esc(sub) + '</p>'
      + (said ? '<p class="said">' + (said === 'yes' ? 'You said: worth it' : 'You said: not for me') + '</p>' : '')
      + (reason ? '<p class="why">' + esc(reason) + '</p>' : '')
      + '<div class="exit">'
      + status
      + (rr ? '<span class="cmt rt" data-rr="' + esc(rr) + '"' + (rline ? '' : ' hidden') + '>' + esc(rline) + '</span>' : '')
      + (meta ? '<span class="cmt">' + esc(meta) + '</span>' : '')
      + saveBtn('places', v.name) + '</div>'
      + '</div>';
    c.querySelector('.savebtn')!.addEventListener('click', (e) => {
      e.stopPropagation();
      toggleSave('places', v.name, e.currentTarget as HTMLElement,
        { subtitle: v.cuisine || v.address, image: v.photoUrl, ref: placeRef(v) });
    });
    c.style.setProperty('--i', String(Math.min(i, 10)));
    c.onclick = () => openWithMorph(c, i);
    c.dataset.i = String(i);
    c.addEventListener('mouseenter', () => hiPin(i));
    c.addEventListener('mouseleave', () => hiPin(null));
    c.addEventListener('focus', () => hiPin(i));
    /* The pick stands alone; everything after it is one comparable grid, which the
       stylesheet lays out as rows on a phone and as photo cards beside the map on a
       desktop. */
    if (i === 0) {
      $('list').appendChild(c);
    } else {
      let al = $('list').querySelector('.rgrid') as HTMLDivElement | null;
      if (!al) { al = document.createElement('div'); al.className = 'rgrid'; $('list').appendChild(al); }
      al.appendChild(c);
    }
    setTimeout(() => c.classList.add('in'), 35 + i * 58);
  });
  /* Dress the occasion tiles from the search the user just ran. heroPreview() is
     deliberately never called on arrival — it cost a billed Places search per tab and per
     city change and took the app down with "Quota exceeded ... SearchTextRequest per day"
     on 2026-08-14 — so the tiles cannot be filled before the first search without
     reintroducing exactly that. These photographs are already paid for and in memory. */
  listNotes(located, measured);
  setPins(venues.slice(0, 60).map((v, i) => ({ i, lat: v.latitude as number, lon: v.longitude as number, name: v.name })), (i) => {
    const card = document.querySelector<HTMLElement>('#list .card[data-i="' + i + '"]');
    if (!card) return;
    document.querySelectorAll('#list .card.lit').forEach((c) => c.classList.remove('lit'));
    card.classList.add('lit');
    hiPin(i);
    card.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'center' });
  });
  lazyOwnPhotos(venues);
  void fillCardRatings();
  const shots = venues.map((v) => v.photoUrl).filter((u): u is string => !!u);
  dressTiles(shots);
  savePhotos(city + '|' + tab, shots);
}

/* Two things the list cannot show by itself (approved 24 Dec). Without the reader's
   position there is no walk to give, so one line asks where they are, at the top of the
   list, and the city's places still show under it rather than a blank. When everything
   within a short walk says it is shut, one line says so and names the closest place that
   says it is open. "Says" because a place that publishes no hours may well be open. */
function listNotes(located: boolean, measured: { v: Venue; km?: number }[]) {
  if (!MOOD_TABS.has(tab)) return;
  const L = $('list');
  const line = document.createElement('p');
  line.className = 'lnote';
  if (!located) {
    line.id = 'askwhere';
    line.innerHTML = 'Where are you? <button type="button" class="lnk" id="askloc">Use my location</button>'
      + (cityMeta(city).areas.length ? ' or <button type="button" class="lnk" id="askarea">pick an area</button>' : '')
      + ' to see walking times.';
    L.prepend(line);
    ($('askloc') as HTMLButtonElement).onclick = async () => {
      const k = picked;
      ($('askloc') as HTMLButtonElement).textContent = 'Asking your browser…';
      await locateMe();
      if (here && hereCity) {
        /* locateMe() rebuilds the screen on the lead mood; put back the one they chose. */
        const tile = k ? document.querySelector<HTMLElement>('.tile[data-k="' + k + '"]') : null;
        if (k && tile && picked !== k) pick(k, tile); else void render();
      } else {
        line.textContent = 'Location is off for this site. Pick an area under Refine, or turn location on in your browser settings.';
      }
    };
    const aa = document.getElementById('askarea');
    if (aa) aa.onclick = () => {
      const tog = $('reftog') as HTMLElement;
      if (tog.offsetParent && document.body.dataset.refine !== 'on') tog.click();
      const chip = document.querySelector<HTMLElement>('#areas .chip');
      chip?.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
      chip?.focus({ preventScroll: true });
    };
    return;
  }
  /* About a 25-minute walk. */
  const near = measured.filter((x) => x.km !== undefined && x.km <= 2);
  if (!near.length || near.some((x) => x.v.openNow === true) || !near.some((x) => x.v.openNow === false)) return;
  const open = measured.filter((x) => x.v.openNow === true && x.km !== undefined)
    .sort((a, b) => (a.km as number) - (b.km as number))[0];
  const walk = open ? walkMin(open.km) : undefined;
  line.id = 'noneopen';
  line.textContent = 'Nothing within a short walk says it’s open right now.'
    + (open ? ' The closest that does is ' + open.v.name + ', '
      + (walk !== undefined && walk <= 40 ? walk + ' min walk' : formatDistance(open.km as number, distanceLocale()) + ' away') + '.'
      : ' None of the places further out say so either.');
  L.prepend(line);
}

/* The shared "Worth it?" score on each card, read in one call for the whole list. A card
   shows nothing until its place has enough ratings to be a score (ratings.ts, MIN). */
async function fillCardRatings() {
  const spans = [...document.querySelectorAll<HTMLElement>('#list .card .rt[data-rr]')];
  if (!spans.length) return;
  const got = await countsFor(spans.map((s) => s.dataset.rr || ''));
  spans.forEach((s) => paintCardRating(s.dataset.rr || '', got.get(s.dataset.rr || '')));
}
function paintCardRating(rr: string, c?: { yes: number; total: number }) {
  document.querySelectorAll<HTMLElement>('#list .card .rt[data-rr]').forEach((s) => {
    if (s.dataset.rr !== rr) return;
    const line = cardLine(c);
    s.textContent = line;
    s.hidden = !line;
  });
}

/* Cards with no photo of their own fill in once they are near the screen; the list never
   waits on it, and initials stay if nothing usable comes back. Two sources, in order:
   1. For OpenStreetMap venues with a website, /api/og reads that site's share photo.
   2. For any venue with coordinates, /api/street asks Mapillary for a street photo that
      faces the door. It answers {off:true} until a Mapillary token is set in Vercel, and
      after the first such answer this page stops asking. */
const ogSeen = new Map<string, string | null>();
const streetSeen = new Map<string, { photo?: string; credit?: string } | null>();
let streetOff = false;
function lazyOwnPhotos(venues: Venue[]) {
  if (!('IntersectionObserver' in window)) return;
  const io = new IntersectionObserver((entries) => {
    entries.forEach((e) => {
      if (!e.isIntersecting) return;
      io.unobserve(e.target);
      const card = e.target as HTMLElement;
      const v = venues[Number(card.dataset.i)];
      const ph = card.querySelector<HTMLElement>('.ph[data-mono]');
      if (!v || !ph) return;
      /* Resolves true only once a real photo is on the card. */
      const apply = (u: string | null | undefined, credit?: string) => new Promise<boolean>((done) => {
        if (!u) { done(false); return; }
        const img = new Image();
        img.onload = () => {
          if (img.naturalWidth < 300 || img.naturalHeight < 200) { done(false); return; } // a logo, not a photo
          ph.classList.add('has-photo');
          ph.style.backgroundImage = "url('" + u.replace(/'/g, '%27') + "')";
          ph.removeAttribute('data-mono');
          if (credit) ph.dataset.credit = credit;
          v.photoUrl = u;
          done(true);
        };
        img.onerror = () => done(false);
        img.src = u;
      });
      const own = async (): Promise<boolean> => {
        const site = v.externalLink;
        if (!site || !v.hasOwnWebsite || !v.id.startsWith('osm-')) return false;
        if (!ogSeen.has(site)) {
          const d = await fetch('/api/og?u=' + encodeURIComponent(site))
            .then((r) => (r.ok ? r.json() : {})).catch(() => ({})) as { photo?: string };
          ogSeen.set(site, d.photo || null);
        }
        return apply(ogSeen.get(site));
      };
      const street = async (): Promise<boolean> => {
        if (streetOff || typeof v.latitude !== 'number' || typeof v.longitude !== 'number') return false;
        const key = String(Math.round(v.latitude * 1e5)) + ',' + String(Math.round(v.longitude * 1e5));
        if (!streetSeen.has(key)) {
          const d = await fetch('/api/street?lat=' + String(Math.round(v.latitude * 1e6) / 1e6) + '&lon=' + String(Math.round(v.longitude * 1e6) / 1e6))
            .then((r) => (r.ok ? r.json() : {})).catch(() => ({})) as { photo?: string; credit?: string; off?: boolean };
          if (d.off) { streetOff = true; return false; }
          streetSeen.set(key, d.photo ? d : null);
        }
        const hit = streetSeen.get(key);
        return apply(hit?.photo, hit?.credit);
      };
      void own().then((ok) => (ok ? true : street()));
    });
  }, { rootMargin: '300px 0px' });
  venues.forEach((v, i) => {
    if (v.photoUrl) return;
    const card = document.querySelector<HTMLElement>('#list .card[data-i="' + i + '"]');
    if (card) io.observe(card);
  });
}

async function renderRecipes() {
  const seq = ++loadSeq;
  /* The venue list's notes (opening hours, lighter list) say nothing about recipes. */
  const srcnote = $('srcnote'); srcnote.textContent = ''; srcnote.style.display = 'none';
  $('list').innerHTML = LOOKING;
  let list: Recipe[] = [];
  /* On this tab the search box searches the recipes themselves: every typed word has to
     appear in the title, ingredients, cuisine or tags. An effort picked as well narrows it. */
  const words = ($('q') as HTMLInputElement).value.toLowerCase().split(/[^\p{L}\p{N}]+/u)
    .filter((w) => w.length > 2 && !['and', 'with', 'the', 'for', 'something'].includes(w));
  const all = await loadCorpus();
  if (words.length) {
    const hay = (r: Recipe) => [r.title, r.cuisine, r.category, ...(r.ingredients || []), ...(r.tags || [])]
      .join(' ').toLowerCase();
    list = spread(all.filter((r) => (picked === 'any' || r.o?.includes(picked!))
      && words.every((w) => hay(r).includes(w))), 36);
    if (seq !== loadSeq) return;
    if (!list.length) {
      $('rc').textContent = '';
      $('list').innerHTML = '<p class="empty">No recipes with all of those words yet. Try fewer words, or pick an effort.</p>';
      return;
    }
  } else list = spread(all.filter((r) => picked === 'any' || r.o?.includes(picked!)), 36);
  if (!list.length && !words.length) {
    try {
      const res = await fetch('/api/recipes?occasion=' + encodeURIComponent(picked!));
      list = res.ok ? ((await res.json()).recipes || []) : [];
    } catch { list = []; }
  }
  if (seq !== loadSeq) return;
  if (!list.length) {
    $('list').innerHTML = '<p class="empty">No recipes came back for that. Try another kind of effort.</p>';
    return;
  }
  recipes = list;
  setPins([], () => {});
  heroPhoto(list.find((m) => m.image)?.image);
  $('rc').textContent = list.length + ' recipes';
  $('list').innerHTML = '';
  list.forEach((m, i) => {
    const b = document.createElement('button');
    b.className = 'rc'; b.type = 'button';
    b.setAttribute('aria-label', 'Open ' + m.title);
    /* The card was a <button> that did nothing: recipes you could look at and not
       open. Cook was the only tab with no second screen. */
    b.addEventListener('click', () => recipe(i));
    b.innerHTML = '<div ' + phAttrs(m.image, m.title) + '></div><div class="bd2"><h3>' + esc(m.title) + '</h3>'
      + '<p>' + esc([m.publisher, m.cuisine || m.category, m.timeLabel,
        m.rating && m.ratings ? m.rating + '★ (' + m.ratings.toLocaleString() + ')' : ''].filter(Boolean).join(' · ')) + '</p>'
      + '<div class="meta">' + saveBtn('recipes', m.title) + '</div></div>';
    b.querySelector('.savebtn')!.addEventListener('click', (e) => {
      e.stopPropagation();
      toggleSave('recipes', m.title, e.currentTarget as HTMLElement,
        { subtitle: m.publisher || '', image: m.image });
    });
    $('list').appendChild(b);
    setTimeout(() => b.classList.add('in'), 35 + i * 55);
  });
}

/* The recipe screen. Every field comes straight off the publisher's own schema.org Recipe
   JSON-LD (api/recipes.ts) — the ingredients as listed, the method as written, the cook
   time the publisher declared, and a link back to the page it came from. Nothing is
   computed or guessed: a made-up cook time is the same failure as a fake dish price (§8),
   so a field the source omitted is simply absent. */
function recipe(idx: number) {
  const m = recipes[idx];
  if (!m) return;
  const nsteps = m.nsteps ?? m.steps?.length ?? 0;
  const sub = [m.publisher, m.cuisine || m.category, m.timeLabel, m.serves ? 'Serves ' + m.serves.replace(/^serves\s*/i, '') : '',
    m.rating && m.ratings ? m.rating + '★ from ' + m.ratings.toLocaleString() + ' ratings' : ''].filter(Boolean).join(' · ');

  $('detail').innerHTML =
    '<button class="back" id="bk">← Back to ' + esc(label(picked || 'local')) + '</button>'
    + '<div ' + phAttrs(m.image, m.title, 'dhero') + '><div class="in"><h2>' + esc(m.title) + '</h2>'
      + (sub ? '<p class="sub">' + esc(sub) + '</p>' : '') + '</div></div>'
    + (m.tags.length ? '<div class="rtags">' + m.tags.map((t) => '<span class="pz">' + esc(t) + '</span>').join('') + '</div>' : '')
    + '<div class="dgrid"><div>'
      /* The method is the publisher's own writing, so it stays on their page: we show what
         to buy and send the cook there for how to make it. */
      + '<h4>Method</h4><p class="msrc">' + esc(m.publisher) + ' wrote this one'
        + (nsteps ? ' in ' + nsteps + (nsteps === 1 ? ' step' : ' steps') : '')
        + '. The method is on their page.</p>'
        + '<a class="cta" style="text-align:center;text-decoration:none" href="' + esc(m.source)
        + '" target="_blank" rel="noopener">Read the method at ' + esc(m.publisher) + '</a>'
    + '</div><div><div class="side">'
      + (m.ingredients.length
          ? '<h4 class="sh">Ingredients</h4><div class="ings">' + m.ingredients.map((n2) =>
              '<div class="ing"><span>' + esc(n2) + '</span></div>').join('') + '</div>'
          : '')
      + (m.video
          ? '<a class="cta" style="text-align:center;text-decoration:none" href="' + esc(m.video) + '" target="_blank" rel="noopener noreferrer">Watch it made</a>'
          : '')
      + '<button class="cta2" id="sv" aria-pressed="' + isSaved('recipes', m.title) + '">' + (isSaved('recipes', m.title) ? 'Saved' : 'Save') + '</button>'
    + '</div></div></div>';

  listScrollY = window.scrollY;
  returnView = document.body.dataset.view === 'list' ? 'list' : 'browse';
  document.body.dataset.view = 'detail';
  updateTray();
  history.pushState({ wgDetail: true }, '');
  window.scrollTo({ top: 0, behavior: 'smooth' });
  $('bk').onclick = () => history.back();
  const sv = document.getElementById('sv');
  if (sv) sv.onclick = () => toggleSave('recipes', m.title, sv, { subtitle: m.publisher || '', image: m.image });
}

let lastListKey = '';
/* The name on the card travels up to become the heading of the place's page, where the
   browser can do it (View Transitions). Elsewhere, or with reduced motion, it just opens. */
function openWithMorph(card: HTMLElement, idx: number) {
  const doc = document as Document & { startViewTransition?: (cb: () => void) => unknown };
  if (!doc.startViewTransition || matchMedia('(prefers-reduced-motion: reduce)').matches) { venue(idx); return; }
  const h = card.querySelector<HTMLElement>('h3');
  if (h) h.style.viewTransitionName = 'vname';
  doc.startViewTransition(() => {
    if (h) h.style.viewTransitionName = '';
    venue(idx);
    window.scrollTo(0, 0);
  });
}

function venue(idx: number, hop = false) {
  const v = venues[idx];
  if (!v) return;
  /* These were four glyphs with no words, one of which (Instagram) never had a link at
     all and rendered as nothing — so the row read as broken icons. A link that cannot say
     where it goes should not be on the page. Each surviving entry now carries its own
     label and only appears when it actually resolves somewhere. */
  const soc: [string, string, string | null][] = [
    ['Website', GM, v.externalLink || null],
    ['WhatsApp', WA, v.phone ? 'https://wa.me/' + v.phone.replace(/[^\d]/g, '') : null],
    ['Directions', GM, v.latitude && v.longitude
      ? 'https://www.google.com/maps/search/?api=1&query=' + v.latitude + ',' + v.longitude
      : 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(v.name + ' ' + v.address)],
    ['Search', TA, 'https://www.google.com/search?q=' + encodeURIComponent(v.name + ' ' + v.address)],
  ];
  const gal = (v.galleryUrls || []).slice(0, 4);
  /* The useful part, in the order a person on a street decides: can I go now, what will
     it cost, how far, is it any good. The kind of place already sits under the name, so it
     no longer takes a cell here. A row with no real field is absent, never an empty cell:
     the old fixed grid left "Kind: Cafe" beside a blank grey box. */
  const kmHere = venueKm(v);
  const facts = [
    v.openNow === undefined ? null
      : v.closesAt ? [v.closingSoon ? 'Closing soon' : 'Closes', v.closesAt, 'open now']
        : !v.openNow && v.opensNext ? ['Opens', v.opensNext, 'closed now']
          : ['Today', v.openNow ? (v.closingSoon ? 'Closing soon' : 'Open') : 'Closed', v.hoursToday || ''],
    v.spend ? ['Most dishes', v.spend, 'from their menu']
      : typeof v.priceTier === 'number' ? ['Spend', PR[v.priceTier - 1], 'per head'] : null,
    kmHere !== undefined ? ['Distance', formatDistance(kmHere, distanceLocale()), ''] : null,
    typeof v.rating === 'number'
      ? ['Rating', formatQuantity(v.rating, 1),
        v.userRatingCount ? formatQuantity(v.userRatingCount, 0) + ' ratings' : '']
      : null,
  ].filter(Boolean) as [string, string, string][];
  const unpublished = v.openNow === undefined && typeof v.priceTier !== 'number' && !v.spend;
  const vrr = ratingRef(placeRef(v), v.id);

  $('detail').innerHTML =
    '<button class="back" id="bk">← Back to ' + esc(label(picked || 'local')) + '</button>'
    /* No photograph, no picture frame. The empty hero was the largest surface on the page
       and said nothing but an initial, pushing every useful fact below the fold. Without a
       real photo the name itself is the header. */
    + (v.photoUrl
      ? '<div ' + phAttrs(v.photoUrl, v.name, 'dhero') + '><div class="in"><h2>' + esc(v.name) + '</h2>'
        + '<p class="sub">' + esc([v.cuisine, v.address].filter(Boolean).join(' · ')) + '</p></div></div>'
        + (v.photoNote ? '<p class="phnote">' + esc(v.photoNote) + '</p>' : '')
      /* A div, not a <header>: the app's own header rule is a space-between flex row and
         flung the address off to the right of the name. */
      : '<div class="dhead"><h2>' + esc(v.name) + '</h2>'
        + (v.cuisine ? '<p class="kind">' + esc(v.cuisine) + '</p>' : '')
        + (v.address ? '<p class="addr">' + esc(v.address) + '</p>' : '') + '</div>')
    /* The gallery was six dead squares. A photograph the reader can see but not open is a
       control that looks interactive and is not, so each one is now a real link to the
       full-size image. */
    /* Opening a photograph in a new tab throws the reader out of the app to look at one
       picture, and back is then the browser's problem, not ours. It opens in place. */
    + (gal.length ? '<div class="gal">' + gal.map((u, gi) =>
        '<button type="button" class="galb" data-gi="' + gi + '" aria-label="View photo ' + (gi + 1)
        + ' of ' + esc(v.name) + '" ' + phAttrs(u, v.name) + '></button>').join('') + '</div>' : '')
    + (v.citySlug && v.hasOwnWebsite ? '<div id="rgal" class="rgal" aria-busy="true"><div class="mos sk"><i></i><i></i><i></i><i></i><i></i></div></div>' : '')
    + '<dl class="util">' + facts.map((f) =>
        '<div><dt>' + esc(f[0]) + '</dt><dd><b>' + esc(f[1]) + '</b>'
        + (f[2] ? '<span>' + esc(f[2]) + '</span>' : '') + '</dd></div>').join('')
      + (unpublished
        ? '<p class="unpub">Hours and prices aren’t published for this place yet. Call or check their site before you go.</p>'
        : '')
    + '</dl>'
    + '<div class="dgrid"><div><div id="rmenu"></div>'
      /* "Known for" renders ONLY from a confirmed signature dish. The prototype shipped
         four hardcoded dishes WITH PRICES; a fake price sends someone across town for
         something that does not exist, so when there is nothing confirmed this module is
         absent and the venue's own link is the answer instead (§8.4). */

      /* Directions is the page's one primary action and already owns the button in the
         side panel; repeating it here split the decision in two. */
      /* Their own description, from their own site, and labelled as such: it is the
         venue speaking, not us vouching. */
      + (v.about ? '<div class="words"><h4>In their words</h4><blockquote>' + esc(v.about) + '</blockquote>'
        + (v.aboutSource ? '<p class="src">From ' + esc(v.aboutSource) + '</p>' : '') + '</div>' : '')
      + (v.goodToKnow && v.goodToKnow.length ? '<div class="know"><h4>Good to know</h4><ul>'
        + v.goodToKnow.map((t) => '<li>' + esc(t) + '</li>').join('') + '</ul><p class="src">From OpenStreetMap contributors</p></div>' : '')
      + '<h4>Find them</h4><div class="socials">' + soc.filter(([n]) => n !== 'Directions').map(([n, path, href]) => (href
          ? '<a class="soc" href="' + esc(href) + '" target="_blank" rel="noopener noreferrer" aria-label="' + n + '">'
            + '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="' + path + '"/></svg><span>' + esc(n) + '</span></a>'
          : '')).join('') + '</div>'
    + '</div><div><div class="side">'
      + '<a class="cta" style="text-align:center;text-decoration:none" href="' + esc(soc[2][2]!) + '" target="_blank" rel="noopener noreferrer">Directions</a>'
      + (placeRef(v) ? '<a class="cta2 tplan" style="text-align:center;text-decoration:none" href="#plan/' + placeRef(v) + '">Plan a table here</a>' : '')
      + (v.phone ? '<a class="cta2" style="text-align:center;text-decoration:none" href="tel:' + esc(v.phone) + '">Call</a>' : '')
      + (v.menuUrl ? '<a class="cta2" style="text-align:center;text-decoration:none" href="' + esc(v.menuUrl) + '" target="_blank" rel="noopener noreferrer">Menu</a>' : '')
      + (v.bookable && v.hasOwnWebsite ? '<a class="cta2" style="text-align:center;text-decoration:none" href="' + esc(v.externalLink) + '" target="_blank" rel="noopener noreferrer">Book</a>' : '')
      + (v.externalLink && !v.menuUrl ? '<a class="cta2" style="text-align:center;text-decoration:none" href="' + esc(v.externalLink) + '" target="_blank" rel="noopener noreferrer">' + (v.hasOwnWebsite ? 'Their site' : 'Find online') + '</a>' : '')
      + '<button class="cta2" id="sv" aria-pressed="' + isSaved('places', v.name) + '">' + (isSaved('places', v.name) ? 'Saved' : 'Save') + '</button>'
      + '<button class="cta2" id="al" type="button" data-n="' + esc(v.name) + '">' + listLabel(listsWith(v.name)) + '</button>'
      + '<div class="verdict" role="group" aria-labelledby="vq"><p id="vq">Been here? Was it worth it?</p>'
        + '<button type="button" class="vb" data-v="yes" aria-pressed="' + (readVerdicts()[v.name] === 'yes') + '">Worth it</button>'
        + '<button type="button" class="vb" data-v="no" aria-pressed="' + (readVerdicts()[v.name] === 'no') + '">Not for me</button>'
        + (vrr ? '<p class="vsum" id="vsum" aria-live="polite">' + esc(pageLine(cached(vrr))) + '</p>' : '') + '</div>'
      + '<div class="elsewhere"><p>Reviews and booking elsewhere</p>'
        + '<a class="cta2" href="' + esc(lookUpOn('dineplan.com/restaurant', v)) + '" target="_blank" rel="noopener noreferrer">Find on Dineplan</a>'
        + '<a class="cta2" href="' + esc(lookUpOn('eatout.co.za', v)) + '" target="_blank" rel="noopener noreferrer">Find on Eat Out</a></div>'
      /* Sharing a place is the single most common thing anyone does with a restaurant,
         and there was no way to do it. navigator.share is the 2024+ answer: it opens the
         real OS sheet, so the venue goes to WhatsApp or Messages in one tap on a phone.
         Desktop browsers mostly lack it, so the same button copies to the clipboard and
         says so — never a dead control. No API, no key, no cost. */
      + '<button class="cta2" id="sh">Share</button>'
      + '<button class="cta2" id="cp">Copy address</button>'
      + ((v.hoursWeekly && v.hoursWeekly.length)
          ? '<div class="hours">' + v.hoursWeekly.map((h, i) =>
              '<div' + (i === 0 ? ' class="now"' : '') + '><span>' + esc(h) + '</span></div>').join('')
            + (v.hoursSource ? '<p class="src">Hours from ' + esc(v.hoursSource) + '</p>' : '') + '</div>'
          : '')
    + '</div></div></div>'
    + nearbyHtml(v, idx);
  /* A history entry, so the phone's BACK GESTURE closes the venue instead of leaving the
     app — and so the list comes back where it was. The prototype had neither: it swapped
     a data attribute, so back exited the site and scroll reset to 0. */
  if (!hop) listScrollY = window.scrollY;
  $('detail').dataset.vid = v.id;
  if (document.body.dataset.view !== 'detail') returnView = document.body.dataset.view === 'list' ? 'list' : 'browse';
  document.body.dataset.view = 'detail';
  updateTray();
  /* Every place from our own city files has its own address, so the bar shows a link that
     can be copied, bookmarked or reopened. A place found by a live search keeps the page's. */
  const own = placePath(v);
  if (hop) history.replaceState({ wgDetail: true }, '', own); else history.pushState({ wgDetail: true }, '', own);
  document.title = v.name + " · What's Good";
  window.scrollTo({ top: 0, behavior: 'smooth' });
  $('bk').onclick = () => history.back();
  const sv = document.getElementById('sv');
  if (sv) sv.onclick = () => toggleSave('places', v.name, sv,
    { subtitle: v.cuisine || v.address, image: v.photoUrl, ref: placeRef(v) });
  /* A save is for you; a list is for someone. The place page offers both, side by side. */
  const al = document.getElementById('al');
  if (al) al.onclick = () => pickListsFor({ name: v.name, ref: placeRef(v), image: v.photoUrl, sub: v.cuisine || shortAddr(v.address) });
  document.querySelectorAll<HTMLButtonElement>('.verdict .vb').forEach((b) => {
    b.onclick = () => {
      const on = b.getAttribute('aria-pressed') !== 'true';
      setVerdict(v.name, on ? b.dataset.v as Verdict : null);
      document.querySelectorAll('.verdict .vb').forEach((o) =>
        o.setAttribute('aria-pressed', String(on && o === b)));
      /* Shared too: the newest tap wins if two are in flight. */
      if (vrr) {
        const mine = ++rateSeq;
        void rate(vrr, on ? b.dataset.v === 'yes' : null).then((c) => {
          if (mine !== rateSeq) return;
          const sum = document.getElementById('vsum');
          if (c) {
            if (sum && $('detail').dataset.vid === v.id) sum.textContent = pageLine(c);
            paintCardRating(vrr, c);
          } else if (sum && $('detail').dataset.vid === v.id) {
            sum.textContent = 'Couldn’t add that to the shared score just now. It’s kept on this device.';
          }
        });
      }
      /* The row in the list says it too, without waiting for the next search. */
      const row = [...document.querySelectorAll<HTMLElement>('#list .card')]
        .find((c) => c.dataset.name === v.name);
      if (row) {
        row.querySelector('.said')?.remove();
        if (on) {
          const p = document.createElement('p');
          p.className = 'said';
          p.textContent = b.dataset.v === 'yes' ? 'You said: worth it' : 'You said: not for me';
          row.querySelector('.exit')?.before(p);
        }
      }
    };
  });
  if (vrr) void countsFor([vrr]).then((got) => {
    const sum = document.getElementById('vsum');
    if (sum && $('detail').dataset.vid === v.id && got.has(vrr)) sum.textContent = pageLine(got.get(vrr));
  });
  void venueFacts(v);
  void venueMoment(v);
  void venueStory(v);
  void venueRich(v);
  wireNearby();

  /* A viewer, in the page. Escape and a click outside both close it, and focus returns to
     the thumbnail that opened it so a keyboard does not lose its place. */
  const shots = [v.photoUrl, ...gal].filter(Boolean) as string[];
  document.querySelectorAll<HTMLElement>('.galb').forEach((b) => {
    b.onclick = () => {
      const start = Number(b.dataset.gi || '0') + (v.photoUrl ? 1 : 0);
      openViewer(shots, start, b);
    };
  });

  /* What gets shared is the venue as a human would write it, plus a maps link that opens
     for the recipient whatever they use. Not a link back into this app: there is no route
     to a single venue yet, so a self-link would open the home screen and look broken. */
  const shareText = [v.name, [v.cuisine, v.address].filter(Boolean).join(' · ')]
    .filter(Boolean).join('\n');
  /* The link that goes out is this place's page on What's Good, so the person it is sent
     to lands here, on the place, with a preview card in WhatsApp. Only a place found by a
     live search, which has no page of its own, still goes out as a map link. */
  const shareUrl = own ? location.origin + own : soc[2][2]!;
  const flash = (el: HTMLElement, msg: string) => {
    const was = el.textContent;
    el.textContent = msg;
    setTimeout(() => { el.textContent = was; }, 1600);
  };
  const sh = document.getElementById('sh');
  if (sh) sh.onclick = async () => {
    const nav = navigator as Navigator & { share?: (d: ShareData) => Promise<void> };
    if (nav.share) {
      /* A cancelled share sheet rejects. That is the user deciding, not a failure, so it
         must not fall through to copying something they chose not to send. */
      try { await nav.share({ title: v.name, text: shareText, url: shareUrl }); } catch { /* dismissed */ }
      return;
    }
    try {
      await navigator.clipboard.writeText(shareText + '\n' + shareUrl);
      flash(sh, 'Copied');
    } catch { flash(sh, 'Copy failed'); }
  };
  const cp = document.getElementById('cp');
  if (cp) cp.onclick = async () => {
    try { await navigator.clipboard.writeText(v.address || v.name); flash(cp, 'Copied'); }
    catch { flash(cp, 'Copy failed'); }
  };
}

/* ── what OpenStreetMap knows and Google will not say ─────────────────────────
   The venue page was thin because it only ever showed what Places returns, and Places
   answers "is it open, is it good, what does it cost". It does not readily answer the
   questions that decide whether a place works for the person asking: can the kitchen do
   vegan, does the door take a wheelchair, is there a table outside, will they do it to
   take away. OSM holds exactly those, recorded by people who walked in.

   It is free, it needs no key, and the same server endpoint that already proxies Overpass
   for the city sweep answers a 60m lookup around one venue. Failure is silent on purpose:
   a venue nobody has tagged yet must look like a venue with no extra facts, never like a
   broken page. */
const OSM_FACTS: [string, (t: Record<string, string>) => string | null][] = [
  /* Dietary and access first — these decide whether a place is possible at all. */
  ['Vegan', (t) => (t['diet:vegan'] === 'only' ? 'Entirely vegan' : t['diet:vegan'] === 'yes' ? 'Options on the menu' : null)],
  ['Vegetarian', (t) => (t['diet:vegetarian'] === 'only' ? 'Entirely vegetarian' : t['diet:vegetarian'] === 'yes' ? 'Options on the menu' : null)],
  ['Halal', (t) => (t['diet:halal'] === 'only' ? 'Fully halal' : t['diet:halal'] === 'yes' ? 'Options on the menu' : null)],
  ['Kosher', (t) => (t['diet:kosher'] === 'only' ? 'Fully kosher' : t['diet:kosher'] === 'yes' ? 'Options on the menu' : null)],
  ['Gluten free', (t) => (t['diet:gluten_free'] === 'yes' ? 'Options on the menu' : null)],
  ['Step-free', (t) => (t.wheelchair === 'yes' ? 'Yes' : t.wheelchair === 'limited' ? 'Limited' : t.wheelchair === 'no' ? 'No' : null)],
  ['Accessible loo', (t) => (t['toilets:wheelchair'] === 'yes' ? 'Yes' : null)],
  /* Then the things that change what an evening feels like. */
  ['Serving since', (t) => {
    const y = (t.start_date || '').slice(0, 4);
    return /^\d{4}$/.test(y) ? y : null;
  }],
  ['Heritage listed', (t) => (t.heritage || t.historic ? 'The building is listed' : null)],
  ['Brews its own', (t) => (t.microbrewery === 'yes' ? 'Microbrewery on site' : t.brewery ? 'House beer: ' + t.brewery : null)],
  ['Live music', (t) => (t.live_music === 'yes' || t['music:live'] === 'yes' ? 'Yes' : null)],
  ['Dancing', (t) => (t['dance:teaching'] === 'yes' || t.dance === 'yes' ? 'Yes' : null)],
  ['Organic', (t) => (t.organic === 'only' ? 'Entirely organic' : t.organic === 'yes' ? 'Some organic' : null)],
  ['Fair trade', (t) => (t.fair_trade === 'yes' || t.fair_trade === 'only' ? 'Yes' : null)],
  ['Outside', (t) => (t.outdoor_seating === 'yes' ? 'Tables outside' : null)],
  ['Smoking', (t) => (t.smoking === 'outside' ? 'Outside only' : t.smoking === 'no' ? 'Non-smoking' : t.smoking === 'yes' ? 'Permitted' : null)],
  ['Air conditioned', (t) => (t.air_conditioning === 'yes' ? 'Yes' : null)],
  ['Booking', (t) => (t.reservation === 'required' ? 'Required' : t.reservation === 'recommended' ? 'Recommended' : t.reservation === 'no' ? 'Walk-ins only' : null)],
  ['Seats', (t) => (/^\d+$/.test(t.capacity || '') ? t.capacity : null)],
  ['Breakfast', (t) => (t.breakfast === 'yes' ? 'Served' : null)],
  ['Takeaway', (t) => (t.takeaway === 'only' ? 'Takeaway only' : t.takeaway === 'yes' ? 'Yes' : null)],
  ['Delivery', (t) => (t.delivery === 'yes' ? 'Yes' : null)],
  ['Drive-through', (t) => (t.drive_through === 'yes' ? 'Yes' : null)],
  ['Wi-Fi', (t) => (t.internet_access === 'wlan' || t.internet_access === 'yes'
    ? (t['internet_access:fee'] === 'no' ? 'Free' : 'Yes') : null)],
  ['Dogs', (t) => (t.dog === 'yes' ? 'Welcome' : t.dog === 'leashed' ? 'On a lead' : null)],
  ['High chairs', (t) => (t.highchair === 'yes' ? 'Yes' : null)],
  ['Cards', (t) => (t['payment:cards'] === 'yes' || t['payment:visa'] === 'yes' ? 'Accepted' : null)],
  ['Contactless', (t) => (t['payment:contactless'] === 'yes' ? 'Accepted' : null)],
  ['Cash only', (t) => (t['payment:cash'] === 'only' ? 'Yes' : null)],
  ['Over 18s', (t) => (t.min_age ? t.min_age + '+' : null)],
];

/* Wikipedia, free and key-less, with CORS open to anyone. If a venue has an article it is
   usually because something happened there — it is old, or famous, or the building is
   listed — and that is exactly the kind of thing nobody learns from a listings app.
 *
 * THIS USED TO BE A FULL-TEXT SEARCH, AND IT LIED.
 *
 * The old version searched article text for the venue name and then tried to filter the
 * wrong answers out afterwards with `!got.includes(name) && !name.includes(got)`. The
 * second half of that test is the bug: a one-word article title passes whenever the title
 * appears anywhere inside the venue's name. So "Our Local Kloof Street" in Gardens, Cape
 * Town matched the article for Kloof — the town outside DURBAN, 1 300 km away — and the
 * page printed its geography under the heading "The story" as though it were the
 * restaurant's own. The guard admitted precisely the failure it was written to prevent.
 *
 * A filter cannot fix that, because the query had no idea where the venue was. So the
 * query now carries the coordinates: `list=geosearch` returns only articles whose subject
 * physically sits within the radius, which makes an article about another province
 * unreturnable rather than merely unlikely. Wrong-place is now impossible by construction
 * instead of caught by a string test.
 *
 * Two kinds of hit come back and they are NOT the same claim:
 *   - the venue's own article — the article title contains the venue's full name;
 *   - the nearest thing to it — a street, a building, a suburb.
 * The caller is told which, because presenting the second as "the story" of a restaurant
 * is how this went wrong in the first place. Containment is checked in one direction only
 * now: the ARTICLE must contain the VENUE's name, never the reverse. */
interface WikiNote { text: string; url: string; title: string }

async function wikiNote(v: Venue): Promise<WikiNote | null> {
  /* No coordinates, no article. The blind name search that used to run here is exactly
     what produced the Durban text; there is no safe version of it. */
  if (!v.latitude || !v.longitude) return null;

  try {
    const geo = await fetch(
      'https://en.wikipedia.org/w/api.php?action=query&list=geosearch&format=json&origin=*'
      + '&gscoord=' + v.latitude + '%7C' + v.longitude
      + '&gsradius=600&gslimit=10',
    );
    if (!geo.ok) return null;
    const gj = await geo.json() as { query?: { geosearch?: { title: string; dist: number }[] } };
    const near = gj.query?.geosearch || [];
    if (!near.length) return null;

    const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
    const name = norm(v.name);
    const own = near.find((a) => {
      const t = norm(a.title);
      return t === name || t.includes(name);
    });
    /* THE NEAREST-ARTICLE FALLBACK IS GONE.
     *
     * "Nearest wins" sounded reasonable and produced this, reported from a real phone: a
     * restaurant in Sea Point whose page carried an encyclopaedia paragraph about the
     * HOSPITALS in the area. Within 600m of any city restaurant the nearest Wikipedia
     * subject is usually a hospital, a school, a church or a monument — none of which is
     * a fact about the venue, and all of which arrive under a heading on the venue's own
     * page, which is what makes them read as claims about it.
     *
     * Section 8 already settles this: a venue page carries a real field or the module is
     * absent. A paragraph about a nearby building is not a fact about a restaurant, and
     * "Around here" was a heading invented to make an irrelevant one presentable. So the
     * only hit that survives is the venue's OWN article — the rare, genuinely valuable
     * case — and everything else renders nothing at all.
     */
    if (!own) return null;
    const pick = own;

    const sr = await fetch('https://en.wikipedia.org/api/rest_v1/page/summary/' + encodeURIComponent(pick.title));
    if (!sr.ok) return null;
    const sum = await sr.json() as { extract?: string; content_urls?: { desktop?: { page?: string } } };
    if (!sum.extract) return null;

    return {
      text: sum.extract.split('. ').slice(0, 2).join('. ').replace(/\.?$/, '.'),
      url: sum.content_urls?.desktop?.page || 'https://en.wikipedia.org/wiki/' + encodeURIComponent(pick.title),
      title: pick.title,
    };
  } catch { return null; }
}

async function venueFacts(v: Venue) {
  if (!v.latitude || !v.longitude) return;
  let tags: Record<string, string> | null = null;
  try {
    const r = await fetch(`/api/osm?lat=${v.latitude}&lon=${v.longitude}`);
    if (!r.ok) return;
    const data = await r.json() as { elements?: { tags?: Record<string, string> }[] };
    const list = (data.elements || []).filter((e) => e.tags && e.tags.name);
    /* Prefer the element whose name matches the venue we are showing. Without that check
       a busy street corner hands back the bar next door and the page states, confidently,
       facts about the wrong building. */
    const wanted = v.name.toLowerCase();
    const hit = list.find((e) => (e.tags!.name || '').toLowerCase() === wanted)
      || list.find((e) => (e.tags!.name || '').toLowerCase().includes(wanted.slice(0, 12)));
    tags = hit?.tags || null;
  } catch { return; }
  if (!tags) return;

  const found = OSM_FACTS
    .map(([labelText, read]) => [labelText, read(tags as Record<string, string>)] as const)
    .filter((x): x is readonly [string, string] => !!x[1]);
  if (!found.length) return;

  const host = document.getElementById('detail');
  if (!host || document.body.dataset.view !== 'detail') return;
  const wrap = document.createElement('div');
  wrap.innerHTML = '<h4>Good to know</h4><div class="facts">'
    + found.map(([k, val]) => '<div class="fact"><u>' + esc(k) + '</u><b>' + esc(val) + '</b></div>').join('')
    + '</div><p class="src">From OpenStreetMap contributors</p>';
  const col = host.querySelector('.dgrid > div');
  if (col) col.appendChild(wrap);
}

/* THE DECISION LINE. Google Maps shows walking time and closing time as two separate
   numbers; the question a person on a street actually has is the sum: will I make it, and
   how long will I get there? Every figure is a real field — Places periods for the close,
   the reader's GPS for the walk, Open-Meteo for the sky — and each part is absent, not
   guessed, when its source has no answer. */
/** 1.3 × crow-flies for real streets, at 5 km/h. Past 40 minutes nobody walks it. */
const walkMin = (km?: number) => (km !== undefined ? Math.max(1, Math.round(km * 1.3 / 5 * 60)) : undefined);
const hm = (m: number) => (m >= 60 ? Math.floor(m / 60) + ' h' + (m % 60 ? ' ' + (m % 60) + ' min' : '') : m + ' min');
async function venueMoment(v: Venue) {
  const parts: string[] = [];
  const km = venueKm(v);
  const walk = walkMin(km);
  const walkable = walk !== undefined && walk <= 40;
  if (walkable) parts.push(walk + ' min walk');
  if (v.minutesToClose !== undefined) {
    const left = v.minutesToClose - (walkable ? walk! : 0);
    parts.push(left <= 0 ? 'closes before you would arrive'
      : walkable ? 'open ' + hm(left) + ' after you arrive' : 'open another ' + hm(left));
  }
  let sky = '';
  if (typeof v.latitude === 'number' && typeof v.longitude === 'number') {
    try {
      const r = await fetch('https://api.open-meteo.com/v1/forecast?latitude=' + v.latitude + '&longitude=' + v.longitude
        + '&hourly=precipitation_probability,temperature_2m&forecast_hours=6&timezone=auto');
      if (r.ok) {
        const d = await r.json() as { hourly?: { time: string[]; precipitation_probability: number[]; temperature_2m: number[] } };
        const h = d.hourly;
        if (h?.time?.length) {
          const wet = h.precipitation_probability.findIndex((p) => p >= 50);
          const t = Math.round(h.temperature_2m[0]) + '°';
          sky = wet === -1 ? t + ', dry for the next few hours'
            : wet === 0 ? t + ', rain likely now: sit inside'
            : t + ', rain likely from ' + h.time[wet].slice(11, 16);
        }
      }
    } catch { /* no forecast: the line simply goes without it */ }
  }
  if (!parts.length && !sky) return;
  const host = document.getElementById('detail');
  if (!host || document.body.dataset.view !== 'detail') return;
  const el = document.createElement('div');
  el.className = 'moment';
  el.innerHTML = (parts.length ? '<b>' + esc(parts.join(' · ')) + '</b>' : '')
    + (sky ? '<span>' + esc(sky) + '</span>' : '')
    + '<p class="src">' + [v.minutesToClose !== undefined ? 'Hours: ' + (v.hoursSource || 'Google') : '', walkable ? 'walk from your location' : '', sky ? 'forecast: Open-Meteo' : ''].filter(Boolean).join(' · ') + '</p>';
  /* The venue's own facts now sit above the grid, so the sky lands after them: it is
     context for the decision, the hours and spend are the decision. */
  const col = host.querySelector('.dgrid > div');
  if (col) col.prepend(el);
}

/** The story, when there is one. Silent when there is not. */
async function venueStory(v: Venue) {
  const note = await wikiNote(v);
  if (!note) return;
  const host = document.getElementById('detail');
  if (!host || document.body.dataset.view !== 'detail') return;
  const wrap = document.createElement('div');
  /* The heading has to match the claim. "The story" over an article about the suburb reads
     as the restaurant's own history, and the link said only "Read on Wikipedia", so there
     was nothing on the page to tell you which place the paragraph was about. Naming the
     article in the link is the whole correction: the reader can see it says Kloof, or
     Gardens, or the building next door, before they believe a word of it. */
  /* Only ever the venue's own article now, so the heading can state that plainly. */
  wrap.innerHTML = '<h4>The story</h4><p class="story">' + esc(note.text) + '</p>'
    + '<p class="src"><a href="' + esc(note.url) + '" target="_blank" rel="noopener noreferrer">'
    + esc(note.title) + ' on Wikipedia</a> · CC BY-SA</p>';
  const col = host.querySelector('.dgrid > div');
  if (col) col.appendChild(wrap);
}

/* ── More of the venue's page, from its own website ───────────────────────────
   Photographs first, then what is on the menu with prices: the order a person decides in.
   Each part is absent, never padded, when the venue's site shows nothing we can read. */
async function venueRich(v: Venue) {
  const rich = await richFor(v);
  const host = document.getElementById('detail');
  if (!host || document.body.dataset.view !== 'detail' || host.dataset.vid !== v.id) return;
  if (!rich) { document.getElementById('rgal')?.remove(); return; }
  fillRich(v, rich, host);
}
function fillRich(v: Venue, rich: Rich, host: HTMLElement) {
  const from = rich.site ? 'From ' + rich.site : 'From their website';
  const gal = document.getElementById('rgal');
  if (gal) {
    gal.removeAttribute('aria-busy');
    const ph = rich.photos;
    if (ph.length) {
      /* Their photographs replace the single share image: the name becomes the header. */
      const hero = host.querySelector('.dhero');
      if (hero) {
        const head = document.createElement('div');
        head.className = 'dhead';
        head.innerHTML = '<h2>' + esc(v.name) + '</h2>'
          + (v.cuisine ? '<p class="kind">' + esc(v.cuisine) + '</p>' : '')
          + (v.address ? '<p class="addr">' + esc(v.address) + '</p>' : '');
        hero.replaceWith(head);
      }
      host.querySelector('.gal')?.remove();
      const cap = 'Photo ' + from.toLowerCase();
      gal.innerHTML = '<div class="mos" data-n="' + Math.min(ph.length, 5) + '">' + ph.slice(0, 5).map((p, i) =>
        '<button type="button" class="mt" data-pi="' + i + '" aria-label="View photo ' + (i + 1) + ' of ' + ph.length + '">'
        + '<img src="' + esc(p.url) + '" alt="" loading="' + (i ? 'lazy' : 'eager') + '" decoding="async"></button>').join('')
        + '</div>'
        + '<p class="src">Photos ' + (rich.siteUrl
          ? 'from <a href="' + esc(rich.siteUrl) + '" target="_blank" rel="noopener noreferrer">' + esc(rich.site || 'their website') + '</a>'
          : 'from their website') + '</p>'
        + (ph.length > 5 ? '<button type="button" class="allph" data-pi="0">See all ' + ph.length + ' photos</button>' : '');
      /* Each photo fades up as it arrives, instead of popping in over the placeholder. */
      gal.querySelectorAll<HTMLImageElement>('.mt img').forEach((im) => {
        if (im.complete && im.naturalWidth) im.classList.add('in');
        else im.addEventListener('load', () => im.classList.add('in'), { once: true });
      });
      /* A picture that fails to load (moved, or the site refuses hotlinking) leaves no hole. */
      gal.querySelectorAll<HTMLImageElement>('.mt img').forEach((im) => {
        im.onerror = () => {
          im.closest('.mt')?.remove();
          const m = gal.querySelector<HTMLElement>('.mos');
          const n = m ? m.querySelectorAll('.mt').length : 0;
          if (!m || n < 2) gal.remove();
          else m.dataset.n = String(n);
        };
      });
      gal.querySelectorAll<HTMLElement>('[data-pi]').forEach((b) => {
        b.onclick = () => openViewer(ph.map((p) => p.full), Number(b.dataset.pi), b, ph.map(() => cap));
      });
    } else gal.remove();
  }

  const menu = document.getElementById('rmenu');
  if (menu && rich.dishes.length) {
    menu.className = 'menu';
    menu.innerHTML = '<h4>On the menu</h4><ul class="dishes">' + rich.dishes.map((d) =>
      '<li><span>' + esc(d.name) + '</span>' + (d.price ? '<b>' + esc(d.price) + '</b>' : '') + '</li>').join('') + '</ul>'
      + '<p class="src">' + esc(from) + '. Prices can change.</p>'
      + (v.menuUrl ? '<a class="menulink" href="' + esc(v.menuUrl) + '" target="_blank" rel="noopener noreferrer">Read the full menu on their site</a>' : '');
  }
  /* What a meal costs, worked out from their own menu rather than a vague "Mid": the middle
     half of their dish prices, ignoring sides and add-ons under R40. Shown only when the
     menu gave at least four real prices, and only when no spend figure is there already. */
  const rands = rich.dishes.map((d) => Number((d.price || '').replace(/[^\d]/g, ''))).filter((n) => n >= 40).sort((a, b) => a - b);
  const util = host.querySelector<HTMLElement>('dl.util');
  if (util && rands.length >= 4 && typeof v.priceTier !== 'number' && !v.spend) {
    const q = (f: number) => rands[Math.min(rands.length - 1, Math.floor(f * (rands.length - 1) + 0.5))];
    const lo = q(0.25), hi = q(0.75);
    const cell = document.createElement('div');
    cell.innerHTML = '<dt>Most dishes</dt><dd><b>' + (lo === hi ? 'R' + lo : 'R' + lo + '–' + hi) + '</b><span>from their menu</span></dd>';
    const note = util.querySelector('.unpub');
    util.insertBefore(cell, note);
    if (note) note.textContent = 'Opening hours aren’t published for this place yet. Call or check their site before you go.';
  }
}

/* More for the same mood, nearest to this one. The reader who opens a place and finds it
   is not quite right has the next three a scroll away, rather than a Back button. */
function gap(a: Venue, b: Venue): number | undefined {
  if (typeof a.latitude !== 'number' || typeof b.latitude !== 'number') return undefined;
  const r = Math.PI / 180, dLat = (b.latitude - a.latitude) * r, dLon = (b.longitude! - a.longitude!) * r;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.latitude * r) * Math.cos(b.latitude * r) * Math.sin(dLon / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
}
function nearbyHtml(v: Venue, idx: number): string {
  const near = venues.map((o, i) => ({ o, i, d: gap(v, o) }))
    .filter((x) => x.i !== idx && x.d !== undefined && x.o.name !== v.name)
    .sort((a, b) => Number(!!b.o.photoUrl) - Number(!!a.o.photoUrl) || a.d! - b.d!)
    .slice(0, 4)
    .sort((a, b) => a.d! - b.d!);
  if (!near.length) return '';
  return '<section class="near" aria-label="More nearby"><h3>More for ' + esc(label(picked || 'local').toLowerCase()) + ' nearby</h3>'
    + '<div class="ngrid">' + near.map(({ o, i, d }) =>
      '<button type="button" class="ncard" data-i="' + i + '"><span ' + phAttrs(o.photoUrl, o.name, 'nth', o.cuisine || '') + '></span>'
      + '<b>' + esc(o.name) + '</b><span class="nm">' + esc([o.cuisine, formatDistance(d!, distanceLocale()) + ' away'].filter(Boolean).join(' · ')) + '</span></button>').join('')
    + '</div></section>';
}
function wireNearby() {
  document.querySelectorAll<HTMLElement>('#detail .ncard').forEach((b) => {
    b.onclick = () => venue(Number(b.dataset.i), true);
  });
}

/** A photograph, full size, without leaving the page. */
function openViewer(urls: string[], index: number, returnTo: HTMLElement, caps?: string[]) {
  if (!urls.length) return;
  let i = Math.max(0, Math.min(index, urls.length - 1));
  const box = document.createElement('div');
  box.className = 'viewer';
  box.setAttribute('role', 'dialog');
  box.setAttribute('aria-modal', 'true');
  box.setAttribute('aria-label', 'Photo viewer');
  const paint = () => {
    box.innerHTML = '<button class="vclose" type="button" aria-label="Close photo">Close</button>'
      + '<img src="' + esc(urls[i]) + '" alt="">'
      + (caps && caps[i] ? '<p class="vcap">' + esc(caps[i]) + '</p>' : '')
      + (urls.length > 1
        ? '<button class="vnav vprev" type="button" aria-label="Previous photo">‹</button>'
          + '<button class="vnav vnext" type="button" aria-label="Next photo">›</button>'
          + '<span class="vcount">' + (i + 1) + ' / ' + urls.length + '</span>'
        : '');
    (box.querySelector('.vclose') as HTMLElement).onclick = close;
    const prev = box.querySelector('.vprev') as HTMLElement | null;
    const next = box.querySelector('.vnext') as HTMLElement | null;
    if (prev) prev.onclick = (e) => { e.stopPropagation(); i = (i - 1 + urls.length) % urls.length; paint(); };
    if (next) next.onclick = (e) => { e.stopPropagation(); i = (i + 1) % urls.length; paint(); };
  };
  function close() {
    document.removeEventListener('keydown', onKey);
    box.remove();
    document.body.style.overflow = '';
    returnTo.focus();
  }
  function onKey(e: KeyboardEvent) {
    if (e.key === 'Escape') close();
    if (e.key === 'ArrowLeft' && urls.length > 1) { i = (i - 1 + urls.length) % urls.length; paint(); }
    if (e.key === 'ArrowRight' && urls.length > 1) { i = (i + 1) % urls.length; paint(); }
  }
  box.onclick = (e) => { if (e.target === box) close(); };
  document.addEventListener('keydown', onKey);
  document.body.style.overflow = 'hidden';
  document.body.appendChild(box);
  paint();
  (box.querySelector('.vclose') as HTMLElement).focus();
}

/* ── verbatim: the parse line ────────────────────────────────────────────────── */
function parse() {
  const q = ($('q') as HTMLInputElement).value.trim();
  const P3 = $('parsed');
  if (tab === 'cook') {
    P3.innerHTML = '';
    if (!q && !picked) return;
    picked = picked || 'any';
    $('refine').classList.add('on');
    render();
    return;
  }
  if (!q) { P3.innerHTML = ''; return; }
  const hits = RULES.filter((r) => r[0].test(q)).map((r) => r[1]);
  if (!hits.length) {
    P3.innerHTML = '<b>Searching for that</b> by name and kind of food. Something like “pizza”, “coffee” or a place’s name works best.';
    picked = picked || 'local';
    $('refine').classList.add('on');
    render();
    return;
  }
  const h = hits[0];
  if (h.price !== undefined) ($('price') as HTMLInputElement).value = String(h.price);
  const all = [...new Set(hits.map((x) => x.note))];
  P3.innerHTML = '<b>Reading that as</b>' + all.map((n) => '<span class="pz">' + esc(n) + '</span>').join('');
  const tile = [...document.querySelectorAll('.tile')].find((t) => t.querySelector('.nm')?.textContent === label(h.occ));
  parseDriven = true;
  if (tile) pick(h.occ, tile as HTMLElement);
  else { picked = h.occ; $('refine').classList.add('on'); render(); }
  parseDriven = false;
}

/* ── verbatim: the rotating placeholder ──────────────────────────────────────── */
/* Hints the data can answer: a kind of food or drink, or a place's name. Moods, hours and
   "walking distance" read well and then return nothing, which teaches a stranger the search
   is broken. */
const PH = ['Pizza', 'Good coffee', 'Sushi', 'Brunch', 'Burgers', 'Thai', 'A bakery', 'Tacos', 'Ramen'];
const PH_OUT = ['Wine bar', 'Cocktails', 'Rooftop', 'Craft beer', 'Live music', 'A quiet pub'];
const PH_COOK = ['Something with chicken thighs', 'Quick and vegetarian', 'One pot, feeds four',
  'Bake for the weekend', 'Whatever is in the pantry', 'Noodles in 20 minutes'];
function phList(): string[] { return tab === 'cook' ? PH_COOK : tab === 'out' ? PH_OUT : PH; }
let phi = 0;
const phEl = $('q') as HTMLInputElement;
setInterval(() => {
  if (document.activeElement === phEl || phEl.value) return;
  const ph = phList();
  phi = (phi + 1) % ph.length;
  phEl.style.transition = 'opacity .3s'; phEl.style.opacity = '.35';
  setTimeout(() => { phEl.placeholder = ph[phi]; phEl.style.opacity = '1'; }, 300);
}, 3800);

$('go').onclick = parse;
$('q').addEventListener('keydown', (e) => { if ((e as KeyboardEvent).key === 'Enter') parse(); });
['dist', 'price'].forEach((id) => $(id).addEventListener('input', () => { void render(); }));
/* Commit on change or Enter, not on every keystroke — a search per character typed would
   be a billed Places call per character. Blank input falls back to the last good city
   rather than searching for "". */
const commitCity = () => {
  const el = $('city') as HTMLInputElement;
  const next = el.value.trim();
  if (!next) { el.value = city; return; }
  if (next === city) return;
  city = next; rememberCity(city);
  cityChosen = true;
  try { localStorage.setItem(CHOSEN_KEY, city); } catch { /* private mode: this visit only */ }
  build();
};
/* The wordmark looked like a home link and was inert. It is a button now: back to the
   start of whatever tab you are on, and out of a venue page if you are in one. */
const homeBtn = document.getElementById('home');
if (homeBtn) homeBtn.onclick = () => {
  if (document.body.dataset.view === 'detail') { history.back(); return; }
  if (listOpen) { leaveListTo(tab); return; }
  picked = null;
  ($('q') as HTMLInputElement).value = '';
  $('refine').classList.remove('on');
  build();
  window.scrollTo({ top: 0, behavior: 'smooth' });
};
/* Boot: the first build used to run immediately on the TIMEZONE guess, and the IP city
   arrived a moment later and rebuilt. In South Africa the timezone is Africa/Johannesburg
   for the whole country, so every Cape Town visitor saw Johannesburg venues flash, and
   paid a venue search for a city they were not in. Now the first build waits for the IP
   answer, capped so a slow network still opens on the guess. */
/* Arriving on a shared link: the link names its own city, so it is read before the IP and
   GPS lookups start, and both are told to leave the city (and the open page) alone. */
const LIST_MAX = 60;
const landing = parsePlacePath(location.pathname);
const listLanding = location.pathname.replace(/\/$/, '') === '/l' ? readListLink(location.search) : null;
const linkCity = landing ? landing.city : listLanding?.refs[0]?.split(':')[0];
if (linkCity && CITY_NAMES[linkCity]) { city = CITY_NAMES[linkCity]; cityFromLink = true; }
const ipCity = chosenCity() ? Promise.resolve() : locateFromIp();
/* Asking for location the moment a page opens is the quickest way to lose a stranger who
   tapped a friend's link. Only use it at once if they already said yes on an earlier
   visit; otherwise the IP city stands and the distance control asks when it is touched. */
void (async () => {
  try {
    const st = await navigator.permissions?.query({ name: 'geolocation' as PermissionName });
    if (st?.state === 'granted') void locateMe();
  } catch { /* no Permissions API: wait for a tap */ }
})();

($('city') as HTMLInputElement).onchange = commitCity;
($('city') as HTMLInputElement).addEventListener('keydown', (e) => {
  if ((e as KeyboardEvent).key === 'Enter') { (e.target as HTMLInputElement).blur(); }
});
($('hour') as HTMLSelectElement).onchange = (e) => {
  hour = +(e.target as HTMLSelectElement).value;
  manual = hour !== cityNow(city).h;
  period = auto(hour);
  build();
};

function ti() { $('tico').innerHTML = document.documentElement.dataset.theme === 'dark' ? I.sun : I.moon; }
$('t').onclick = () => {
  const d = document.documentElement.dataset.theme !== 'dark';
  document.documentElement.dataset.theme = d ? 'dark' : 'light';
  ti();
  syncThemeColor();
};

/**
 * NOT in the prototype, and required on a phone: `theme-color` tints the bar iOS Safari
 * draws around the page. The prototype never set it, so a dark app would sit inside light
 * browser chrome. The live tag must be FIRST in <head> — the browser uses the first tag
 * whose media matches, so appending it is a silent no-op (CLAUDE.md §12).
 */
function syncThemeColor() {
  let el = document.getElementById('tc-live') as HTMLMetaElement | null;
  if (!el) {
    el = document.createElement('meta');
    el.id = 'tc-live';
    el.name = 'theme-color';
  }
  /* Read the canvas token, never restate it: a hardcoded pair outlived the palette once
     and would tint the browser chrome the old colour (§13.3 item 4). */
  el.content = getComputedStyle(document.documentElement).getPropertyValue('--navy').trim() || el.content;
  if (document.head.firstChild !== el) document.head.prepend(el);
}

/* Back must restore, not reset. The prototype never touched history, so the browser
   reset scroll on every back gesture. Manual restoration plus a saved offset keeps the
   list where the user left it when they come back from a venue. */
if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
let listScrollY = 0;
addEventListener('popstate', () => {
  if (tableOwnsPop()) return;
  if (document.body.dataset.view !== 'detail') return;
  document.body.dataset.view = returnView;
  document.title = returnView === 'list' ? ($('lvh').textContent || '') + ' · What’s Good' : baseTitle;
  window.scrollTo(0, listScrollY);
  syncSaveBtns();
  updateTray();
});
const baseTitle = document.title;
document.documentElement.dataset.theme = matchMedia('(prefers-color-scheme:dark)').matches ? 'dark' : 'light';
mountMap($('map'));
initTable(() => city);
/* On a phone the map is one tap away rather than always on screen. */
const refTog = $('reftog') as HTMLButtonElement;
refTog.onclick = () => {
  const on = document.body.dataset.refine !== 'on';
  document.body.dataset.refine = on ? 'on' : '';
  refTog.setAttribute('aria-expanded', String(on));
  if (on) $('refine').scrollIntoView({ block: 'nearest', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
};
const locBtn = $('locbtn') as HTMLButtonElement;
locBtn.onclick = async () => {
  locBtn.textContent = 'Asking your browser…';
  await locateMe();
  if (!here || !hereCity) {
    locBtn.textContent = 'Location is off for this site. Turn it on in your browser settings to use distance.';
  } else {
    locBtn.textContent = 'Use my location to set a distance';
    void render();
  }
};
const mapTog = $('maptog') as HTMLButtonElement;
mapTog.onclick = () => {
  const on = document.body.dataset.map !== 'on';
  document.body.dataset.map = on ? 'on' : '';
  mapTog.setAttribute('aria-pressed', String(on));
  mapTog.textContent = on ? 'Hide map' : 'Show map';
  if (on) requestAnimationFrame(refit);
};
period = auto(hour);
ti();
syncThemeColor();
/** What a list needs to know about one saved place. */
function itemFor(name: string): ListItem {
  const d = readDetails()[name] || {};
  return { name, ref: d.ref, image: d.image, sub: d.subtitle };
}
function showLists(): void {
  tab = 'saved'; savedSeg = 'lists'; build();
  window.scrollTo({ top: 0 });
}
initPicker({
  esc, phAttrs,
  places: () => saved.places.map(itemFor),
  changed: () => {
    if (tab === 'saved') renderSaved();
    const al = document.getElementById('al');
    if (al && al.dataset.n) al.textContent = listLabel(listsWith(al.dataset.n));
  },
});
initTips({
  city: () => city,
  here: () => (here && hereCity && hereCity.toLowerCase() === city.toLowerCase() ? here : null),
  esc,
  phAttrs,
  save: (name, detail) => { if (!isSaved('places', name)) toggleSave('places', name, undefined, detail); else rememberDetail(name, detail); },
  isSaved: (name) => isSaved('places', name),
  unsave: (name) => { if (isSaved('places', name)) toggleSave('places', name); },
  open: (v) => venue(addToVenues(v)),
  makeList: (title, items) => {
    const l = makeList(title, items);
    showLists();
    toast('“' + l.title + '” is a list now. Add or take out places, then send it.');
  },
  addToList: (item) => pickListsFor(item),
  listCount: (name) => listsWith(name),
  locate: () => locateMe(),
  changed: () => { if (tab === 'saved') renderSaved(); },
  showGuide: () => { tab = 'saved'; savedSeg = 'places'; build(); window.scrollTo({ top: 0 }); },
});
/* Arriving on a shared link: /p/<city>/<place> opens that place, /l?t=…&p=… a shared list.
   The city comes from the link, not from where the reader is, and the home address is put
   underneath first, so Back lands on that city's list instead of leaving the site. */
if (listLanding) openListView(listLanding.title, listLanding.by, listLanding.refs.length);
if (listLanding) count('list_open', { lid: listId(listLanding.refs) });
countVisit();
void Promise.race([linkCity ? Promise.resolve() : ipCity, new Promise((r) => setTimeout(r, 1200))]).then(async () => {
  ($('city') as HTMLInputElement).value = city;
  booted = true;
  if (landing) history.replaceState(null, '', '/');
  build();
  if (landing) {
    const [v] = await venuesByRef([landing.city + ':' + landing.id]);
    await renderDone;
    if (v) venue(addToVenues(v));
  } else if (listLanding) {
    const list = await venuesByRef(listLanding.refs).catch(() => [] as Venue[]);
    await renderDone;
    fillListView(listLanding.title, list, listLanding.by);
  }
});

/** Puts a place into the open list if it is not there yet, and returns its index. */
function addToVenues(v: Venue): number {
  const at = venues.findIndex((x) => x.id === v.id);
  if (at >= 0) return at;
  venues.push(v);
  return venues.length - 1;
}

/* ── shared lists ───────────────────────────────────────────────────────────
   A list is a link: its name and the short keys of its places, nothing stored anywhere.
   So anyone can send one without an account, and it opens for anyone without one. */
function readListLink(search: string): { title: string; by: string; refs: string[] } | null {
  const q = new URLSearchParams(search);
  const refs = (q.get('p') || '').split(',').map((r) => r.trim().toLowerCase())
    .filter((r) => /^[a-z-]+:[0-9a-f]{8}$/.test(r)).slice(0, LIST_MAX);
  if (!refs.length) return null;
  return { title: (q.get('t') || '').trim().slice(0, 80) || 'A list of places',
    by: (q.get('by') || '').trim().slice(0, 40), refs };
}
function listLink(title: string, refs: string[], by = ''): string {
  return location.origin + '/l?t=' + encodeURIComponent(title) + (by ? '&by=' + encodeURIComponent(by) : '')
    + '&p=' + refs.slice(0, LIST_MAX).join(',');
}

/* ── the list page ──────────────────────────────────────────────────────────
   The one screen the growth plan rests on: a friend taps a link in WhatsApp and lands
   here having never heard of What's Good. So it is a page of its own, not a strip above
   the search tools. The name and the maker arrive in the link itself, so they paint at
   once; the places fill in behind them. */
function listMeta(list: Venue[]): string {
  const cities = [...new Set(list.map((v) => CITY_NAMES[v.citySlug || ''] || ''))].filter(Boolean);
  return list.length + (list.length === 1 ? ' place' : ' places') + (cities.length ? ' in ' + cities.join(', ') : '');
}
function directions(v: Venue): string {
  return v.latitude && v.longitude
    ? 'https://www.google.com/maps/dir/?api=1&destination=' + v.latitude + ',' + v.longitude
    : 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(v.name + ' ' + v.address);
}
function openListView(title: string, by: string, count: number) {
  let lv = document.getElementById('listview');
  if (!lv) {
    lv = document.createElement('section');
    lv.id = 'listview';
    lv.className = 'listview';
    lv.setAttribute('aria-labelledby', 'lvh');
    $('detail').parentNode!.insertBefore(lv, $('detail'));
  }
  lv.innerHTML = '<header class="lvhero"><div class="lvbg" id="lvbg"></div><div class="lvin cx">'
    + '<p class="lvkick">' + (by ? 'A list by ' + esc(by) : 'A list someone sent you') + '</p>'
    + '<h1 id="lvh">' + esc(title) + '</h1>'
    + '<p class="lvmeta" id="lvmeta">' + count + (count === 1 ? ' place' : ' places') + '</p>'
    + '<div class="lvacts"><button type="button" class="lvbtn pri" id="lvsave" disabled>Keep this list</button></div></div></header>'
    + '<ol class="lvlist cx" id="lvlist">' + Array.from({ length: Math.min(count, LIST_MAX) }, (_, i) =>
      '<li class="lvi sk" style="--i:' + i + '"><span class="lvph ph"></span><span class="lvtx"><span class="lvn">'
      + String(i + 1).padStart(2, '0') + '</span><span class="skl"></span><span class="skl s"></span></span></li>').join('')
    + '</ol>'
    + '<p class="lvpass cx"><button type="button" class="lvlink" id="lvshare">Send this list on</button></p>'
    + '<aside class="lvcta cx" aria-label="About What’s Good"><p class="lvkick">What’s Good</p>'
    + '<h2>Send your own list in <em>two</em> minutes.</h2>'
    + '<p>Save the places you’d send a friend, give the list a name, and share the link. It opens on any phone, with no app to install.</p>'
    + '<div class="lvacts"><button type="button" class="lvbtn pri" id="lvmake">Make your own list</button>'
    + '<button type="button" class="lvlink" id="lvexplore">Or look around ' + esc(city) + '</button></div></aside>';
  listOpen = true;
  document.body.dataset.view = 'list';
  document.title = title + ' · What’s Good';
  window.scrollTo(0, 0);
  const leave = (toSaved: boolean) => {
    listOpen = false;
    history.replaceState(null, '', '/');
    document.title = baseTitle;
    if (toSaved) tab = 'eat';
    build();
    window.scrollTo(0, 0);
    if (toSaved) toast('Tap Save on the places you’d send a friend. Your list builds at the bottom.');
  };
  ($('lvmake') as HTMLButtonElement).onclick = () => leave(true);
  ($('lvexplore') as HTMLButtonElement).onclick = () => leave(false);
  ($('lvshare') as HTMLButtonElement).onclick = () => void shareLink(title, location.href, $('lvshare'));
}
/* A venue's own web blurb is often an advert ("Order today!"). On a list a friend sent,
   that reads as spam, so those are left off and the name and area speak for the place. */
const SALESY = /!|\b(order (now|today|online)|contact us|call us|book (now|today)|for more information|click here|visit us|shop now)\b/i;
/* One line on why this place is on the list. The link carries no notes from the sender, so
   the best honest reason is the place's own first sentence about itself, then whether it is
   open, said in the city's own time. Never invented. */
function listReason(v: Venue): string {
  const about = v.about && !SALESY.test(v.about)
    && !/\b(nearest|store locator|find (a|your|us)|welcome to (our|the) (website|site))\b/i.test(v.about)
    ? v.about.split(/(?<=[.!?])\s?(?=[A-Z])/)[0].slice(0, 140).replace(/[.!?]?$/, '').trim() : '';
  if (about && about.length >= 12) return '“' + about + '.”';
  if (v.openNow === true && v.closesAt) return 'Open now, until ' + v.closesAt;
  if (v.openNow === false && v.opensNext) return 'Opens ' + v.opensNext;
  return '';
}
function fillListView(title: string, list: Venue[], by = '') {
  const ol = document.getElementById('lvlist');
  if (!ol) return;
  const bare = () => document.querySelector('.lvhero')?.classList.add('bare', 'gone');
  if (!list.length) {
    document.querySelector('.lvhero')?.classList.add('bare', 'gone');
    $('lvmeta').textContent = 'These places couldn’t be found';
    ol.innerHTML = '<li class="lvgone"><p>The list may be from an older version of What’s Good, or its link was cut short when it was copied. '
      + 'Ask your friend to send it again, or have a look around ' + esc(city) + '.</p></li>';
    ($('lvsave') as HTMLButtonElement).hidden = true;
    ($('lvshare') as HTMLButtonElement).hidden = true;
    return;
  }
  $('lvmeta').textContent = listMeta(list);
  const lead = list.find((v) => v.photoUrl);
  if (lead) {
    const img = new Image();
    img.alt = '';
    img.decoding = 'async';
    (img as HTMLImageElement & { fetchPriority: string }).fetchPriority = 'high';
    img.onload = () => img.classList.add('in');
    img.onerror = () => { img.remove(); bare(); };
    img.src = lead.photoUrl!;
    $('lvbg').appendChild(img);
  } else bare();
  ol.innerHTML = list.map((v, i) => {
    const area = shortAddr(v.address);
    const about = listReason(v);
    return '<li class="lvi' + (v.photoUrl ? '' : ' np') + '" style="--i:' + i + '">'
      + '<a class="lvcard" href="' + esc(placePath(v)) + '" data-lv="' + i + '">'
      + (v.photoUrl ? '<span ' + phAttrs(v.photoUrl, v.name, 'lvph', v.cuisine || '') + '></span>' : '')
      + '<span class="lvtx"><span class="lvn">' + String(i + 1).padStart(2, '0') + '</span>'
      + '<span class="lvnm">' + esc(v.name) + '</span>'
      + '<span class="lvds">' + esc([v.cuisine, area].filter(Boolean).join(' · ')) + '</span>'
      + (about ? '<span class="lvab">' + esc(about) + '</span>' : '')
      + '</span></a>'
      + '<span class="lvrow"><a class="lvlink" href="' + esc(directions(v)) + '" target="_blank" rel="noopener noreferrer"'
      + ' aria-label="Directions to ' + esc(v.name) + '">Directions</a></span></li>';
  }).join('');
  ol.querySelectorAll<HTMLAnchorElement>('[data-lv]').forEach((a) => {
    a.onclick = (e) => {
      if (e.metaKey || e.ctrlKey || e.shiftKey) return;
      e.preventDefault();
      venue(addToVenues(list[Number(a.dataset.lv)]));
    };
  });
  const detailOf = (v: Venue) => ({ subtitle: v.cuisine || v.address, image: v.photoUrl, ref: placeRef(v) });
  const all = $('lvsave') as HTMLButtonElement;
  /* Keeping a friend's list keeps it as a list, under Lists, with their name on it. It
     does not copy its places into your saves: saves are yours, a list is theirs. Each
     place still has its own Save for the ones you want for yourself. Kept means the
     list is under Lists (yours with your own name counts too). */
  const me = localStorage.getItem('wg_maker') || '';
  const kept = () => readLists().some((l) => l.title === title
    && ((l.from || '') === (by || '') || (!l.from && !!by && by === me)));
  const syncSaveAll = () => {
    const done = kept();
    all.textContent = done ? 'Kept in your lists' : 'Keep this list';
    all.setAttribute('aria-pressed', String(done));
  };
  all.disabled = false;
  syncSaveAll();
  all.onclick = () => {
    if (kept()) { savedSeg = 'lists'; leaveListTo('saved'); return; }
    if (listLanding) count('list_save', { lid: listId(listLanding.refs) });
    makeList(title, list.map((v) => ({ name: v.name, ref: placeRef(v), image: v.photoUrl, sub: v.cuisine || shortAddr(v.address) })), by || undefined);
    syncSaveAll();
    toast('Kept under Lists' + (by ? ', with ' + by + '’s name on it' : '') + '. Your own saves are unchanged.');
  };
}
function leaveListTo(t: string) {
  listOpen = false;
  history.replaceState(null, '', '/');
  document.title = baseTitle;
  tab = t;
  build();
  window.scrollTo(0, 0);
}

/* One small message at the foot of the screen, read out by screen readers too. */
function toast(text: string) {
  let el = document.getElementById('toast');
  if (!el) {
    el = document.createElement('div');
    el.id = 'toast';
    el.className = 'toast';
    el.setAttribute('role', 'status');
    document.body.appendChild(el);
  }
  el.textContent = text;
  el.classList.add('on');
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => el!.classList.remove('on'), 4200);
}

/* Send a link: the phone's own share sheet where there is one (WhatsApp is one tap from
   it), the clipboard where there is not, and the bare link as a last resort. */
async function shareLink(title: string, url: string, btn?: HTMLElement): Promise<boolean> {
  const nav = navigator as Navigator & { share?: (d: ShareData) => Promise<void> };
  const lid = listIdFromUrl(url);
  const n = lid ? (new URL(url, location.origin).searchParams.get('p') || '').split(',').length : 0;
  if (nav.share) {
    try { await nav.share({ title, url }); if (lid) count('list_sent', { lid, n }); return true; } catch { return false; }
  }
  try {
    await navigator.clipboard.writeText(url);
    if (lid) count('list_sent', { lid, n });
    toast('Link copied. Paste it into WhatsApp.');
    if (btn) { const was = btn.textContent; btn.textContent = 'Link copied'; setTimeout(() => { btn.textContent = was; }, 2200); }
    return true;
  } catch {
    window.prompt('Copy this link', url);
    return false;
  }
}

/* The list tray: once anything is saved, the list is one tap from sending, wherever you
   are in the app. Saving and sharing used to be two screens apart. */
let lastCount = -1;
function updateTray() {
  let tr = document.getElementById('tray');
  const n = saved.places.length;
  /* The Saved tab carries the count, so a save visibly lands somewhere without a second
     bar over the cards. It gives one small bump when the count goes up. */
  const badge = document.getElementById('tabn');
  if (badge) {
    badge.textContent = n ? String(n) : '';
    badge.hidden = !n;
    badge.parentElement?.setAttribute('aria-label', n ? 'Saved, ' + n + (n === 1 ? ' place' : ' places') : 'Saved');
    if (lastCount >= 0 && n > lastCount) {
      badge.classList.remove('bump'); void badge.offsetWidth; badge.classList.add('bump');
    }
  }
  lastCount = n;
  const show = n > 0 && tab !== 'saved' && document.body.dataset.view === 'browse';
  if (!tr) {
    if (!show) return;
    tr = document.createElement('div');
    tr.id = 'tray';
    tr.className = 'tray';
    tr.innerHTML = '<span class="trtx"><b>Saved for you</b><span id="trn"></span></span>'
      + '<button type="button" class="lvbtn pri" id="trgo">Make a list</button>';
    document.body.appendChild(tr);
    ($('trgo') as HTMLButtonElement).onclick = () => {
      tab = 'saved'; savedSeg = 'lists'; build();
      window.scrollTo(0, 0);
      setTimeout(() => (document.getElementById('nl') as HTMLInputElement | null)?.focus(), 60);
    };
  }
  $('trn').textContent = n + (n === 1 ? ' place' : ' places');
  tr.classList.toggle('on', show);
}

/** The short keys for the saved places: kept with each save, or found by name in this city. */
async function savedRefs(): Promise<{ refs: string[]; missing: number }> {
  const details = readDetails();
  const here = fileFor(city);
  const refs: string[] = [];
  let missing = 0;
  for (const n of saved.places) {
    const r = details[n]?.ref || (here ? await refByName(here, n) : undefined);
    if (r) refs.push(r); else missing++;
  }
  return { refs: [...new Set(refs)], missing };
}

/* Sign-in resolves AFTER first paint, deliberately: the app is fully usable while it is
   happening, and nothing on screen waits for a network round trip. When a session turns
   up — either from the link just followed or from a previous visit — anything saved on
   this device is merged up, and only then does the Saved tab redraw. */
async function adoptSession(s: AuthSession) {
  session = s;
  const merged = await mergeLocalIntoRemote(s);
  saved.places = merged.list.places;
  saved.recipes = merged.list.recipes;
  syncFailed = !merged.ok;
  if (justSignedIn) {
    /* Coming back from Google or the email link: show them where their list now lives,
       instead of dropping them on the Eat tab with no sign anything happened. */
    justSignedIn = false;
    tab = 'saved';
    if (booted) build();
    toast(syncFailed ? 'Signed in, but we couldn’t check your account just now. Your saves are safe on this device.' : 'Signed in. Your saves are on your account now.');
    return;
  }
  if (tab === 'saved') renderSaved();
}

(async () => {
  if (!isAuthConfigured()) return;
  authNote = takeAuthErrorFromUrl();
  if (authNote) { tab = 'saved'; if (booted) build(); return; }
  const fresh = await captureSessionFromUrl();
  if (fresh) justSignedIn = true;
  const s = fresh || (await restoreSession());
  if (s) await adoptSession(s);
})();

/* Losing signal on a phone is normal, not an error: say so once, and say it again when it
   comes back, instead of leaving a spinner or a blank list to explain itself. */
addEventListener('offline', () => toast('You’re offline. Saved places still open, and the rest comes back with your signal.'));
addEventListener('online', () => { toast('Back online.'); if (document.body.dataset.view === 'browse' && tab !== 'saved') void render(); });
