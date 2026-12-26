// nma-dose-response-app, Emax model: an ED50 held at its search limit must be recognised in every row order and unit.
// Fault class: a result that depends on the order of the rows or on the dose unit while the fit is reported as normal
// (dosresmeta 2.2.0 register rows I007 row order, I015 dose unit "and still report convergence").
//
// On this 14-row network the weighted residual sum of squares is still falling when the ED50 of treatment A reaches the
// search limit, 5 x the highest dose of A = 200 (shown by hand below), so the search ends at that limit. The optimiser stops about 1e-12
// short of the limit, where the sum of squares differs from the one at the limit only by floating-point rounding.
// The page took the limit "only if it fits as well" with an exact <=, so rounding decided: the same rows gave
//   as typed:  ED50 199.99999999985, residual df 5, tau2 0.02307, I2 62.2%, no warning
//   shuffled:  ED50 199.99999999999523 (counted as the limit), df 6, tau2 0.01682, I2 54.6%, warning shown
// and the same happened with doses in other units. Now the limit is taken when its sum of squares is within 1e-12
// (relative) of the optimiser's, so every order and unit gives df 6 and the warning.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const PAGE = fileURLToPath(new URL('../../../../nma-dose-response-app/', import.meta.url));
const { loadPage } = require(PAGE + 'tests/p61_page.cjs');

const ROWS = [['S1', 'Placebo', 0, 0, 0.10], ['S1', 'A', 5, 0.28, 0.12], ['S1', 'D', 5, 0.15, 0.12], ['S2', 'Placebo', 0, 0.02, 0.11], ['S2', 'A', 10, 0.49, 0.13],
  ['S3', 'Placebo', 0, -0.03, 0.10], ['S3', 'D', 10, 0.30, 0.14], ['S3', 'A', 40, 1.30, 0.15], ['S4', 'Placebo', 0, 0.01, 0.09], ['S4', 'A', 20, 0.66, 0.12], ['S4', 'D', 20, 0.41, 0.13],
  ['S5', 'Placebo', 0, 0.04, 0.10], ['S5', 'A', 30, 0.35, 0.14], ['S5', 'D', 40, 0.52, 0.12]];
function shuffle(rows, seed) { let s = seed; const a = rows.slice(); for (let i = a.length - 1; i > 0; i--) { s = (s * 1103515245 + 12345) % 2147483648; const j = s % (i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; }

async function run(rows, k = 1) {
  const p = await loadPage(PAGE);
  const d = p.document;
  d.getElementById('csvInput').value = 'study,treatment,dose,effect,se\n' + rows.map(r => [r[0], r[1], r[2] * k, r[3], r[4]].join(',')).join('\n');
  d.getElementById('modelSelect').value = 'emax';
  for (const id of ['baselineToggle', 'randomEffectsToggle', 'multiArmToggle']) d.getElementById(id).checked = false;
  d.getElementById('referenceSelect').value = 'Placebo';
  d.getElementById('targetDose').value = String(20 * k);
  d.getElementById('parseCsv').click();
  const s = p.ctx.__p61.state;
  return { q: s.globalQ, df: s.residualDf, tau2: s.globalTau2, i2: s.globalI2, edA: s.fits.A.ed50 / k, edD: s.fits.D.ed50 / k,
    warned: s.validation.warnings.some(w => /A: the ED50 or Hill slope is at its search limit|for A[,:]/.test(w) && /search limit/.test(w)) };
}

// by hand: residual weighted sum of squares of effect = study offset + Emax_t * dose / (ED50_t + dose), ED50s given
function rssAt(edA, edD) {
  const studies = [...new Set(ROWS.map(r => r[0]))];
  const X = ROWS.map(r => [...studies.map(s => +(r[0] === s)), r[1] === 'A' ? r[2] / (edA + r[2]) : 0, r[1] === 'D' ? r[2] / (edD + r[2]) : 0]);
  const p = X[0].length, A = Array.from({ length: p }, () => new Array(p + 1).fill(0));
  ROWS.forEach((r, i) => { const w = 1 / (r[4] * r[4]); for (let a = 0; a < p; a++) { A[a][p] += w * X[i][a] * r[3]; for (let b = 0; b < p; b++) A[a][b] += w * X[i][a] * X[i][b]; } });
  for (let i = 0; i < p; i++) {
    let piv = i; for (let r = i + 1; r < p; r++) if (Math.abs(A[r][i]) > Math.abs(A[piv][i])) piv = r;
    [A[i], A[piv]] = [A[piv], A[i]];
    for (let r = 0; r < p; r++) if (r !== i) { const f = A[r][i] / A[i][i]; for (let c = i; c <= p; c++) A[r][c] -= f * A[i][c]; }
  }
  const beta = A.map((r, i) => r[p] / r[i]);
  return ROWS.reduce((s, r, i) => s + (r[3] - X[i].reduce((a, x, j) => a + x * beta[j], 0)) ** 2 / (r[4] * r[4]), 0);
}

test('by hand: the sum of squares is still falling at the search limit of 200 (its minimum lies beyond it), so the limit is where the search must end', () => {
  const edD = 88.72095;
  const at = [100, 150, 199, 200, 201].map(e => rssAt(e, edD));
  for (let i = 1; i < at.length; i++) assert.ok(at[i] < at[i - 1], `RSS falls up to and past the limit: ${at.join(', ')}`);
  assert.ok(Math.abs(at[3] - 13.2204082) < 1e-6, `RSS at the limit ${at[3]}`);
});

test('Emax with A at its ED50 limit: df, tau2, I2 and the warning are the same in every row order', async () => {
  const orders = { 'as typed': ROWS, reversed: ROWS.slice().reverse(), 'shuffle 99': shuffle(ROWS, 99), 'shuffle 5': shuffle(ROWS, 5), 'shuffle 123': shuffle(ROWS, 123) };
  for (const [name, rows] of Object.entries(orders)) {
    const r = await run(rows);
    assert.equal(r.edA, 200, `${name}: ED50 of A is the limit itself`);
    assert.equal(r.df, 6, `${name}: residual df = 14 rows - 5 offsets - 2 Emax - 1 ED50 (D); the held ED50 of A counts none`);
    assert.ok(Math.abs(r.q - 13.2204082) < 1e-6, `${name}: Q ${r.q}`);
    assert.ok(Math.abs(r.tau2 - 0.0168195) < 1e-6, `${name}: tau2 ${r.tau2}`);
    assert.ok(Math.abs(r.i2 - (13.2204082 - 6) / 13.2204082) < 1e-6, `${name}: I2 ${r.i2}`);
    assert.ok(r.warned, `${name}: the page says A is at its search limit`);
  }
});

test('Emax with A at its ED50 limit: the same in g, mg and micrograms', async () => {
  for (const k of [1000, 1e-3, 1e6, 1e-6]) {
    const r = await run(ROWS, k);
    assert.ok(Math.abs(r.edA / 200 - 1) < 1e-12, `dose x${k}: ED50 of A ${r.edA}`);
    assert.equal(r.df, 6, `dose x${k}: df`);
    assert.ok(Math.abs(r.tau2 - 0.0168195) < 1e-6, `dose x${k}: tau2 ${r.tau2}`);
    assert.ok(r.warned, `dose x${k}: warning`);
  }
});
