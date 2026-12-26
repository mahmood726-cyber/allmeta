// p-curve/snapshot.js (snapshot hybrid: one original study and its replication) against R: puniform 0.2.8 snapshot(),
// snapshot_naive(), escompute() and req_ni_r() as shipped, and an independent exact power computed in R
// (p-curve/validate/snapshot-reference.R, .json).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url);
const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..');
const S = require(join(root, 'p-curve', 'snapshot.js'));
const ref = JSON.parse(readFileSync(join(root, 'p-curve', 'validate', 'snapshot-reference.json'), 'utf8'));
const study = (m, a) => (m === 'COR' ? { r: a[0], n: a[1] } : m === 'MD' ? { m1: a[0], m2: a[1], sd1: a[2], sd2: a[3], n1: a[4], n2: a[5] } : { t: a[0], n1: a[1], n2: a[2] });
const rel = (a, b, floor) => (a === b ? 0 : Math.abs(a - b) / Math.max(floor || 0, Math.abs(b)));
const asR = (v) => (v === null ? null : String(v));               // R prints the matrix as text
const reqs = new Map();
const req = (c) => { const k = JSON.stringify([c.measure, c.o, c.alpha, c.desPprob, c.desPow]); if (!reqs.has(k)) reqs.set(k, S.reqNiR({ measure: c.measure, original: study(c.measure, c.o), alpha: c.alpha, desPprob: c.desPprob, desPow: c.desPow })); return reqs.get(k); };

test('reference: three measures, puniform 0.2.8', () => {
  assert.equal(ref.snap.length, 389); assert.equal(ref.req.length, 231); assert.equal(ref.exact.length, 760);
  for (const m of ['COR', 'MD', 'MDT']) assert.ok(ref.snap.some((c) => c.measure === m) && ref.req.some((c) => c.measure === m), m);
  assert.match(ref.provenance.versions.puniform, /^0\.2\.8/);
});

test('effect sizes, variances, z, one-sided p and critical z equal escompute() for both studies (Fisher z, Hedges g, Student t)', () => {
  let worst = 0;
  for (const c of ref.snap) {
    const s = S.snapshot({ measure: c.measure, original: study(c.measure, c.o), replication: study(c.measure, c.r), alpha: c.alpha });
    [s.raw.original, s.raw.replication].forEach((e, i) => {
      for (const k of ['yi', 'vi', 'zval', 'pval', 'zcv']) { const d = rel(e[k], c[k][i], 1e-300); worst = Math.max(worst, d); assert.ok(d < 1e-11, `${c.measure} ${c.o} ${k}: ${e[k]} vs ${c[k][i]}`); }
    });
    assert.equal(s.mirrored, c.yi[0] < 0);
  }
  assert.ok(worst < 1e-11);
  // Student t against values printed by R: pt(2.1, 18, lower.tail = FALSE), qt(0.025, 18, lower.tail = FALSE), qt(0.025, 1, lower.tail = FALSE)
  assert.ok(rel(S._qtUpper(0.025, 1), 12.706204736174694) < 1e-12);
  assert.ok(rel(S._qtUpper(S._ptUpper(2.1, 18), 18), 2.1) < 1e-12);
});

test('snapshot() and snapshot_naive(): the four posterior probabilities equal R in every case', () => {
  let worst = 0, n = 0;
  for (const c of ref.snap) {
    const s = S.snapshot({ measure: c.measure, original: study(c.measure, c.o), replication: study(c.measure, c.r), alpha: c.alpha });
    for (let i = 0; i < 4; i++) for (const [mine, theirs] of [[s.p[i], c.p[i]], [s.naive[i], c.naive[i]]]) {
      if (theirs === null) continue;                              // R: NaN when all four naive densities underflow
      const d = Math.min(rel(mine, theirs, 1e-300), Math.abs(mine - theirs) / 1e-290); worst = Math.max(worst, d); n++;
      assert.ok(d < 1e-9, `${c.measure} ${c.o} ${c.r} alpha ${c.alpha} hypothesis ${i}: ${mine} vs ${theirs}`);
    }
    assert.ok(Math.abs(s.p.reduce((a, b) => a + b, 0) - 1) < 1e-12 && Math.abs(s.naive.reduce((a, b) => a + b, 0) - 1) < 1e-12);
  }
  assert.ok(n > 1900 && worst < 1e-9, `${n} probabilities, worst ${worst}`);
});

