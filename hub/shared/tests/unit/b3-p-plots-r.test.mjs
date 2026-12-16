// p-curve/p-plots.js against R: metap 1.14 albatros() and schweder() (p-curve/validate/p-plots-reference.R, .json), and the
// worked number of Harrison et al. 2017 (doi 10.1002/jrsm.1239) for the two-sided form.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url);
const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..');
const P = require(join(root, 'p-curve', 'p-plots.js'));
const ref = JSON.parse(readFileSync(join(root, 'p-curve', 'validate', 'p-plots-reference.json'), 'utf8'));
const rl = (a, b) => (a === b ? 0 : Math.abs(a - b) / Math.max(Math.abs(a), Math.abs(b), 1e-300));
const optsOf = (c) => ({ yscale: c.yscale, xlimit: c.xlimit, ylimit: c.ylimit, type: ['smd', 'or', 'corr'].includes(c.type) ? c.type : null, contvals: c.contvals });
const alb = (id) => ref.albatross.find((c) => c.id === id);

test('reference: metap 1.14, 24 albatros calls and 70 schweder calls', () => {
  assert.match(ref.provenance.versions.metap, /^1\.14/); assert.equal(ref.albatross.length, 24); assert.equal(ref.schweder.length, 70);
  assert.equal(ref.albatross.filter((c) => c.real && !c.real.error).length, 18);
});

test('albatross: limits, points, tick positions and labels and contour knots equal metap in all 18 calls it completes', () => {
  let n = 0, knots = 0; const w = { lims: 0, pts: 0, ticks: 0, knots: 0 };
  for (const c of ref.albatross) { if (c.error || c.real.error) continue; n++;
    const r = P.albatross(c.p, c.n, optsOf(c));
    assert.deepEqual(r.validp, c.validp, c.id); assert.deepEqual(r.validn.map((x) => (Number.isNaN(x) ? null : x)), c.validn, c.id);
    assert.deepEqual(c.real.xlims, c.xlims); assert.deepEqual(c.real.ylims, c.ylims);               // the intercepted run is the real one
    w.lims = Math.max(w.lims, rl(r.xlims[0], c.xlims[0]), rl(r.xlims[1], c.xlims[1]), rl(r.ylims[0], c.ylims[0]), rl(r.ylims[1], c.ylims[1]));
    const ok = c.validn.map((x, i) => i).filter((i) => c.validn[i] !== null); assert.equal(r.points.length, ok.length, c.id);
    r.points.forEach((q, i) => { w.pts = Math.max(w.pts, Math.abs(q.x - c.points.x[ok[i]]), rl(q.y, c.points.y[ok[i]])); });
    assert.deepEqual(r.xticks.map((t) => t.label), c.axis1.labels, c.id); assert.deepEqual(r.yticks.map((t) => t.label), c.axis2.labels, c.id);
    r.xticks.forEach((t, i) => { w.ticks = Math.max(w.ticks, Math.abs(t.at - c.axis1.at[i])); }); r.yticks.forEach((t, i) => { w.ticks = Math.max(w.ticks, rl(t.at, c.axis2.at[i])); });
    assert.equal(r.contours.length, c.contours.length, c.id);
    r.contours.forEach((k, i) => { assert.deepEqual(k.knots.p.map((v) => Number(v.toPrecision(15))), c.contours[i].knotsP.map((v) => Number(v.toPrecision(15)))); k.knots.n.forEach((v, j) => { knots++; w.knots = Math.max(w.knots, rl(v, c.contours[i].knotsN[j])); }); });
  }
  assert.equal(n, 18); assert.ok(knots > 250, String(knots));
  assert.ok(w.lims < 1e-15, 'limits ' + w.lims); assert.ok(w.pts < 2e-15, 'points ' + w.pts); assert.ok(w.ticks < 1e-15, 'ticks ' + w.ticks); assert.ok(w.knots < 1e-14, 'knots ' + w.knots);
});

