'use strict';
// A reference with one arm in the data (typically Placebo in a single study, dose 0) used to get no curve because it had fewer
// than two rows, so that arm took no part in the fit and the Placebo-controlled study added nothing. On gout/Allo (MBNMAdose
// data) the page slope was the one of the single study without Placebo (45.9); with the arm kept it is -0.059.
// Reference values: R 4.5, metafor 4.8-0, rma(effect, se^2, mods = ~ 0 + study + z, method = "FE" / "REML") with
// z = log(dose + shift) for the drug (shift = half its smallest dose) and 0 for Placebo; dosresmeta 2.2.0 gives the same
// fixed-effect slopes (pc2 run 24 Dec 2026, audit/rref-pc2/nma-dose-response-app).
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { loadPage } = require('./p61_page.cjs');
const PAGE = path.resolve(__dirname, '..');
const LINES = fs.readFileSync(path.join(__dirname, 'fixtures', 'gout-mbnmadose.csv'), 'utf8').trim().split(/\r?\n/);
const HEAD = LINES[0], ROWS = LINES.slice(1).map(l => l.split(','));

// the studies of one drug, its own and Placebo arms only, studies with at least two of them
function subset(drug) {
  const studies = new Set(ROWS.filter(r => r[1] === drug).map(r => r[0]));
  const sub = ROWS.filter(r => studies.has(r[0]) && (r[1] === drug || r[1] === 'Placebo'));
  return sub.filter(r => sub.filter(x => x[0] === r[0]).length >= 2);
}
async function run(rows, model, randomEffects) {
  const p = await loadPage(PAGE), d = p.document;
  d.getElementById('csvInput').value = [HEAD, ...rows.map(r => r.join(','))].join('\n');
  d.getElementById('modelSelect').value = model;
  d.getElementById('baselineToggle').checked = false;
  d.getElementById('randomEffectsToggle').checked = !!randomEffects;
  d.getElementById('multiArmToggle').checked = false;
  d.getElementById('referenceSelect').value = 'Placebo';
  d.getElementById('parseCsv').click();
  return p.ctx.__p61.state;
}
const close = (a, b, tol, what) => assert.ok(Math.abs(a / b - 1) < tol, `${what}: page ${a}, R ${b}`);

const R = { Allo: [-0.0592736646133148, -0.0653184161205], Febu: [-1.29393494321756, -1.27305907696], Arha: [-0.298536185280112, null] };
for (const [drug, [fixed, reml]] of Object.entries(R)) {
  test(`${drug}: the only Placebo arm takes part in the log-linear fit (metafor, dosresmeta)`, async () => {
    const rows = subset(drug);
    assert.equal(rows.filter(r => r[1] === 'Placebo').length, 1, 'one Placebo arm in this subset');
    const s = await run(rows, 'log_linear', false);
    close(s.fits[drug].slope, fixed, 1e-9, 'fixed-effect slope');
    assert.equal(s.fits.Placebo.slope, 0);
    assert.ok(!s.validation.warnings.some(w => /No curve for/.test(w)), s.validation.warnings.join('\n'));
    if (reml !== null) close((await run(rows, 'log_linear', true)).fits[drug].slope, reml, 1e-8, 'random-effects (REML) slope');
  });
}

test('the same holds for an Emax curve, with ED50 at the search limit the page reports', async () => {
  const s = await run(subset('Allo'), 'emax', false);
  close(s.fits.Allo.ed50, 1, 1e-9, 'ED50');
  close(s.fits.Allo.emax, -0.3423567225, 1e-6, 'Emax at ED50 = 1');
});

test('no model stops on a reference with one arm', async () => {
  for (const model of ['hill', 'rcs', 'fp', 'auto']) {
    const s = await run(subset('Allo'), model, false);
    assert.ok(s.fits.Placebo, `${model}: Placebo is kept as the zero reference`);
  }
});

test('a drug with too few different doses still has no curve, and the warning names its unused arms and studies', async () => {
  const s = await run([['A', 'Placebo', 0, 0.1, 0.1], ['A', 'Drug', 10, 0.5, 0.1], ['A', 'Other', 5, 0.3, 0.1], ['A', 'Other', 10, 0.6, 0.1]], 'log_linear', false);
  const w = s.validation.warnings.find(x => /No curve for Drug/.test(x));
  assert.ok(w, 'warning present');
  assert.ok(/Its 1 arm in 1 study take/.test(w) && /no part in the fit/.test(w), w);
  assert.ok(s.fits.Other && !s.fits.Drug);
});
