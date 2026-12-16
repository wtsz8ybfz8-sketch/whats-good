/**
 * Fast preview: phone and desktop screenshots of the running dev server, in seconds.
 *
 * This is the edit loop, not the release gate. Use it after every edit:
 *   node verify/serve.mjs up                  # once; Vite reloads edits in place
 *   node verify/preview.mjs [/path ...]       # 390x844 and 1280x800 shots per path
 * Output: verify/out/preview-<path>-phone.png and -desktop.png, plus any console
 * errors and failed requests, printed. Exit 1 if the page threw.
 *
 * Release still follows .claude/rules/release-flow.md (full e2e + reviews + Lunika's yes).
 *
 * Browser: PW_CHROMIUM, then any Chromium under PLAYWRIGHT_BROWSERS_PATH (/opt/pw-browsers
 * in the Claude Code cloud image), then Playwright's own download. If none exists, run
 * `npx --prefix verify playwright-core install chromium`; where downloads are blocked,
 * say so and fall back to a Vercel Sandbox (see the lovable-build-kit skill, step 4).
 */
import { chromium } from 'playwright-core';
import { existsSync, readdirSync, mkdirSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const OUT = resolve(HERE, 'out');
const BASE = (process.env.VERIFY_BASE_URL || 'http://127.0.0.1:3000').replace(/\/$/, '');
const paths = process.argv.slice(2).filter((a) => a.startsWith('/'));
if (!paths.length) paths.push('/');
const SIZES = { phone: { width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 },
                desktop: { width: 1280, height: 800 } };

function findChrome() {
  if (process.env.PW_CHROMIUM && existsSync(process.env.PW_CHROMIUM)) return process.env.PW_CHROMIUM;
  const root = process.env.PLAYWRIGHT_BROWSERS_PATH || '/opt/pw-browsers';
  if (existsSync(root)) {
    for (const d of readdirSync(root).filter((x) => x.startsWith('chromium')).sort().reverse()) {
      for (const p of [join(root, d, 'chrome-linux', 'chrome'), join(root, d, 'chrome-linux', 'headless_shell'),
                       join(root, d, 'chrome-linux64', 'chrome'), join(root, d, 'chrome-headless-shell-linux64', 'chrome-headless-shell')]) {
        if (existsSync(p)) return p;
      }
    }
  }
  return undefined; // let Playwright use its own downloaded build
}

mkdirSync(OUT, { recursive: true });
const t0 = Date.now();
let browser;
try {
  browser = await chromium.launch({ executablePath: findChrome(), args: ['--no-sandbox'] });
} catch (e) {
  console.error('No Chromium available: ' + String(e.message).split('\n')[0] +
    '\nRun `npx --prefix verify playwright-core install chromium`, or use a Vercel Sandbox.');
  process.exit(3);
}
let threw = false;
for (const p of paths) {
  for (const [name, vp] of Object.entries(SIZES)) {
    const { width, height, ...rest } = vp;
    const ctx = await browser.newContext({ viewport: { width, height }, ...rest });
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', (e) => { threw = true; errors.push('pageerror: ' + e.message); });
    // In dev, /_vercel/* only exists on Vercel and /api/* is answered 404 on purpose
    // (vite.config.ts devApi404; the app falls back). Those are not faults.
    const noise = (u) => u.includes('/_vercel/') || new URL(u).pathname.startsWith('/api/');
    // Bad responses are listed by URL below, so the browser's own URL-less
    // "Failed to load resource" line is skipped here.
    page.on('console', (m) => { if (m.type() === 'error' && !m.text().startsWith('Failed to load resource')) errors.push('console: ' + m.text()); });
    page.on('response', (r) => { if (r.status() >= 400 && !noise(r.url())) errors.push(`${r.status()}: ` + r.url().slice(0, 90)); });
    page.on('requestfailed', (r) => { if (!noise(r.url())) errors.push('failed: ' + r.url().slice(0, 90)); });
    await page.goto(BASE + p, { waitUntil: 'load', timeout: 20000 }).catch((e) => errors.push('goto: ' + e.message));
    await page.waitForTimeout(600);
    const file = resolve(OUT, `preview-${p.replace(/[^a-z0-9]+/gi, '_') || 'home'}-${name}.png`);
    await page.screenshot({ path: file });
    console.log(`${name} ${width}x${height} ${p} -> ${file}` + (errors.length ? '\n  ' + errors.slice(0, 5).join('\n  ') : ''));
    await ctx.close();
  }
}
await browser.close();
console.log(`preview done in ${((Date.now() - t0) / 1000).toFixed(1)}s`);
process.exit(threw ? 1 : 0);
