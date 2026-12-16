import type { Page, Locator } from '@playwright/test';
import { test, expect, home, mood, healthy } from './helpers';

/* The shared "Worth it?" score (src/ratings.ts). Supabase is never called: helpers.ts
   answers both functions from memory, so these tests can seed totals and watch votes.
   Runs at phone and desktop width like every other spec. */

async function openFirst(page: Page) {
  await page.locator('#list .card').first().click();
  await page.waitForFunction(() => document.body.dataset.view === 'detail');
  await page.waitForTimeout(400);
}
const yes = (page: Page) => page.locator('.verdict .vb[data-v="yes"]');
const no = (page: Page) => page.locator('.verdict .vb[data-v="no"]');

/** WCAG contrast of an element's text against the first painted background behind it. */
async function contrast(el: Locator): Promise<{ r: number; fg: string; bg: string }> {
  return el.evaluate((node) => {
    const rgb = (s: string) => (s.match(/[\d.]+/g) || []).map(Number);
    const lum = ([r, g, b]: number[]) => [r, g, b].map((c) => c / 255)
      .map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
      .reduce((a, c, i) => a + c * [0.2126, 0.7152, 0.0722][i], 0);
    const fg = getComputedStyle(node).color;
    let bg = 'rgb(255, 255, 255)';
    for (let e: Element | null = node; e; e = e.parentElement) {
      const c = getComputedStyle(e).backgroundColor;
      const p = rgb(c);
      if (p.length >= 3 && (p.length < 4 || p[3] > 0.5)) { bg = c; break; }
    }
    const [x, y] = [lum(rgb(fg)), lum(rgb(bg))].sort((a, b) => b - a);
    return { r: (x + 0.05) / (y + 0.05), fg, bg };
  });
}

test('every card shows the shared score once a place has three ratings', async ({ page, errors, ratings }) => {
  ratings.every(12, 13);
  await home(page);
  await mood(page, 'Date night');
  await healthy(page, errors, 'Date night with scores', { results: true });
  const lines = await page.locator('#list .card .rt').filter({ visible: true }).allInnerTexts();
  expect(lines.length, 'no card shows a score').toBeGreaterThan(0);
  expect(lines.every((t) => t === '92% worth it · 13 ratings'), 'cards said ' + lines.slice(0, 3).join(' | ')).toBe(true);
  await openFirst(page);
  await expect(page.locator('#vsum')).toHaveText('92% say it’s worth it · 13 ratings');
  await healthy(page, errors, 'place page with a score');
});

test('under three ratings there is no score, and the page asks for one', async ({ page, errors, ratings }) => {
  ratings.every(2, 2);
  await home(page);
  await mood(page, 'Date night');
  await healthy(page, errors, 'Date night, two ratings each', { results: true });
  expect(await page.locator('#list .card .rt').filter({ visible: true }).count(), 'a card showed a score from two ratings').toBe(0);
  await openFirst(page);
  await expect(page.locator('#vsum')).toHaveText('2 ratings so far. A score shows from 3 ratings.');
  await healthy(page, errors, 'place page under the threshold');
});

test('rate a place, change the rating, then take it back', async ({ page, errors, ratings }) => {
  await home(page);
  await mood(page, 'Date night');
  await openFirst(page);
  await expect(page.locator('#vsum')).toHaveText('No ratings yet. A score shows from 3 ratings.');
  await yes(page).click();
  await expect(yes(page)).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#vsum')).toHaveText('1 rating so far. A score shows from 3 ratings.');
  expect(ratings.sent.at(-1)?.worth).toBe(true);
  await no(page).click();
  await expect(no(page)).toHaveAttribute('aria-pressed', 'true');
  await expect(yes(page)).toHaveAttribute('aria-pressed', 'false');
  await expect(page.locator('#vsum')).toHaveText('1 rating so far. A score shows from 3 ratings.');
  expect(ratings.sent.at(-1)?.worth).toBe(false);
  await no(page).click();
  await expect(no(page)).toHaveAttribute('aria-pressed', 'false');
  await expect(page.locator('#vsum')).toHaveText('No ratings yet. A score shows from 3 ratings.');
  expect(ratings.sent.at(-1)?.worth).toBe(null);
  expect(new Set(ratings.sent.map((s) => s.place)).size, 'votes went to more than one place').toBe(1);
  await healthy(page, errors, 'after voting and taking it back');
});

