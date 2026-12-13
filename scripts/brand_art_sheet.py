"""One-off: fetch every chain share photo (pf == 's') and draw contact sheets, flattest first.

A logo, wordmark or mascot is flat artwork: a few colours cover most of the picture. A food or
room photograph needs hundreds. This measures that, so a person can look at the sheets, pick
the brand art and set a threshold. Output goes to out/: sheet-NN.jpg and scores.csv.
"""
import csv, glob, io, json, os, sys, concurrent.futures as cf, urllib.request
from PIL import Image, ImageDraw

urls = {}
for f in sorted(glob.glob('public/data/*.json')):
    if f.endswith('-pages.json') or f.endswith('recipes.json'):
        continue
    for v in json.load(open(f)).get('venues', []):
        if v.get('pf') == 's' and v.get('photo'):
            urls.setdefault(v['photo'], [0, v.get('ps') or ''])[0] += 1

def fetch(u):
    try:
        req = urllib.request.Request(u, headers={'User-Agent': 'Mozilla/5.0 (compatible; WhatsGoodBot/1.0)'})
        data = urllib.request.urlopen(req, timeout=12).read(6_000_000)
        im = Image.open(io.BytesIO(data))
        im.seek(0)
        im = im.convert('RGBA')
        bg = Image.new('RGBA', im.size, (255, 255, 255, 255))
        im = Image.alpha_composite(bg, im).convert('RGB')
        im.thumbnail((256, 256))
        px = list(im.getdata())
        hist = {}
        for r, g, b in px:
            k = (r >> 4, g >> 4, b >> 4)
            hist[k] = hist.get(k, 0) + 1
        counts = sorted(hist.values(), reverse=True)
        n = len(px); acc = 0; need = 0
        for c in counts:
            acc += c; need += 1
            if acc >= 0.8 * n:
                break
        return u, im, need, counts[0] / n, im.size
    except Exception as e:
        return u, None, None, None, str(e)[:60]

with cf.ThreadPoolExecutor(24) as ex:
    rows = list(ex.map(fetch, urls))

ok = sorted([r for r in rows if r[1] is not None], key=lambda r: r[2])
os.makedirs('out', exist_ok=True)
with open('out/scores.csv', 'w', newline='') as fh:
    w = csv.writer(fh)
    w.writerow(['i', 'bins80', 'top1', 'venues', 'brand_site', 'url'])
    for i, (u, im, need, top1, size) in enumerate(ok):
        w.writerow([i, need, round(top1, 3), urls[u][0], urls[u][1], u])
    for u, im, need, top1, err in rows:
        if im is None:
            w.writerow(['x', '', '', urls[u][0], urls[u][1], u + ' ERR ' + str(err)])

T, C, R = 150, 8, 6
for s in range(0, len(ok), C * R):
    sheet = Image.new('RGB', (C * T, R * T), (40, 40, 40))
    d = ImageDraw.Draw(sheet)
    for j, (u, im, need, top1, size) in enumerate(ok[s:s + C * R]):
        t = im.copy(); t.thumbnail((T - 4, T - 18))
        x, y = (j % C) * T, (j // C) * T
        sheet.paste(t, (x + 2, y + 16))
        d.rectangle([x, y, x + T, y + 14], fill=(0, 0, 0))
        d.text((x + 3, y + 2), f'{s + j}  b{need}', fill=(255, 255, 0))
    sheet.save(f'out/sheet-{s // (C * R):02d}.jpg', quality=80)
print(len(urls), 'urls,', len(ok), 'fetched')
