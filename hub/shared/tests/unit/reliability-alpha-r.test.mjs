// effect-size-converter/reliability.js (Cronbach's alpha: metafor escalc ARAW, AHW, ABT, pooled and back-transformed)
// against metafor 4.8-0 (effect-size-converter/validate/reliability-reference.R and .json).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url);
const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..');
const R = require(join(root, 'effect-size-converter', 'reliability.js'));
const ref = JSON.parse(readFileSync(join(root, 'effect-size-converter', 'validate', 'reliability-reference.json'), 'utf8'));
const rel = (a, b) => (a === b ? 0 : Math.abs(a - b) / Math.abs(b));
const studies = (set) => { const d = ref.data[set]; return d.ai.map((a, i) => ({ alpha: a, items: d.mi[i], n: d.ni[i] })); };
const mlLogLik = (yi, vi, t) => { let sw = 0, swy = 0; yi.forEach((y, i) => { sw += 1 / (vi[i] + t); swy += y / (vi[i] + t); }); const mu = swy / sw; return yi.reduce((s, y, i) => s - 0.5 * Math.log(2 * Math.PI * (vi[i] + t)) - 0.5 * (y - mu) ** 2 / (vi[i] + t), 0); };

test('reference: 29 data sets, 3 scales, 1,044 fits by metafor 4.8-0', () => {
  assert.equal(Object.keys(ref.data).length, 29); assert.equal(ref.es.length, 87); assert.equal(ref.fit.length, 1044);
  assert.equal(ref.provenance.versions.metafor, '4.8.0');
  assert.equal(ref.fit.filter((f) => f.error).length, 0);
  assert.equal(ref.fit.filter((f) => f.firsterror).length, 8);      // Fisher scoring failed even with tight settings; refitted with half steps
});

test('escalc: yi, vi and the back-transformed study intervals equal R', () => {
  let n = 0, worst = 0, ci = 0;
  for (const e of ref.es) {
    const d = ref.data[e.set], A = R.analyse(studies(e.set), { measure: e.measure, method: 'EE' });
    [].concat(e.yi).forEach((y, i) => {
      const r = R.escalc(e.measure, d.ai[i], d.mi[i], d.ni[i]); n++;
      worst = Math.max(worst, rel(r.yi, y), rel(r.vi, [].concat(e.vi)[i]));
      ci = Math.max(ci, Math.abs(A.rows[i].lower - [].concat(e.cilb)[i]), Math.abs(A.rows[i].upper - [].concat(e.ciub)[i]));
    });
  }
  console.log(`escalc: ${n} study values, largest relative difference ${worst.toExponential(1)}; interval limits within ${ci.toExponential(1)}`);
  assert.equal(n, 1101); assert.ok(worst < 1e-13); assert.ok(ci < 1e-8);
});

