// metaSEM 2.0 fault register, class M1 (rows 6, 7, 8, 57, 103): a study whose effect is missing but whose sampling
// variance is present (or the reverse) must not enter k, Q, I2, H2, the typical within-study variance, the weights
// or the prediction interval. metaSEM meta(): BCG with three effects set to NA reports I2 = .891 instead of .759 and
// counts the empty studies in "number of studies".
//
// Here the same is tried through each page's REAL input path (the study box, the CSV importer, the study table,
// exclusion check boxes, leave-one-out), on fresh data. Two behaviours are accepted, and which one a page shows is
// written in the table below so a change of behaviour is noticed:
//   refuse: the page names the row and shows no pooled result at all;
//   drop:   the page names the row and every number on screen equals the run with that row deleted.
// A page that showed the eight-study result, or any third set of numbers, fails.
//
// Data (effect, SE): row 3 is the row that is damaged; it is imprecise and far from the rest, so its variance
// changes the typical variance (and hence I2) a great deal if it is kept by mistake.
// Reference for the seven complete rows, computed by hand in node (closed forms, not the page engine):
//   Q = 30.20284409 on 6 df;  DL tau2 = 0.08514914, I2_DL = (Q - 6)/Q = 80.1343%;
//   REML tau2 = 0.10865754 (Fisher scoring to 1e-15), typical v = 0.02110888, I2_REML = 83.7332%, H2 = 6.1475
//   and for all eight rows Q = 35.70394511, k = 8 (what a page must NOT show once row 3 is unreadable).
import { test, expect } from '@playwright/test';

const D = [[-0.31, 0.12], [0.42, 0.21], [1.95, 0.80], [-0.05, 0.15], [0.63, 0.18], [0.11, 0.09], [-0.48, 0.25], [0.27, 0.14]];
const L = (i) => 'Study' + (i + 1);
const lys = (y, s, i) => `${L(i)}, ${y}, ${s}`, ysl = (y, s, i) => `${y}, ${s}, ${L(i)}`;
const REF7 = { Q: 30.202844090962664, tau2REML: 0.10865754483392084, I2REML: 83.73317579368948, H2: 6.147481446391133, tau2DL: 0.08514913698769207 };

// what the damaged row 3 looks like: [which cell, what is typed]
const DAMAGE = [['y', ''], ['y', 'NA'], ['y', '.'], ['y', 'n/a'], ['se', ''], ['se', 'NA'], ['se', '0'], ['se', '-0.8']];

const PAGES = {
  'heterogeneity': { box: '#f-data', run: '#btn-run', row: lys, mode: 'refuse' },
  'forest-plot': { box: '#f-data', row: lys, mode: 'refuse' },
  'influence': { box: '#src', run: '#btn-run', row: ysl, mode: 'refuse' },
  'gosh': { box: '#src', run: '#btn-run', row: ysl, mode: 'refuse' },
  'limit-ma': { box: '#src', run: '#btn-run', row: ysl, mode: 'refuse' },
  'bayesian-ma': { box: '#f-data', row: lys, mode: 'refuse' },
  'bma-tau-priors': { box: '#src', run: '#btn-run', row: (y, s, i) => `${L(i)}, ${y}, ${s === '' || isNaN(Number(s)) ? s : (Number(s) < 0 ? -1 : 1) * +(Number(s) ** 2).toFixed(6)}`, mode: 'refuse' },
  'prediction-interval-ma': { box: '#f-data', run: '#btn-run', head: 'study,y,se', row: (y, s, i) => `${L(i)},${y},${s}`, mode: 'refuse', wait: 2500 },
  'cumulative-subgroup': { box: '#f-data', row: (y, s, i) => `${L(i)}, ${y}, ${s}, ${2010 + i}, ${i % 2 ? 'A' : 'B'}`, mode: 'drop' },
  'analyse-my-data': { box: '#data', run: '#go', head: 'study,yi,sei', row: (y, s, i) => `${L(i)},${y},${s}`, mode: 'drop' },
};

