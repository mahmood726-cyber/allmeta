const { test } = require('node:test'); const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path');
const S = require('../ste-cutoff.js'), P = require('../ste-panel.js'); const { read, example } = require('./helpers.cjs');
const V = path.resolve(__dirname, '../../validation/surrogate-ste-cutoff');
const data = JSON.parse(fs.readFileSync(path.join(V, 'datasets.json'))), ref = JSON.parse(fs.readFileSync(path.join(V, 'reference.json')));
const inf = x => x === 'Inf' ? Infinity : x === '-Inf' ? -Infinity : x;
const near = (a, b, tol, what) => { b = inf(b); if (b == null || a == null) return assert.equal(a == null, b == null, what); assert.ok(a === b || Math.abs(a - b) <= tol * Math.max(1, Math.abs(b)), `${what}: ${a} vs R ${b}`); };
const run = d => S.analyze({ pairs: d.s.map((s, i) => ({ s, f: d.f[i], seF: d.se[i] })), surrogateBenefit: d.sS < 0 ? 'lower' : 'higher', finalBenefit: d.sF < 0 ? 'lower' : 'higher' });
const LL = { surrogateBenefit: 'lower', finalBenefit: 'lower' };

test('AUC, DeLong interval and every tied Youden cut-off equal pROC on 200 datasets', () => {
  assert.equal(data.length, 200); assert.equal(ref.res.length, 200); let ties = 0; const missed = [];
  data.forEach((d, i) => {
    const r = run(d), q = ref.res[i]; assert.ok(r.ok);
    near(r.roc.auc, q.auc, 1e-12, `#${i} auc`); near(r.roc.ci[0], q.ci[0], 1e-10, `#${i} lo`); near(r.roc.ci[1], q.ci[1], 1e-10, `#${i} hi`);
    // pROC looks for ties with == on rounded sums, so it can drop an exactly tied cut-off; the engine compares integers.
    const cuts = r.roc.best.map(b => d.sS * b.cut), m = r.roc.best.map(b => Math.round((b.sens * r.nBenefit) * (r.k - r.nBenefit) + (b.spec * (r.k - r.nBenefit)) * r.nBenefit));
    assert.ok(m.every(x => x === m[0]), `#${i} exact ties`); if (cuts.length !== q.cuts.length) missed.push(i);
    q.cuts.forEach(c => assert.ok(cuts.some(x => Math.abs(x - inf(c)) < 1e-12 || x === inf(c)), `#${i} R cut-off ${c}`)); if (cuts.length > 1) ties++;
  });
  assert.ok(ties > 5, 'ties ' + ties); assert.deepEqual(missed, [108, 168]);   // pROC 1.19.1 returns one of two tied cut-offs here
});
test('model cut-off and prediction limit equal metafor plus uniroot', () => {
  let cuts = 0, lims = 0;
  data.forEach((d, i) => {
    const r = run(d), q = ref.res[i];
    near(r.model.tau2, q.tau2, 1e-7, `#${i} tau2`); near(r.model.slope, q.b, 1e-6, `#${i} slope`);
    near(r.model.cut == null ? null : d.sS * r.model.cut, q.cut, 1e-6, `#${i} cut`); near(r.limit.cut == null ? null : d.sS * r.limit.cut, q.lim, 1e-5, `#${i} limit`);
    if (r.model.cut != null) cuts++; if (r.limit.cut != null) lims++;
  });
  assert.ok(cuts > 150 && lims > 80, `${cuts} ${lims}`);
});
test('the model cut-off is the Youden optimum of the fitted probabilities', () => {
  for (const d of data.slice(0, 40)) {
    const y = d.s.map(x => d.sS * x), m = S._modelCut(y, d.f.map(x => d.sF * x), d.se); if (m.cut == null) continue;
    const P1 = m.p.reduce((a, b) => a + b, 0), yo = c => m.p.reduce((s, p, i) => s + (y[i] >= c ? p / P1 - (1 - p) / (y.length - P1) : 0), 0);
    const best = Math.max(...y.map(yo)); assert.ok(Math.abs(yo(m.cut) - best) < 1e-12 && Math.abs(m.youden - best) < 1e-12);
  }
});
test('flipping the coding of both outcomes flips the cut-offs and nothing else', () => {
  const p = example(), a = S.analyze({ pairs: p, ...LL }), b = S.analyze({ pairs: p.map(x => ({ ...x, s: -x.s, f: -x.f })), surrogateBenefit: 'higher', finalBenefit: 'higher' });
  assert.equal(a.model.cut, -b.model.cut); assert.equal(a.roc.auc, b.roc.auc); assert.deepEqual(a.roc.best.map(x => x.cut), b.roc.best.map(x => -x.cut));
});
test('fails closed', () => {
  const p = example(), bad = q => assert.equal(S.analyze(q).ok, false);
  bad({ pairs: p }); bad({ pairs: p.slice(0, 4), ...LL }); bad({ pairs: p.map(x => ({ ...x, s: 1 })), ...LL }); bad({ pairs: p.map((x, i) => i ? x : { ...x, seF: 0 }), ...LL });
  const wrong = S.analyze({ pairs: p, surrogateBenefit: 'higher', finalBenefit: 'lower' }); assert.equal(wrong.model.cut, null); assert.match(P.html(wrong), /refused/);
  const same = S.analyze({ pairs: p.map(x => ({ ...x, seF: 9 })), ...LL }); assert.equal(same.roc, null); assert.match(P.html(same), /no ROC curve/);
});
test('the page loads the panel after its own script, and the R script carries the trials', () => {
  const h = read('surrogate-validation/index.html'); assert.ok(h.indexOf('r-verify.js') > 0 && h.indexOf('ste-cutoff.js') > h.indexOf('r-verify.js') && h.indexOf('ste-panel.js') > h.indexOf('ste-cutoff.js'));
  const p = example(), s = P.rScript(p, S.analyze({ pairs: p, ...LL }));
  assert.ok(s.includes(p.map(x => x.s).join(', '))); assert.match(s, /pROC::coords/); assert.ok(!/undefined|NaN/.test(s));
});