test('the corrected snapshot is flagged when the original study is not above its cut-off (R prints it without a warning)', () => {
  const s = S.snapshot({ measure: 'COR', original: { r: 0.1, n: 100 }, replication: { r: 0.1, n: 500 } });
  assert.equal(s.aboveCut, false); assert.match(s.notes[0], /not above the cut-off/);
  const ok = S.snapshot({ measure: 'COR', original: { r: 0.35, n: 40 }, replication: { r: 0.08, n: 250 } });
  assert.equal(ok.aboveCut, true); assert.equal(ok.notes.length, 0);
  const neg = S.snapshot({ measure: 'MDT', original: { t: -2.6, n1: 20, n2: 22 }, replication: { t: -1.1, n1: 60, n2: 60 } });
  assert.equal(neg.mirrored, true); assert.ok(neg.yi[0] > 0 && neg.yi[1] > 0); assert.match(neg.notes.join(' '), /mirrored/);
});

test('req_ni_r(): both columns equal R wherever R ends; NA with its message when the original is not significant', () => {
  let cells = 0, na = 0;
  for (const c of ref.req) {
    const q = req(c);
    assert.equal(q.original.significant, c.significant, `${c.measure} ${c.o}`);
    if (!c.significant) { na++; assert.deepEqual(q.withOriginal, [null, null, null, null]); assert.match(c.message, /not statistically significant/); }
    for (let i = 0; i < 4; i++) {
      if (!(c.timeLimitHit && q.flags.some((f) => f.stuck && f.i === i && f.column === 'withOriginal'))) { assert.equal(asR(q.withOriginal[i]), c.withOriginal[i], `${c.measure} ${c.o} ${c.alpha} ${c.desPprob} ${c.desPow} with ${i}`); cells++; }
      if (!(c.timeLimitHit && q.flags.some((f) => f.stuck && f.i === i && f.column === 'without'))) { assert.equal(asR(q.without[i]), c.without[i], `${c.measure} ${c.o} ${c.alpha} ${c.desPprob} ${c.desPow} without ${i}`); cells++; }
    }
  }
  assert.ok(cells > 1700 && na >= 15, `${cells} cells, ${na} not significant`);
});

test('where the search of req_ni_r() never ends in R (15 second limit hit), the page says so instead of hanging', () => {
  let hung = 0;
  for (const c of ref.req) {
    const q = req(c), stuck = q.flags.filter((f) => f.stuck);
    assert.equal(stuck.length > 0, c.timeLimitHit, `${c.measure} ${c.o} ${c.desPprob} ${c.desPow}`);
    for (const f of stuck) { hung++; assert.equal((f.column === 'withOriginal' ? c.f4with : c.f4without)[f.i], 0); assert.equal(q[f.column][f.i], 'no answer'); }
  }
  assert.equal(hung, 1);
  const c = ref.req.find((x) => x.timeLimitHit), i = c.f4with.indexOf(0);
  const full = S.requiredN({ measure: c.measure, original: study(c.measure, c.o), alpha: c.alpha, desPprob: c.desPprob, desPow: c.desPow });
  assert.match(full.notes.join(' '), /would not finish/); assert.equal(full.exact.withOriginal[i].text, '4 or fewer');
});

