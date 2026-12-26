// shared/multilevel-reml.js against the exact REML optimum of the three-level model.
// Reference: multilevel-ma/validate/reml-exact.R -> reml-exact.json. `exact` is the maximum
// of an independently written restricted log-likelihood (dense blocks, exact matrix-form
// gradient, bounds sigma2 >= 0, Newton-refined; gradient reported). `metafor_*` is what
// rma.mv(random = ~ 1 | cluster/id, method = "REML") returns.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const root = new URL('../../../../', import.meta.url);
const read = path => readFileSync(new URL(path, root), 'utf8');
const ctx = vm.createContext({}); ctx.window = ctx;
vm.runInContext(read('shared/multilevel-reml.js'), ctx, { filename: 'shared/multilevel-reml.js' });
const ref = JSON.parse(read('multilevel-ma/validate/reml-exact.json'));
const fit = c => JSON.parse(JSON.stringify(ctx.AlmMultilevelREML.fit(c.y.map((y, i) => ({ cluster: c.cluster[i], y, v: c.v[i] })))));
const KEYS = ['mu', 'se', 'sigma2Between', 'sigma2Within', 'logLik'];
const dist = (a, r) => Math.max(...KEYS.map(k => Math.abs(a[k] - r[k]) / Math.max(1, Math.abs(r[k]))));

test('reference: 14 datasets; every exact solution satisfies the Karush-Kuhn-Tucker conditions', () => {
  assert.equal(ref.cases.length, 14);
  const input = JSON.parse(read('hub/shared/tests/fixtures/multilevel-ma-rpar/input.json'));
  for (const c of input.cases.filter(c => c.reml)) {
    const r = ref.cases.find(x => x.id === c.id);
    assert.deepEqual(r.y, c.rows.map(x => x.y)); assert.deepEqual(r.v, c.rows.map(x => x.v));
    assert.deepEqual(r.cluster, c.rows.map(x => x.cluster));
  }
  for (const c of ref.cases) {
    const [gw, gb] = c.exact.gradientNegLogLik_within_between, e = c.exact;
    if (e.sigma2Within > 0) assert.ok(Math.abs(gw) < 1e-10, `${c.id} within gradient ${gw}`); else assert.ok(gw >= 0, c.id);
    if (c.J === 1) assert.equal(e.sigma2Between, 0);
    else if (e.sigma2Between > 0) assert.ok(Math.abs(gb) < 1e-10, `${c.id} between gradient ${gb}`); else assert.ok(gb >= 0, c.id);
  }
});

for (const c of ref.cases) test(`${c.id}: page equals the exact REML solution to 1e-10`, () => {
  const a = fit(c);
  for (const k of KEYS) assert.ok(Math.abs(a[k] - c.exact[k]) <= 1e-10 * Math.max(1, Math.abs(c.exact[k])), `${k}: page ${a[k]} vs exact ${c.exact[k]}`);
  // a component on the boundary is exactly 0, not a small positive number
  for (const k of ['sigma2Between', 'sigma2Within']) if (c.exact[k] === 0) assert.equal(a[k], 0, k);
});

test('single cluster: between-cluster variance fixed at 0, SE as metafor', () => {
  const c = ref.cases.find(x => x.id === 'single_cluster'), a = fit(c);
  assert.equal(c['metafor_reltol1e-10'].sigma2Between, 0);
  assert.equal(a.sigma2Between, 0);
  assert.ok(Math.abs(a.se - c['metafor_reltol1e-10'].se) < 1e-6, `se ${a.se} vs metafor ${c['metafor_reltol1e-10'].se}`);
});

test('page is never further from the exact solution than metafor; metafor within 1e-5 of the page', () => {
  const rows = [];
  for (const c of ref.cases) {
    const a = fit(c), dPage = dist(a, c.exact), dR = Math.min(dist(c.metafor_default, c.exact), dist(c['metafor_reltol1e-10'], c.exact));
    rows.push(`${c.id}: page ${dPage.toExponential(1)}, metafor ${dR.toExponential(1)}`);
    assert.ok(dPage <= dR + 1e-13, `${c.id}: page ${dPage} vs metafor ${dR}`);
    assert.ok(a.logLik >= c['metafor_reltol1e-10'].logLik - 1e-11, c.id);
    assert.ok(dist(a, c['metafor_reltol1e-10']) <= 1e-5, c.id);
  }
  console.log('max relative distance from the exact solution -- ' + rows.join('; '));
});

test('the page says so when the between-study variance is fixed at 0', () => {
  const html = read('multilevel-ma/index.html');
  assert.match(html, /reml\.betweenFixed \? ' &mdash; fixed at 0: with one study it cannot be estimated \(as metafor\)' : ''/);
  assert.equal(fit(ref.cases.find(x => x.id === 'single_cluster')).betweenFixed, true);
  assert.equal(fit(ref.cases.find(x => x.id === 'boundary_between')).betweenFixed, false);
});
