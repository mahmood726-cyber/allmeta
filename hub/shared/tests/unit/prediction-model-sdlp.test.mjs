// H010: independent adaptive R integral + Newcombe method 4 (see stored script).
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
const require = createRequire(import.meta.url);
const PM = require('../../../../shared/prediction-model.js');
const ref = JSON.parse(readFileSync(new URL('../../../../prediction-model-ma/validate/sdlp-reference.json', import.meta.url), 'utf8'));
function close(got, want, label) {
  assert.ok(Number.isFinite(got) && Math.abs(got - want) <= 1e-6,
    `${label}: got ${got}, R ${want}`);
}
for (const r of ref.cases) test(`H010 sdLP=${r.sd}: c, logit, SE and single-study summary match R`, () => {
  const rows = [{ sdLP: r.sd, N: ref.N, O: ref.O }];
  const study = PM.cstat(rows, {})[0];
  close(study.c, r.c, 'c');
  close(study.theta, r.theta, 'logit(c)');
  close(study.se, r.se, 'logit SE');
  assert.equal(study.source, 'std.dev(LP)');
  const result = PM.valmeta('cstat', rows, { scale: 'logit', method: 'REML', test: 'z', level: .95, approx: 4 });
  assert.deepEqual(result.used, [0]);
  close(result.fit.b, r.theta, 'pooled logit');
  close(result.fit.se, r.se, 'pooled SE');
  close(result.est, r.c, 'back-transformed c');
  close(result.ciLb, r.ciLb, '95% lower');
  close(result.ciUb, r.ciUb, '95% upper');
});
