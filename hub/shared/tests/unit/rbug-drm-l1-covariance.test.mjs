// dosresmeta 2.2.0 register, topic Covariance (lane l1): I006 (Hamling returns negative counts without a
// warning), I055 (counts never validated), I092/I093 (Greenland-Longnecker stopping rule), I094/I095 (study
// type not validated; only the first row's type used), and pseudo-count recovery for the designs where the
// engine is right today. Reference values are exact (crude counts in must come back; closed forms), not
// dosresmeta output. Known and deliberately NOT pinned here, because the lead is changing them: GL "ci" and
// Hamling "ir"/"ci" (register I002, I001), which do not return crude counts.
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadEngine, loadParse, EXAMPLE, edit } from './helpers/rbug-drm-l1.mjs';

const DR = loadEngine(), I = DR._internal, parse = loadParse();
const COHORTS = { // cases, n (people, or person-time for rates; cases + controls for case-control)
  'low risk, 3 levels': [[10, 18, 27], [1000, 1200, 900]], 'low risk, 6 levels': [[10, 14, 18, 25, 30, 41], [1000, 1100, 900, 1000, 800, 1200]],
  'mid risk, 4 levels': [[50, 70, 96, 120], [500, 520, 480, 500]], 'high risk, 3 levels': [[40, 60, 90], [100, 120, 150]],
  'high risk, 5 levels': [[40, 55, 60, 81, 90], [100, 110, 100, 130, 120]], 'very high risk, 3 levels': [[70, 96, 135], [100, 120, 150]],
  '2 levels, high risk': [[40, 75], [100, 150]], '2 levels, low risk': [[10, 27], [1000, 900]],
};
const term = (type, a, n) => (type === 'cc' ? 1 / a + 1 / (n - a) : type === 'ci' ? 1 / a - 1 / n : 1 / a);
function crude(type, A, N) { // crude log relative risks and their exact variances
  const eff = (k) => (type === 'cc' ? A[k] / (N[k] - A[k]) : A[k] / N[k]);
  return A.map((a, k) => ({ dose: k * 10, cases: a, n: N[k], y: k ? Math.log(eff(k) / eff(0)) : 0, v: k ? term(type, a, N[k]) + term(type, A[0], N[0]) : 0 }));
}

for (const [type, covariance] of [['cc', 'gl'], ['ir', 'gl'], ['cc', 'h']]) {
  test(`pseudo-counts: crude ${type} data through ${covariance === 'gl' ? 'Greenland-Longnecker' : 'Hamling'} gives the crude counts and the exact covariance`, () => {
    for (const [name, [A, N]] of Object.entries(COHORTS)) for (const reversed of [false, true]) {
      const L = crude(type, A, N); if (reversed) L.reverse();
      const P = Array.from((covariance === 'gl' ? I.grlCounts : I.hamlingCounts)(L, type));
      // measured: at most 1e-15 relative for GL and 5e-16 for Hamling cc
      P.forEach((p, k) => { assert.ok(Math.abs(p.A - L[k].cases) < 1e-9 * L[k].cases, `${name}: cases row ${k + 1} ${p.A} v ${L[k].cases}`); assert.ok(Math.abs(p.N - L[k].n) < 1e-9 * L[k].n, `${name}: n row ${k + 1}`); });
      // exact covariance of two log relative risks sharing a reference group: the reference group's own term
      const S = I.covarLogRR(L, type, covariance), s0 = term(type, A[0], N[0]), nr = L.filter((l) => l.v !== 0);
      for (let a = 0; a < S.length; a++) for (let b = 0; b < S.length; b++) assert.ok(Math.abs(S[a][b] - (a === b ? nr[a].v : s0)) < 1e-9 * s0, `${name}: covariance [${a},${b}] ${S[a][b]}`);
    }
  });
}