test('a p-value of exactly 0 or 1: metap stops in all 5 calls ("\'x\' and \'y\' lengths differ"), the page leaves that study out and plots the rest', () => {
  const stopped = ref.albatross.filter((c) => c.real && c.real.error === "'x' and 'y' lengths differ"); assert.equal(stopped.length, 5);
  for (const c of stopped) { assert.ok(c.p.some((v) => v === 0 || v === 1), c.id);
    const r = P.albatross(c.p, c.n, optsOf(c)), expect = c.p.map((v, i) => i).filter((i) => c.p[i] > 0 && c.p[i] < 1 && c.n[i] >= 2);
    assert.deepEqual(r.points.map((q) => q.study), expect, c.id); assert.equal(r.metapStops, true); assert.match(r.notes.join(' '), /metap::albatros\(\) stops here/); assert.match(r.notes.join(' '), /not plotted/); }
  // and every call without such a value runs in R
  for (const c of ref.albatross) if (!c.error && !c.p.some((v) => v === 0 || v === 1)) assert.ok(!c.real.error, c.id);
  // a sample size below 2 alone is dropped by both
  const c = alb('n = 1 with a valid p, nothing removed'); assert.deepEqual(c.validn, [50, null, 80, 30]); const r = P.albatross(c.p, c.n, {}); assert.equal(r.points.length, 3); assert.equal(r.metapStops, false); assert.match(r.notes.join(' '), /sample size below 2 is not plotted/);
});

test('contours: metap draws a spline through 4 to 12 exact points; between p = 0.05 and 0.4 that curve is up to 35% off in sample size, the page is exact everywhere', () => {
  const inv = { sqrt: (y) => y * y, classic: (y) => Math.pow(10, Math.sqrt(y)), n: (y) => y }; let worst = 0, worstBelow = 0, n = 0, curves = 0;
  for (const c of ref.albatross) { if (c.error || !c.contours.length) continue;
    const r = P.albatross(c.p, c.n, optsOf(c));
    c.contours.forEach((rc, i) => { curves++; assert.equal(rc.x.length, 101);
      rc.x.forEach((x, j) => { const p = Math.pow(10, -x); if (p > 0.4) return; const exact = P.contourN(c.type, p, rc.value, 'one'); if (exact < 5 || !(rc.y[j] > 0)) return;   // sizes of 5 or more: below that the classic scale exaggerates
        const d = Math.abs(inv[c.yscale](rc.y[j]) - exact) / exact; n++; if (p > 0.05) worst = Math.max(worst, d); else worstBelow = Math.max(worstBelow, d); });
      // the page's own curve is the formula at each of its positions
      r.contours[i].points.forEach((q) => { assert.ok(rl(q.n, P.contourN(c.type, q.p, rc.value, 'one')) < 1e-15); assert.ok(Math.abs(q.x - P.xtrans(q.p)) < 1e-12); }); });
  }
  assert.ok(curves >= 40 && n > 2000, `${curves} ${n}`);
  assert.ok(worst > 0.3 && worst < 0.4, 'between knots above 0.05: ' + worst); assert.ok(worstBelow < 0.05, 'below 0.05: ' + worstBelow);
});

test('contour formulas: metap\'s three, the worked number of Harrison et al. (SMD 0.1, two-sided P 0.05: 1539 participants), and equation 7', () => {
  const z = 1.959963984540054;
  assert.equal(Math.round(P.contourN('smd', 0.05, 0.1, 'two')), 1539);
  assert.ok(rl(P.contourN('smd', 0.025, 0.5, 'one'), z * z * 8.25 / 0.5) < 1e-13);
  assert.ok(rl(P.contourN('or', 0.025, 2, 'one'), z * z * (8 * Math.PI ** 2 + 3 * Math.log(2) ** 2) / (6 * Math.log(2) ** 2)) < 1e-13);
  assert.ok(rl(P.contourN('corr', 0.025, 0.3, 'one'), z * z / Math.atanh(0.3) ** 2 + 3) < 1e-13);
  assert.ok(rl(P.contourN('beta', 0.05, 0.3, 'two'), z * z * (2 - 0.09) / 0.18) < 1e-13);
  // the same contour for an effect and its mirror image
  assert.equal(P.contourN('smd', 0.01, -0.5, 'one'), P.contourN('smd', 0.01, 0.5, 'one')); assert.ok(rl(P.contourN('or', 0.01, 0.5, 'one'), P.contourN('or', 0.01, 2, 'one')) < 1e-14);
  assert.throws(() => P.albatross([0.1, 0.2], [20, 30], { type: 'or', contvals: [1] }), (e) => e.refusal === true && /not a possible odds ratio/.test(e.message));
  assert.throws(() => P.albatross([0.1, 0.2], [20, 30], { type: 'corr', contvals: [1.2] }), (e) => e.refusal === true);
  assert.throws(() => P.albatross([0.1, 0.2], [20, 30], { type: 'rr', contvals: [1.2] }), (e) => e.refusal === true && /smd, or, corr or beta/.test(e.message));
});

