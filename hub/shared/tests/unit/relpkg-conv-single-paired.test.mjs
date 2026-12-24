// Pins: effect-size-converter's one-group and pre-post panels (parity-b3.js, prepost-escalc.js) against fault classes
// registered for the R packages esc and effsize (related_packages_register.csv). Expected values are worked out
// here from the formulas named in each test. They pass on main: the panels do not show these specific faults on
// the tested inputs.
//   126 (effsize)  one-sample d: variance 1/n + d^2/(2n), not the two-group 4/n
//   138 (effsize)  one-sample Hedges factor uses n - 1 degrees of freedom
//   129 (effsize)  n pairs give n - 1 degrees of freedom, not 2n - 2
//   81, 105 (esc)  a pre-post effect needs the correlation: none is invented; no change gives a finite SE
//   91, 92 (esc)   the change-score standardiser is labelled as such; the raw-score version does not move with r,
//                  and both variances use r
//   104 (esc)      direction is stated (time 1 minus time 2) and is the same in both panels
//   neighbour      results do not change with the unit of the outcome
import test from 'node:test';
import assert from 'node:assert/strict';
import { single, prepost, refused, near, exactJ, rd } from './_relpkg-conv-helpers.mjs';

test('row 126, 138: one sample, mean 0.5, SD 1, n 20: variance 1/n + d^2/(2n); J has 19 degrees of freedom', () => {
  const S = single(), raw = S.compute('SMN', { mi: 0.5, sdi: 1, ni: 20 }, false);
  assert.equal(raw.yi, 0.5);
  near(raw.vi, 1 / 20 + 0.25 / 40, 1e-14);                     // 0.05625, SE 0.2372
  near(raw.sei, 0.237171, 1e-5);
  assert.ok(raw.sei < 0.3, 'the two-group formula (4/n + d^2/(2n)) would give 0.454');
  const g = S.compute('SMN', { mi: 0.5, sdi: 1, ni: 20 }, true), J = exactJ(19);
  near(J, 0.959910, 1e-5);                                      // the two-group constant for n = 20 + 20 is 0.9801; effsize used 0.9577
  near(g.yi, 0.5 * J, 1e-10);
  near(g.vi, 1 / 20 + g.yi * g.yi / 40, 1e-14);
  // sign and scale: mean -0.5 mirrors; mean and SD in other units give the same standardised mean
  near(S.compute('SMN', { mi: -0.5, sdi: 1, ni: 20 }, true).yi, -g.yi, 1e-15);
  for (const k of [1e-4, 1e3]) { const s = S.compute('SMN', { mi: 0.5 * k, sdi: k, ni: 20 }, true); near(s.yi, g.yi, 1e-12); near(s.vi, g.vi, 1e-12); }
});

test('row 81: no pre-post correlation, no result (both panels refuse rather than invent one)', () => {
  const S = single(), P = prepost(), v = { m1i: 10, m2i: 8, sd1i: 4, sd2i: 4, ni: 20 };
  assert.match(refused(() => S.compute('SMCC', v)), /ri/);
  assert.match(refused(() => S.compute('MC', v)), /ri/);
  for (const m of ['SMCC', 'SMCR', 'SMCRH', 'SMCRP', 'SMCRPH', 'CLESCN', 'ROMC', 'CVRC', 'VRC'])
    assert.match(refused(() => P.compute(m, v)), /ri/, m);
  assert.ok(refused(() => P.compute('SMCC', { ...v, ri: 1.2 })));
  assert.ok(refused(() => P.compute('SMCC', { ...v, ri: NaN })));
});

test('row 91, 129: change standardised by the SD of the changes: SD_change = sqrt(s1^2 + s2^2 - 2 r s1 s2), J with n - 1 df', () => {
  const S = single(), P = prepost();
  for (const [r, want] of [[0, 2 / Math.sqrt(32)], [0.5, 0.5], [0.9, 2 / Math.sqrt(3.2)]]) {
    const v = { m1i: 10, m2i: 8, sd1i: 4, sd2i: 4, ni: 15, ri: r };
    const raw = P.compute('SMCC', v, { correct: false });
    near(raw.yi, want, 1e-12);                                 // 0.354, 0.5, 1.118: it is d_z, and the panel names it so
    near(raw.vi, 1 / 15 + want * want / 30, 1e-12);
    const cor = P.compute('SMCC', v), J = exactJ(14);          // 15 pairs: 14 df (2n - 2 = 28 would give 0.9728)
    near(J, 0.945288, 1e-5);
    near(cor.yi, J * want, 1e-10);
    near(S.compute('SMCC', v, true).yi, cor.yi, 1e-12);        // the older panel agrees
    near(S.compute('SMCC', v, true).vi, cor.vi, 1e-12);
  }
  assert.match(P.MEASURES.SMCC.label, /change-score SD/);
});