test('I006 Hamling counts that come out negative are refused, with the study and the row (oc_breast study 17)', () => {
  // dosresmeta::hamling returns cases 666.2/5685.3/-1206.1/-1579.0/35.9 for these rows without a warning,
  // and the fit then stops with "the leading minor of order 2 is not positive" (R 4.5.1, lane l1).
  const paul = ['17, 0, 123, 402, 0, , cc', '17, 1, 107, 296, 0.0953101798043249, 0.0465114558818641, cc', '17, 3.5, 92, 336, -0.174353387144778, 0.0300472448946616, cc',
    '17, 7.5, 48, 193, -0.27443684570176, 0.0340647567194605, cc', '17, 12, 63, 193, 0, 0.194427055307792, cc'];
  const counts = Array.from(I.hamlingCounts(parse(paul.join('\n'), 'h')[0].rows.map((r) => ({ dose: r.dose, cases: r.cases, n: r.n, y: r.logrr, v: r.se ? r.se * r.se : 0 })), 'cc'));
  assert.ok(counts.some((p) => p.A < 0), 'the plant: Hamling does return negative cases here');
  for (const opts of [{}, { proc: '1stage' }, { method: 'fixed' }, { model: 'quadratic', proc: '1stage', method: 'fixed' }]) {
    const alone = DR.fitDR(parse(paul.join('\n'), 'h'), { covariance: 'h', ...opts });
    assert.equal(alone.ok, false); assert.match(alone.error, /^study 17: covariance reconstruction failed at row 3 \(invalid reconstructed cases or n\)/);
    const withOthers = DR.fitDR(parse(EXAMPLE.concat(paul).join('\n'), 'h'), { covariance: 'h', ...opts });
    assert.equal(withOthers.ok, false, 'the other six studies are not pooled without it'); assert.match(withOthers.error, /^study 17: /);
    assert.equal(withOthers.coef, undefined);
  }
  // the same rows are fitted under Greenland-Longnecker and independent covariance
  for (const covariance of ['gl', 'indep']) assert.equal(DR.fitDR(parse(paul.join('\n'), covariance), { covariance }).ok, true);
});

test('I055 the page refuses impossible counts with the row, the study and the field', () => {
  const bad = (i, f, cov) => { try { parse(edit(EXAMPLE, i, f).join('\n'), cov); return null; } catch (e) { return e.message; } };
  for (const cov of ['gl', 'h']) {
    assert.match(bad(2, (p) => { p[2] = '-5'; }, cov), /^Row 3 \(study 1\), cases: must be non-negative/);
    assert.match(bad(2, (p) => { p[2] = '999'; }, cov), /^Row 3 \(study 1\), cases: must not exceed n for cc/);
    assert.match(bad(19, (p) => { p[2] = '999'; }, cov), /^Row 20 \(study 5\), cases: must not exceed n for ci/);
    assert.match(bad(2, (p) => { p[3] = '0'; }, cov), /^Row 3 \(study 1\), n: must be greater than 0/);
    assert.match(bad(2, (p) => { p[2] = ''; }, cov), /^Row 3 \(study 1\), cases: a number is required/);
    assert.match(bad(2, (p) => { p[3] = ''; }, cov), /^Row 3 \(study 1\), n: a number is required/);
    assert.match(bad(2, (p) => { p[2] = 'NA'; }, cov), /^Row 3 \(study 1\), cases: enter a finite number; found "NA"/);
  }
  // independent covariance does not use the counts: blanks are allowed and the fit does not depend on them
  const a = DR.fitDR(parse(EXAMPLE.join('\n'), 'indep'), { covariance: 'indep' }), b = DR.fitDR(parse(EXAMPLE.map((l, i) => edit(EXAMPLE, i, (p) => { p[2] = ''; p[3] = ''; })[i]).join('\n'), 'indep'), { covariance: 'indep' });
  assert.equal(b.ok, true, b.error); assert.equal(a.coef[0], b.coef[0]);
});