function text(cfg, rows) { return (cfg.head ? cfg.head + '\n' : '') + rows.join('\n'); }
function rows(cfg, damage, drop) {
  return D.map((r, i) => {
    let y = String(r[0]), s = String(r[1]);
    if (damage && i === 2) { if (damage[0] === 'y') y = damage[1]; else s = damage[1]; }
    return cfg.row(y, s, i);
  }).filter((_, i) => !(drop && i === 2));
}
// every line on screen that carries a decimal number (results), without timings
async function resultLines(page, name, cfg, input) {
  await page.goto(`/${name}/index.html`);
  await page.fill(cfg.box, input);
  await page.dispatchEvent(cfg.box, 'input');
  if (cfg.run) await page.click(cfg.run);
  await page.waitForTimeout(cfg.wait || 900);
  const all = (await page.evaluate(() => document.body.innerText)).split('\n').map((s) => s.trim()).filter(Boolean);
  return { all, num: all.filter((s) => /\d\.\d/.test(s) && !/\bms\b/.test(s)) };
}
const NAMES_ROW = /(line|row)\s*[34]\b|Study3/i;   // a header line makes row 3 "line 4" on two pages

for (const [name, cfg] of Object.entries(PAGES)) {
  test(`${name}: a row with a missing effect or SE is ${cfg.mode === 'refuse' ? 'refused by name, nothing is pooled' : 'left out by name, numbers equal the row deleted'}`, async ({ page }) => {
    test.setTimeout(180_000);
    const empty = await resultLines(page, name, cfg, cfg.head ? cfg.head + '\n' : '');
    const full = await resultLines(page, name, cfg, text(cfg, rows(cfg)));
    const del = await resultLines(page, name, cfg, text(cfg, rows(cfg, null, true)));
    const idle = new Set(empty.num);
    const fullOnly = full.num.filter((s) => !idle.has(s) && !del.num.includes(s));
    const delResults = del.num.filter((s) => !idle.has(s));
    expect(fullOnly.length, 'the eight-study and seven-study runs differ on screen').toBeGreaterThan(2);
    expect(delResults.length).toBeGreaterThan(2);
    for (const damage of DAMAGE) {
      const got = await resultLines(page, name, cfg, text(cfg, rows(cfg, damage)));
      const tag = `${name}, row 3 ${damage[0]} = "${damage[1]}"`;
      expect(got.all.some((s) => NAMES_ROW.test(s)), `${tag}: the row is named on screen`).toBe(true);
      // never the eight-study numbers
      expect(got.num.filter((s) => fullOnly.includes(s)), `${tag}: no eight-study result line`).toEqual([]);
      if (cfg.mode === 'refuse') {
        expect(got.num.filter((s) => delResults.includes(s) && !full.num.includes(s)), `${tag}: nothing pooled`).toEqual([]);
        expect(got.num.filter((s) => !idle.has(s) && !NAMES_ROW.test(s) && !/need|must|refus|block|enter|at least/i.test(s)), `${tag}: no result line at all`).toEqual([]);
      } else {
        // (the methods paragraph of analyse-my-data adds a sentence about the row left out, so prose lines are compared apart)
        expect(delResults.filter((s) => s.length < 160 && !got.num.includes(s)), `${tag}: every seven-study line is shown`).toEqual([]);
      }
    }
  });
}

test('heterogeneity: the seven complete rows give the hand-computed Q, tau2, I2 and H2 (reference for the rows above)', async ({ page }) => {
  await page.goto('/heterogeneity/index.html');
  await page.fill('#f-data', rows(PAGES.heterogeneity, null, true).join('\n'));
  await page.click('#btn-run');
  const r = await page.evaluate(() => {
    const st = window.__almHetCurrentStudies ? window.__almHetCurrentStudies() : window._almLastStudies();
    const y = st.map((s) => s.est), v = st.map((s) => s.v), f = window.AlmMaCore.pool(y, v, { method: 'REML' });
    return { k: st.length, Q: f.Q, tau2: f.tau2, I2: f.I2, screen: document.getElementById('stats-wrap').innerText };
  });
  expect(r.k).toBe(7);
  expect(r.Q).toBeCloseTo(REF7.Q, 8);
  expect(r.tau2).toBeCloseTo(REF7.tau2REML, 8);
  expect(r.I2).toBeCloseTo(REF7.I2REML, 6);
  expect(r.screen).toContain('30.20');           // Q on screen
  expect(r.screen).not.toContain('35.70');       // the eight-study Q
});