test('the third rating turns the score on, on the page and on its card', async ({ page, errors, ratings }) => {
  ratings.every(1, 2);
  await home(page);
  await mood(page, 'Date night');
  await openFirst(page);
  await yes(page).click();
  await expect(page.locator('#vsum')).toHaveText('67% say it’s worth it · 3 ratings');
  await page.goBack();
  await page.waitForFunction(() => document.body.dataset.view !== 'detail');
  const first = page.locator('#list .card').first();
  await expect(first.locator('.rt')).toHaveText('67% worth it · 3 ratings');
  await expect(first.locator('.said')).toHaveText('You said: worth it');
  await healthy(page, errors, 'back on the list after the third rating', { results: true });
});

test('when the score cannot be reached, the page still works', async ({ page, errors, ratings }) => {
  ratings.down(true);
  await home(page);
  await mood(page, 'Date night');
  await healthy(page, errors, 'list with the score down', { results: true });
  expect(await page.locator('#list .card .rt').filter({ visible: true }).count()).toBe(0);
  await openFirst(page);
  await expect(page.locator('#vsum')).toBeHidden();
  await yes(page).click();
  await expect(yes(page)).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#vsum')).toHaveText('Couldn’t add that to the shared score just now. It’s kept on this device.');
  await healthy(page, errors, 'voted with the score down');
});

test('rating buttons and score lines are big enough and readable, light and dark', async ({ page, ratings }) => {
  ratings.every(9, 10);
  await home(page);
  await mood(page, 'Date night');
  for (const theme of ['light', 'dark']) {
    await page.evaluate((t) => { document.documentElement.dataset.theme = t; }, theme);
    const rt = page.locator('#list .card .rt').filter({ visible: true }).first();
    const c = await contrast(rt);
    expect(c.r, `${theme} card score ${c.fg} on ${c.bg}`).toBeGreaterThanOrEqual(4.5);
  }
  await page.evaluate(() => { document.documentElement.dataset.theme = 'light'; });
  await openFirst(page);
  for (const theme of ['light', 'dark']) {
    await page.evaluate((t) => { document.documentElement.dataset.theme = t; }, theme);
    for (const el of [yes(page), no(page), page.locator('#vsum'), page.locator('#vq')]) {
      const c = await contrast(el);
      expect(c.r, `${theme} ${await el.innerText()} ${c.fg} on ${c.bg}`).toBeGreaterThanOrEqual(4.5);
    }
    await yes(page).click();
    const on = await contrast(yes(page));
    expect(on.r, `${theme} pressed Worth it ${on.fg} on ${on.bg}`).toBeGreaterThanOrEqual(4.5);
    await yes(page).click();
  }
  for (const b of [yes(page), no(page)]) {
    const box = (await b.boundingBox())!;
    expect(box.height, 'button shorter than 44px').toBeGreaterThanOrEqual(44);
    expect(box.width, 'button narrower than 44px').toBeGreaterThanOrEqual(44);
  }
  /* A keyboard user sees where they are: Tab onto the button and a ring shows. */
  await no(page).focus();
  await page.keyboard.press('Shift+Tab');
  await expect(yes(page)).toBeFocused();
  const ring = await yes(page).evaluate((e) => { const s = getComputedStyle(e); return s.outlineStyle + ' ' + s.outlineWidth; });
  expect(ring, 'no focus ring on Worth it').not.toMatch(/^none|0px$/);
});