test('"> 100,000" printed by R although the target is reached at n = 4: flagged, and the exact answer is "4 or fewer"', () => {
  let n = 0;
  for (const c of ref.req) {
    const q = req(c);
    for (let i = 0; i < 4; i++) {
      const wrong = c.without[i] === '> 100,000' && c.f4without[i] > 0;
      assert.equal(q.flags.some((f) => f.below4 && f.i === i), wrong);
      if (wrong) { n++; const x = ref.exact.find((e) => e.measure === c.measure && e.column === 'without' && e.i === i && e.desPprob === c.desPprob && e.desPow === c.desPow); assert.equal(x.text, '4 or fewer'); }
    }
  }
  assert.ok(n >= 100, `${n} cells`);
});

test('exact power equals the independent R computation at every sample size, and the exact sample size is the same', () => {
  let worst = 0, n = 0, sizes = 0;
  for (const c of ref.exact) {
    const og = c.column === 'withOriginal' ? S._originalFor(c.measure, study(c.measure, c.o), c.alpha) : null;
    c.ns.forEach((size, k) => { const p = S.exactPower(size, c.measure, c.i, og, c.desPprob).power, d = Math.abs(p - c.power[k]); worst = Math.max(worst, d); n++; assert.ok(d < 1e-10, `${c.measure} ${c.o} ${c.column} ${c.i} n ${size}: ${p} vs ${c.power[k]}`); });
    const e = S.exactN(c.measure, c.i, og, c.desPprob, c.desPow);
    assert.equal(e.text, c.text, `${c.measure} ${c.o} ${c.column} ${c.i} ${c.desPprob} ${c.desPow}`);
    if (/^\d+$/.test(c.text)) { sizes++; assert.ok(e.power >= c.desPow && e.powerBelow < c.desPow); assert.ok(Math.abs(e.power - c.powerAtN) < 1e-10 && Math.abs(e.powerBelow - c.powerBelow) < 1e-10); if (c.measure !== 'COR') assert.equal(e.n % 2, 0); }
  }
  assert.ok(n > 7000 && sizes > 600 && worst < 1e-10, `${n} powers, ${sizes} sizes, worst ${worst}`);
});

test('how far R\'s sample size is from the exact one (pinned): in half the cases its exact power is below the target', () => {
  let both = 0, short = 0, same = 0, lower = 0, higher = 0, maxRel = 0, maxDrop = 0;
  for (const c of ref.exact) {
    if (!/^\d+$/.test(c.text) || c.ns.length !== 10) continue;
    const rn = c.ns[9], pAtR = c.power[9]; both++;
    if (pAtR < c.desPow) { short++; maxDrop = Math.max(maxDrop, c.desPow - pAtR); }
    if (rn === c.n) same++; else if (rn < c.n) lower++; else higher++;
    maxRel = Math.max(maxRel, Math.abs(rn - c.n) / c.n);
  }
  assert.deepEqual({ both, short, same, lower, higher }, { both: 668, short: 326, same: 222, lower: 386, higher: 60 });
  assert.ok(maxRel < 0.17 && maxDrop < 0.0052, `largest relative difference ${maxRel}, largest shortfall in power ${maxDrop}`);
});

test('where the exact power dips after reaching the target at the smallest sample, the size from which it stays above is given', () => {
  let dips = 0;
  for (const c of ref.exact) {
    if (c.text !== '4 or fewer') continue;
    const fellBack = c.power.slice(0, 9).some((p) => p < c.desPow);                  // R's own exact power, on its grid of sizes
    const og = c.column === 'withOriginal' ? S._originalFor(c.measure, study(c.measure, c.o), c.alpha) : null;
    const e = S.exactN(c.measure, c.i, og, c.desPprob, c.desPow);
    if (fellBack) assert.equal(e.monotone, false, `${c.measure} ${c.o} ${c.column} ${c.i}`);
    if (!e.monotone) {
      dips++; assert.ok(e.stayN > 4 && e.stayPower >= c.desPow && e.stayPowerBelow < c.desPow);
      c.ns.slice(0, 9).forEach((n, k) => { if (n >= e.stayN) assert.ok(c.power[k] >= c.desPow, `${c.measure} ${c.o}: power ${c.power[k]} at ${n}, stays from ${e.stayN}`); });
    }
  }
  assert.ok(dips >= 6, `${dips} dips`);
  const q = S.requiredN({ measure: 'COR', original: { r: 0.2, n: 97 }, desPprob: 0.5, desPow: 0.95 });
  assert.equal(q.r.withOriginal[0], '< 4'); assert.equal(q.exact.withOriginal[0].stayN, 900);
  assert.match(q.notes.join(' '), /falls below it again for larger samples; it stays at or above the target from a sample size of 900/);
});

