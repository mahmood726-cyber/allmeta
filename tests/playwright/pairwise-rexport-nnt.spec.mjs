import { test, expect } from '@playwright/test';

// Requirement: the Pairwise AI bundle's R export (generateRCode, Code tab) computes an NNT only for a measure
// where it is defined, at a stated baseline risk taken from the data or given by the user, and otherwise says
// why it is omitted; and the exported script runs in a plain R with metafor (lane pwrest3).
// Defects guarded:
//  - Section 10 treated exp(theta) as a risk ratio for every measure at six invented baseline risks
//    (5%..30%): for BP_REDUCTION (a mean difference of -7.8 mmHg) it printed "RR 0" and NNTs 20, 10, 7 ...;
//    for an odds ratio it labelled the OR "RR" and used the RR formula.
//  - the script stopped at its first line in a fresh R ("install.packages" with no CRAN mirror, for dmetar /
//    gridExtra / forestploter it never uses) and again at Peters' test (regtest predictor = "ni" on a model
//    fitted without sample sizes), so the NNT section never ran.
// The R run itself is checked outside the browser (lane pwrest3 report): every demo's exported script runs
// (Rscript 4.6.0 exit 0) and prints NNTs equal to Pairwiseai/tests/nnt_r460.json (made by nnt_reference.R).

const PATH = '/Pairwiseai/TruthCert-PairwisePro-v1.0-bundle.html';

async function rcode(page, demo) {
  await page.evaluate(d => loadDemoDataset(d), demo);
  await page.waitForTimeout(400);
  await page.evaluate(() => { window.__prev = AppState.results; runAnalysis(); });
  await page.waitForFunction(() => AppState.results && AppState.results.pooled && AppState.results !== window.__prev, null, { timeout: 30000 });
  return page.evaluate(() => {
    const e = AppState.results;
    const st = e.studies || [];
    return { measure: e.measure, code: generateRCode(e, { method: AppState.settings.tau2Method, hksj: AppState.settings.hksj }),
      ec: st.reduce((a, s) => a + (s.events_c || 0), 0), nc: st.reduce((a, s) => a + (s.n_c || 0), 0) };
  });
}

test.beforeEach(async ({ page }) => {
  page.on('dialog', d => d.dismiss());
  await page.addInitScript(() => localStorage.setItem('truthcert_visited', 'true'));
  await page.goto(PATH, { waitUntil: 'load' });
  await page.waitForFunction(() => typeof loadDemoDataset === 'function' && typeof generateRCode === 'function');
});

const nntSection = code => {
  const i = code.indexOf('# SECTION 10:'), j = code.indexOf('# SECTION 11:');
  return i >= 0 && j > i ? code.slice(i, j) : '';
};

test('the script needs only metafor and does not install packages', async ({ page }) => {
  const { code } = await rcode(page, 'SGLT2_ACM');
  expect(code).not.toMatch(/install\.packages\(new_packages\)/);
  expect(code).not.toMatch(/"dmetar"|"forestploter"|"gridExtra"/);
  expect(code).toContain('library(metafor)');
});

test('yi and vi are exported at full precision (they were rounded to 6 decimals, moving the NNT CI bound)', async ({ page }) => {
  await rcode(page, 'SGLT2_ACM');
  const g = await page.evaluate(() => ({ code: generateRCode(AppState.results, {}), yi: AppState.results.yi.map(String), vi: AppState.results.vi.map(String) }));
  expect(g.code).toContain('yi <- c(' + g.yi.join(', ') + ')');
  expect(g.code).toContain('vi <- c(' + g.vi.join(', ') + ')');
});

