// Design of a replication study (reverse-bayes/replication-design.js) against ReplicationSuccess 1.3.3 and against
// independent R roots: reverse-bayes/validate/replication-design-reference.R -> replication-design-reference.json.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..');
const E = require(path.join(root, 'reverse-bayes', 'replication-design.js'));
const ref = JSON.parse(fs.readFileSync(path.join(root, 'reverse-bayes', 'validate', 'replication-design-reference.json'), 'utf8'));
const obj = (cols, row) => Object.fromEntries(cols.map((c, i) => [c, row[i]]));
const table = (name) => ref[name].map((r) => obj(ref[name + '.columns'], r));
const rel = (a, b) => Math.abs(a - b) / Math.max(Math.abs(b), 1e-300);
const num = (x) => typeof x === 'number';
const o = (r) => ({ level: r.level, alternative: r.alternative, designPrior: r.designPrior, shrinkage: r.shrinkage, h: r.h, type: r.type && r.type !== 'significance' ? r.type : 'golden' });

test('the reference file is complete', () => {
  assert.match(ref.versions.ReplicationSuccess, /^1\.3\.3/);
  assert.equal(ref.significance.length, 1280); assert.equal(ref.success.length, 2560); assert.equal(ref.controlled.length, 144);
  assert.equal(ref.power.length, 1600); assert.equal(ref.level.length, 112); assert.ok(ref.limit.length >= 15);
});

test('sample size for significance: same as R and as the independent root; R is right in every call', () => {
  let worst = 0, worstR = 0, n = 0, none = 0;
  for (const r of table('significance')) {
    const s = E.sampleSize('significance', r.zo, r.power, o(r));
    assert.equal(num(r['r.c']), num(r['own.c']), JSON.stringify(r));            // R gives a number exactly when a size exists
    if (!num(r['own.c'])) { assert.equal(s.c, null); assert.ok(Math.abs(s.maxPower - r['own.max']) < 1e-12); none++; continue; }
    worst = Math.max(worst, rel(s.c, r['own.c'])); worstR = Math.max(worstR, rel(r['r.c'], r['own.c'])); n++;
    assert.ok(Math.abs(s.power - r.power) < 1e-13);
  }
  assert.equal(n, 1175); assert.equal(none, 105);
  assert.ok(worst < 1e-11, 'page ' + worst); assert.ok(worstR < 1e-11, 'R ' + worstR);
});

test('sample size for replication success (golden, nominal): page equals the independent root', () => {
  let worst = 0, n = 0, none = 0;
  for (const r of table('success')) {
    const s = E.sampleSize('success', r.zo, r.power, o(r));
    if (!num(r['own.c'])) { assert.equal(s.c, null, JSON.stringify(r)); assert.ok(s.maxPower >= r['own.max'] - 1e-11 && s.maxPower - r['own.max'] < 2e-5, `${s.maxPower} vs grid ${r['own.max']}`); none++; continue; }  // the page refines the grid maximum (round 16)
    worst = Math.max(worst, rel(s.c, r['own.c'])); n++;
    assert.ok(Math.abs(s.power - r.power) < 1e-13, JSON.stringify(r));
  }
  assert.equal(n, 1230); assert.equal(none, 1330);
  assert.ok(worst < 1e-10, String(worst));
});

test('R at a power of exactly 0.5: NaN in 49 calls and 2e-7 off in the rest, where a size exists', () => {
  let nan = 0, off = 0, exact = 0, worstOff = 0, other = 0;
  for (const r of table('success')) {
    if (!num(r['own.c'])) continue;
    if (!num(r['r.c'])) { assert.equal(r.power, 0.5, JSON.stringify(r)); assert.match(r['r.warning'], /NaNs produced/); nan++; continue; }
    const d = rel(r['r.c'], r['own.c']);
    if (r.power === 0.5) { if (d > 1e-9) { off++; worstOff = Math.max(worstOff, d); } else exact++; } else { other = Math.max(other, d); }
  }
  assert.equal(nan, 49); assert.equal(off, 136); assert.equal(exact, 176);
  assert.ok(worstOff > 1e-7 && worstOff < 3e-7, String(worstOff));
  assert.ok(other < 1e-10, 'other powers: R equals the root, ' + other);
  // the page says so
  const a = E.analyse({ zo: 2.5, power: 0.5, level: 0.025, alternative: 'one.sided', designPrior: 'conditional', shrinkage: 0, h: 0, type: 'golden' });
  assert.equal(a.R.unstable, true); assert.ok(a.notes.some((t) => /exactly 0\.5/.test(t)));
  assert.ok(Math.abs(a.success.power - 0.5) < 1e-14);
});

