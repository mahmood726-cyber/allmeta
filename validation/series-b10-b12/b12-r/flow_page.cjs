// Drives prisma-flow with the B12-7 counts; prints every text node and the warning banner, and tests consistency checks.
const { chromium } = require(require.resolve('playwright', { paths: [require('path').join(__dirname, '../../../hub/shared/tests')] }));
const run = async (state) => {
  const b = await chromium.launch(); const p = await b.newPage();
  await p.goto('file://' + require('path').resolve(__dirname, '../../../prisma-flow/index.html'));
  await p.evaluate(s => localStorage.setItem('prisma-flow-v1', JSON.stringify(s)), state);
  await p.reload(); await p.waitForTimeout(500);
  const texts = await p.evaluate(() => [...document.querySelectorAll('#svg-host svg text')].map(t => t.textContent.replace(/\s+/g, ' ').trim()).filter(Boolean));
  const banner = (await p.innerText('#warn-banner')).replace(/\s+/g, ' ');
  await b.close(); return { texts, banner };
};
(async () => {
  const base = { db: 2019, reg: 0, removed: 17, removedBreakdown: '', screened: 2002, excludedScreen: 1619, sought: 383, notRetrieved: 0, assessed: 383, excludedEligible: 283, excludedBreakdown: '', studies: 100, reports: 100, title: '' };
  const r = await run(base); console.log(JSON.stringify(r, null, 1));
  // inconsistent counts (PRISMA2020 draws whatever it is given; the page should warn)
  const bad = await run({ ...base, screened: 2100 }); console.log('BAD screened=2100:', bad.banner);
  const bad2 = await run({ ...base, assessed: 400 }); console.log('BAD assessed=400:', bad2.banner);
})();
