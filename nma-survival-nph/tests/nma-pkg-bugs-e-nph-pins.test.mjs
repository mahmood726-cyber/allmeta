// nma-survival-nph (piecewise-exponential survival NMA): pins for bug classes taken from the 23 Dec 2026 audits of
// gemtc, BUGSnet, bnma, pcnetmeta, nmaINLA and multinma. Each test runs the page's engine (shared/nma-survival-nph.js,
// which calls shared/nma-multiarm-v1.js) on a small input and compares with a closed form or with the same fit under
// a change that must not matter. The page does not show these faults on the tested inputs; nothing here is a claim
// about the R packages.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const N = require('../../shared/nma-survival-nph.js');

const BASE = [['s1', 'A', '1', 40, 1000], ['s1', 'B', '1', 30, 1000], ['s2', 'A', '1', 45, 900], ['s2', 'C', '1', 20, 900], ['s3', 'B', '1', 28, 850], ['s3', 'C', '1', 22, 800],
  ['s1', 'A', '2', 20, 800], ['s1', 'B', '2', 35, 800], ['s2', 'A', '2', 25, 700], ['s2', 'C', '2', 30, 700], ['s3', 'B', '2', 33, 650], ['s3', 'C', '2', 24, 600]];
const R = (a, tm = {}, sm = {}) => a.map(r => ({ study: sm[r[0]] || r[0], treatment: tm[r[1]] || r[1], interval: r[2], events: r[3], ptime: r[4] }));
const close = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg}: ${a} vs ${b}`);
const ref = N.fit(R(BASE), {});
const sameFit = (fit, map, label, tol = 1e-12) => {
  for (const t of ['B', 'C']) {
    const u = map[t] || t;
    close(fit.pooled[u].logHR, ref.pooled[t].logHR, tol, `${label} pooled ${t}`);
    close(fit.pooled[u].se, ref.pooled[t].se, tol, `${label} pooled SE ${t}`);
    for (const iv of ['1', '2']) close(fit.intervals[iv].effects[u].logHR, ref.intervals[iv].effects[t].logHR, tol, `${label} interval ${iv} ${t}`);
  }
  assert.deepEqual(fit.warnings, [], label);
};

test('row order and arm order do not change any estimate (BUGSnet B01; multinma 1, 7, 8)', () => {
  sameFit(N.fit(R(BASE.slice().reverse()), {}), {}, 'reversed');
  sameFit(N.fit(R([7, 2, 11, 0, 5, 9, 1, 10, 3, 8, 6, 4].map(i => BASE[i])), {}), {}, 'shuffled');
  for (const model of ['re']) for (const method of ['DL', 'REML', 'ML']) {
    const a = N.fit(R(BASE), { model, method }), b = N.fit(R(BASE.slice().reverse()), { model, method });
    for (const t of ['B', 'C']) close(a.pooled[t].logHR, b.pooled[t].logHR, 1e-10, `${method} ${t}`);
  }
});

test('changing the reference flips the sign and nothing else: B vs A = -(A vs B) (BUGSnet B01, B10; nmaINLA I02)', () => {
  const b = N.fit(R(BASE), { ref: 'B' }), c = N.fit(R(BASE), { ref: 'C' });
  close(b.pooled.A.logHR, -ref.pooled.B.logHR, 1e-12, 'A vs B');
  close(b.pooled.A.se, ref.pooled.B.se, 1e-12, 'SE');
  close(c.pooled.A.logHR, -ref.pooled.C.logHR, 1e-12, 'A vs C');
  for (const iv of ['1', '2']) {
    close(b.intervals[iv].effects.C.logHR, ref.intervals[iv].effects.C.logHR - ref.intervals[iv].effects.B.logHR, 1e-12, `C vs B, interval ${iv}`);
    close(c.intervals[iv].effects.B.logHR, -b.intervals[iv].effects.C.logHR, 1e-12, `B vs C, interval ${iv}`);
  }
});

test('the time unit of person-time does not matter: months, years and days give the same log-HRs (BUGSnet B07, B08)', () => {
  for (const k of [12, 1 / 12, 365.25, 1e-6, 1e6]) sameFit(N.fit(R(BASE.map(r => [r[0], r[1], r[2], r[3], r[4] * k])), {}), {}, `x${k}`, 1e-10);
});

test('a two-arm single interval is the closed form log((e2+cc)/pt2) - log((e1+cc)/pt1), SE sqrt(1/(e1+cc)+1/(e2+cc))', () => {
  // Main defaults to correcting only study-intervals containing a zero; 'all' remains opt-in.
  for (const [opts, cc] of [[{}, 0], [{ ccTo: 'only0' }, 0], [{ ccTo: 'all' }, 0.5]]) {
    const f = N.fit(R(BASE.slice(0, 2)), opts);
    close(f.pooled.B.logHR, Math.log((30 + cc) / 1000) - Math.log((40 + cc) / 1000), 1e-13, 'log-HR');
    close(f.pooled.B.se, Math.sqrt(1 / (30 + cc) + 1 / (40 + cc)), 1e-13, 'SE');
  }
});

test('names that are prefixes of each other, numerals and special characters stay distinct treatments (BUGSnet B03; multinma 4, 5, 13, 43-47)', () => {
  for (const map of [{ A: 'Drug A', B: 'Drug AB', C: 'Drug ABC' }, { A: 'I', B: 'II', C: 'III' }, { A: 'TNF', B: 'TNFplus', C: 'TNFplus2' },
    { A: 'a:b', B: 'a_b', C: 'a[b]' }, { A: '1', B: '10', C: '2' }, { A: 'A|1', B: 'B, x', C: 'C "q"' }, { A: 'Yes', B: 'Yes-mild', C: 'No' }, { A: 'α', B: 'β-blocker', C: 'β' }]) {
    const fit = N.fit(R(BASE, map), { ref: map.A });
    assert.equal(Object.keys(fit.pooled).length, 2, JSON.stringify(map));
    sameFit(fit, map, JSON.stringify(map));
  }
});

test('study labels with ":" "[" "]" "|" and labels that differ only in those characters stay separate studies (multinma 13, 14)', () => {
  sameFit(N.fit(R(BASE, {}, { s1: 's:1', s2: 's_1', s3: 's[1]' }), {}), {}, 'special study labels');
  sameFit(N.fit(R(BASE, {}, { s1: 's1|1', s2: 's1', s3: 's1|2' }), {}), {}, 'labels that contain the engine\'s own separator');
});

test('labels that differ only in case are different treatments, and the fit says how many it found', () => {
  const fit = N.fit(R(BASE, { B: 'a' }), {});
  assert.deepEqual(Object.keys(fit.pooled).sort(), ['C', 'a']);
  close(fit.pooled.a.logHR, ref.pooled.B.logHR, 1e-12, 'a');
});

test('a network in which every study has three arms gives the third arm its own estimate (bnma N02)', () => {
  const rows = [];
  for (const s of ['s1', 's2', 's3']) for (const iv of ['1', '2']) [['A', 40], ['B', 30], ['C', 15]].forEach(([t, e]) => rows.push([s, t, iv, e, 1000]));
  for (const model of ['fe', 're']) for (const [ccTo, cc] of [['only0', 0], ['all', 0.5]]) {
    const fit = N.fit(R(rows), { model, ccTo });
    // identical studies: the pooled log-HR is the single-study closed form, with variance divided by 3 studies x 2 intervals
    close(fit.pooled.C.logHR, Math.log((15 + cc) / (40 + cc)), 1e-10, `${model} C vs A`);
    close(fit.pooled.B.logHR, Math.log((30 + cc) / (40 + cc)), 1e-10, `${model} B vs A`);
    close(fit.pooled.C.se, Math.sqrt((1 / (15 + cc) + 1 / (40 + cc)) / 6), 1e-10, `${model} SE C vs A`);
    const rev = N.fit(R(rows.slice().reverse()), { model, ccTo });
    close(rev.pooled.C.logHR, fit.pooled.C.logHR, 1e-10, 'reversed rows');
  }
});

test('zero events: the continuity correction is the documented one, and without it the interval is refused, not fitted (nmaINLA I01)', () => {
  const z = BASE.map(r => r.slice()); z[1][3] = 0;   // s1, B, interval 1
  const two = z.slice(0, 2);
  const all = N.fit(R(two), {});
  close(all.pooled.B.logHR, Math.log(0.5 / 1000) - Math.log(40.5 / 1000), 1e-13, 'cc on every arm');
  const only0 = N.fit(R(z), { ccTo: 'only0' });
  // s1 has a zero, so both of its arms get 0.5; s2 and s3 are uncorrected
  const s2 = N.fit(R(z.slice(2, 4)), { ccTo: 'only0' });
  close(s2.pooled.C.logHR, Math.log(20 / 900) - Math.log(45 / 900), 1e-13, 'study without a zero is not corrected');
  assert.ok(Number.isFinite(only0.intervals['1'].effects.B.logHR));
  const none = N.fit(R(z), { cc: 0 });
  assert.equal(none.intervals['1'], undefined, 'interval 1 is not fitted with a zero count and no correction');
  assert.ok(none.warnings.some(w => /interval 1/.test(w)), 'and the page says so');
  for (const t of ['B', 'C']) close(none.pooled[t].logHR, none.intervals['2'].effects[t].logHR, 1e-12, 'pooled table is interval 2 alone');
});

test('a disconnected network and a single-arm study are named, never pooled as if connected (multinma 58, 89)', () => {
  const disc = N.fit(R([['s1', 'A', '1', 40, 1000], ['s1', 'B', '1', 30, 1000], ['s2', 'C', '1', 45, 900], ['s2', 'D', '1', 20, 900]]), {});
  assert.deepEqual(disc.pooled, {});
  assert.equal(disc.warnings.length, 1);
  const single = N.fit(R(BASE.concat([['s9', 'B', '1', 10, 100]])), {});
  assert.ok(single.warnings.some(w => /s9/.test(w) && /single arm/.test(w)));
  for (const t of ['B', 'C']) close(single.pooled[t].logHR, ref.pooled[t].logHR, 1e-12, 'single-arm row adds nothing');
  assert.throws(() => N.fit(R(BASE.concat([BASE[0]])), {}), /duplicate arm/);
});

test('non-finite and impossible inputs are refused by the engine itself (multinma 88)', () => {
  for (const bad of [[Infinity, 1000], [NaN, 1000], [-1, 1000], [10, 0], [10, -5], [10, Infinity], ['10', 1000]]) {
    const rows = R(BASE); rows[0].events = bad[0]; rows[0].ptime = bad[1];
    assert.throws(() => N.fit(rows, {}), /row 1/, JSON.stringify(bad));
  }
});

test('one study, one comparison: fitted, and the random-effects model says heterogeneity is not estimable (multinma 20)', () => {
  const f = N.fit(R(BASE.slice(0, 2)), { model: 're' });
  assert.equal(f.intervals['1'].tau2, 0);
  assert.ok(f.warnings.some(w => /heterogeneity not estimable/.test(w)));
});

test('intervals are ordered as numbers, so "10" comes after "2"', () => {
  const f = N.fit(R(BASE.map(r => [r[0], r[1], r[2] === '1' ? '10' : '2', r[3], r[4]])), {});
  assert.deepEqual(f.intervalIds, ['2', '10']);
});