test('the port of R\'s closed form reproduces what R returns (powers other than 0.5), with its warnings', () => {
  let n = 0, worst = 0, warned = 0;
  for (const r of table('success')) {
    if (r.power === 0.5) continue;
    const p = E.rSampleSizeReplicationSuccess(r.zo, r.power, o(r)); n++;
    assert.equal(p.warning, r['r.warning'], JSON.stringify(r)); if (p.warning) warned++;
    if (!num(r['r.c'])) { assert.ok(Number.isNaN(p.c), JSON.stringify(r)); continue; }
    worst = Math.max(worst, rel(p.c, r['r.c']));
  }
  assert.equal(n, 1920); assert.ok(warned > 900);
  assert.ok(worst < 1e-6, String(worst));          // sizes of 4e7 lose digits in the closed form itself
});

test('R refuses reachable powers above the power for c to infinity (predictive and EB priors); the page finds the size', () => {
  let n = 0;
  for (const r of table('limit')) {
    assert.equal(r['r.c'], null); assert.match(r['r.warning'], /power cannot be larger than/);
    assert.ok(r.power > r['power.limit'] && r.power < r['own.max']);
    const s = E.sampleSize('success', r.zo, r.power, o(r));
    assert.ok(num(s.c) && rel(s.c, r['own.c']) < 1e-10 && s.power >= r.power - 1e-14, JSON.stringify(r)); n++;
  }
  assert.ok(n >= 15);
});

test('controlled threshold: page equals the independent root; R ignores h (up to 99% too small) and is 3e-4 off otherwise', () => {
  let worst = 0, worstR0 = 0, worstRh = 0, short = 0, n = 0;
  for (const r of table('controlled')) {
    assert.ok(num(r['own.c']) && num(r['r.c']), JSON.stringify(r));
    const s = E.sampleSize('success', r.zo, r.power, o(r)); n++;
    worst = Math.max(worst, rel(s.c, r['own.c'])); assert.ok(Math.abs(s.power - r.power) < 1e-12);
    const d = rel(r['r.c'], r['own.c']);
    if (r.h > 0 && r.designPrior !== 'conditional') {
      worstRh = Math.max(worstRh, d);
      // R's own power function at the size R returns is below the target, and the page's power there agrees with it
      assert.ok(r['r.power'] < r.power + 1e-4, JSON.stringify(r)); if (r['r.power'] < r.power - 0.005) short++;
      assert.ok(Math.abs(E.powerReplicationSuccess(r.zo, r['r.c'], o(r)) - r['own.power.at.r.c']) < 1e-12);
      assert.ok(Math.abs(r['r.power'] - r['own.power.at.r.c']) < 1e-4);
      // what the page says R returns: the size for h = 0
      const a = E.analyse({ zo: r.zo, power: r.power, ...o(r) });
      assert.ok(rel(a.R.successC, r['r.c']) < 2e-3, JSON.stringify(r)); assert.ok(a.notes.some((t) => /without the heterogeneity h/.test(t)));
    } else worstR0 = Math.max(worstR0, d);
  }
  assert.equal(n, 144); assert.equal(short, 42);
  assert.ok(worst < 1e-10, String(worst));
  assert.ok(worstR0 > 1e-4 && worstR0 < 1e-3, String(worstR0));
  assert.ok(worstRh > 0.98, String(worstRh));
});

test('power, threshold and smallest relative effect at given c: 1,600 calls', () => {
  let wOwn = 0, wR = 0, wRc = 0, wStrict = 0, wLev = 0, wEff = 0, wRLev = 0;
  for (const r of table('power')) {
    const op = o(r), sigf = r.type === 'significance';
    const p = sigf ? E.powerSignificance(r.zo, r.c, op) : E.powerReplicationSuccess(r.zo, r.c, op);
    wOwn = Math.max(wOwn, Math.abs(p - r['own.power']));
    if (r.type === 'controlled') { wRc = Math.max(wRc, Math.abs(p - r['r.power'])); wRLev = Math.max(wRLev, rel(r['r.level'], r['own.level'])); }
    else { wR = Math.max(wR, Math.abs(p - r['r.power']));
      const ps = sigf ? E.powerSignificance(r.zo, r.c, { ...op, strict: true }) : E.powerReplicationSuccess(r.zo, r.c, { ...op, strict: true });
      wStrict = Math.max(wStrict, Math.abs(ps - r['r.power.strict'])); }
    if (!sigf) wLev = Math.max(wLev, rel(E.levelSceptical(r.level, r.alternative, r.type, r.c), r['own.level']));
    const e = sigf ? E.effectSizeSignificance(r.zo, r.c, op) : E.effectSizeReplicationSuccess(r.zo, r.c, op);
    if (r['r.effect'] === null) assert.equal(e, null, JSON.stringify(r)); else if (r.type !== 'controlled') wEff = Math.max(wEff, rel(e, r['r.effect'])); else assert.ok(rel(e, r['r.effect']) < 2e-3);
  }
  assert.ok(wOwn < 1e-13, 'own ' + wOwn); assert.ok(wR < 1e-13, 'R ' + wR); assert.ok(wStrict < 1e-13, 'strict ' + wStrict);
  assert.ok(wLev < 1e-12, 'level ' + wLev); assert.ok(wEff < 1e-13, 'effect ' + wEff);
  assert.ok(wRc > 1e-5 && wRc < 1e-3, 'controlled power, R ' + wRc); assert.ok(wRLev < 5e-3, 'level, R ' + wRLev);
});

