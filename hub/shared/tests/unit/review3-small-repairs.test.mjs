// Small repairs from the third review of the combined pull request (26 December 2026).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { loadPage } from './helpers/page-vm.mjs';
const require = createRequire(import.meta.url), root = new URL('../../../../', import.meta.url);
const read = (p) => readFileSync(new URL(p, root), 'utf8');

test('copas: the share link carries the extra start at tau = 0 (it reopened with another result)', () => {
  const html = read('copas/index.html'), a = html.indexOf('var LINK_OPTIONS ='), b = html.indexOf('// ---- CSV load', a);
  const box = { type: 'checkbox', tagName: 'INPUT', checked: false, defaultChecked: false, value: 'on' };
  const level = { type: 'number', tagName: 'INPUT', value: '0.95', defaultValue: '0.95' };
  const ctx = vm.createContext({ document: { getElementById: (id) => ({ 'opt-tau0start': box, 'opt-level': level })[id] || null } });
  vm.runInContext(html.slice(a, b), ctx);
  const J = (js) => JSON.parse(vm.runInContext('JSON.stringify(' + js + ')', ctx));
  assert.deepEqual(J('linkOptions()'), {});
  box.checked = true;
  assert.deepEqual(J('linkOptions()'), { opts: { 'opt-tau0start': 'on' } });
  box.checked = false;
  vm.runInContext('applyLinkOptions({ "opt-tau0start": "on", "opt-level": "0.9" })', ctx);
  assert.equal(box.checked, true); assert.equal(level.value, '0.9');
});

test('copas: the single-start result is given as this page\'s own, not as what metasens would report', () => {
  const html = read('copas/index.html');
  assert.doesNotMatch(html, /and metasens would/);
  assert.match(html, /own calculation with one start would/);
});

test('limit-ma: no promise that a smaller unit gives fewer refusals', () => {
  assert.doesNotMatch(read('limit-ma/loo-limit.js'), /refused less often/);
});

test('pubbias-tests: two fits on either side of p = 0.05 are flagged however close they are', () => {
  const p = loadPage('pubbias-tests/index.html', { shared: ['shared/ma-core.js', 'shared/selmodel.js'], pick: (s) => s.includes('window.__almPubBiasEngine = {') });
  const E = p.ctx.__almPubBiasEngine, S = p.ctx.AlmSelModel, real = S.fit;
  const rows = [0.1, 0.4, 0.3, 0.6, 0.2].map((te, i) => ({ te, se: 0.1 + 0.02 * i }));
  const fit = (LRTp) => ({ mu: 0.3 / 0.14, tau2: 0, delta: [1, 0.5], LRT: 3.84146, LRTp });
  try {
    S.fit = () => fit(0.0499988);
    const flagged = E.selUnitCheck(rows, { mu: 0.3, LRT: 3.84145, LRTp: 0.0500012 });
    assert.equal(flagged.differs, true); assert.equal(flagged.verdictDiffers, true);
    assert.equal(E.selUnitCheck(rows, { mu: 0.3, LRT: 3.84145, LRTp: 0.0499999 }).differs, false);
  } finally { S.fit = real; }
});

test('screen: notices go to the shared toast, which exists', () => {
  const html = read('screen/index.html');
  assert.doesNotMatch(html, /window\.AlmToast/);
  assert.match(html, /window\.Toast && Toast\.show/);
  assert.match(read('shared/toast.js'), /Toast/);
});

test('proportion-ma: the R script searches the ML and REML likelihood and checks every study row', () => {
  const { build } = require('../../../../proportion-ma/r-script.js');
  const values = { transform: 'ft', tauEstimator: 'ML', mu_re: 0, seRE: 1, tau2: 0, Q: 0, df: 1, i2: 0, poolP: 0.1, poolLo: 0, poolHi: 0.2, poolPiLo: null, poolPiHi: null };
  const s = build({ values, yi: [0.1, 0.2], vi: [0.01, 0.02], studies: [{ label: 'A', x: 1, n: 10, p: 0.1, lo: 0, hi: 0.4, rel: 60 }, { label: 'B', x: 2, n: 10, p: 0.2, lo: 0, hi: 0.5, rel: 40 }] });
  // run in R 4.5.1 with metafor 4.8-0 on 4/97701, 4/30, 0/5395, 6/3598517 (Freeman-Tukey, ML): rma() stops at tau2 = 0, the
  // maximum is at 5.9592e-06, and 35 of 35 quantities agree (24 of 27 before)
  assert.match(s, /which\.max\(g\)/); assert.match(s, /tau2 = best/);
  assert.match(s, /app_p <- c\(0\.10*\d*, 0\.20*\d*\)/); assert.match(s, /app_w <- c\(60\.0+, 40\.0+\)/);
});
