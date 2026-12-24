// Every-page sweep at phone and desktop width. Screenshots + a pass/fail line per page.
import { chromium } from 'playwright';
import fs from 'fs';
const BASE = process.env.BASE || 'http://localhost:4173';
const OUT = process.env.OUT || 'out';
const SCHEME = process.env.SCHEME || 'light';
/* Same clock for both builds, so a diff shows the change and not the time of day. */
const AT = new Date('2026-12-23T19:00:00+02:00');
const REFS = fs.readFileSync(new URL('./refs.txt', import.meta.url), 'utf8').trim();
fs.mkdirSync(OUT, { recursive: true });
const report = [];
const sizes = [['phone', 390, 844], ['desktop', 1280, 900]];
const browser = await chromium.launch();
for (const [label, w, h] of sizes) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2, isMobile: label === 'phone', hasTouch: label === 'phone', colorScheme: SCHEME, reducedMotion: 'reduce',
    geolocation: { latitude: -33.9249, longitude: 18.4241 }, permissions: ['geolocation'], locale: 'en-ZA', timezoneId: 'Africa/Johannesburg' });
  const page = await ctx.newPage();
  await page.clock.setFixedTime(AT);
  let errs = [];
  let places = 0;
  page.on('request', (r) => { if (/\/api\/places/.test(r.url())) places++; });
  page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text().slice(0, 160)); });
  page.on('pageerror', (e) => errs.push('PAGEERROR ' + String(e).slice(0, 160)));
  const shot = async (name, note = '') => {
    await page.waitForTimeout(1800);
    const m = await page.evaluate(() => ({
      overflow: document.documentElement.scrollWidth - innerWidth,
      broken: [...document.images].filter((i) => i.complete && i.naturalWidth === 0 && i.src && !i.src.startsWith('data:') && i.getBoundingClientRect().width > 0).map((i) => i.src.slice(0, 90)),
      cards: document.querySelectorAll('#list .card').length,
      text: (document.body.innerText || '').length,
    }));
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({ path: `${OUT}/${label}-${name}.png`, fullPage: false });
    await page.screenshot({ path: `${OUT}/${label}-${name}-full.png`, fullPage: true }).catch(() => {});
    const bad = [];
    if (m.overflow > 1) bad.push('sideways overflow ' + m.overflow + 'px');
    if (m.broken.length) bad.push('broken images ' + m.broken.length + ': ' + m.broken.slice(0, 3).join(' | '));
    const real = errs.filter((e) => !/api\/(street|place)|Failed to load resource|favicon/.test(e));
    if (real.length) bad.push('console: ' + real.slice(0, 3).join(' || '));
    if (places) bad.push('Google Places calls ' + places);
    places = 0;
    report.push(`${bad.length ? 'FAIL' : 'PASS'} ${label} ${name} cards=${m.cards} ${note} ${bad.join('; ')}`);
    errs = [];
  };
  const step = async (name, fn) => { try { await fn(); await shot(name); } catch (e) { report.push(`FAIL ${label} ${name} could not reach: ${String(e).split('\n')[0].slice(0, 160)}`); try { await page.screenshot({ path: `${OUT}/${label}-${name}-ERR.png` }); } catch {} errs = []; } };
  const home = async () => { await page.goto(BASE + '/', { waitUntil: 'networkidle' }); await page.fill('#city', 'Cape Town'); await page.press('#city', 'Enter'); await page.waitForTimeout(1500); };

  await step('01-home', home);
  await step('02-search', async () => { await page.fill('#q', 'pizza'); await page.click('#go'); await page.waitForSelector('#list .card', { timeout: 8000 }); });
  await step('03-place', async () => { await page.locator('#list .card').first().click(); await page.waitForTimeout(1500); });
  await step('04-saved-and-signin', async () => { await home(); await page.getByRole('button', { name: /^Saved/ }).filter({ visible: true }).first().click(); });
  await step('05-lists', async () => { await page.getByRole('button', { name: /^Lists/ }).first().click(); });
  await step('06-tip', async () => { await home(); const fab = page.locator('#tipfab'); if (await fab.isVisible().catch(() => false)) await fab.click(); else await page.getByRole('button', { name: /paste a tip/i }).filter({ visible: true }).first().click(); await page.waitForTimeout(600); });
  await step('07-empty-search', async () => { await home(); await page.fill('#q', 'zzqxvplonk'); await page.click('#go'); });
  await step('08-shared-list', async () => { await page.goto(BASE + '/l?t=' + encodeURIComponent('Friday dinner') + '&by=Lunika&p=' + REFS, { waitUntil: 'networkidle' }); });
  await step('09-shared-list-dead-link', async () => { await page.goto(BASE + '/l?t=Old%20list&p=cape-town:00000000', { waitUntil: 'networkidle' }); });
  await step('10-offline', async () => { await home(); await ctx.setOffline(true); await page.evaluate(() => dispatchEvent(new Event('offline'))); await page.fill('#q', 'coffee'); await page.click('#go'); });
  await ctx.setOffline(false);
  await step('11-vida-and-liguria-list', async () => { await page.goto(BASE + '/l?t=Check&p=cape-town:26a65505,cape-town:585072a3', { waitUntil: 'networkidle' }); await page.waitForTimeout(1500); });
  await step('12-liguria-page', async () => { await page.locator('.lvcard').filter({ hasText: 'Liguria' }).first().click(); await page.waitForTimeout(2500); await page.mouse.wheel(0, 700); await page.waitForTimeout(1200); });
  await step('13-coffee-search', async () => { await home(); await page.fill('#q', 'coffee'); await page.click('#go'); await page.waitForTimeout(1200); });
  await step('14-date-night', async () => { await home(); await page.locator('.tile').filter({ hasText: /^Date night/ }).first().click(); await page.waitForTimeout(1500); });
  await step('15-happy-hour', async () => { await home(); await page.getByRole('button', { name: /^Happy hour/ }).filter({ visible: true }).first().click(); await page.waitForTimeout(1500); });
  await step('16-two-place-tip', async () => { await home(); const fab = page.locator('#tipfab'); if (await fab.isVisible().catch(() => false)) await fab.click(); else await page.getByRole('button', { name: /paste a tip/i }).filter({ visible: true }).first().click();
    await page.fill('#tipin', 'Sam: Liguria for the gnocchi, and get the pork belly at Kloof Street House'); await page.waitForTimeout(1500); });
  await step('17-two-place-tip-saved', async () => { await page.click('#tipsave'); await page.waitForTimeout(800); });
  await step('18-nonna-lina', async () => { await page.goto(BASE + '/p/cape-town/nonna-lina-960a26dd', { waitUntil: 'networkidle' }); await page.waitForTimeout(2000); });
  await step('19-massimos', async () => { await page.goto(BASE + '/p/cape-town/massimos-ee2c1e95', { waitUntil: 'networkidle' }); await page.waitForTimeout(2000); await page.mouse.wheel(0, 900); });
  await step('21-mood-word', async () => { await home(); const w = page.locator('#moods .mood').nth(1); if (await w.count()) await w.click(); else await page.locator('#grid .tile').nth(1).click(); await page.waitForTimeout(1500); });
  await step('22-happy-hour-word', async () => { await home(); await page.getByRole('button', { name: /^Happy hour/ }).filter({ visible: true }).first().click(); await page.waitForTimeout(1200); const w = page.locator('#moods .mood').nth(2); if (await w.count()) await w.click(); else await page.locator('#grid .tile').nth(2).click(); await page.waitForTimeout(1500); });
  await step('23-stay-in', async () => { await home(); await page.getByRole('button', { name: /^Stay in/ }).filter({ visible: true }).first().click(); await page.waitForTimeout(1500); });
  await ctx.close();
}
/* The city's clock, not the browser's: open Cape Town from a New York browser at desktop width. */
{
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, locale: 'en-US', timezoneId: 'America/New_York' });
  const page = await ctx.newPage();
  await page.goto(BASE + '/', { waitUntil: 'networkidle' }); await page.fill('#city', 'Cape Town'); await page.press('#city', 'Enter'); await page.waitForTimeout(1500);
  const shown = await page.$eval('#hour', (e) => Number(e.value));
  const real = Number(new Intl.DateTimeFormat('en-GB', { hour: 'numeric', hourCycle: 'h23', timeZone: 'Africa/Johannesburg' }).format(new Date()));
  /* The moods must belong to the same part of the day the clock shows. */
  const per = await page.$eval('.per[aria-pressed="true"] b', (e) => e.textContent.trim());
  const mood = await page.$eval('#rt', (e) => e.textContent.trim()).catch(() => '');
  const lunchy = /lunch|midday/i.test(mood) && real >= 17;
  report.push(`${shown === real && !lunchy ? 'PASS' : 'FAIL'} desktop 20-clock-from-new-york shown=${shown} capeTown=${real} period=${per} mood=${mood || '?'}`);
  await page.screenshot({ path: `${OUT}/desktop-20-clock-from-new-york.png` });
  await ctx.close();
}
await browser.close();
fs.writeFileSync(`${OUT}/REPORT.txt`, report.join('\n') + '\n');
console.log(report.join('\n'));