test('controlled threshold: exact here (type I error rate = level^2 to 1e-12); R up to 1.6% off', () => {
  let wPage = 0, wR = 0, wT = 0, wRT = 0;
  for (const r of table('level')) {
    assert.equal(r['r.error'], '');
    const p = E.levelSceptical(r.level, r.alternative, 'controlled', r.c);
    wPage = Math.max(wPage, rel(p, r['own.level'])); wR = Math.max(wR, rel(r['r.level'], r['own.level']));
    wT = Math.max(wT, rel(E.t1e(E.zLevel(p, r.alternative), r.c, r.alternative), r.target));
    wRT = Math.max(wRT, rel(r['own.t1e.at.r.level'], r.target));
    assert.ok(rel(E.t1e(E.zLevel(r['r.level'], r.alternative), r.c, r.alternative), r['own.t1e.at.r.level']) < 1e-11);
    assert.ok(rel(r['own.t1e'], r.target) < 1e-11);
  }
  assert.ok(wPage < 1e-12, 'page ' + wPage); assert.ok(wT < 1e-11, 't1e ' + wT);
  assert.ok(wR > 0.01 && wR < 0.02, 'R ' + wR); assert.ok(wRT > 0.02 && wRT < 0.05, 'R t1e ' + wRT);
  // c = 1 has a closed form: type I error = (1 - Phi(2 z)) / 2 one-sided
  const z = 1.7; assert.ok(rel(E.t1e(z, 1, 'one.sided'), E._Q(2 * z) / 2) < 1e-12); assert.ok(rel(E.t1e(z, 1, 'two.sided'), 2 * E._Q(2 * z)) < 1e-12);
});

test('inputs are checked, and the R code and CSV carry the inputs', () => {
  const base = { zo: 2.5, power: 0.8, level: 0.025, alternative: 'one.sided', designPrior: 'conditional', shrinkage: 0, h: 0, type: 'golden' };
  for (const bad of [{ zo: NaN }, { zo: 0 }, { power: 1 }, { power: 0.02 }, { level: 0 }, { shrinkage: 1 }, { h: -1 }, { alternative: 'less' }, { designPrior: 'x' }, { type: 'x' }, { c: 0 }, { n: -5 }])
    assert.throws(() => E.analyse({ ...base, ...bad }), (e) => e.refusal === true, JSON.stringify(bad));
  assert.throws(() => E.readNumber('0,8', 'The power'), /decimal point/); assert.throws(() => E.readNumber('abc', 'The power'), /not a plain number/); assert.equal(E.readNumber('', 'x', true), null);
  const a = E.analyse({ ...base, c: 2, n: 100 });
  assert.equal(a.significance.n, Math.ceil(a.significance.c * 100)); assert.equal(a.planned.n, 200);
  const code = E.rCode(a); assert.match(code, /sampleSizeReplicationSuccess\(zo = zo, power = 0\.8, level = 0\.025, alternative = "one\.sided", designPrior = "conditional", shrinkage = 0, h = 0, type = "golden"\)/);
  assert.match(code, /zo <- 2\.5/); assert.match(code, /levelSceptical\(level = 0\.025, c = 2/);
  const csv = E.csv(a); assert.match(csv, /^section,item,value\n/); assert.ok(csv.includes('significance,"relative sample size c",' + a.significance.c)); assert.ok(csv.includes('planned size,"power for replication success",' + a.planned.powerSuccess));
  // a negative z gives the same design as its absolute value
  const b = E.analyse({ ...base, zo: -2.5 }); assert.equal(b.success.c, E.analyse(base).success.c);
  // not possible: |z| below the threshold
  const c = E.analyse({ ...base, zo: 1.2 }); assert.equal(c.success.c, null); assert.ok(c.notes.some((t) => /not possible/.test(t)));
});

test('a target just above the scan grid maximum is refined before it is called unreachable (round 16)', () => {
  const op = { level: 0.025, alternative: 'one.sided', designPrior: 'predictive', h: 0.1, type: 'golden' };
  const r = E.sampleSize('success', 1.7, 0.108448, op);
  assert.equal(r.reachable, true, r.note);
  assert.ok(r.power >= 0.108448 - 1e-12);
  assert.ok(Math.abs(r.c - 0.2) < 0.05, String(r.c));
  const u = E.sampleSize('success', 1.7, 0.10846, op);   // above the true maximum 0.1084504
  assert.equal(u.reachable, false);
  assert.ok(u.maxPower > 0.1084500 && u.maxPower < 0.10845042, String(u.maxPower));
  assert.ok(Math.abs(u.maxAt - 0.20376) < 2e-3, String(u.maxAt));
});
