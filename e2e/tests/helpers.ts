import { expect, test as base, type Page } from '@playwright/test';

/* Console noise that is not the app breaking: the Vercel analytics script only exists on
   Vercel, the free street-photo proxy is outside our control, and remote images can 404. */
const IGNORE = /_vercel\/insights|api\/(street|place)|Failed to load resource|favicon|net::ERR_INTERNET_DISCONNECTED|net::ERR_NAME_NOT_RESOLVED/;

/* The shared "Worth it?" score talks to the real Supabase project. No test may write to
   it, so every test answers those two calls from this in-memory stand-in instead. A test
   can seed totals (`seed`), make the calls fail (`down`) and read what was sent (`sent`). */
export type RatingsMock = {
  seed: (place: string, yes: number, total: number) => void;
  /** Totals for every place nobody seeded. */
  every: (yes: number, total: number) => void;
  down: (on: boolean) => void;
  sent: { place: string; worth: boolean | null }[];
};
type Fixtures = { errors: string[]; ratings: RatingsMock };
export const test = base.extend<Fixtures>({
  errors: async ({ page }, use) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push('page error: ' + String(e).slice(0, 300)));
    page.on('console', (m) => { if (m.type() === 'error' && !IGNORE.test(m.text())) errors.push('console: ' + m.text().slice(0, 300)); });
    await use(errors);
  },
  ratings: [async ({ page }, use) => {
    const base = new Map<string, { yes: number; total: number }>();
    const votes = new Map<string, Map<string, boolean>>();
    let isDown = false;
    let all = { yes: 0, total: 0 };
    const sent: RatingsMock['sent'] = [];
    const totals = (place: string) => {
      const b = base.get(place) || all;
      const v = [...(votes.get(place)?.values() || [])];
      return { yes: b.yes + v.filter(Boolean).length, total: b.total + v.length };
    };
    await page.route(/\/rest\/v1\/rpc\/(rate_place|place_rating_counts)/, async (route) => {
      const body = JSON.parse(route.request().postData() || '{}');
      if (isDown) return route.fulfill({ status: 503, contentType: 'application/json', body: '{"message":"down"}' });
      if (route.request().url().includes('rate_place')) {
        sent.push({ place: body.p_place, worth: body.p_worth });
        const m = votes.get(body.p_place) || new Map<string, boolean>();
        if (body.p_worth === null) m.delete(body.p_token); else m.set(body.p_token, body.p_worth);
        votes.set(body.p_place, m);
        return route.fulfill({ contentType: 'application/json', body: JSON.stringify([totals(body.p_place)]) });
      }
      const rows = (body.p_places as string[]).map((place) => ({ place, ...totals(place) })).filter((r) => r.total > 0);
      return route.fulfill({ contentType: 'application/json', body: JSON.stringify(rows) });
    });
    await use({ seed: (place, yes, total) => base.set(place, { yes, total }), every: (yes, total) => { all = { yes, total }; }, down: (on) => { isDown = on; }, sent });
  }, { auto: true }],
});
export { expect };

export async function home(page: Page, city = 'Cape Town') {
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await page.locator('#city').fill(city);
  await page.locator('#city').press('Enter');
  await settle(page);
}

/** Waits until the list has stopped "looking". */
export async function settle(page: Page) {
  await page.waitForFunction(() => !document.querySelector('#list .lsk'), null, { timeout: 20_000 }).catch(() => {});
  await page.waitForTimeout(300);
}

export async function search(page: Page, words: string) {
  await page.locator('#q').fill(words);
  await page.locator('#go').click();
  await settle(page);
}

/** Taps a mood by its name, opening "More occasions" when it is folded away. */
export async function mood(page: Page, name: string | RegExp) {
  const tile = page.locator('.tile').filter({ has: page.locator('.nm', { hasText: name }) }).first();
  if (!(await tile.isVisible())) {
    const more = page.locator('#moretog');
    if (await more.isVisible() && (await more.getAttribute('aria-expanded')) !== 'true') await more.click();
  }
  await tile.click();
  await settle(page);
}

export async function tab(page: Page, name: RegExp) {
  await page.locator('#tabs .tab').filter({ hasText: name }).filter({ visible: true }).first().click();
  await settle(page);
}

type Expect = { results?: boolean; noErrors?: boolean };
/**
 * The invariants every screen must keep after every step: the header and the navigation
 * are there, nothing hangs on "looking", the page has not gone blank, nothing scrolls
 * sideways, and the console is clean. On a browse screen with a mood picked and nothing
 * typed, there must be places to look at.
 */
export async function healthy(page: Page, errors: string[], step: string, want: Expect = {}) {
  await settle(page);
  const s = await page.evaluate(() => {
    const vis = (el: Element | null) => !!el && (el as HTMLElement).getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden';
    return {
      view: document.body.dataset.view || 'browse',
      tab: document.body.dataset.tab || '',
      header: vis(document.getElementById('home')),
      tabs: [...document.querySelectorAll('#tabs .tab')].filter(vis).length,
      tiles: [...document.querySelectorAll('#grid .tile')].filter(vis).length,
      cards: [...document.querySelectorAll('#list .card')].filter(vis).length,
      empty: (document.querySelector('#list .empty')?.textContent || '').trim(),
      listText: (document.getElementById('savedwrap')?.innerText || '').trim().length,
      looking: !!document.querySelector('#list .lsk'),
      title: (document.getElementById('rt')?.textContent || '').trim(),
      detail: (document.getElementById('detail')?.innerText || '').trim().length,
      body: (document.body.innerText || '').trim().length,
      overflow: document.documentElement.scrollWidth - innerWidth,
      typed: (document.getElementById('q') as HTMLInputElement | null)?.value.trim() || '',
      searchbox: vis(document.getElementById('q')),
    };
  });
  const where = `[${step}] view=${s.view} tab=${s.tab} title="${s.title}" cards=${s.cards} empty="${s.empty.slice(0, 80)}"`;
  expect(s.header, where + ' header missing').toBe(true);
  expect(s.body, where + ' page is blank').toBeGreaterThan(200);
  expect(s.overflow, where + ' page scrolls sideways').toBeLessThanOrEqual(1);
  if (s.view !== 'list') expect(s.tabs, where + ' navigation missing').toBeGreaterThanOrEqual(4);
  if (s.view === 'detail') expect(s.detail, where + ' place page is empty').toBeGreaterThan(40);
  if (s.view === 'browse' && (s.tab === 'eat' || s.tab === 'out')) {
    expect(s.tiles, where + ' moods missing').toBeGreaterThan(0);
    expect(s.searchbox, where + ' search box missing').toBe(true);
    expect(s.looking, where + ' stuck on loading').toBe(false);
    expect(s.cards > 0 || s.empty.length > 0, where + ' results area is blank: no places and no message').toBe(true);
    if (want.results) expect(s.cards, where + ' a mood with nothing typed returned no places').toBeGreaterThan(0);
  }
  if (s.view === 'browse' && s.tab === 'saved') expect(s.listText, where + ' Saved shows nothing').toBeGreaterThan(10);
  if (want.noErrors !== false) expect(errors, where + ' console errors').toEqual([]);
}

/** Name and kind of place on the first few cards, e.g. "Tashas — Breakfast And Brunch Restaurant". */
export async function leadKinds(page: Page, n = 3): Promise<string[]> {
  return page.evaluate((n) => [...document.querySelectorAll('#list .card')].slice(0, n)
    .map((c) => (c.querySelector('h3')?.textContent || '') + ' — ' + (c.querySelector('.sub')?.textContent || '').split(' · ')[0]), n);
}
