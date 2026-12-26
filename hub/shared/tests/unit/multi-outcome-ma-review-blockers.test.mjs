import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { loadPage, text } from './helpers/page-vm.mjs';

const M = createRequire(import.meta.url)('../../../../shared/multi-outcome-ma.js');
// Synthetic adversarial-review counterexample, not clinical study results.
const csv = `S1,0.0037647286479936238,0.2545674495981075,-0.16968525297170567,0.35480454888893287,-0.010101378480640244,0.11250161008210853
S2,-0.06661283130927166,0.33085251249140124,0.5065944531234685,0.14911700874799863,0.7924812786051099,0.35974852143554015
S3,0.30768848710021857,0.38331493056612087,0.6079222299821114,0.25556283140322195,1.0377684605299162,0.2927037070156075
S4,-0.2567143603135998,0.20421695959521458,-0.5732755358149837,0.20543248356552796,-0.09774265952869798,0.2754691694281064`;
// metafor 5.2.1: rma.mv(y, V, mods=~0+out, random=~out|st, struct="UN",
// method="REML", control=list(rel.tol=1e-12, iter.max=5000)), rho_within=0.6.
const G = [[0.028490056841167125,0.097615526858518695,0.09592788148299923],
  [0.097615526858518695,0.33446023421397836,0.3286778521920643],
  [0.09592788148299923,0.3286778521920643,0.32299544002733199]];
const rMu = [-0.044568731887717074,0.03607747737888059,0.39639000599333418];
const rSE = [0.1505740134836919,0.30615401222700644,0.30646378641344013];
function page() {
  const p = loadPage('multi-outcome-ma/index.html', {
    shared: ['shared/ma-core.js', 'shared/multi-outcome-ma.js'],
  });
  // Use the same shipped solver outside the VM to avoid slow cross-context math.
  p.ctx.AlmMultiOutcome = M;
  return p;
}

test('K=3 page escapes the zero-tau corner and reaches the R reference', () => {
  const p = page();
  p.el('src').value = csv;
  p.el('f-rho-within').value = '0.6';
  p.fire('btn-run');
  const { studies, multivariate: fit } = p.ctx.__almLastMultiOutcome();
  const ref = M._replLogLik(studies, G, M._muGivenSigma(studies, G, 3).mu);
  assert.ok(fit.neg2LogLikR <= ref + 1e-6, `objective gap: ${fit.neg2LogLikR - ref}`);
  rMu.forEach((mu, k) => {
    assert.ok(Math.abs(fit.mu[k] - mu) < 1e-6, `mu${k + 1}`);
  });
  // Guard the reviewed outcome 1 SE; the objective above covers the full covariance.
  assert.ok(Math.abs(fit.se[0] - rSE[0]) < 1e-6, "outcome 1 SE");
  // The escape must work after outcome reordering and a change of units too.
  const order = [2, 1, 0], scales = [1e-3, 2, 1e3];
  const rows = studies.map(s => ({
    y: order.map((k, i) => s.y[k] * scales[i]),
    V: order.map((a, i) => order.map((b, j) => s.V[a][b] * scales[i] * scales[j])),
  }));
  const permuted = M.fitKvariate(rows, 3);
  order.forEach((k, i) => assert.ok(Math.abs(permuted.mu[i] / scales[i] - rMu[k]) < 1e-6));
});

const valid = 'A,0.1,0.1,0.2,0.1,-0.9,0.1\nB,0.2,0.1,0.3,0.1,-0.8,0.1\nC,0.3,0.1,0.4,0.1,-0.7,0.1';
test('Unicode minus preserves the third effect and its pooled estimate', () => {
  const p = page();
  p.el('src').value = valid.replace('-0.7', '\u22120.7');
  p.el('f-rho-within').value = '0.3';
  p.fire('btn-run');
  const result = p.ctx.__almLastMultiOutcome();
  assert.equal(result.studies[2].y[2], -0.7);
  assert.ok(Math.abs(result.multivariate.mu[2] + 0.8) < 1e-6);
});

for (const token of ['garbage', '-0.7oops', '', 'NaN', 'Infinity', '1e999', '0x10']) {
  test(`malformed effect ${JSON.stringify(token)} rejects and clears an existing fit`, () => {
    const p = page();
    p.el('src').value = valid;
    p.el('f-rho-within').value = '0.3';
    p.fire('btn-run');
    assert.ok(p.ctx.__almLastMultiOutcome());
    p.el('src').value = valid.replace('-0.7', token);
    p.fire('btn-run');
    assert.equal(p.ctx.__almLastMultiOutcome, null);
    assert.match(text(p.el('bivariate-summary').innerHTML), /line 3.*outcome 3.*effect/i);
    assert.equal(p.el('qs:#compare-table tbody').innerHTML, '');
    assert.equal(p.el('qs:#sigma-table tbody').innerHTML, '');
  });
}

test('malformed SE is rejected even for an explicitly missing effect', () => {
  const p = page();
  p.el('src').value = valid.replace('-0.7,0.1', 'NA,0.1oops');
  p.el('f-rho-within').value = '0.3';
  p.fire('btn-run');
  assert.equal(p.ctx.__almLastMultiOutcome, null);
  assert.match(text(p.el('bivariate-summary').innerHTML), /line 3.*outcome 3.*SE/i);
});

test('explicit NA remains missing and decimal scientific notation remains numeric', () => {
  const p = page();
  p.el('src').value = valid.replace('-0.7,0.1', 'NA,NA').replace('-0.8', '-8e-1');
  p.el('f-rho-within').value = '0.3';
  p.fire('btn-run');
  const result = p.ctx.__almLastMultiOutcome();
  assert.ok(Number.isNaN(result.studies[2].y[2]));
  assert.equal(result.studies[1].y[2], -0.8);
});