test('pooled coefficient, interval, heterogeneity, weights and prediction interval equal R in every fit but four', () => {
  const W = { mu: 0, se: 0, tau2: 0, Q: 0, Qp: 0, I2: 0, alpha: 0, pi: 0, piZ: 0, w: 0 }; let n = 0; const off = [];
  for (const f of ref.fit) {
    const A = R.analyse(studies(f.set), { measure: f.measure, method: f.method, knha: f.test === 'knha', level: f.level }), p = A.pooled;
    const u = Math.sqrt(A.rows.reduce((a, r) => a + r.vi, 0) / A.k);          // a typical standard error: the unit of the scale
    if (f.method === 'EE' && f.test === 'knha') { assert.equal(p.knha, false); continue; }   // the page does not apply Knapp-Hartung to equal effects
    if (Math.abs(p.tau2 - f.tau2) / (u * u) > 1e-6) { off.push({ f, A }); continue; }
    n++;
    W.mu = Math.max(W.mu, Math.abs(p.mu - f.mu) / u); W.se = Math.max(W.se, Math.abs(p.se - f.se) / u); W.tau2 = Math.max(W.tau2, Math.abs(p.tau2 - f.tau2) / (u * u));
    W.Q = Math.max(W.Q, Math.abs(p.Q - f.Q) / (1 + f.Q)); if (f.Qp > 1e-290) W.Qp = Math.max(W.Qp, rel(p.Qp, f.Qp)); if (f.method !== 'EE') W.I2 = Math.max(W.I2, Math.abs(p.I2 - f.I2));
    // metafor's transf.iahw and transf.iabt return 0 for every value below 0, although alpha can be negative; the page
    // returns the inverse itself. Both sides are floored at 0 here; the next test counts where that mattered.
    const lo = (x) => (f.measure === 'ARAW' ? x : Math.max(0, x)), up = (x) => Math.min(1, lo(x));
    W.alpha = Math.max(W.alpha, Math.abs(lo(p.alpha) - f.alpha), Math.abs(lo(p.alphaLower) - f.alphalb), Math.abs(up(p.alphaUpper) - up(f.alphaub)));
    if (f.method !== 'EE') {
      W.pi = Math.max(W.pi, Math.abs(lo(p.alphaPiLower) - f.pitlb), Math.abs(up(p.alphaPiUpper) - up(f.pitub)));
      // with the Knapp-Hartung test metafor's own predict() uses the same t quantile
      if (f.test === 'knha') W.piZ = Math.max(W.piZ, Math.abs(lo(p.alphaPiLower) - f.pilb), Math.abs(up(p.alphaPiUpper) - up(f.piub)));
      else assert.ok(f.pilb >= lo(p.alphaPiLower) - 1e-9 && up(f.piub) <= up(p.alphaPiUpper) + 1e-9, 'the normal-quantile interval of predict() lies inside the t interval');
    }
    A.rows.forEach((r, i) => { W.w = Math.max(W.w, Math.abs(r.weight - f.weights[i])); });
  }
  console.log(`pooled: ${n} fits; mean ${W.mu.toExponential(1)}, SE ${W.se.toExponential(1)}, tau2 ${W.tau2.toExponential(1)} (units of a typical SE); Q ${W.Q.toExponential(1)}, Q p-value ${W.Qp.toExponential(1)}, I2 ${W.I2.toExponential(1)} points; alpha and its limits ${W.alpha.toExponential(1)}; prediction limits ${W.pi.toExponential(1)}; weights ${W.w.toExponential(1)} points`);
  assert.equal(n, 1044 - 87 - 4);          // 87 equal-effects fits with Knapp-Hartung are not compared
  assert.ok(W.mu < 1e-7 && W.se < 1e-7 && W.tau2 < 1e-6 && W.Q < 1e-10 && W.Qp < 1e-8 && W.I2 < 1e-5 && W.alpha < 1e-7 && W.pi < 1e-7 && W.piZ < 1e-7 && W.w < 1e-5);
  // the four: maximum likelihood on one data set (one study with n = 20,000), where metafor stops at tau2 = 0
  assert.deepEqual(off.map((o) => [o.f.set, o.f.measure, o.f.method].join(' ')).sort(), ['sim21 ABT ML', 'sim21 ABT ML', 'sim21 AHW ML', 'sim21 AHW ML']);
  for (const { f, A } of off) {
    const yi = A.rows.map((r) => r.yi), vi = A.rows.map((r) => r.vi);
    assert.equal(f.tau2, 0); assert.ok(A.pooled.tau2 > 0);
    const gain = mlLogLik(yi, vi, A.pooled.tau2) - mlLogLik(yi, vi, 0);
    assert.ok(Math.abs(mlLogLik(yi, vi, 0) - f.ll) < 1e-9, 'the likelihood here is the one metafor reports');
    assert.ok(gain > 1.1, 'the page estimate has the higher likelihood (by ' + gain + ')');
  }
});

test('negative alpha: the page inverts the transformation, metafor prints 0', () => {
  let floored = 0;
  for (const f of ref.fit) {
    if (f.measure === 'ARAW' || (f.method === 'EE' && f.test === 'knha')) continue;
    const p = R.analyse(studies(f.set), { measure: f.measure, method: f.method, knha: f.test === 'knha', level: f.level }).pooled;
    for (const [mine, theirs] of [[p.alpha, f.alpha], [p.alphaLower, f.alphalb], [p.alphaPiLower, f.pitlb]]) if (mine < -1e-12) { floored++; assert.equal(theirs, 0); }
  }
  const neg = ref.fit.find((f) => f.set === 'negative' && f.measure === 'ABT' && f.method === 'REML' && f.test === 'z' && f.level === 0.95);
  const A = R.analyse(studies('negative'), { measure: 'ABT', method: 'REML' });
  assert.equal(neg.alphalb, 0); assert.ok(A.pooled.alphaLower < -0.05);
  assert.ok(Math.abs(R.back('ABT', neg.cilb) - A.pooled.alphaLower) < 1e-9);       // the inverse of metafor's own limit on the analysis scale
  assert.ok(A.rows[0].alphaLower < A.rows[0].alpha && A.rows[0].alpha === -0.3);
  console.log(`negative values: metafor prints 0 for ${floored} pooled estimates or limits that are below 0`);
  assert.ok(floored > 20);
});

