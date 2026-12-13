// Writes public/sitemap.xml before each build: the home page plus one address per place in
// our own city files, the same /p/<city>/<name>-<id> address the app and api/place.ts use.
// Before this the sitemap listed one page, so search engines saw one page out of thousands.
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';

const SITE = 'https://whats-good-nu.vercel.app';
// Kept in step with src/cityData.ts: only places the app would list.
const FOODISH = /restaurant|cafe|coffee|(^|_)bar(_|$)|pub|bakery|bistro|brewery|winery|diner|deli|gastropub|brasserie|food_truck|dessert|ice_cream|tea_room|lounge|night_club|juice|steakhouse|pizza|sushi|tavern|pancake|bagel|creperie|food_court|beer_garden|taproom/;
const NOT_FOODISH = /garbage|post_office|courier|shipping|delivery|catering|supply|utility|plaza|transit|barber/;
const slugify = (name) => name.normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase()
  .replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60).replace(/-+$/, '');
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');

const urls = [SITE + '/'];
for (const f of readdirSync('public/data').sort()) {
  if (!f.endsWith('.json') || f.endsWith('-pages.json') || f === 'recipes.json') continue;
  const city = f.replace(/\.json$/, '');
  const { venues = [] } = JSON.parse(readFileSync('public/data/' + f, 'utf8'));
  for (const v of venues) {
    if (!v.id || !FOODISH.test(v.category || '') || NOT_FOODISH.test(v.category || '')) continue;
    const s = slugify(v.name || '');
    urls.push(SITE + '/p/' + city + '/' + (s ? s + '-' : '') + v.id.slice(0, 8).toLowerCase());
  }
}
const body = urls.map((u) => '  <url><loc>' + esc(u) + '</loc></url>').join('\n');
writeFileSync('public/sitemap.xml',
  '<?xml version="1.0" encoding="UTF-8"?>\n'
  + '<!-- Written by scripts/sitemap.mjs on every build: the home page and each place\'s own page. -->\n'
  + '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' + body + '\n</urlset>\n');
console.log('sitemap: ' + urls.length + ' addresses');
