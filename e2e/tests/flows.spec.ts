import { test, expect, home, search, mood, tab, settle, healthy, leadKinds } from './helpers';

/* Real paths a person takes, chained, with the screen checked after every step. Each test
   starts from a fresh visit so one failure does not hide the next. */

test('search, then a mood (the "hotel" then Slow morning report)', async ({ page, errors }) => {
  await home(page);
  await search(page, 'hotel');
  await healthy(page, errors, 'searched hotel');
  await mood(page, 'Slow morning');
  await healthy(page, errors, 'tapped Slow morning', { results: true });
  await expect(page.locator('#q')).toHaveValue('');
  /* What Lunika saw at 21:40: the list "worked" but led with a curry house and KFC, because
     open-and-near outranked fitting the mood. Results are not enough; they must be relevant. */
  const kinds = await leadKinds(page);
  expect(kinds.every((k) => /breakfast|brunch|caf|coffee|bakery|pancake|bagel|deli|juice|tea/i.test(k)),
    'Slow morning led with ' + kinds.join(', ')).toBe(true);
  await expect(page.locator('#list .card').first().locator('.pk')).not.toHaveText(/Tonight/);
  await mood(page, 'Date night');
  await healthy(page, errors, 'then Date night', { results: true });
  await search(page, 'pizza');
  await healthy(page, errors, 'then searched pizza', { results: true });
});

test('a mood, then a search, then another mood', async ({ page, errors }) => {
  await home(page);
  await mood(page, 'Date night');
  await healthy(page, errors, 'Date night', { results: true });
  await search(page, 'sushi');
  await healthy(page, errors, 'searched sushi', { results: true });
  await mood(page, 'Comfort');
  await healthy(page, errors, 'Comfort', { results: true });
});

test('a search with no results, then a mood brings places back', async ({ page, errors }) => {
  await home(page);
  await search(page, 'zzqxvplonk');
  await healthy(page, errors, 'nonsense search', { results: false });
  await expect(page.locator('#list .empty')).toContainText(/No place/);
  await mood(page, 'Slow morning');
  await healthy(page, errors, 'Slow morning after nothing', { results: true });
});

test('search, clear the box, search again', async ({ page, errors }) => {
  await home(page);
  await search(page, 'coffee');
  await healthy(page, errors, 'coffee', { results: true });
  await search(page, '');
  await healthy(page, errors, 'cleared and searched', { results: true });
  await search(page, 'burgers');
  await healthy(page, errors, 'burgers', { results: true });
  await page.locator('#q').fill('ramen');
  await page.locator('#q').press('Enter');
  await settle(page);
  await healthy(page, errors, 'ramen by Enter', { results: true });
});

test('the time of day and the filters, mixed with search and moods', async ({ page, errors }) => {
  await home(page);
  for (const per of await page.locator('.per').all()) {
    await per.click();
    await settle(page);
    await healthy(page, errors, 'period ' + (await per.innerText()).replace(/\s+/g, ' '), { results: true });
  }
  await search(page, 'wine');
  const price = page.locator('#price');
  if (await price.isVisible()) {
    await price.fill('0');
    await settle(page);
    await healthy(page, errors, 'cheapest spend after a search');
  }
  const chip = page.locator('#areas .chip').first();
  if (await chip.isVisible()) {
    await chip.click();
    await settle(page);
    await healthy(page, errors, 'area chip');
    await chip.click();
    await settle(page);
  }
  await mood(page, 'Date night');
  await healthy(page, errors, 'mood after filters', { results: true });
  await page.locator('#hour').selectOption('9');
  await settle(page);
  await healthy(page, errors, 'clock set to 09:00', { results: true });
});

test('open a place, come back, and use back and forward', async ({ page, errors }) => {
  await home(page);
  await search(page, 'pizza');
  const first = (await page.locator('#list .card').first().innerText()).split('\n')[0];
  await page.locator('#list .card').first().click();
  await page.waitForFunction(() => document.body.dataset.view === 'detail');
  await healthy(page, errors, 'opened a place');
  await page.goBack();
  await page.waitForFunction(() => document.body.dataset.view !== 'detail');
  await healthy(page, errors, 'browser back', { results: true });
  await expect(page.locator('#q')).toHaveValue('pizza');
  await page.goForward();
  await page.waitForTimeout(800);
  await healthy(page, errors, 'browser forward');
  if ((await page.evaluate(() => document.body.dataset.view)) === 'detail') {
    const back = page.getByRole('button', { name: /^←|^Back/ }).or(page.getByRole('link', { name: /^←|^Back/ })).first();
    if (await back.isVisible()) { await back.click(); await page.waitForTimeout(600); await healthy(page, errors, 'back link'); }
  }
  await mood(page, 'Comfort');
  await healthy(page, errors, 'mood after coming back', { results: true });
  expect(first.length).toBeGreaterThan(0);
});