test('two-sided p-values with a direction: positions, ticks and contours as in the paper', () => {
  const r = P.albatross([0.05, 0.3, 0.001, 0], [100, 40, 400, 50], { sided: 'two', sign: [1, -1, 1, 1], type: 'smd', contvals: [0.2] });
  assert.deepEqual(r.xlims, [-3, 3]); assert.equal(r.points.length, 3); assert.ok(Math.abs(r.points[0].x - Math.log10(20)) < 1e-15); assert.ok(r.points[1].x < 0); assert.equal(r.points[2].x, 3);
  assert.deepEqual(r.xticks.map((t) => t.label), ['0.05', '0.01', '0.001', 'null', '0.05', '0.01', '0.001']); assert.equal(r.metapStops, false);
  const c = r.contours[0]; assert.equal(c.knots, null); assert.ok(c.points[0].n < 1); c.points.forEach((q) => assert.ok(rl(q.n, P.contourN('smd', q.p, 0.2, 'two')) < 1e-15));
  // a two-sided p is the one-sided plot at p / 2: same sample size on the contour
  assert.ok(rl(P.contourN('smd', 0.02, 0.2, 'two'), P.contourN('smd', 0.01, 0.2, 'one')) < 1e-15);
  assert.throws(() => P.albatross([0.05, 0.3], [100, 40], { sided: 'two' }), (e) => e.refusal === true && /direction/.test(e.message));
});

test('albatross refusals', () => {
  const R = (p, n, o, re) => assert.throws(() => P.albatross(p, n, o), (e) => e.refusal === true && re.test(e.message), String(re));
  R([0.03, 0.2], [50, 60, 70], {}, /^p 2 {2}and n 3 must be same length$/); assert.equal(alb('lengths differ').error, 'p 2  and n 3 must be same length');
  R([0.03, 1.2], [50, 60], {}, /Study 2: the p-value/); R([0, 1], [50, 60], {}, /No p-value strictly between 0 and 1/); R([0.2, 0.3], [1, 1], {}, /sample size of at least 2/);
  R([0.2, 0.3], [10, 20], { yscale: 'log' }, /sqrt, classic or n/); R([0.2, 0.3], [10, 20], { xlimit: 0.7 }, /limit for the p-value axis/); R([0.2, 0.3], [10, 20], { ylimit: [50, 10] }, /smaller first/);
});

test('schweder: plotted values, lowest-slope line (identical) and least-squares line (2e-14) equal metap in all 56 calls it completes', () => {
  let n = 0, ls = 0, worst = 0;
  for (const c of ref.schweder) { if (c.error) continue; n++;
    const r = P.schweder(c.input.map((x) => (x === null ? NaN : x)), { frac: c.frac });
    assert.deepEqual(r.p, c.p, c.id); assert.equal(r.bh.a, c.bh.a, c.id); assert.equal(r.bh.b, c.bh.b, c.id); assert.deepEqual(r.bh.si, c.bh.si); assert.deepEqual(r.bh.di, c.bh.di, c.id); assert.equal(r.bh.ldi, c.bh.ldi);
    assert.equal(!!r.ls, !!c.ls, c.id); if (c.ls) { ls++; worst = Math.max(worst, rl(r.ls.a, c.ls.a), rl(r.ls.b, c.ls.b)); }
    assert.equal(r.notes.some((t) => /Some p values omitted/.test(t)), c.warnings.includes('Some p values omitted'), c.id); }
  assert.equal(n, 56); assert.equal(ls, 40); assert.ok(worst < 2e-14, String(worst));
});

