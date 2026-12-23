// pc2: layout check of rob-traffic-light at a true 390 px viewport (Chromium + WebKit). Usage: node pc2_layout390.mjs <baseUrl> <csv> <outdir>
import { createRequire } from 'module';
import fs from 'fs';
import path from 'path';
const require = createRequire(path.resolve(process.env.PW_NODE_MODULES || 'hub/shared/tests/node_modules') + '/');
const { chromium, webkit } = require('@playwright/test');
const [base, csv, outdir] = process.argv.slice(2);
const rows = fs.readFileSync(csv, 'utf8').trim().split(/\r?\n/).slice(1).map(l => l.replace(/"/g, '').split(','));
const map = { 'low': 'low', 'some concerns': 'some', 'high': 'high', 'no information': 'unclear' };
const data = rows.map(r => r[0] + ', ' + r.slice(1, 7).map(x => map[x.toLowerCase()]).join(', ')).join('\n');
const eff = rows.map(r => r[0] + ', ' + r[7] + ', ' + Math.sqrt(+r[8]).toFixed(6)).join('\n');
const res = {};
for (const [name, bt] of [['chromium', chromium], ['webkit', webkit]]) {
  const browser = await bt.launch();
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: name === 'chromium', hasTouch: true });
  const page = await ctx.newPage();
  const errs = []; page.on('pageerror', e => errs.push(String(e)));
  await page.goto(base + '/rob-traffic-light/'); await page.waitForTimeout(500);
  await page.fill('#f-data', data); await page.fill('#f-effects', eff); await page.waitForTimeout(800);
  const m = await page.evaluate(() => {
    const vw = window.innerWidth, de = document.documentElement;
    const bad = [];
    document.querySelectorAll('body *').forEach(el => {
      const r = el.getBoundingClientRect(); if (!r.width || !r.height) return;
      if (r.right > vw + 1 || r.left < -1) {
        // ignore if an ancestor scrolls horizontally (overflow-x auto/scroll) -> contained
        let a = el.parentElement, contained = false;
        while (a && a !== document.body) { const o = getComputedStyle(a).overflowX; if ((o === 'auto' || o === 'scroll') && a.getBoundingClientRect().right <= vw + 1) { contained = true; break; } a = a.parentElement; }
        if (!contained && el.closest('svg') === null || (!contained && el.tagName === 'svg')) bad.push(el.tagName.toLowerCase() + (el.id ? '#' + el.id : '') + (el.className && el.className.baseVal === undefined ? '.' + String(el.className).split(' ')[0] : '') + ' right=' + Math.round(r.right) + ' w=' + Math.round(r.width));
      }
    });
    const tiny = []; document.querySelectorAll('button,input,select,textarea,a').forEach(el => { const r = el.getBoundingClientRect(); if (r.width && r.height && (r.height < 24 || r.width < 24) && el.type !== 'hidden' && !el.classList.contains('file-input-hidden')) tiny.push(el.tagName.toLowerCase() + (el.id ? '#' + el.id : '') + ' ' + Math.round(r.width) + 'x' + Math.round(r.height)); });
    const wraps = [...document.querySelectorAll('.tbl-wrap')].map(w => ({ clientW: w.clientWidth, scrollW: w.scrollWidth, overflowX: getComputedStyle(w).overflowX, scrollable: w.scrollWidth > w.clientWidth }));
    const gradeTxt = (document.querySelector('#rw-host') || {}).innerText || '';
    return { innerWidth: vw, docScrollWidth: de.scrollWidth, bodyScrollWidth: document.body.scrollWidth, horizontalPageScroll: de.scrollWidth > vw, overflowing: bad.slice(0, 12), nOverflowing: bad.length, smallTargets: tiny.slice(0, 12), rwText: gradeTxt.slice(0, 160), tblWraps: wraps, hasRwTable: !!document.querySelector('#rw-host table') };
  });
  m.pageErrors = errs;
  await page.screenshot({ path: `${outdir}/rob390_${name}_top.png` });
  await page.locator('#rw-panel').scrollIntoViewIfNeeded();
  await page.screenshot({ path: `${outdir}/rob390_${name}_rw.png`, fullPage: false });
  await page.screenshot({ path: `${outdir}/rob390_${name}_full.png`, fullPage: true });
  res[name] = m; await browser.close();
}
console.log(JSON.stringify(res, null, 1));
