// shared/missing-outcome.js against metasens::metamiss (R).
// Reference: missing-outcome-ma/validate/metamiss-reference.R -> metamiss-reference.json
// (meta 8.3-0, metasens 1.5-3; 255 cases: 5 data sets x OR/RR/RD x every strategy, plus
// tau2 estimators, Hartung-Knapp, other confidence levels and "small values undesirable").
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const root = new URL('../../../../', import.meta.url);
const ref = JSON.parse(readFileSync(new URL('missing-outcome-ma/validate/metamiss-reference.json', root), 'utf8'));
const M = require('../../../../shared/missing-outcome.js');

const num = v => (v === 'NaN' || v === 'NA') ? NaN : v === 'Inf' ? Infinity : v === '-Inf' ? -Infinity : v;
const rel = (a, r) => Math.abs(a - r) / Math.max(1, Math.abs(r));
const run = c => {
  const o = { ...c.opts };
  if (o.method === 'AC') return M.availableCase(ref.sets[c.set], o);
  return M.analyse(ref.sets[c.set], o);
};
const name = c => `${c.set} ${c.opts.sm} ${c.opts.method}${c.opts.imorE != null ? ` ${c.opts.imorE}/${c.opts.imorC}` : ''} ${c.opts.tau2Method}${c.opts.hk ? ' HK' : ''} ${c.opts.level}${c.opts.smallValues === 'undesirable' ? ' undesirable' : ''}`;
// metamiss replaces an infinite IMOR by 1e8, so "1", "b" and "w" agree with the exact limit to about 1e-8 only.
const usesInfinity = c => ['1', 'b', 'w'].includes(c.opts.method);
// Cases where metamiss returns NaN for a study that has a finite limit (see the study-effects test).
const rDropsFinite = c => c.set === 'edge' && c.opts.method === 'pe' && c.opts.sm !== 'OR';

test('reference file: versions and size', () => {
  assert.equal(ref.versions.metasens, '1.5.3');
  assert.equal(ref.cases.length, 255);
  assert.equal(ref.sets.linde2015.length, 14);
});

test('study effects and standard errors equal metamiss in every case', () => {
  let worst = 0, n = 0;
  const finiteHere = new Set();
  for (const c of ref.cases) {
    const a = run(c), tol = usesInfinity(c) ? 1e-6 : 1e-12;
    c.TE.forEach((t, i) => {
      const te = num(t), se = num(c.seTE[i]), row = a.rows[i];
      if (!Number.isFinite(te) || !Number.isFinite(se)) {
        if (row.estimable) finiteHere.add(`${c.set} ${c.opts.sm} ${c.opts.method} ${row.label}`);
        return;
      }
      assert.equal(row.estimable, true, `${name(c)} study ${i + 1}`);
      const d = Math.max(rel(row.te, te), rel(row.se, se), rel(row.lower, num(c.lower[i])), rel(row.upper, num(c.upper[i])));
      if (!usesInfinity(c)) worst = Math.max(worst, d);
      assert.ok(d <= tol, `${name(c)} study ${i + 1}: ${row.te} (${row.se}) vs R ${te} (${se})`);
      n++;
    });
  }
  // "pe" with everyone having the event in the experimental arm: metamiss divides by zero (IMOR = Inf, then
  // Inf/Inf = NaN). The limit exists (the missing controls all have the event) and the page reports it.
  assert.deepEqual([...finiteHere].sort(), ['edge RD pe E2', 'edge RR pe E2']);
  for (const sm of ['RR', 'RD']) {
    const lim = M.analyse(ref.sets.edge, { sm, method: 'pe' }).rows[1];
    const near = M.studyEffects([ref.sets.edge[1]], { sm, method: 'IMOR', imorE: 1, imorC: 1e12 })[0];
    assert.ok(rel(lim.te, near.te) < 1e-9 && rel(lim.se, near.se) < 1e-9, `${sm}: ${lim.te} vs ${near.te}`);
  }
  console.log(`${n} study effects compared; largest relative difference outside the infinite-IMOR strategies ${worst.toExponential(2)}`);
});

test('pooled results equal metagen: common effect, Q, I2', () => {
  for (const c of ref.cases.filter(c => !rDropsFinite(c))) {
    const a = run(c), tol = usesInfinity(c) ? 1e-6 : 1e-11;
    assert.equal(a.k, c.k, name(c));
    for (const [mine, theirs] of [[a.common.te, c['TE.common']], [a.common.se, c['seTE.common']], [a.common.lower, c['lower.common']],
      [a.common.upper, c['upper.common']], [a.common.p, c['pval.common']], [a.Q, c.Q], [a.pQ, c['pval.Q']], [a.I2, c.I2]]) {
      assert.ok(rel(mine, num(theirs)) <= tol, `${name(c)}: ${mine} vs R ${theirs}`);
    }
  }
});