test('metafor with its default settings: fails or stops early where the page does not', () => {
  const failed = ref.fit.filter((f) => f.defaulterror), early = ref.fit.filter((f) => f.defaulttau2 !== undefined && f.tau2 > 0 && Math.abs(f.defaulttau2 - f.tau2) / f.tau2 > 1e-4);
  assert.equal(failed.length, 12);
  for (const f of failed) { assert.equal(f.set, 'sim17'); assert.equal(f.method, 'REML'); assert.match(f.defaulterror, /Fisher scoring algorithm did not converge/); }
  const worst = early.reduce((a, f) => Math.max(a, Math.abs(f.defaulttau2 - f.tau2) / f.tau2), 0), pm = early.filter((f) => f.method === 'PM').length;
  console.log(`metafor defaults: ${failed.length} REML fits stop with an error; in ${early.length} fits (${pm} Paule-Mandel) tau2 differs from the converged value by more than 0.01%, at most ${(100 * worst).toFixed(1)}%`);
  assert.ok(early.length > 150 && pm > 60);
  const b = ref.fit.find((f) => f.set === 'bonett2010' && f.measure === 'ARAW' && f.method === 'PM' && f.test === 'z');
  assert.ok(Math.abs(b.defaulttau2 / b.tau2 - 1) > 0.05);   // Bonett's own example: 6% off with the default tolerance
  const A = R.analyse(studies('bonett2010'), { measure: 'ARAW', method: 'PM' });
  assert.ok(Math.abs(A.pooled.tau2 / b.tau2 - 1) < 1e-8);
});

test('inputs without a valid variance are refused; escalc returns NA, 0 or a number there', () => {
  const p = (tag, m) => ref.probe.find((q) => q.probe === tag && q.measure === m);
  assert.equal(p('n = 2', 'ARAW').vi, null); assert.ok(p('n = 2', 'AHW').vi > 0); assert.equal(p('n = 1', 'AHW').vi, 0); assert.equal(p('n = 1', 'ARAW').vi, null);
  assert.equal(p('alpha = 1', 'ARAW').vi, 0); assert.equal(p('alpha = 1', 'ABT').yi, null);
  assert.ok(p('fractional items', 'ABT').vi > 0); assert.ok(p('fractional n', 'ABT').vi > 0);
  for (const m of ['ARAW', 'AHW', 'ABT']) {
    assert.throws(() => R.escalc(m, 0.8, 5, 2), /at least 3/); assert.throws(() => R.escalc(m, 0.8, 5, 1), /at least 3/);
    assert.throws(() => R.escalc(m, 1, 5, 50), /exactly 1/); assert.throws(() => R.escalc(m, 1.2, 5, 50), /above 1/);
    assert.throws(() => R.escalc(m, 0.8, 1, 50), /items must be a whole number of at least 2/); assert.throws(() => R.escalc(m, 0.8, 2.5, 50), /items must be a whole number/);
    assert.throws(() => R.escalc(m, 0.8, 5, 50.5), /participants must be a whole number/); assert.throws(() => R.escalc(m, NaN, 5, 50), /alpha must be a number/);
    const neg = p('alpha = -3', m), r = R.escalc(m, -3, 5, 50);        // a negative alpha is legitimate
    assert.ok(rel(r.yi, neg.yi) < 1e-14 && rel(r.vi, neg.vi) < 1e-14);
    assert.match(p('alpha above 1', m).error, /alpha values are > 1/); assert.match(p('one item', m).error, /mi values are < 2/);
  }
  assert.throws(() => R.escalc('XYZ', 0.8, 5, 50), /Unknown measure/);
  assert.throws(() => R.analyse(studies('bonett2010'), { level: 95 }), /confidence level/);
  assert.throws(() => R.analyse([], {}), /at least one study/);
});