test('inputs are checked and refusals are worded', () => {
  const bad = (o, re) => assert.throws(() => S.snapshot(o), (e) => e.refusal === true && re.test(e.message));
  const rep = { r: 0.1, n: 100 };
  bad({ measure: 'COR', original: { r: 1, n: 40 }, replication: rep }, /between -1 and 1/);
  bad({ measure: 'COR', original: { r: 0.3, n: 3 }, replication: rep }, /at least 4/);
  bad({ measure: 'COR', original: { r: 0.3, n: 40.5 }, replication: rep }, /whole number/);
  bad({ measure: 'COR', original: { r: 0.3, n: 40 }, replication: rep, alpha: 1 }, /significance level/);
  bad({ measure: 'MD', original: { m1: 1, m2: 0, sd1: 0, sd2: 1, n1: 10, n2: 10 }, replication: { m1: 1, m2: 0, sd1: 1, sd2: 1, n1: 10, n2: 10 } }, /above 0/);
  bad({ measure: 'MDT', original: { t: 2, n1: 1, n2: 10 }, replication: { t: 2, n1: 10, n2: 10 } }, /at least 2/);
  bad({ measure: 'OR', original: {}, replication: {} }, /measure must be/);
  assert.throws(() => S.requiredN({ measure: 'COR', original: { r: 0.3, n: 50 }, desPprob: 1.2 }), /posterior probability/);
  assert.throws(() => S.requiredN({ measure: 'COR', original: { r: 0.3, n: 50 }, desPow: 0 }), /power/);
});

test('R code and CSV carry the inputs and the results', () => {
  const o = { measure: 'MD', original: { m1: 10.5, m2: 8.2, sd1: 4.1, sd2: 3.9, n1: 30, n2: 30 }, replication: { m1: 9.4, m2: 9, sd1: 4, sd2: 4.2, n1: 120, n2: 120 }, alpha: 0.05 };
  const code = S.rScript(o);
  assert.match(code, /snapshot\(m1i = c\(10\.5, 9\.4\), m2i = c\(8\.2, 9\), n1i = c\(30, 120\), n2i = c\(30, 120\), sd1i = c\(4\.1, 4\), sd2i = c\(3\.9, 4\.2\), alpha = 0\.05\)/);
  assert.match(code, /snapshot_naive\(/);
  assert.match(S.rScript({ measure: 'COR', original: { r: 0.35, n: 40 }, alpha: 0.05, desPprob: 0.75, desPow: 0.8 }), /req_ni_r\(ri\.o = 0\.35, ni\.o = 40, alpha = 0\.05, des\.pprob = 0\.75, des\.pow = 0\.8\)/);
  const s = S.snapshot(o), q = S.requiredN({ measure: 'COR', original: { r: 0.1, n: 100 } });
  const csv = S.toCSV(s, q).split('\r\n');
  assert.equal(csv[0], 'hypothesis,true_effect,posterior_snapshot,posterior_naive'); assert.equal(csv[1].split(',')[2], String(s.p[0]));
  assert.ok(csv.some((l) => l.startsWith('0,"NA","NA",,')));        // not significant: R prints NA, no exact size is given
});
