import { chromium } from 'playwright';
const b = await chromium.launch();
for (const [n,w,h] of [['phone',390,844],['desk',1280,900]]) for (const dark of [false,true]) {
  const p = await b.newPage({ viewport:{width:w,height:h}, colorScheme: dark?'dark':'light' });
  await p.goto('file://' + process.cwd() + '/index.html'); await p.waitForTimeout(2500);
  const o = await p.evaluate(()=>document.documentElement.scrollWidth-innerWidth); console.log(n,dark,'overflow',o);
  await p.screenshot({ path: `out/${n}-${dark?'dark':'light'}.png`, fullPage: true });
}
await b.close();
