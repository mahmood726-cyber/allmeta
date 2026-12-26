// Fault classes found in metamisc 0.4.0 metapred() and its helpers (register rows MM14, MM19, MM25) that
// prediction-model-ma and personalised-te do not show on these inputs.
// References: metafor 4.8-0 in webR (R 4.5.1): rma(qlogis(c), (se / (c (1 - c)))^2, test = "knha").
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const PM = require('../../../../shared/prediction-model.js');
const TE = require('../../../../shared/personalised-te.js');
const near = (a, b, tol, m) => assert.ok(Math.abs(a - b) <= tol, `${m}: ${a} against ${b}`);

test('MM14: a c-statistic below 0.5 is pooled as entered, not turned into 1 - c', () => {
  const rows = [[.2247, .027], [.7375, .0286], [.7236, .0292], [.7206, .0297]].map(([cstat, se]) => ({ cstat, se }));
  const r = PM.valmeta('cstat', rows, { scale: 'logit', method: 'REML', test: 'knha', level: .95 });
  near(r.study[0].theta, Math.log(.2247 / .7753), 1e-12, 'logit c of the first study');
  near(r.fit.b, 0.4268942575, 1e-6, 'pooled logit c');
  near(r.fit.tau2, 1.2082401844, 1e-6, 'tau2');
  // MM25: estimate and SE of the fit are on one scale (metapred's ma() prints c beside the SE of logit c)
  near(r.fit.se, 0.5549020700, 1e-6, 'SE of logit c');
  near(r.est, 1 / (1 + Math.exp(-0.4268942575)), 1e-6, 'pooled c');
  near(r.fit.ciLb, -1.3390517849, 1e-5, 'lower limit, logit');
});

test('MM19: a prediction goes by the subgroup label, not by the order the labels appear in', () => {
  const rows = [['A', 'yes', .8, .02], ['A', 'no', .1, .03], ['B', 'yes', .9, .04], ['B', 'no', -.1, .02], ['C', 'yes', .6, .03], ['C', 'no', .2, .05]]
    .map(([study, subgroup, yi, vi]) => ({ study, subgroup, yi, vi }));
  const a = TE.fit(rows), b = TE.fit(rows.slice().reverse());
  for (const s of ['yes', 'no']) near(TE.predict(a, s).estimate, TE.predict(b, s).estimate, 1e-9, s);
  assert.ok(TE.predict(a, 'yes').estimate > .5 && TE.predict(a, 'no').estimate < .3);
  assert.equal(TE.predict(a, 'Yes').basis, 'overall-fallback', 'a label that was not in the data is said to be unobserved');
});
