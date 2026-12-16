import { test, expect, home } from './helpers';

/* Apple HIG (accessibility, Vision) and WCAG 1.4.11 / 2.4.7: field borders and focus rings
   must reach 3:1 against what sits behind them, every keyboard stop must show one ring,
   and no ring may be cut off by the bar it sits in. Runs at phone and desktop width. */

test('field borders reach 3:1 on every surface, light and dark', async ({ page }) => {
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  for (const theme of ['light', 'dark']) {
    const out = await page.evaluate((theme) => {
      document.documentElement.dataset.theme = theme;
      const css = getComputedStyle(document.documentElement);
      const v = (n: string) => css.getPropertyValue(n).trim();
      const lum = (hex: string) => {
        const h = hex.replace('#', '');
        const [r, g, b] = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255)
          .map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
        return 0.2126 * r + 0.7152 * g + 0.0722 * b;
      };
      const ratio = (a: string, b: string) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
      return ['--bg', '--surf', '--surf2'].map((s) => ({ s, field: v('--field'), on: v(s), r: ratio(v('--field'), v(s)) }));
    }, theme);
    for (const o of out) expect(o.r, `${theme}: --field ${o.field} on ${o.s} ${o.on} is ${o.r.toFixed(2)}:1`).toBeGreaterThanOrEqual(3);
  }
});