test('save a place, find it in Saved, and come back to browsing', async ({ page, errors }) => {
  await home(page);
  await mood(page, 'Date night');
  const save = page.locator('#list .card .savebtn').first();
  await save.click();
  await expect(save).toHaveAttribute('aria-pressed', 'true');
  await healthy(page, errors, 'saved from the list', { results: true });
  await tab(page, /^Saved/);
  await healthy(page, errors, 'Saved tab');
  await expect(page.locator('#savedwrap')).toContainText(/Saved · 1/);
  await tab(page, /^Out/);
  await healthy(page, errors, 'back to Out', { results: true });
  await search(page, 'coffee');
  await healthy(page, errors, 'search after Saved', { results: true });
});

test('make a list and see the share link', async ({ page, errors }) => {
  await home(page);
  await tab(page, /^Saved/);
  await page.locator('#savedwrap .seg[data-s="lists"]').click();
  await healthy(page, errors, 'Lists');
  const name = page.getByPlaceholder(/Date night/);
  await name.fill('Test list');
  await page.getByRole('button', { name: /^Start it$/ }).click();
  await page.waitForTimeout(600);
  /* Starting a list opens the sheet for adding places to it; Done closes it. */
  const done = page.locator('#lpick.on [data-done]');
  if (await done.isVisible()) await done.click();
  await expect(page.locator('#lpick.on')).toHaveCount(0);
  await healthy(page, errors, 'started a list');
  await tab(page, /^Out/);
  await healthy(page, errors, 'Out after a list', { results: true });
});

test('a shared list a friend opens, then the rest of the site', async ({ page, errors }) => {
  await page.goto('/l?t=Friday%20dinner&by=Sam&p=cape-town:26a65505,cape-town:585072a3', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => document.body.dataset.view === 'list');
  await healthy(page, errors, 'shared list');
  await expect(page.getByRole('button', { name: /Keep this list/ })).toBeVisible();
  await page.getByRole('button', { name: /Keep this list/ }).click();
  await page.waitForTimeout(600);
  await healthy(page, errors, 'kept the list');
  await page.locator('#home').click();
  await page.waitForTimeout(800);
  await healthy(page, errors, 'wordmark home');
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await settle(page);
  await healthy(page, errors, 'home after a list', { results: true });
});

test('paste a tip, save it, then keep browsing', async ({ page, errors }) => {
  await home(page);
  const fab = page.locator('#tipfab');
  if (await fab.isVisible()) await fab.click();
  else await page.getByRole('button', { name: /paste a tip/i }).filter({ visible: true }).first().click();
  await page.locator('#tipin').fill('Sam: Liguria for the gnocchi, and get the pork belly at Kloof Street House');
  await page.waitForTimeout(1200);
  await page.locator('#tipsave').click();
  await page.waitForTimeout(600);
  await expect(page.getByText(/Saved 2 places/)).toBeVisible();
  await page.getByRole('button', { name: /^Close$/ }).first().click();
  await page.waitForTimeout(400);
  await healthy(page, errors, 'closed the tip sheet', { results: true });
  await tab(page, /^Saved/);
  await expect(page.locator('#savedwrap')).toContainText(/Saved · 2/);
  await healthy(page, errors, 'Saved after a tip');
  await tab(page, /^Out/);
  await search(page, 'hotel');
  await mood(page, 'Slow morning');
  await healthy(page, errors, 'search then mood after a tip', { results: true });
});

test('the sign-in form does not break the page', async ({ page, errors }) => {
  await home(page);
  await tab(page, /^Saved/);
  const email = page.locator('#em');
  if (await email.isVisible()) {
    await email.fill('not-an-email');
    await page.locator('#si').click();
    await page.waitForTimeout(400);
    await healthy(page, errors, 'bad email');
  }
  await tab(page, /^Out/);
  await healthy(page, errors, 'Out after sign-in form', { results: true });
});

