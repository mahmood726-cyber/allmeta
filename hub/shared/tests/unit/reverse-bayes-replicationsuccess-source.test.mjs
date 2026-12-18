// reverse-bayes: the engine against the ReplicationSuccess package (1.3.3) run from its CRAN source.
// Reference: reverse-bayes/validate/replicationsuccess-source-check.R (.json). Before this the package had
// never been run against the page (reverse-bayes/PARITY_BATCH.md: "ReplicationSuccess 1.3.3 was not run").
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..');
const ctx = { console }; ctx.globalThis = ctx; ctx.window = ctx; vm.createContext(ctx);
vm.runInContext(fs.readFileSync(path.join(ROOT, 'shared/reverse-bayes.js'), 'utf8'), ctx);
const RB = ctx.AlmReverseBayes;
const REF = JSON.parse(fs.readFileSync(path.join(ROOT, 'reverse-bayes/validate/replicationsuccess-source-check.json'), 'utf8'));
const rel = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol * Math.abs(b), `${msg}: page ${a}, R ${b}, rel ${Math.abs(a - b) / Math.abs(b)}`);
const Z95 = 1.959963984540054;

assert.equal(REF.cases.length, 14);
assert.match(REF.ReplicationSuccess, /^1\.3\.3/);

for (const c of REF.cases) {
  test(`reverse-bayes vs ReplicationSuccess: ${c.id}`, () => {
    // the page's own conversion (reverse-bayes/index.html): SE from the 95% interval on the analysis scale
    const theta = c.ratio ? Math.log(c.est) : c.est;
    const s = c.ratio ? (Math.log(c.hi) - Math.log(c.lo)) / (2 * Z95) : (c.hi - c.lo) / (2 * Z95);
    rel(s, c.se, 1e-13, 'SE from the interval vs ci2se()');
    const r = RB.analyze(theta, s, { alpha: c.alpha });
    assert.ok(!r.error, r.error);
    rel(r.z, c.z, 1e-12, 'z');
    rel(r.pObs, c.pObs, 1e-10, 'two-sided p vs z2p()');
    rel(r.intrinsic.scepticalP, c.pIntrinsicHeld, 1e-10, 'intrinsic p vs pIntrinsic(type = "Held")');
    rel(r.intrinsic.pLimit, c.thresholdIntrinsicHeld, 1e-10, 'threshold vs thresholdIntrinsic(type = "Held")');
    // the two package quantities imply the verdict
    assert.equal(r.intrinsic.credible, c.pIntrinsicHeld <= c.alpha, 'intrinsically credible exactly when pIntrinsic <= alpha');
    assert.equal(r.intrinsic.credible, c.pObs <= c.thresholdIntrinsicHeld, 'and exactly when p <= thresholdIntrinsic');
    if (c.criticalPriorVar == null) assert.equal(r.sceptical.exists, false);
    else { assert.equal(r.sceptical.exists, true); rel(r.sceptical.priorVar, c.criticalPriorVar, 1e-9, 'critical prior variance vs root of the posterior z equation'); }
  });
}