test('row 91, 92: change standardised by the time-1 SD does not move with r; its variance 2(1 - r)/n + d^2/(2n) does', () => {
  const P = prepost(), est = [], vars = [];
  for (const r of [0, 0.5, 0.9]) {
    const o = P.compute('SMCR', { m1i: 10, m2i: 8, sd1i: 4, ni: 15, ri: r }, { correct: false });
    near(o.yi, 0.5, 1e-14);
    near(o.vi, 2 * (1 - r) / 15 + 0.25 / 30, 1e-14);           // Becker (1988)
    est.push(o.yi); vars.push(o.vi);
  }
  assert.ok(vars[0] > vars[1] && vars[1] > vars[2], 'a higher correlation gives a smaller variance');
  // with equal SDs the two standardisers differ by sqrt(2 (1 - r)) exactly
  const z = P.compute('SMCC', { m1i: 10, m2i: 8, sd1i: 4, sd2i: 4, ni: 15, ri: 0.9 }, { correct: false });
  near(z.yi * Math.sqrt(2 * (1 - 0.9)), 0.5, 1e-12);
});

test('row 105: no change at all (time 1 mean = time 2 mean) gives 0 with a finite SE of 1/sqrt(n)', () => {
  const P = prepost(), S = single(), v = { m1i: 10, m2i: 10, sd1i: 4, sd2i: 5, ni: 20, ri: 0.5 };
  for (const o of [P.compute('SMCC', v), S.compute('SMCC', v, true)]) { assert.equal(o.yi, 0); near(o.sei, 1 / Math.sqrt(20), 1e-14); }
  const rs = P.compute('SMCR', v); assert.equal(rs.yi, 0); near(rs.vi, 2 * (1 - 0.5) / 20, 1e-14);
  const mc = S.compute('MC', v); assert.equal(mc.yi, 0); near(mc.vi, (16 + 25 - 2 * 0.5 * 20) / 20, 1e-12);
});

test('row 104: the change is time 1 minus time 2 in both panels and the labels say which mean is which', () => {
  const P = prepost(), S = single(), v = { m1i: 8, m2i: 10, sd1i: 4, sd2i: 4, ni: 20, ri: 0.6 };
  const a = P.compute('SMCC', v), b = S.compute('SMCC', v, true), c = S.compute('MC', v);
  assert.ok(a.yi < 0 && b.yi < 0); assert.equal(c.yi, -2);
  const m = P.compute('SMCC', { ...v, m1i: 10, m2i: 8 });
  near(m.yi, -a.yi, 1e-15); near(m.vi, a.vi, 1e-15); near(m.lb, -a.ub, 1e-15);
  // The field labels are not exported, so they are read from the two panel sources and evaluated (second review,
  // reviewer D: the earlier line matched its own fallback string and could not fail).
  const labelsOf = (file, re) => { const m = re.exec(rd(file)); assert.ok(m, file + ': label table found'); return Function('return {' + m[1] + '}')(); };
  const LP = labelsOf('effect-size-converter/prepost-escalc.js', /var LABELS = \{([\s\S]*?)\};/);
  const LS = labelsOf('effect-size-converter/parity-b3.js', /const labels = \{([\s\S]*?)\};/);
  for (const [name, L] of [['pre-post panel', LP], ['one-group panel', LS]]) {
    assert.match(L.m1i, /Time 1\b.*mean/, name); assert.match(L.m2i, /Time 2\b.*mean/, name);
    assert.match(L.sd1i, /Time 1\b.*SD/, name); assert.match(L.sd2i, /Time 2\b.*SD/, name);
    assert.doesNotMatch(L.m1i, /Time 2|post/i, name); assert.doesNotMatch(L.m2i, /Time 1|\bpre\b/i, name);
  }
  assert.match(LP.m1i, /\(pre\)/); assert.match(LP.m2i, /\(post\)/);
  // and these tables are what the panels put beside the inputs
  assert.match(rd('effect-size-converter/prepost-escalc.js'), /span\.textContent = LABELS\[k\]/);
  assert.match(rd('effect-size-converter/parity-b3.js'), /span\.textContent=labels\[k\]/);
});

test('neighbour: pre-post results do not change with the unit of the outcome (x 1e-4, x 1e3)', () => {
  const P = prepost(), S = single(), v = { m1i: 52, m2i: 47, sd1i: 9, sd2i: 11, ni: 24, ri: 0.65 };
  for (const m of ['SMCC', 'SMCR', 'SMCRH', 'SMCRP', 'SMCRPH', 'CLESCN', 'ROMC', 'CVRC', 'VRC']) {
    const base = P.compute(m, v);
    for (const k of [1e-4, 1e3]) {
      const s = P.compute(m, { m1i: 52 * k, m2i: 47 * k, sd1i: 9 * k, sd2i: 11 * k, ni: 24, ri: 0.65 });
      near(s.yi, base.yi, 1e-10); near(s.vi, base.vi, 1e-10);
    }
  }
  const mc = S.compute('MC', v);
  for (const k of [1e-4, 1e3]) {
    const s = S.compute('MC', { m1i: 52 * k, m2i: 47 * k, sd1i: 9 * k, sd2i: 11 * k, ni: 24, ri: 0.65 });
    near(s.yi / k, mc.yi, 1e-10); near(s.sei / k, mc.sei, 1e-10);
  }
});
