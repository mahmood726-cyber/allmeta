// node mapriors/tests/metrics_grid_layout.test.js [page]
// Requirement: after Derive in the default RBesT-model mode, nothing inside the "MAP Prior Summary" grid
// (#metricsGrid) is drawn on top of anything else in it. engineSummaryHTML() writes <p><table><p> into a
// grid whose tracks are minmax(170px,1fr) metric-card cells; as three grid items the table (about 395 px
// wide at its narrowest) spilled out of its cell under the second paragraph, which covered the SD / Lower /
// Upper columns (P36 Figure 1B). Checked in real Chrome at the P36 figure capture viewport (1400x1000,
// device scale 2) and at 1280 and 390 px: no two direct children of #metricsGrid may have intersecting boxes.
// Needs playwright-core and a Chrome install: PLAYWRIGHT_CORE=<path to playwright-core>, CHROME=<chrome.exe>.
// If either is missing the test exits 2 (BLOCKED), never 0.
'use strict';
const path = require('path'), fs = require('fs'), { pathToFileURL } = require('url');
const page = path.resolve(process.argv[2] || path.join(__dirname, '..', 'index.html'));
const VIEWPORTS = [
  { name: '1400x1000 dsf2 (P36 capture)', width: 1400, height: 1000, dsf: 2 },
  { name: '1280x900', width: 1280, height: 900, dsf: 1 },
  { name: '390x844', width: 390, height: 844, dsf: 1 },
];
let chromium;
try { chromium = require(process.env.PLAYWRIGHT_CORE || 'playwright-core').chromium; }
catch (e) { console.error('BLOCKED: playwright-core not found (set PLAYWRIGHT_CORE)'); process.exit(2); }
const chrome = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
if (!fs.existsSync(chrome)) { console.error('BLOCKED: Chrome not found at ' + chrome + ' (set CHROME)'); process.exit(2); }

(async () => {
  const browser = await chromium.launch({ executablePath: chrome, headless: true });
  let failed = 0;
  try {
    for (const vp of VIEWPORTS) {
      const ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height }, deviceScaleFactor: vp.dsf });
      const p = await ctx.newPage();
      await p.route(/^(https?|wss?):/, r => r.abort());
      await p.goto(pathToFileURL(page).href, { waitUntil: 'load' });
      await p.waitForFunction(() => typeof loadExample === 'function');
      await p.evaluate(() => {
        loadExample('crohns');
        const m = document.getElementById('engineMode'); m.value = 'model'; m.dispatchEvent(new Event('change', { bubbles: true }));
        document.getElementById('runBtn').click();
      });
      await p.waitForFunction(() => /Quadrature converged at order/.test(document.getElementById('metricsGrid').innerText)
        && !document.getElementById('runBtn').disabled, null, { timeout: 15 * 60 * 1000 });
      const r = await p.evaluate(() => {
        const kids = [...document.getElementById('metricsGrid').children].map((e, i) => { const b = e.getBoundingClientRect(); return { id: e.tagName + '#' + i, l: b.left, t: b.top, r: b.right, b: b.bottom }; });
        const hits = [];
        for (let i = 0; i < kids.length; i++) for (let j = i + 1; j < kids.length; j++) {
          const A = kids[i], B = kids[j];
          if (A.l < B.r - 0.5 && B.l < A.r - 0.5 && A.t < B.b - 0.5 && B.t < A.b - 0.5) hits.push(A.id + ' x ' + B.id);
        }
        return { n: kids.length, tags: kids.map(k => k.id).join(','), hits };
      });
      const ok = r.n === 3 && r.hits.length === 0; // engine summary = p, table, p
      if (!ok) failed++;
      console.log((ok ? 'PASS ' : 'FAIL ') + vp.name + ': children ' + r.tags + (r.hits.length ? '; intersecting: ' + r.hits.join('; ') : '; no intersecting boxes'));
      await ctx.close();
    }
  } finally { await browser.close(); }
  console.log((VIEWPORTS.length - failed) + '/' + VIEWPORTS.length + ' PASS; page=' + page);
  process.exit(failed ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
