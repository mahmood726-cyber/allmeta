// nma-dose-response-app, "Load from bus": comparisons of one study that share its reference arm.
// Fault class: covariance of contrasts that share a reference arm (dosresmeta 2.2.0 register rows I001-I003; and
// "a missing SE turns a row into a reference", class i of the 24 Dec 2026 check).
//
// MaComparisons.toDoseResponse wrote the reference arm as effect 0 with an empty SE (the page gives such a row weight 1,
// that is variance 1) and every other arm as its log odds ratio with the SE of the whole comparison. The page fits
// effect = study offset + curve with independent rows, so a comparison then had variance (se_X² + se_R²) + 1 instead of
// se_X² + se_R², and two comparisons of one study had covariance 1 instead of se_R². With SEs near 0.3 the reference arm
// counted for almost nothing: each study's offset was fitted from its own treated arms.
//
// The exact answer is generalised least squares on the log odds ratios with, per study, variance 1/eX + 1/(nX-eX) +
// 1/eR + 1/(nR-eR) and covariance 1/eR + 1/(nR-eR) (crude counts, so no pseudo-count reconstruction is needed). It is
// computed below by hand and the page must reproduce it from the bus rows.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const ROOT = fileURLToPath(new URL('../../../../', import.meta.url));
const MC = require(ROOT + 'shared/ma-comparisons-v1.js');
const { loadPage } = require(ROOT + 'nma-dose-response-app/tests/p61_page.cjs');

const STUDIES = [
  { id: 'T1', arms: [{ treatment: 'Placebo', dose: 0, events: 20, n: 100 }, { treatment: 'Drug', dose: 10, events: 30, n: 100 }, { treatment: 'Drug', dose: 20, events: 41, n: 100 }, { treatment: 'Drug', dose: 40, events: 48, n: 100 }] },
  { id: 'T2', arms: [{ treatment: 'Placebo', dose: 0, events: 8, n: 40 }, { treatment: 'Drug', dose: 20, events: 60, n: 200 }, { treatment: 'Drug', dose: 80, events: 95, n: 200 }] },
  { id: 'T3', arms: [{ treatment: 'Placebo', dose: 0, events: 50, n: 300 }, { treatment: 'Drug', dose: 5, events: 12, n: 50 }, { treatment: 'Drug', dose: 40, events: 22, n: 50 }] }];
const env = measure => MC.buildEnvelope(STUDIES, measure);
const close = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol * Math.max(1, Math.abs(b)), `${msg}: ${a} vs ${b}`);

test('bus rows: variance of a comparison and covariance of two comparisons of one study equal the crude-count formulas (OR and RR)', () => {
  for (const measure of ['OR', 'RR']) {
    const rows = MC.toDoseResponse(env(measure));
    assert.equal(rows.length, 10);
    for (const s of STUDIES) {
      const mine = rows.filter(r => r.study === s.id), ref = s.arms[0];
      const anchor = mine.find(r => r.dose === 0);
      assert.equal(anchor.effect, 0);
      const vR = measure === 'OR' ? 1 / ref.events + 1 / (ref.n - ref.events) : 1 / ref.events - 1 / ref.n;
      close(anchor.se ** 2, vR, 1e-12, `${measure} ${s.id}: covariance of two comparisons = variance of the reference arm`);
      for (const a of s.arms.slice(1)) {
        const row = mine.find(r => r.dose === a.dose);
        const want = measure === 'OR' ? 1 / a.events + 1 / (a.n - a.events) + vR : 1 / a.events - 1 / a.n + vR;
        close(row.se ** 2 + anchor.se ** 2, want, 1e-12, `${measure} ${s.id} dose ${a.dose}: variance of the comparison`);
        const eff = measure === 'OR' ? Math.log(a.events * (ref.n - ref.events) / (ref.events * (a.n - a.events))) : Math.log((a.events / a.n) / (ref.events / ref.n));
        close(row.effect, eff, 1e-12, `${measure} ${s.id} dose ${a.dose}: effect`);
      }
    }
  }
});

