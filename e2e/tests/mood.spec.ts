import { test, expect, home, settle, healthy } from './helpers';

/* The mood line approved on 24 Dec: "Tonight feels ...", the moods as plain underlined
   words, the word flips once to the tapped mood, and the places show straight under it.
   Every test fixes the clock at 19:00 in Cape Town so the headline is the evening one. */
const EVENING = new Date('2026-12-23T19:00:00+02:00');

/** Counts the reader's own clicks on the page, whichever helper made them. */
async function clickMeter(page: import('@playwright/test').Page) {
  await page.addInitScript(() => {
    (window as unknown as { __clicks: number }).__clicks = 0;
    addEventListener('click', (e) => { if (e.isTrusted) (window as unknown as { __clicks: number }).__clicks++; }, true);
  });
  return {
    reset: () => page.evaluate(() => { (window as unknown as { __clicks: number }).__clicks = 0; }),
    count: () => page.evaluate(() => (window as unknown as { __clicks: number }).__clicks),
  };
}

test('tap a mood: the word flips once and nearby places show under it', async ({ page, errors }) => {
  await page.clock.setFixedTime(EVENING);
  const meter = await clickMeter(page);
  await home(page);
  await healthy(page, errors, 'arrived', { results: true });
  await expect(page.locator('#h1')).toContainText(/^Tonight feels /);
  const words = page.locator('#moods .mood');
  await expect(words).toHaveCount(6);
  /* Plain words: no fill, no border, no rounded box on any of them. */
  for (const w of await words.all()) {
    const look = await w.evaluate((el) => {
      const s = getComputedStyle(el);
      return { bg: s.backgroundColor, border: s.borderTopWidth, radius: s.borderTopLeftRadius, line: s.textDecorationLine };
    });
    expect(look.bg, 'mood word has a fill').toBe('rgba(0, 0, 0, 0)');
    expect(look.border, 'mood word has a border').toBe('0px');
    expect(look.radius, 'mood word has rounded corners').toBe('0px');
    expect(look.line, 'mood word is not underlined').toContain('underline');
    const box = await w.boundingBox();
    expect(box!.height, 'mood word is under 44px tall').toBeGreaterThanOrEqual(44);
  }
  /* Arriving picks the lead mood but does not play the flip. */
  await expect(page.locator('#flap')).not.toHaveClass(/flip/);

  const second = words.nth(1);
  const name = (await second.innerText()).trim();
  await meter.reset();
  await second.click();
  /* The places do not wait for the 300 ms flip: the list heading and cards are there first. */
  await expect(page.locator('#rt')).toContainText(new RegExp(name, 'i'), { timeout: 280 });
  await expect(page.locator('#list .card').first()).toBeVisible({ timeout: 280 });
  await expect(page.locator('#flap')).toHaveText(name);
  await expect(page.locator('#flap')).toHaveClass(/flip/);
  await expect(second).toHaveAttribute('aria-pressed', 'true');
  await expect(words.nth(0)).toHaveAttribute('aria-pressed', 'false');
  /* The flip moves only transform and opacity, and lasts about 300 ms. */
  const anim = await page.locator('#flap').evaluate((el) => el.getAnimations().map((a) => {
    const kf = (a.effect as KeyframeEffect).getKeyframes();
    return { ms: Number((a.effect as KeyframeEffect).getTiming().duration), props: [...new Set(kf.flatMap((k) => Object.keys(k)))] };
  }));
  for (const a of anim) {
    expect(a.ms).toBeLessThanOrEqual(400);
    expect(a.props.filter((p) => !['offset', 'easing', 'composite', 'computedOffset', 'transform', 'opacity'].includes(p))).toEqual([]);
  }
  await settle(page);
  await healthy(page, errors, 'tapped ' + name, { results: true });
  /* The tile for the same mood is marked too: the two are one choice. */
  await expect(page.locator('.tile[aria-pressed="true"] .nm')).toHaveText(new RegExp('^' + name + '$', 'i'));
  /* The top pick comes first, and it is one you can walk to: the test browser stands in
     central Cape Town at 19:00, with open places a few minutes away. */
  const pick = page.locator('#list .card.pick');
  await expect(pick).toHaveCount(1);
  await expect(pick.locator('.pk')).toBeVisible();
  await expect(pick).toContainText(/\d+ min walk/);
  expect(await page.locator('#list .card').count()).toBeGreaterThanOrEqual(3);
  expect(await meter.count(), 'mood to nearby places took more than one tap').toBeLessThanOrEqual(1);
  /* Read in the same tick as a tap on another word, so the flip cannot have ended yet:
     exactly one animation on the word, no more and no fewer. */
  const once = await words.nth(2).evaluate((el) => {
    (el as HTMLElement).click();
    return document.getElementById('flap')!.getAnimations().length;
  });
  expect(once, 'the word should play exactly one flip').toBe(1);
});

