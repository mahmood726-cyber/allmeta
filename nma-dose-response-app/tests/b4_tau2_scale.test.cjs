'use strict';
// [B4] residual heterogeneity (REML / PM / EB) must not depend on the unit of the outcome.
// Multiplying every effect and SE by c multiplies tau2 by exactly c^2. The page's root searches
// stopped at an ABSOLUTE bracket width (hi - lo <= 1e-16 * max(1, hi)), so a tau2 below ~1e-14 was
// returned with few or no correct digits (x1e-8: about 50 times too large).
// Reference: tests/fixtures/b4-dose-response-tau2-scale-reference.{R,json} (metafor 5.2.1 at c = 1;
// base-R uniroot on log(tau2) at every c). Run: node --test nma-dose-response-app/tests/
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { loadPage } = require('./p61_page.cjs');
const PAGE = path.resolve(__dirname, '..');
const REF = JSON.parse(fs.readFileSync(path.resolve(__dirname, '..', '..', 'tests', 'fixtures', 'b4-dose-response-tau2-scale-reference.json'), 'utf8'));
const rel = (a, b) => Math.abs(a - b) / Math.abs(b);

let pagePromise = null;
const page = () => (pagePromise ||= loadPage(PAGE));

test('reference: base-R roots at c = 1 agree with metafor', () => {
  const c1 = REF.cases.find(c => c.c === 1);
  assert.ok(rel(c1.reml, REF.metafor_reml) < 1e-8, `REML uniroot ${c1.reml} vs metafor ${REF.metafor_reml}`);
  assert.ok(rel(c1.pm, REF.metafor_pm) < 1e-8, `PM uniroot ${c1.pm} vs metafor ${REF.metafor_pm}`);
});

for (const cs of REF.cases) {
  for (const [method, key] of [['reml', 'reml'], ['pm', 'pm'], ['eb', 'pm']]) {
    test(`residualTau2 ${method} at outcome scale x${cs.c} matches R within 1e-9 relative`, async () => {
      const api = (await page()).ctx.__p61;
      const y = REF.y.map(v => v * cs.c);
      const v = REF.v.map(x => x * cs.c * cs.c);
      const X = REF.dose.map(d => [1, d]);
      const t2 = api.residualTau2(y, v, X, method);
      assert.ok(rel(t2, cs[key]) <= 1e-9, `${method} x${cs.c}: page ${t2} vs R ${cs[key]} (relative error ${rel(t2, cs[key]).toExponential(3)})`);
    });
  }
}

const CSV = `study,treatment,dose,effect,se
S1,Placebo,0,0,0.10
S1,A,5,0.28,0.12
S1,D,5,0.15,0.12
S2,Placebo,0,0.02,0.11
S2,A,10,0.49,0.13
S3,Placebo,0,-0.03,0.10
S3,D,10,0.30,0.14
S3,A,40,1.30,0.15
S4,Placebo,0,0.01,0.09
S4,A,20,0.66,0.12
S4,D,20,0.41,0.13
S5,Placebo,0,0.04,0.10
S5,A,30,0.35,0.14
S5,D,40,0.52,0.12`;
const scaled = (c) => CSV.split('\n').map((l, i) => {
  if (!i) return l; const f = l.split(','); f[3] = String(Number(f[3]) * c); f[4] = String(Number(f[4]) * c); return f.join(',');
}).join('\n');
async function network(csv) {
  const p = await loadPage(PAGE);
  const d = p.document;
  d.getElementById('csvInput').value = csv;
  d.getElementById('modelSelect').value = 'log_linear';
  d.getElementById('baselineToggle').checked = true;
  d.getElementById('randomEffectsToggle').checked = true;
  d.getElementById('tau2Method').value = 'reml';
  d.getElementById('multiArmToggle').checked = false;
  d.getElementById('referenceSelect').value = 'Placebo';
  d.getElementById('targetDose').value = '20';
  d.getElementById('parseCsv').click();
  return p.ctx.__p61;
}

test('whole page (log-linear, free baseline, REML): effects in units x1e-6 give tau2 x1e-12 and curves x1e-6', async () => {
  const a = await network(CSV);
  const b = await network(scaled(1e-6));
  for (const t of ['A', 'D']) {
    const t1 = a.state.tau2ByTreatment[t], t2 = b.state.tau2ByTreatment[t];
    if (t === 'A') assert.ok(t1 > 0, `A: unscaled tau2 must be positive (${t1})`);
    if (t1 === 0) assert.strictEqual(t2, 0, `${t}: tau2 0 at x1 must stay 0 at x1e-6 (${t2})`);
    else assert.ok(rel(t2 / 1e-12, t1) <= 1e-9, `${t}: tau2 x1e-6 / 1e-12 = ${t2 / 1e-12} vs ${t1} (relative error ${rel(t2 / 1e-12, t1).toExponential(3)})`);
    for (const dose of [5, 20, 40]) {
      const p1 = a.predictModel(a.state.fits[t], dose), p2 = b.predictModel(b.state.fits[t], dose);
      assert.ok(Math.abs(p2 / 1e-6 - p1) <= 1e-9 * Math.max(Math.abs(p1), 1e-300), `${t} at dose ${dose}: ${p2 / 1e-6} vs ${p1}`);
    }
  }
});