test('schweder: where metap stops, the page says why; the least-squares line uses fewer values than the fraction says', () => {
  const stopped = ref.schweder.filter((c) => c.error === '0 (non-NA) cases'); assert.equal(stopped.length, 10);
  for (const c of stopped) assert.throws(() => P.schweder(c.input.map((x) => (x === null ? NaN : x)), { frac: c.frac }), (e) => e.refusal === true && /(selects none|no p-value lies strictly above)/.test(e.message), c.id);
  for (const c of ref.schweder.filter((x) => x.error === 'n > 1 is not TRUE')) assert.throws(() => P.schweder(c.input, { frac: c.frac }), (e) => e.refusal === true && /At least two/.test(e.message));
  // edgington: 0.2, 0.35, 0.35, 0.4 x 4. Half of 7 is position 3, a 0.4; nothing is strictly above it
  assert.throws(() => P.schweder([0.2, 0.35, 0.35, 0.4, 0.4, 0.4, 0.4], { frac: 0.5 }), (e) => /strictly above the one at the cut \(0\.4\)/.test(e.message));
  const r = P.schweder([0.9, 0.8, 0.7, 0.6, 0.5, 0.4, 0.3, 0.2, 0.1, 0.05], { frac: 0.5 }); assert.equal(r.ls.used, 4); assert.equal(r.ls.cut, 0.5); assert.match(r.notes.join(' '), /uses the 4 largest p-values/);
  // uniform p-values: both lines estimate that all hypotheses are null, and pass through (k + 1, 1)
  const u = Array.from({ length: 19 }, (_, i) => (i + 1) / 20), s = P.schweder(u, { frac: 1 });
  assert.ok(Math.abs(s.bh.nulls - 19) < 1e-9 || s.bh.nulls <= 19); assert.ok(Math.abs(s.bh.a + s.bh.b * 20 - 1) < 1e-14); assert.ok(Math.abs(s.ls.a + s.ls.b * 20 - 1) < 1e-14); assert.ok(Math.abs(s.ls.b - 0.05) < 1e-12);
  assert.throws(() => P.schweder([0.2, 0.3], { frac: 1.5 }), (e) => e.refusal === true); assert.throws(() => P.schweder([1.5, -2], {}), (e) => e.refusal === true && /No p-value between 0 and 1/.test(e.message));
});

test('R code and CSV', () => {
  const c = alb('zhang, smd contours, sqrt'), a = P.albatross(c.p, c.n, optsOf(c)), s = P.schweder(c.p, { frac: 0.5 });
  const code = P.rCode({ p: c.p, n: c.n }, a, s, { frac: 0.5 });
  assert.match(code, /albatros\(p, n, contours = list\(type = "smd", contvals = c\(0\.25, 0\.5, 1\)\), plotpars = list\(yscale = "sqrt"\)\)/); assert.match(code, /schweder\(p, drawline = c\("bh", "ls"\), ls\.control = list\(frac = 0\.5\)\)/);
  assert.match(code, new RegExp('p <- c\\(' + String(c.p[0]).replace('.', '\\.')));
  const two = P.albatross([0.05, 0.3], [100, 40], { sided: 'two', sign: [1, -1], type: 'beta', contvals: [0.2] });
  const code2 = P.rCode({ p: [0.05, 0.3], n: [100, 40], sign: [1, -1] }, two, P.schweder([0.025, 0.85], {}), {});
  assert.match(code2, /p1 <- ifelse\(sign > 0, p \/ 2, 1 - p \/ 2\)/); assert.match(code2, /albatros\(p1, n, contours = list\(type = "corr"/); assert.match(code2, /no contour for equation 7/); assert.match(code2, /schweder\(p1, drawline = c\("bh"\)\)/);
  const csv = P.csv(a, s).trim().split('\n'); assert.equal(csv[0], 'plot,item,p,n_or_rank,x,y');
  assert.equal(csv.filter((l) => /^albatross,study /.test(l)).length, 22); assert.equal(csv.filter((l) => /^albatross,contour smd = 0\.5,/.test(l)).length, 201); assert.equal(csv.filter((l) => /^schweder,p-value,/.test(l)).length, 22);
  assert.ok(csv.includes('schweder,lowest-slope line slope,,,,' + s.bh.b)); assert.ok(csv.includes('schweder,least-squares line slope,,,,' + s.ls.b));
});