test('tapping a tile flips the word too', async ({ page, errors }) => {
  await page.clock.setFixedTime(EVENING);
  await home(page);
  const tile = page.locator('#grid .tile').nth(2);
  const name = (await tile.locator('.nm').innerText()).trim();
  await tile.click();
  await settle(page);
  await expect(page.locator('#flap')).toHaveText(new RegExp('^' + name + '$', 'i'));
  await expect(page.locator('#moods .mood[aria-pressed="true"]')).toHaveText(new RegExp('^' + name + '$', 'i'));
  await healthy(page, errors, 'tile ' + name, { results: true });
});

test.describe('with reduced motion', () => {
  test.use({ reducedMotion: 'reduce' });
  test('the word changes with no movement', async ({ page, errors }) => {
    await page.clock.setFixedTime(EVENING);
    await home(page);
    const w = page.locator('#moods .mood').nth(3);
    const name = (await w.innerText()).trim();
    await w.click();
    await expect(page.locator('#flap')).toHaveText(name);
    await expect(page.locator('#flap')).not.toHaveClass(/flip/);
    expect(await page.locator('#flap').evaluate((el) => el.getAnimations().length)).toBe(0);
    await settle(page);
    await healthy(page, errors, 'reduced motion ' + name, { results: true });
  });
});

test.describe('with location off', () => {
  test.use({ permissions: [] });
  test('one line asks where they are, and the places still show', async ({ page, context, errors }) => {
    await context.clearPermissions();
    await page.clock.setFixedTime(EVENING);
    await home(page);
    await page.locator('#moods .mood').nth(1).click();
    await settle(page);
    const ask = page.locator('#list #askwhere');
    await expect(ask).toHaveCount(1);
    await expect(ask).toContainText('Where are you?');
    await expect(ask.locator('#askloc')).toBeVisible();
    await expect(page.locator('#list .card').first()).toBeVisible();
    await expect(page.locator('#list .card.pick')).not.toContainText(/min walk/);
    await healthy(page, errors, 'location off', { results: true });
  });
});

/* Six places round the corner that all say they are shut, and one 9 km out that is open
   all night. Served in place of the Cape Town file for this test only. */
const SHUT = 'Mo-Su 03:00-03:05';
const near = (i: number) => ({
  id: 'shut-' + i, name: 'Closed Kitchen ' + (i + 1), category: 'restaurant', confidence: 1,
  address: (i + 1) + ' Long St, Cape Town', lat: -33.9249 + i * 0.0008, lon: 18.4241 + i * 0.0006,
  osm: { opening_hours: SHUT },
});
const FIXTURE = {
  source: 'test', count: 7,
  venues: [...Array.from({ length: 6 }, (_, i) => near(i)),
    { id: 'open-far', name: 'Night Owl Diner', category: 'diner', confidence: 1, address: '1 Main Rd, Rondebosch',
      lat: -33.9249 - 0.07, lon: 18.4241 + 0.04, osm: { opening_hours: '24/7' } }],
};

test('nothing nearby open: one line says so and names the closest open place', async ({ page, errors }) => {
  await page.route(/\/data\/cape-town\.json/, (r) => r.fulfill({ contentType: 'application/json', body: JSON.stringify(FIXTURE) }));
  await page.route(/\/data\/cape-town-pages\.json/, (r) => r.fulfill({ contentType: 'application/json', body: '{}' }));
  await page.clock.setFixedTime(EVENING);
  await home(page);
  await page.locator('#moods .mood').nth(0).click();
  await settle(page);
  const line = page.locator('#list #noneopen');
  await expect(line).toHaveCount(1);
  await expect(line).toContainText('Nothing within a short walk says it’s open right now.');
  await expect(line).toContainText('Night Owl Diner');
  await expect(page.locator('#list .card').first()).toBeVisible();
  await healthy(page, errors, 'nothing open nearby', { results: true });
});

/* Three places a few minutes away, all open: the top pick says how long the walk is. */
const OPEN_NEAR = {
  source: 'test', count: 3,
  venues: Array.from({ length: 3 }, (_, i) => ({
    id: 'near-' + i, name: 'Corner Bistro ' + (i + 1), category: 'restaurant', confidence: 1,
    address: (i + 2) + ' Bree St, Cape Town', lat: -33.9249 + 0.002 + i * 0.0007, lon: 18.4241 + 0.001,
    osm: { opening_hours: '24/7' },
  })),
};

test('a pick round the corner shows the walk in minutes', async ({ page, errors }) => {
  await page.route(/\/data\/cape-town\.json/, (r) => r.fulfill({ contentType: 'application/json', body: JSON.stringify(OPEN_NEAR) }));
  await page.route(/\/data\/cape-town-pages\.json/, (r) => r.fulfill({ contentType: 'application/json', body: '{}' }));
  await page.clock.setFixedTime(EVENING);
  await home(page);
  await page.locator('#moods .mood').nth(0).click();
  await settle(page);
  await expect(page.locator('#list .card').first()).toContainText(/\d+ min walk/);
  await expect(page.locator('#list #noneopen')).toHaveCount(0);
  await healthy(page, errors, 'open places nearby', { results: true });
});
