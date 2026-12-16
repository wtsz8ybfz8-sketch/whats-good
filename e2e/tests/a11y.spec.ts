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

test('every keyboard stop shows one ring, at 3:1, not cut off', async ({ page }) => {
  await home(page);
  const problems: string[] = [];
  for (const theme of ['light', 'dark']) {
  /* blur() does not move Chrome's Tab starting point, so start each theme from the logo. */
  await page.evaluate((theme) => { document.documentElement.dataset.theme = theme; window.scrollTo(0, 0); (document.querySelector('.logo') as HTMLElement).focus(); }, theme);
  for (let i = 0; i < 25; i++) {
    await page.keyboard.press('Tab');
    await page.waitForTimeout(150);
    const p = await page.evaluate(() => {
      const el = document.activeElement as HTMLElement | null;
      if (!el || el === document.body) return null;
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) return null;
      const name = el.tagName.toLowerCase() + (el.id ? '#' + el.id : '') + (el.className && typeof el.className === 'string' ? '.' + el.className.trim().split(/\s+/).join('.') : '');
      const rgb = (c: string) => (c.match(/[\d.]+/g) || []).map(Number);
      const lum = ([r, g, b]: number[]) => [r, g, b].map((c) => c / 255)
        .map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
        .reduce((a, c, i) => a + c * [0.2126, 0.7152, 0.0722][i], 0);
      const ratio = (a: number[], b: number[]) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
      const issues: string[] = [];
      const box = el.closest('.search') as HTMLElement | null;
      if (box) {
        if (getComputedStyle(box).boxShadow === 'none') issues.push('search box shows no ring');
        return issues.length ? name + ': ' + issues.join('; ') : null;
      }
      const cs = getComputedStyle(el);
      const w = parseFloat(cs.outlineWidth) || 0;
      const off = parseFloat(cs.outlineOffset) || 0;
      if (cs.outlineStyle === 'none' || w < 2) return name + ': no visible focus ring';
      /* What the ring sits on: the element itself when the ring is drawn inside it, else the nearest painted ancestor. */
      let bgEl: HTMLElement | null = off < 0 ? el : el.parentElement;
      let bg = [255, 255, 255];
      while (bgEl) {
        const c = rgb(getComputedStyle(bgEl).backgroundColor);
        if (c.length >= 3 && (c.length < 4 || c[3] > 0.5)) { bg = c; break; }
        bgEl = bgEl.parentElement;
      }
      const cr = ratio(rgb(cs.outlineColor), bg);
      if (cr < 3) issues.push(`ring ${cs.outlineColor} on ${bg.join(',')} is ${cr.toFixed(2)}:1`);
      /* One ring only: a select must not also recolour its border on focus. */
      if (el.classList.contains('sel')) {
        const twin = document.createElement('div');
        twin.className = 'sel';
        el.parentElement!.appendChild(twin);
        const rest = getComputedStyle(twin).borderTopColor;
        twin.remove();
        if (cs.borderTopColor !== rest) issues.push('double ring: border changes colour as well as the outline');
      }
      /* Not cut off: the ring must fit inside every clipping ancestor, and inside the screen when it sits in a fixed or sticky bar. */
      /* An outline is drawn from offset to offset + width outside the border box. */
      const grow = Math.max(0, off + w);
      const ring = { t: r.top - grow, b: r.bottom + grow, l: r.left - grow, rt: r.right + grow };
      for (let a = el.parentElement; a && a !== document.body; a = a.parentElement) {
        const s = getComputedStyle(a);
        if (/hidden|clip|auto|scroll/.test(s.overflowX + s.overflowY)) {
          const ar = a.getBoundingClientRect();
          const clipY = /hidden|clip|auto|scroll/.test(s.overflowY);
          const clipX = /hidden|clip|auto|scroll/.test(s.overflowX);
          if ((clipY && (ring.t < ar.top - 1 || ring.b > ar.bottom + 1)) || (clipX && (ring.l < ar.left - 1 || ring.rt > ar.right + 1))) {
            issues.push('ring cut off by ' + a.tagName.toLowerCase() + (a.className ? '.' + String(a.className).split(' ')[0] : '') + ` (ring ${[ring.t, ring.rt, ring.b, ring.l].map(Math.round)} box ${[ar.top, ar.right, ar.bottom, ar.left].map(Math.round)})`);
            break;
          }
        }
        if (/fixed|sticky/.test(s.position) && (ring.t < -1 || ring.b > innerHeight + 1)) { issues.push('ring runs off the screen edge'); break; }
      }
      return issues.length ? name + ': ' + issues.join('; ') : null;
    });
    if (p) problems.push(`${theme} stop ${i + 1}: ${p}`);
  }
  }
  expect(problems, problems.join('\n')).toEqual([]);
});