test('back-transformation, parser, one study, CSV and R code', () => {
  for (const a of [-0.5, 0, 0.3, 0.9, 0.999]) for (const m of ['ARAW', 'AHW', 'ABT']) assert.ok(Math.abs(R.back(m, R.escalc(m, a, 6, 80).yi) - a) < 1e-14);
  const s = R.parse('study, alpha, items, n\n"Smith, J. (2001)", 0.81, 10, 120\n# comment\n\nB; .9; 12; 60');
  assert.deepEqual(s, [{ study: 'Smith, J. (2001)', alpha: 0.81, items: 10, n: 120 }, { study: 'B', alpha: 0.9, items: 12, n: 60 }]);
  assert.throws(() => R.parse('A, 0.8, 10'), /Line 1 needs four fields/);
  assert.throws(() => R.parse('A, 0,8, 10, 50'), /Line 1 has 5 fields/);      // a decimal comma is refused at parsing
  assert.throws(() => R.parse('Smith, 0.8, ten\nB, 0.9, 12, 60'), /Line 1 needs four fields/);      // a first row with a digit is data, not a header
  assert.throws(() => R.parse('Smith, 0.8, ten'), /Line 1 needs four fields/);
  assert.throws(() => R.parse('A, 0.8, ten, 50'), /the number of items \("ten"\) is not a number/);
  assert.equal(R.EXAMPLE.length, 9);
  assert.deepEqual(R.EXAMPLE.map((r) => r[1]), ref.data.bonett2010.ai); assert.deepEqual(R.EXAMPLE.map((r) => r[3]), ref.data.bonett2010.ni);
  const one = R.analyse([{ study: 'A', alpha: 0.8, items: 10, n: 50 }], {});
  assert.equal(one.pooled, null); assert.match(one.notes[0], /pooling needs at least 2 studies/);
  const A = R.analyse(R.parse(R.EXAMPLE.map((r) => r.join(', ')).join('\n')), { measure: 'AHW', method: 'DL', knha: true, level: 0.9 });
  const csv = R.toCSV(A).trim().split('\r\n');
  assert.equal(csv.length, 11); assert.equal(Number(csv[10].split(',')[2]), A.pooled.alpha);
  const code = R.rScript(A);
  assert.match(code, /escalc\(measure = "AHW", ai = ai, mi = mi, ni = ni, data = dat\)/); assert.match(code, /rma\(yi, vi, data = dat, method = "DL", test = "knha", level = 90\)/); assert.match(code, /transf = transf\.iahw/);
  const raw = R.analyse(studies('near1'), { measure: 'ARAW' });
  assert.ok(raw.rows.every((r) => r.alphaUpper <= 1));
});

test('a first study with NA values is data, not a header: refused with the field named', () => {
  assert.throws(() => R.parse('Study 1, NA, NA, 100\nStudy 2, 0.8, 10, 50'), /Line 1: alpha \("NA"\) is not a number/);
  assert.throws(() => R.parse('Study 1, NA, NA, NA\nStudy 2, 0.8, 10, 50'), /Line 1: alpha \("NA"\) is not a number/);
  assert.throws(() => R.parse('Study 1, NA\nStudy 2, 0.8, 10, 50'), /Line 1/);
  assert.equal(R.parse('study, alpha, items, n\nStudy 2, 0.8, 10, 50').length, 1);   // a real header is still skipped
});

test('the R code computes the prediction interval the way the page does (t with k - 1 df), not predict()\'s normal quantile', () => {
  const A = R.analyse(R.parse('A,0.97,5,15\nB,0.95,5,20\nC,0.98,6,12\nD,0.9,5,25'), { measure: 'ARAW', method: 'DL' });
  const code = R.rScript(A);
  assert.match(code, /qt\(1 - \(1 - 0\.95\) \/ 2, df = res\$k - 1\)/);
  assert.match(code, /sqrt\(res\$tau2 \+ res\$se\^2\)/);
});

test('an upper limit cut at 1 is disclosed, for the pooled interval and the prediction interval too', () => {
  const A = R.analyse(R.parse('A,0.97,5,15\nB,0.95,5,20\nC,0.98,6,12\nD,0.9,5,25'), { measure: 'ARAW', method: 'DL' });
  assert.ok(A.pooled.piUpper > 1 && A.pooled.alphaPiUpper === 1);
  assert.ok(A.notes.some((s) => /prediction interval.*passes 1.*cut at 1/.test(s)), A.notes.join(' | '));
});

test('the R code back-transforms the prediction interval without metafor\'s cut at 0 (transf.iabt/iahw return 0 below 0, the page shows the negative limit)', () => {
  const S = 'A,0.97,5,15\nB,0.95,5,20\nC,0.98,6,12\nD,0.9,5,25';
  const abt = R.rScript(R.analyse(R.parse(S), { measure: 'ABT', method: 'DL' }));
  assert.doesNotMatch(abt, /sort\(transf\.iabt\(pi\)\)/);
  assert.match(abt, /1 - exp\(-pi\)/);
  const ahw = R.rScript(R.analyse(R.parse(S), { measure: 'AHW', method: 'DL' }));
  assert.doesNotMatch(ahw, /sort\(transf\.iahw\(pi\)\)/);
  assert.match(ahw, /1 - \(1 - pi\)\^3/);
});

test('parse: a line with more than four fields is refused unless the name is quoted (decimal comma misread)', () => {
  assert.throws(() => R.parse('A, 1,0, 10, 50'), /Line 1.*(decimal point|four fields)/);
  const q = R.parse('"A, 1", 0.8, 10, 50');
  assert.equal(q.length, 1); assert.equal(q[0].study, 'A, 1'); assert.equal(q[0].alpha, 0.8); assert.equal(q[0].items, 10); assert.equal(q[0].n, 50);
  assert.equal(R.parse('A, 0.8, 10, 50')[0].alpha, 0.8);
});