for (const demo of ['BP_REDUCTION', 'CONTINUOUS_SMD', 'MORTALITY_RATE', 'GENERIC_EFFECTS']) {
  test(`${demo}: no NNT is computed and the script says why`, async ({ page }) => {
    const g = await rcode(page, demo);
    const sec = nntSection(g.code);
    expect(sec, 'section 10 present').not.toBe('');
    expect(sec).not.toMatch(/nnt_table|nnt_tab|1 \/ abs\(/);
    expect(sec).not.toMatch(/baseline_risks <- c\(0\.05/);
    expect(sec).toContain(`not defined for a ${g.measure}`);
  });
}

for (const [demo, label] of [['SGLT2_ACM', 'OR'], ['BINARY_RR', 'RR']]) {
  test(`${demo}: the NNT uses the ${label} formula at the pooled control-group risk of the data`, async ({ page }) => {
    const g = await rcode(page, demo);
    expect(g.measure).toBe(label);
    const sec = nntSection(g.code);
    expect(sec).not.toMatch(/baseline_risks <- c\(0\.05/);
    expect(sec).toContain(`p0 <- ${g.ec} / ${g.nc}`);
    expect(sec).toContain('pooled control-group risk');
    if (label === 'OR') expect(sec).toContain('ratio * p0 / (1 - p0 + ratio * p0)');
    else expect(sec).toContain('risk_t <- p0 * ratio');
    expect(sec).toContain(`${label} = round(ratio, 4)`);
  });
}

test('RR: a baseline risk with p0 x RR above 1 gives no NNT for that row', async ({ page }) => {
  const g = await rcode(page, 'BINARY_RR');
  const sec = nntSection(g.code);
  expect(sec).toContain('risk_t[risk_t > 1] <- NA');
});

test('a missing control-event count is not taken as zero: p0 is left for the user', async ({ page }) => {
  await rcode(page, 'SGLT2_ACM');
  const sec = await page.evaluate(() => {
    const e = AppState.results;
    const studies = e.studies.map((s, i) => i === 0 ? { ...s, events_c: null } : s);
    return generateRCode({ ...e, studies }, {});
  }).then(nntSection);
  expect(sec).toContain('p0 <- NA');
  expect(sec).not.toMatch(/p0 <- \d+ \/ \d+/);
});

test('BINARY_RD: the NNT is 1 / |RD| with no baseline risk', async ({ page }) => {
  const g = await rcode(page, 'BINARY_RD');
  const sec = nntSection(g.code);
  expect(sec).toContain('arr <- -est');
  expect(sec).not.toContain('p0 <-');
});

test('SGLT2_HR: the NNT needs a control-group risk at a time point, which the user enters', async ({ page }) => {
  const g = await rcode(page, 'SGLT2_HR');
  const sec = nntSection(g.code);
  expect(sec).toContain('p0 <- NA');
  expect(sec).toContain('1 - (1 - p0)^ratio');
  expect(sec).toMatch(/time point/);
});

test('Peters\' test is given sample sizes when the data have them, and skipped otherwise', async ({ page }) => {
  let g = await rcode(page, 'SGLT2_ACM');
  expect(g.code).toMatch(/ni = ni/);
  g = await rcode(page, 'GENERIC_EFFECTS');
  expect(g.code).not.toMatch(/predictor = "ni"\)/);
  // lane pwrest4: Peters' test needs the binary counts (Peters' weights), not only sample sizes; the skip says so
  expect(g.code).toMatch(/Peters' test needs every study's binary counts/);
  expect(g.code).toContain('peters <- NULL');
});

// BCG trials as they are (fewer events with treatment) and with the two arms exchanged (more events), with "higher is better": the treated
// risk is the baseline risk plus the RD, whatever the direction, and the direction decides only between NNT and NNH.
// The summary card's absolute change is treated minus baseline risk, so it has the sign of the relative change beside it.
for (const [measure, dir, more] of [['RD', 'lower', false], ['RD', 'higher', false], ['RD', 'higher', true], ['OR', 'higher', false], ['RR', 'lower', true]]) test(`Clinical tab, ${measure}, "${dir} is better", ${more ? 'more' : 'fewer'} events: treated risk, ARR, NNT or NNH, absolute change`, async ({ page }) => {
  await page.goto(PATH);
  await page.waitForFunction(() => typeof loadDemoDataset === 'function' && typeof runAnalysis === 'function');
  await page.evaluate(swap => {
    if (swap) DEMO_DATASETS.BCG.studies = DEMO_DATASETS.BCG.studies.map(t => ({ ...t, events_t: t.events_c, n_t: t.n_c, events_c: t.events_t, n_c: t.n_t }));
    loadDemoDataset('BCG');
  }, more);
  await page.waitForTimeout(400);
  await page.evaluate(([m, d]) => {
    const s = document.getElementById('effectMeasureSelect'); s.value = m; s.dispatchEvent(new Event('change', { bubbles: true }));
    const r = document.querySelector(`input[name="direction"][value="${d}"]`); r.checked = true; r.dispatchEvent(new Event('change', { bubbles: true }));
    window.__prev = AppState.results; runAnalysis();
  }, [measure, dir]);
  await page.waitForFunction(() => AppState.results && AppState.results.pooled && AppState.results !== window.__prev, null, { timeout: 30000 });
  await page.locator('[data-tab="clinical"]').first().click();
  await page.waitForFunction(() => document.querySelector('#panel-clinical tbody tr') && document.getElementById('pairwisePoolingSummaryCard'), null, { timeout: 30000 });
  const r = await page.evaluate(() => ({ m: AppState.results.measure, d: AppState.results.direction, theta: AppState.results.nnt_range.length && AppState.results.pooled.theta, text: document.getElementById('panel-clinical').textContent.replace(/\s+/g, ' '),
    card: (document.getElementById('pairwisePoolingSummaryCard') || {}).textContent, rows: [...document.querySelector('#panel-clinical tbody').rows].map(x => [...x.cells].map(c => c.textContent.trim())) }));
  expect(r.m).toBe(measure); expect(r.d).toBe(dir); expect(r.theta > 0).toBe(more);
  const p0 = 0.2, risk = p => { const o = p / (1 - p) * Math.exp(r.theta); return measure === 'RD' ? p + r.theta : measure === 'RR' ? p * Math.exp(r.theta) : o / (1 + o); };
  const risk20 = risk(p0), change = 100 * (risk(0.1) - 0.1), type = more === (dir === 'higher') ? 'NNT' : 'NNH';
  expect(r.rows.find(x => x[0] === '20%')).toEqual(['20%', (100 * risk20).toFixed(2) + '%', (100 * (p0 - risk20)).toFixed(2) + '%', String(Math.ceil(1 / Math.abs(p0 - risk20))), type]);
  expect(r.card.replace(/\s+/g, ' ')).toContain(`${change > 0 ? '+' : ''}${change.toFixed(2)}% Absolute change @10% risk`);
  expect(r.card).toContain(`${type} ${r.rows.find(x => x[0] === '10%')[3]}`);
  expect(r.text.includes('ARR is the baseline risk minus the treatment risk')).toBe(dir === 'higher');
});
