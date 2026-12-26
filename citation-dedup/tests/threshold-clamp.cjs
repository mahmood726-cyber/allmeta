// Run: node citation-dedup/tests/threshold-clamp.cjs  (needs playwright + chromium)
// A title-similarity threshold typed above 1 (field max is 1) must behave as 1, not silently stop merging
// identical titles. Exits 1 on failure.
const { chromium } = require('playwright');
const path = require('path');
(async () => {
  const b = await chromium.launch(); const pg = await b.newPage();
  await pg.goto('file://' + path.resolve(__dirname, '..', 'index.html'));
  await pg.waitForFunction(() => typeof window.__almDedup === 'function');
  const rec = (id) => ({ id, title: 'Effect of drug X on outcome Y in adults: a randomised trial', authors: '', year: '', journal: '', doi: '' });
  const run = (t) => pg.evaluate(([r, o]) => window.__almDedup(r, o), [[rec('a'), rec('b')], { threshold: t }]);
  const at1 = (await run(1)).nClusters, at15 = (await run(1.5)).nClusters, atNeg = (await run(-1)).nClusters;
  await b.close();
  console.log({ at1, at15, atNeg });
  if (at1 !== 1 || at15 !== 1 || atNeg !== 1) { console.error('FAIL'); process.exit(1); }
  console.log('PASS');
})();