// by hand: GLS of the log odds ratios on x = log(dose + shift) - log(shift) (since #2154), one slope, exact covariance (Gauss-Jordan inverse per study)
function inverse(M) {
  const n = M.length, A = M.map((r, i) => [...r, ...Array.from({ length: n }, (_, j) => +(i === j))]);
  for (let i = 0; i < n; i++) {
    let p = i; for (let r = i + 1; r < n; r++) if (Math.abs(A[r][i]) > Math.abs(A[p][i])) p = r;
    [A[i], A[p]] = [A[p], A[i]];
    const d = A[i][i]; for (let c = 0; c < 2 * n; c++) A[i][c] /= d;
    for (let r = 0; r < n; r++) if (r !== i) { const f = A[r][i]; for (let c = 0; c < 2 * n; c++) A[r][c] -= f * A[i][c]; }
  }
  return A.map(r => r.slice(n));
}
function byHand(shift) {
  let sxx = 0, sxy = 0; const parts = [];
  for (const s of STUDIES) {
    const ref = s.arms[0], vR = 1 / ref.events + 1 / (ref.n - ref.events), arms = s.arms.slice(1);
    const y = arms.map(a => Math.log(a.events * (ref.n - ref.events) / (ref.events * (a.n - a.events))));
    const x = arms.map(a => Math.log(a.dose + shift) - Math.log(shift)); // #2154: 0 at dose 0
    const S = arms.map((a, i) => arms.map((b, j) => vR + (i === j ? 1 / a.events + 1 / (a.n - a.events) : 0)));
    const W = inverse(S);
    for (let i = 0; i < arms.length; i++) for (let j = 0; j < arms.length; j++) { sxx += x[i] * W[i][j] * x[j]; sxy += x[i] * W[i][j] * y[j]; }
    parts.push({ x, y, W });
  }
  const slope = sxy / sxx;
  const q = parts.reduce((t, { x, y, W }) => t + x.reduce((a, _, i) => a + x.reduce((b, __, j) => b + (y[i] - slope * x[i]) * W[i][j] * (y[j] - slope * x[j]), 0), 0), 0);
  return { slope, q };
}

test('page fit of the bus rows (log-linear, fixed effect) equals generalised least squares with the exact shared-reference covariance', async () => {
  const rows = MC.toDoseResponse(env('OR'));
  const p = await loadPage(ROOT + 'nma-dose-response-app');
  const d = p.document;
  d.getElementById('csvInput').value = 'study,treatment,dose,effect,se\n' + rows.map(r => [r.study, r.treatment, r.dose, r.effect, r.se == null ? '' : r.se].join(',')).join('\n');
  d.getElementById('modelSelect').value = 'log_linear';
  for (const id of ['baselineToggle', 'randomEffectsToggle', 'multiArmToggle']) d.getElementById(id).checked = false;
  d.getElementById('referenceSelect').value = 'Placebo';
  d.getElementById('targetDose').value = '40';
  d.getElementById('parseCsv').click();
  const s = p.ctx.__p61.state, fit = s.fits.Drug;
  assert.equal(fit.shift, 2.5, 'the page shift: half the lowest positive dose');
  const want = byHand(2.5);
  close(want.slope, 0.4611431, 1e-6, 'by-hand slope (recorded)');
  close(want.q, 2.17439, 1e-4, 'by-hand Q (recorded)');
  close(fit.slope, want.slope, 1e-9, 'slope');
  close(s.globalQ, want.q, 1e-9, 'Q');
  assert.equal(s.residualDf, 6, 'df = 7 comparisons - 1 slope');
  close(s.lastStats.find(x => x.treatment === 'Drug').target, want.slope * (Math.log(42.5) - Math.log(2.5)), 1e-9, 'Drug at dose 40 against Placebo');
  assert.ok(!s.validation.warnings.some(w => /Missing SE/.test(w)), 'no "Missing SE ... weights default to 1" for a bus import');
});
