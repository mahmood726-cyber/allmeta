// everything-model with outcome-specific between-study variances (fitOutcomeVar) against metafor 4.8-0:
//   rma.mv(yi, vi, mods = X, intercept = FALSE, random = ~ outcome | study, struct = "DIAG", method = "ML")
// 70 generated data sets (2-3 outcomes with different true tau, 1-3 periods, up to 60% of cells missing, scales 1e-3 to 1e3)
// and 6 real sets from metadat (berkey1998, kalaian1996, riley2003, cannon2006, dagostino1998, ishak2007).
// The reference is the best log-likelihood of rma.mv and of an independent optim() on the block likelihood.
// The page must reach that log-likelihood (or a higher one: rma.mv and optim stop short of the optimum), and, where it is the
// same optimum, the same estimates and standard errors.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const E = require('../../../../shared/everything-model.js');
const J = JSON.parse(readFileSync(new URL('./everything-model-outcomevar-r-validation.json', import.meta.url), 'utf8'));
const rowsOf = c => c.y.map((y, i) => ({ study: c.study[i], time: c.time[i], outcome: c.outcome[i], yi: y, vi: c.v[i] }));

test('fixture: generated and real cases, every one fitted by rma.mv', () => {
  assert.match(J.metafor, /^4\.8/);
  assert.ok(J.cases.length >= 70 && J.cases.every(c => c.rma), `${J.cases.length} cases`);
  assert.equal(J.cases.filter(c => c.name !== 'seeded').length, 6);
});

test('log-likelihood reaches the best of rma.mv and optim in every case; where it is the same optimum, estimates and SEs agree', () => {
  let same = 0, better = 0, maxB = 0, maxSE = 0, maxT = 0;
  for (const c of J.cases) {
    const f = E.fitOutcomeVar(rowsOf(c));
    assert.ok(f.ok, `${c.id} ${c.name}`);
    const scl = Math.sqrt(Math.max(...c.v)), ref = c.best.ll;
    assert.ok(f.log_likelihood >= ref - 1e-8 * (1 + Math.abs(ref)), `case ${c.id} ${c.name}: page logLik ${f.log_likelihood} below R ${ref}`);
    assert.ok(f.log_likelihood >= c.rma.ll - 1e-8 * (1 + Math.abs(ref)), `case ${c.id}: below rma.mv`);
    if (f.log_likelihood > ref + 1e-8 * (1 + Math.abs(ref))) { better++; continue; }
    same++;
    c.ol.forEach((o, i) => {
      const e = Math.abs(f.mu[o].estimate - c.best.beta[i]) / scl; maxB = Math.max(maxB, e);
      assert.ok(e <= 2e-4, `case ${c.id} mu ${o}: ${f.mu[o].estimate} vs ${c.best.beta[i]}`);
      const s = Math.abs(f.mu[o].se - c.best.se[i]) / scl; maxSE = Math.max(maxSE, s);
      assert.ok(s <= 2e-4, `case ${c.id} se ${o}`);
      const t = Math.abs(f.tau2_by_outcome[o].tau2 - c.best.tau2[i]) / (scl * scl); maxT = Math.max(maxT, t);
      assert.ok(t <= 1e-3, `case ${c.id} tau2 ${o}: ${f.tau2_by_outcome[o].tau2} vs ${c.best.tau2[i]}`);
    });
  }
  console.log(`# outcome-specific variances: ${J.cases.length} cases; same optimum as R in ${same} (max scaled difference mu ${maxB.toExponential(1)}, se ${maxSE.toExponential(1)}, tau2 ${maxT.toExponential(1)}), higher log-likelihood than R in ${better}`);
  assert.ok(same >= 40);
});

test('the optimum is a stationary point: the profile score of every positive tau2_o is ~0, and moving a tau2 does not raise the likelihood', () => {
  let n = 0;
  for (const c of J.cases.filter(c => c.name !== 'seeded' || c.id % 5 === 0)) {
    const f = E.fitOutcomeVar(rowsOf(c));
    for (const o of f.outcomes) {
      const t = f.tau2_by_outcome[o].tau2; if (!(t > 0)) continue;
      // re-fit with the other outcomes free but this one forced up and down is not offered by the API, so check the score from the data
      const rows = rowsOf(c).filter(r => r.outcome === o); const groups = {};
      rows.forEach(r => (groups[r.study] = groups[r.study] || []).push(r));
      let sc = 0;
      for (const g of Object.values(groups)) {
        let S = 0, r = 0;
        g.forEach(x => { const e = x.yi - f.mu[o].estimate - (f.gamma[x.time] ? f.gamma[x.time].estimate : 0); S += 1 / x.vi; r += e / x.vi; });
        const d = 1 + t * S; sc += S / d - (r / d) * (r / d);
      }
      assert.ok(Math.abs(sc * t) <= 1e-6 * (1 + rows.length), `case ${c.id} ${o}: score*tau2 = ${sc * t}`); n++;
    }
  }
  assert.ok(n >= 30, `${n} positive variances checked`);
});

test('one outcome: outcome-specific variances equal the shared fit; time effects and refusals as in fit()', () => {
  const c = J.cases.find(c => c.name === 'ishak2007');
  const a = E.fitOutcomeVar(rowsOf(c)), b = E.fit(rowsOf(c));
  assert.ok(Math.abs(a.log_likelihood - b.log_likelihood) <= 1e-8 * (1 + Math.abs(b.log_likelihood)));
  assert.ok(Math.abs(a.tau2_by_outcome.SBP.tau2 - b.tau2_delta) <= 1e-6 * (1 + b.tau2_delta));
  assert.equal(E.fitOutcomeVar([{ study: 'a', time: 't', outcome: 'o', yi: 1, vi: 1 }]).ok, false);
});

test('few studies per outcome are warned about', () => {
  const c = J.cases.find(c => c.name === 'cannon2006');
  const f = E.fitOutcomeVar(rowsOf(c));
  assert.match(f.warning, /fewer than 5 each/);
});

import { loadPage, text } from './helpers/page-vm.mjs';
test('page: the box gives one tau2 per outcome (equal to the engine), the default stays the shared tau2', () => {
  const p = loadPage('everything-model/index.html', { shared: ['shared/everything-model.js'] });
  p.el('src').value = readFileSync(new URL('../../../../everything-model/index.html', import.meta.url), 'utf8').match(/<textarea[^>]*id="src"[^>]*>([\s\S]*?)<\/textarea>/)[1];
  p.fire('btn-run');
  assert.match(text(p.el('meta').innerHTML), /τ²_δ/);
  p.el('f-outcome-var').checked = true; p.fire('btn-run');
  const html = text(p.el('meta').innerHTML);
  assert.match(html, /τ² \(primary\)/); assert.match(html, /τ² \(secondary\)/); assert.doesNotMatch(html, /τ²_δ/);
  assert.match(text(p.el('qs:#delta tbody').innerHTML), /not listed when each outcome has its own/);
});