test('I055 zero cells: Greenland-Longnecker refuses the whole analysis by study; nothing is dropped or corrected in silence', () => {
  const zeroNonRef = parse(edit(EXAMPLE, 2, (p) => { p[2] = '0'; }).join('\n')), zeroRef = parse(edit(EXAMPLE, 0, (p) => { p[2] = '0'; }).join('\n'), 'h');
  for (const opts of [{}, { proc: '1stage', method: 'fixed' }, { model: 'quadratic' }]) {
    const r = DR.fitDR(zeroNonRef, { covariance: 'gl', ...opts });
    assert.equal(r.ok, false); assert.match(r.error, /^study 1: zero cases prevent Greenland-Longnecker/); assert.match(r.error, /not fitted and the study was not dropped/);
  }
  const h = DR.fitDR(zeroRef, { covariance: 'h' });
  assert.equal(h.ok, false); assert.match(h.error, /^study 1: zero cases prevent Hamling reference-cell/);
  // the older linear-trend path would drop such a study without a word; the page calls fitDR first (analyse()),
  // so Paule-Mandel and DerSimonian-Laird never reach it with a zero cell
  const old = DR.fit(zeroNonRef.map((s) => s.rows), { method: 'DL' });
  assert.equal(old.k, 5, 'DR.fit alone pools five of the six studies');
  assert.equal(DR.fitDR(zeroNonRef, { covariance: 'gl', method: 'fixed' }).ok, false, 'the gate the page applies first');
});

test('I092/I093 the Greenland-Longnecker stopping rule: known size of what dosresmeta\'s tolerance leaves', () => {
  // dosresmeta stops when the squared step of the non-reference cases is below 1e-5 and returns the reference
  // cell from the step before. The engine keeps that rule (agreement with dosresmeta). Worst study of 30,000
  // simulated (lane l1): reconstructed cases sum to 523.005 where the study has 523 (R: same), and the
  // study's slope sits 0.022 standard errors from the slope with the equations solved to 1e-10.
  const L = [[4, 108, 0, 0], [219, 541, 3.1249543713856527, 0.040333874039351944], [132, 271, 3.5094882755090158, 0.10889894685707988], [168, 524, 2.4700312659510533, 0.186730875428766]]
    .map(([cases, n, y, v], k) => ({ dose: k, cases, n, y, v, ref: k === 0 }));
  const total = Array.from(I.grlCounts(L, 'cc')).reduce((s, p) => s + p.A, 0);
  assert.ok(Math.abs(total - 523) < 0.01, `cases sum to ${total}`);
  const engine = DR.fitDR([{ id: 'S', rows: L.map((l) => ({ dose: l.dose, cases: l.cases, n: l.n, logrr: l.y, se: l.v ? Math.sqrt(l.v) : null, type: 'cc' })) }], {});
  const tight = DR._studySlope(L, 'cc'); // the older path iterates the same equations to a squared step of 1e-10
  assert.ok(Math.abs(engine.coef[0] - tight.beta) / Math.sqrt(tight.varBeta) < 0.03, 'within 0.03 standard errors');
  // on the page example the two differ by less than 1e-6 standard errors
  const st = parse(EXAMPLE.join('\n')), per = DR.fitDR(st, { method: 'fixed' }).perStudy, old = DR.fit(st.map((s) => s.rows), { method: 'FE' }).perStudy;
  per.forEach((p, i) => assert.ok(Math.abs(p.beta[0] - old[i].beta) / Math.sqrt(old[i].varBeta) < 1e-6, `study ${i + 1}`));
});

test('I094/I095 the page validates the study type and refuses mixed types within a study', () => {
  const msg = (lines) => { try { parse(lines.join('\n')); return null; } catch (e) { return e.message; } };
  assert.match(msg(edit(EXAMPLE, 2, (p) => { p[6] = 'xx'; })), /^Row 3 \(study 1\), type: use cc, ir or ci\./);
  assert.match(msg(edit(EXAMPLE, 0, (p) => { p[6] = '1'; })), /^Row 1 \(study 1\), type: use cc, ir or ci\./);
  assert.match(msg(edit(EXAMPLE, 2, (p) => { p[6] = 'ir'; })), /^Row 3 \(study 1\), type: must be the same throughout this study\./); // dosresmeta: identical result, no message
  // upper case is read as the same type, not as an unknown one
  const upper = DR.fitDR(parse(EXAMPLE.map((l) => l.replace(/cc$/, 'CC').replace(/ci$/, 'Ci')).join('\n')), {}), base = DR.fitDR(parse(EXAMPLE.join('\n')), {});
  assert.equal(upper.coef[0], base.coef[0]);
});
