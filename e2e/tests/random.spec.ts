import type { Page } from '@playwright/test';
import { test, home, search, settle, healthy } from './helpers';

/* Random walks: sequences nobody thought to write down. Each seed is repeatable, and a
   failure prints the steps that led to it. */
function rng(seed: number) {
  return () => {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const WORDS = ['hotel', 'pizza', 'coffee', 'sushi', 'zzqxv', '', 'wine bar', 'brunch', 'cheap', 'date night', 'ramen near a park'];

type Action = [string, (p: Page, r: () => number) => Promise<unknown>];
const view = (p: Page) => p.evaluate(() => document.body.dataset.view || 'browse');
const any = async (p: Page, sel: string, r: () => number) => {
  const all = await p.locator(sel).filter({ visible: true }).all();
  return all.length ? all[Math.floor(r() * all.length)] : null;
};
const ACTIONS: Action[] = [
  /* Only where a person could type: Saved has no search box by design. */
  ['search', async (p, r) => { if (await p.locator('#q').isVisible()) await search(p, WORDS[Math.floor(r() * WORDS.length)]); }],
  ['mood', async (p, r) => {
    if (r() < 0.3 && await p.locator('#moretog').isVisible() && (await p.locator('#moretog').getAttribute('aria-expanded')) !== 'true') await p.locator('#moretog').click();
    const t = await any(p, '.tile', r); if (t) { await t.click(); await settle(p); }
  }],
  ['period', async (p, r) => { const t = await any(p, '.per', r); if (t) { await t.click(); await settle(p); } }],
  ['tab', async (p, r) => { const t = await any(p, '#tabs .tab', r); if (t) { await t.click(); await settle(p); } }],
  ['open place', async (p) => { const c = p.locator('#list .card').first(); if (await c.isVisible()) { await c.click(); await p.waitForTimeout(900); } }],
  ['back', async (p) => { await p.goBack().catch(() => {}); await p.waitForTimeout(700); }],
  ['forward', async (p) => { await p.goForward().catch(() => {}); await p.waitForTimeout(700); }],
  ['reload', async (p) => { await p.reload({ waitUntil: 'domcontentloaded' }); await settle(p); }],
  ['save', async (p) => { const s = p.locator('#list .card .savebtn, #sv').filter({ visible: true }).first(); if (await s.count()) await s.click(); }],
  ['price', async (p, r) => { const pr = p.locator('#price'); if (await pr.isVisible()) { await pr.fill(String(Math.floor(r() * 4))); await settle(p); } }],
  ['area', async (p, r) => { const c = await any(p, '#areas .chip', r); if (c) { await c.click(); await settle(p); } }],
  ['tip open and close', async (p) => {
    const b = p.locator('#tipfab, .tipbtn').filter({ visible: true }).first();
    if (await b.count()) { await b.click(); await p.waitForTimeout(400); await p.getByRole('button', { name: /^Close$/ }).first().click(); await p.waitForTimeout(300); }
  }],
  ['wordmark', async (p) => { await p.locator('#home').click(); await p.waitForTimeout(800); }],
  ['clock', async (p, r) => { const h = p.locator('#hour'); if (await h.isVisible()) { await h.selectOption(String(Math.floor(r() * 24))); await settle(p); } }],
];

for (const seed of [1, 2, 3, 4, 5, 6]) {
  test(`random walk, seed ${seed}`, async ({ page, errors }) => {
    const r = rng(seed * 7919);
    const trail: string[] = [];
    await home(page);
    for (let i = 0; i < 18; i++) {
      const [name, act] = ACTIONS[Math.floor(r() * ACTIONS.length)];
      trail.push(name);
      await act(page, r);
      /* A walk can leave the site (back past the first page); come home and carry on. */
      if (!page.url().startsWith(new URL(page.url()).origin) || (await page.locator('#home').count()) === 0) { await home(page); trail.push('(came home)'); }
      const v = await view(page);
      await healthy(page, errors, `seed ${seed}, step ${i + 1}: ${trail.join(' > ')} (view ${v})`);
    }
  });
}