test('random effects: tau2, estimate, interval, p-value and prediction interval equal meta', () => {
  let worst = 0;
  for (const c of ref.cases.filter(c => !rDropsFinite(c))) {
    const a = run(c);
    // meta stops the REML/ML/PM iterations at its own threshold (the next test shows the page's tau2 is
    // the exact root), so tau2 agrees to about 3 significant digits and the pooled estimate to 1e-4.
    const tol = 5e-4;
    for (const [mine, theirs] of [[a.random.tau2, c.tau2], [a.random.te, c['TE.random']], [a.random.se, c['seTE.random']],
      [a.random.lower, c['lower.random']], [a.random.upper, c['upper.random']], [a.random.p, c['pval.random']]]) {
      const d = rel(mine, num(theirs)); worst = Math.max(worst, d);
      assert.ok(d <= tol, `${name(c)}: ${mine} vs R ${theirs}`);
    }
    if (a.k >= 3) for (const [mine, theirs] of [[a.prediction.lower, c['lower.predict']], [a.prediction.upper, c['upper.predict']]]) {
      assert.ok(rel(mine, num(theirs)) <= 5e-4, `${name(c)} prediction: ${mine} vs R ${theirs}`);
    }
  }
  console.log(`largest relative difference in the random-effects results ${worst.toExponential(2)}`);
});

test('the REML tau2 is the exact root of the restricted score (so the 1e-6 gap is R stopping early)', () => {
  for (const c of ref.cases.filter(c => c.opts.tau2Method === 'REML')) {
    const a = run(c), rows = a.rows.filter(r => r.estimable), t2 = a.random.tau2;
    if (!(t2 > 0)) continue;
    const score = t => {
      const w = rows.map(r => 1 / (r.se * r.se + t)), sw = w.reduce((s, x) => s + x, 0);
      const mu = rows.reduce((s, r, i) => s + w[i] * r.te, 0) / sw;
      return rows.reduce((s, r, i) => s + w[i] * w[i] * ((r.te - mu) ** 2 - (r.se * r.se + t)), 0) + w.reduce((s, x) => s + x * x, 0) / sw;
    };
    const scale = rows.reduce((s, r) => s + 1 / (r.se * r.se + t2) ** 2 * (r.se * r.se + t2), 0);
    assert.ok(Math.abs(score(t2)) / scale < 1e-10, `${name(c)}: score ${score(t2)} at tau2 ${t2}`);
    assert.ok(Math.abs(score(num(c.tau2))) >= Math.abs(score(t2)) - 1e-14, name(c));
  }
});

test('an arm in which everyone had the event: metasens gives NaN and drops the study; the page says so, and the standard correction keeps it', () => {
  const edge = ref.sets.edge;
  const r = ref.cases.find(c => c.set === 'edge' && c.opts.sm === 'OR' && c.opts.method === 'pc');
  assert.equal(r.TE[1], 'NaN'); assert.equal(r.k, 3);                       // what R does
  const a = M.analyse(edge, { sm: 'OR', method: 'pc' });
  assert.deepEqual(a.notEstimable, ['E2']);
  assert.match(a.rows[1].reason, /metasens returns NaN/);
  const b = M.analyse(edge, { sm: 'OR', method: 'pc', incr: 'standard' });
  assert.deepEqual(b.notEstimable, []); assert.equal(b.k, 4);
  // (5 + 0.5) / (5 + 1) in the experimental arm, (2 + 0.5) / (6 + 1) in the control arm
  assert.ok(Math.abs(b.rows[1].pE - 5.5 / 6) < 1e-15 && Math.abs(b.rows[1].pC - 2.5 / 7) < 1e-15);
});

test('no missing data: every IMOR strategy returns the available-case effects', () => {
  const s = ref.sets.nomiss, ac = M.availableCase(s, { sm: 'OR' });
  for (const method of ['0', '1', 'pc', 'pe', 'p', 'b', 'w']) {
    const a = M.analyse(s, { sm: 'OR', method });
    a.rows.forEach((r, i) => assert.ok(rel(r.te, ac.rows[i].te) < 1e-13 && rel(r.se, ac.rows[i].se) < 1e-13, `${method} study ${i + 1}`));
  }
});

test('bad input is refused with the row named', () => {
  const ok = { label: 'A', ee: 1, ne: 10, me: 0, ec: 2, nc: 10, mc: 0 };
  assert.throws(() => M.analyse([{ ...ok, ee: 11 }], { sm: 'OR', method: 'p' }), /A: events exceed/);
  assert.throws(() => M.analyse([{ ...ok, me: -1 }], { sm: 'OR', method: 'p' }), /A: missing \(experimental\) must be a whole number/);
  assert.throws(() => M.analyse([{ ...ok, nc: 2.5 }], { sm: 'OR', method: 'p' }), /whole number/);
  assert.throws(() => M.analyse([ok], { sm: 'OR', method: 'IMOR', imorE: -1 }), /IMOR values must be 0 or more/);
  assert.throws(() => M.analyse([ok], { sm: 'HR', method: 'p' }), /OR, RR or RD/);
});

test('sensitivity table has the available-case row and the eight fixed strategies; the IMOR grid is symmetric in size', () => {
  const t = M.sensitivity(ref.sets.linde2015, { sm: 'RR' });
  assert.deepEqual(t.map(r => r.method), ['AC', '0', '1', 'pc', 'pe', 'p', 'b', 'w', 'GH']);
  const g = M.imorGrid(ref.sets.linde2015, { sm: 'RR' }, [-1, 0, 1]);
  assert.equal(g.length, 9);
  const centre = g.find(c => c.logImorE === 0 && c.logImorC === 0), p = t.find(r => r.method === 'p');
  assert.ok(rel(centre.random.te, p.random.te) < 1e-13);
});
