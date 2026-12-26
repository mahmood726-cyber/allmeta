// forest-plot, pooling options: the z|t statistic and p-value of the pooled rows test against the page's
// "Null value" field. Before the fix they always tested against 0, whatever that field said, and the exported R call
// carried no null.effect (the class of rows 14, 15 and 20 of the register of faults reported for R package meta:
// a null value that is accepted and then not used by the test).
// Reference: meta 8.3-0 in webR, metagen(y, se, method.tau = "REML", method.random.ci = <ci>, null.effect = 0.3,
// control = list(threshold = 1e-12, tol = 1e-12, maxiter = 10000)) on the register's nine studies:
//   statistic.common, pval.common, statistic.random, pval.random.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
globalThis.AlmMaCore = require('../../../../shared/ma-core.js');
globalThis.AlmHetCI = require('../../../../shared/heterogeneity-ci.js');
const P = require('../../../../forest-plot/pooling-options.js');
const html = readFileSync(new URL('../../../../forest-plot/index.html', import.meta.url), 'utf8');

const y = [.3, -.2, .5, .1, .45, -.4, .8, .22, .05], se = [.2, .3, .15, .25, .1, .35, .28, .2, .18];
const studies = y.map((e, i) => ({ label: 'S' + (i + 1), est: e, se: se[i], v: se[i] * se[i] }));
const R = {
  0.3: { classic: [0.36778389600174755, 0.7130343778341832, -0.38393942933526315, 0.7010233414452418],
    HK: [0.36778389600174755, 0.7130343778341832, -0.349100990782651, 0.7360240828911788] },
  0: { classic: [5.327666035629892, 9.948282524320269e-08, 2.8004575544871386, 0.005103021798363237],
    HK: [5.327666035629892, 9.948282524320269e-08, 2.546345679079822, 0.03436959541414162] },
};
const near = (a, b, what) => assert.ok(Math.abs(a - b) <= 1e-7 * Math.max(1, Math.abs(b)), `${what}: page ${a} vs R ${b}`);

test('the pooled rows test against the null value given (0.3), as meta null.effect', () => {
  for (const ci of ['classic', 'HK']) {
    const r = P.analyze(studies, { method: 'REML', ci, pi: 'V', nullEffect: 0.3 }), ref = R[0.3][ci];
    near(r.common.stat, ref[0], ci + ' common z'); near(r.common.p, ref[1], ci + ' common p');
    near(r.random.stat, ref[2], ci + ' random statistic'); near(r.random.p, ref[3], ci + ' random p');
    assert.equal(r.nullEffect, 0.3);
    // the estimate and its interval do not depend on the null value
    const r0 = P.analyze(studies, { method: 'REML', ci, pi: 'V' });
    for (const m of ['common', 'random']) for (const f of ['est', 'se', 'lo', 'hi']) assert.equal(r[m][f], r0[m][f]);
  }
});

test('with no null value, or 0, nothing changes', () => {
  for (const ci of ['classic', 'HK']) for (const opt of [{}, { nullEffect: 0 }, { nullEffect: null }, { nullEffect: NaN }]) {
    const r = P.analyze(studies, { method: 'REML', ci, pi: 'V', ...opt }), ref = R[0][ci];
    near(r.common.stat, ref[0], 'common z'); near(r.common.p, ref[1], 'common p');
    near(r.random.stat, ref[2], 'random statistic'); near(r.random.p, ref[3], 'random p');
    assert.equal(r.nullEffect, 0);
  }
  assert.doesNotMatch(P.rCode(studies, { method: 'REML', ci: 'HK', pi: 'V' }), /null\.effect/);
  assert.doesNotMatch(P.csv(P.analyze(studies, { method: 'REML' })), /null\.effect/);
});

test('the exported R call and the CSV carry the null value; the panel passes the field and names it', () => {
  assert.match(P.rCode(studies, { method: 'REML', ci: 'HK', pi: 'V', nullEffect: 0.3 }), /null\.effect = 0\.3,/);
  assert.match(P.csv(P.analyze(studies, { method: 'REML', nullEffect: 0.3 })), /"settings","null\.effect","0\.3"/);
  assert.match(html, /nullEffect:\s*nullOf\(\)/, 'the panel reads the Null value field');
  assert.match(html, /id="fpo-null-note"/, 'the panel says which null value the test uses');
});
