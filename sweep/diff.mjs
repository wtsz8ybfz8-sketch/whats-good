// Pixel diff of every view, before (main) against after (mood-flip). Tolerance 0.1 per pixel.
import fs from 'fs';
import { PNG } from 'pngjs';
import pixelmatch from 'pixelmatch';
const rows = [];
for (const s of ['light', 'dark']) {
  const b = `out/before-${s}`, a = `out/after-${s}`;
  if (!fs.existsSync(b) || !fs.existsSync(a)) continue;
  fs.mkdirSync(`out/diff-${s}`, { recursive: true });
  for (const f of fs.readdirSync(b).filter((x) => x.endsWith('.png') && !x.endsWith('-full.png'))) {
    if (!fs.existsSync(`${a}/${f}`)) { rows.push(`${s} ${f} missing-after`); continue; }
    const x = PNG.sync.read(fs.readFileSync(`${b}/${f}`)), y = PNG.sync.read(fs.readFileSync(`${a}/${f}`));
    const w = Math.min(x.width, y.width), h = Math.min(x.height, y.height);
    const crop = (p) => { const o = new PNG({ width: w, height: h }); PNG.bitblt(p, o, 0, 0, w, h, 0, 0); return o; };
    const X = crop(x), Y = crop(y), D = new PNG({ width: w, height: h });
    const n = pixelmatch(X.data, Y.data, D.data, w, h, { threshold: 0.1 });
    fs.writeFileSync(`out/diff-${s}/${f}`, PNG.sync.write(D));
    rows.push(`${s} ${f} ${(100 * n / (w * h)).toFixed(2)}%${x.height !== y.height ? ' (height ' + x.height + '->' + y.height + ')' : ''}`);
  }
}
fs.writeFileSync('out/DIFF.txt', rows.join('\n') + '\n');
console.log(rows.join('\n'));