test('refresh in the middle of a search and a place page', async ({ page, errors }) => {
  await home(page);
  await search(page, 'pizza');
  await page.reload({ waitUntil: 'domcontentloaded' });
  await settle(page);
  await healthy(page, errors, 'reloaded after a search', { results: true });
  await page.locator('#list .card').first().click();
  await page.waitForFunction(() => document.body.dataset.view === 'detail');
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(1500);
  await healthy(page, errors, 'reloaded a place page');
  await page.goBack();
  await page.waitForTimeout(1200);
  await healthy(page, errors, 'back after reload');
});

test('going offline and coming back', async ({ page, context, errors }) => {
  await home(page);
  await context.setOffline(true);
  await page.evaluate(() => dispatchEvent(new Event('offline')));
  await search(page, 'sushi');
  await healthy(page, errors, 'searched offline', { results: false, noErrors: false });
  await context.setOffline(false);
  await page.evaluate(() => dispatchEvent(new Event('online')));
  errors.length = 0;
  await search(page, 'sushi');
  await healthy(page, errors, 'searched back online', { results: true });
  await mood(page, 'Date night');
  await healthy(page, errors, 'mood back online', { results: true });
});

test('every tab, in and out, keeps the page whole', async ({ page, errors }) => {
  await home(page);
  for (const t of [/^Happy hour/, /^Stay in/, /^Saved/, /^Out/, /^Saved/, /^Happy hour/, /^Out/]) {
    await tab(page, t);
    await healthy(page, errors, 'tab ' + t.source);
  }
  await search(page, 'hotel');
  await tab(page, /^Happy hour/);
  await healthy(page, errors, 'Happy hour after a search', { results: true });
  await tab(page, /^Out/);
  await mood(page, 'Slow morning');
  await healthy(page, errors, 'Slow morning after tab hopping', { results: true });
});

test('changing city mid-flow', async ({ page, errors }) => {
  await home(page);
  await search(page, 'hotel');
  await page.locator('#city').fill('Johannesburg');
  await page.locator('#city').press('Enter');
  await settle(page);
  await healthy(page, errors, 'Johannesburg after a search', { results: true });
  await mood(page, 'Date night');
  await healthy(page, errors, 'mood in Johannesburg', { results: true });
  await page.locator('#city').fill('Cape Town');
  await page.locator('#city').press('Enter');
  await settle(page);
  await healthy(page, errors, 'back to Cape Town', { results: true });
});

/* "Rendering is not relevance": each mood must lead with places of its own kind, at any hour. */
for (const [m, kind] of [['Sushi', /sushi|japanese/i], ['Pizza', /pizza|italian/i], ['Coffee & a laptop', /coffee|caf/i], ['Breakfast', /breakfast|brunch|caf|coffee|bakery|pancake/i]] as const) {
  test(`the ${m} mood leads with ${m.toLowerCase()} places`, async ({ page, errors }) => {
    await home(page);
    await mood(page, m);
    await healthy(page, errors, m, { results: true });
    const kinds = await leadKinds(page);
    expect(kinds.every((k) => kind.test(k)), m + ' led with ' + kinds.join(', ')).toBe(true);
  });
}

/* Photos first (Lunika, 13 Dec): within the places that fit, photographed ones lead, so the
   first screen is pictures, not fork-icon tiles. Before: Breakfast 7, Slow morning 9 and
   Date night 3 blank tiles in the first 12. The big tile always carries a photo. */
for (const m of ['Breakfast', 'Slow morning', 'Date night'] as const) {
  test(`${m} leads with photos, not blank tiles`, async ({ page, errors }) => {
    await home(page);
    await mood(page, m);
    await healthy(page, errors, m, { results: true });
    const blanks = await page.evaluate(() => [...document.querySelectorAll('#list .card')].slice(0, 12)
      .map((c) => !!c.querySelector('.ph[data-mono]')));
    expect(blanks[0], m + ': the big tile has no photo').toBe(false);
    expect(blanks.filter(Boolean).length, m + ' blank tiles in the first 12').toBeLessThanOrEqual(3);
  });
}
