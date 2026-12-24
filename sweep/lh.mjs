import fs from 'fs';
const med = (a) => { const s = [...a].sort((p, q) => p - q); return s[Math.floor(s.length / 2)]; };
for (const n of ['before', 'after']) for (const f of ['phone', 'desktop']) {
  const runs = [1, 2, 3].map((i) => `out/lh-${n}-${f}-${i}.json`).filter((p) => fs.existsSync(p)).map((p) => JSON.parse(fs.readFileSync(p, 'utf8')));
  if (!runs.length) { console.log(n, f, 'no runs'); continue; }
  const m = (fn) => med(runs.map(fn));
  const a = (id) => (r) => r.audits[id]?.numericValue ?? NaN;
  console.log(`${n} ${f} runs=${runs.length} perf=${m((r) => Math.round(r.categories.performance.score * 100))} a11y=${m((r) => Math.round(r.categories.accessibility.score * 100))} bp=${m((r) => Math.round(r.categories['best-practices'].score * 100))} LCP=${Math.round(m(a('largest-contentful-paint')))}ms CLS=${m(a('cumulative-layout-shift')).toFixed(3)} TBT=${Math.round(m(a('total-blocking-time')))}ms FCP=${Math.round(m(a('first-contentful-paint')))}ms`);
  for (const id of Object.keys(runs[0].audits)) { const au = runs[0].audits[id]; if (au.score !== null && au.score < 1 && au.scoreDisplayMode === 'binary') console.log('   fail', id); }
}
