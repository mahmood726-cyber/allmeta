// Pooling medians (quantile-ma/pool-medians.js) against metamedian 1.2.2: quantile-ma/validate/pool-medians-reference.R
// -> pool-medians-reference.json.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..');
const E = require(path.join(root, 'quantile-ma', 'pool-medians.js'));
const ref = JSON.parse(fs.readFileSync(path.join(root, 'quantile-ma', 'validate', 'pool-medians-reference.json'), 'utf8'));
const rel = (a, b) => (a === b ? 0 : Math.abs(a - b) / Math.max(Math.abs(b), 1e-300));
const sets = Object.fromEntries(ref.sets.map((s) => [s.id, s]));
const rowsOf = (s, map) => Array.from({ length: s[Object.keys(map).find((a) => s[a])].length }, (_, i) => Object.fromEntries(Object.entries(map).filter(([a]) => s[a]).map(([a, b]) => [b, s[a][i]])));
const CD = { 'q1.g1': 'q1', 'med.g1': 'med', 'q3.g1': 'q3', 'n.g1': 'n', 'mean.g1': 'mean', 'sd.g1': 'sd', 'med.var.g1': 'medVar', 'med.ci.lb.g1': 'medCiLb', 'med.ci.ub.g1': 'medCiUb', 'alpha.1.g1': 'alpha1', 'alpha.2.g1': 'alpha2' };
const SV = { 'med.g1': 'med', 'med.ci.lb.g1': 'medCiLb', 'med.ci.ub.g1': 'medCiUb', 'med.ci.level.g1': 'medCiLevel', 'med.g2': 'med2', 'med.ci.lb.g2': 'medCiLb2', 'med.ci.ub.g2': 'medCiUb2', 'med.ci.level.g2': 'medCiLevel2' };

test('the reference file is complete', () => {
  assert.match(ref.versions.metamedian, /^1\.2\.2/);
  assert.equal(ref.sets.length, 28); assert.equal(ref.pool.length, 336); assert.equal(ref.cd.length, 102); assert.equal(ref.survival.length, 24); assert.equal(ref.wrapper.length, 8);
});

test('pool.med: 298 results equal R to 1e-13, and the 38 refusals carry R\'s message', () => {
  let n = 0, errs = 0, worst = 0;
  for (const p of ref.pool) {
    const s = sets[p.id]; let r = null, err = '';
    try { r = E.poolMed(s.yi, p.weighted ? s.wi : null, p['norm.approx'], p['coverage.prob']); } catch (e) { assert.equal(e.refusal, true); err = e.message; }
    if (p.error) { assert.equal(err, p.error, p.id); errs++; continue; }
    assert.ok(r, p.id + ' ' + err); n++;
    worst = Math.max(worst, rel(r.est, p.est), rel(r.lb, p.lb), rel(r.ub, p.ub), rel(r.covLevel, p['cov.level']));
  }
  assert.equal(n, 298); assert.equal(errs, 38); assert.ok(worst < 1e-13, String(worst));
});

test('metamedian() on the package data gives the same as the page from the same rows', () => {
  for (const w of ref.wrapper) { const s = sets[w.id]; const r = E.poolMed(s.yi, w.method === 'wm' ? s.wi : null, true, 0.95);
    assert.equal(w.error, ''); assert.ok(rel(r.est, w.est) < 1e-13 && rel(r.lb, w.lb) < 1e-13 && rel(r.ub, w.ub) < 1e-13, w.id + ' ' + w.method); }
});

test('exact interval: the sign-test interval equals the one written out in R; R\'s own interval is too short in 45 of 65 calls', () => {
  let n = 0, short = 0, worstGap = 0, wl = 0, wc = 0;
  for (const p of ref.pool) {
    if (p['norm.approx'] || p.weighted) continue;
    const s = sets[p.id], e = E.exactInterval(s.yi, p['coverage.prob']);
    assert.equal(e.possible, p.own.possible, p.id);
    if (!e.possible) { assert.ok(Math.abs(e.maxCoverage - p.own['max.coverage']) < 1e-15); assert.match(p.error, /Not enough studies/); continue; }
    n++; wl = Math.max(wl, rel(e.lb, p.own.lb), rel(e.ub, p.own.ub)); wc = Math.max(wc, Math.abs(e.coverage - p.own.coverage), Math.abs(e.rCoverage - p.own['r.coverage']));
    assert.equal(e.T, p.own.T); assert.equal(e.rUpperIndex, p.own['r.upper.index']);
    assert.ok(e.coverage >= p['coverage.prob']);                                  // the sign-test interval has the coverage asked for
    assert.ok(rel(e.coverage, p['cov.level']) < 1e-14);                           // and it is the coverage R reports
    assert.ok(e.lb === p.lb, 'same lower limit as R');
    const sorted = [...s.yi].sort((a, b) => a - b);
    if (new Set(s.yi).size === s.yi.length) { assert.equal(p.ub, sorted[e.rUpperIndex - 1]); assert.ok(p.ub < e.ub, p.id); }   // R's upper limit is one study value lower
    if (p.own['r.coverage'] < p['coverage.prob']) short++; worstGap = Math.max(worstGap, p.own.coverage - p.own['r.coverage']);
  }
  assert.equal(n, 65); assert.equal(short, 45); assert.ok(wl === 0 && wc < 1e-14, wl + ' ' + wc);
  assert.ok(Math.abs(worstGap - 0.15625) < 1e-12);                                // k = 5: reported 93.75%, actual 78.125%
  // k = 9, 95%: reported 96.1%, actual 89.1% (also checked by simulation when the fault was found)
  const e9 = E.exactInterval([1, 2, 3, 4, 5, 6, 7, 8, 9], 0.95); assert.equal(e9.lb, 2); assert.equal(e9.ub, 8); assert.ok(Math.abs(e9.coverage - 0.9609375) < 1e-15); assert.ok(Math.abs(e9.rCoverage - 0.890625) < 1e-15); assert.equal(e9.rUpper, 7);
  // the definition: coverage of [y_(a), y_(b)] is P(a <= Bin(k, 1/2) <= b - 1)
  const choose = (k, j) => { let c = 1; for (let i = 1; i <= j; i++) c = c * (k - i + 1) / i; return c; };
  for (const k of [5, 12, 30]) { const e = E.exactInterval(Array.from({ length: k }, (_, i) => i), 0.9); let c = 0; for (let j = e.lowerIndex; j <= e.upperIndex - 1; j++) c += choose(k, j) / 2 ** k; assert.ok(Math.abs(c - e.coverage) < 1e-14); }
});

test('confidence distributions: 84 fits equal R to 1e-12 (study values, estimate, jackknife variance, t interval, tau2)', () => {
  const cds = Object.fromEntries(ref.cdsets.map((s) => [s.id, s])); let n = 0, worst = 0, refused = 0;
  for (const c of ref.cd) {
    const rows = rowsOf(cds[c.id], CD); let r = null, err = null;
    try { r = E.cd(rows, c.method, c.level); } catch (e) { assert.equal(e.refusal, true); err = e.message; }
    if (c.error) { assert.match(c.error, /Summary measures not in appropriate form/); assert.match(err, /^Row \d+( \(.*\))? has none of the forms/); refused++; continue; }
    if (c.id === 'one study') { assert.equal(c.var, null); assert.match(err, /at least two studies/); refused++; continue; }
    assert.ok(r, c.id + ' ' + err); n++;
    worst = Math.max(worst, rel(r.est, c.est), rel(r.variance, c.var), rel(r.lb, c.lb), rel(r.ub, c.ub));
    if (c.method === 'RE') { if (c.tausq > 1e-10 * Math.abs(c.est) ** 2) worst = Math.max(worst, rel(r.tausq, c.tausq)); else assert.ok(Math.abs(r.tausq - c.tausq) < 1e-12 * Math.max(1e-12, c.est ** 2)); } else assert.equal(r.tausq, null);
    c.yi.forEach((y, i) => { worst = Math.max(worst, rel(r.yi[i], y), rel(r.vi[i], c.vi[i])); });
  }
  assert.equal(n, 84); assert.equal(refused, 18); assert.ok(worst < 1e-12, String(worst));
  // R rounds n/4 half to even: n = 10 gives 2 and 8, n = 6 gives 2 and 4
  const s = E.cdStudy({ med: 3, q1: 1, q3: 5, n: 10 }); assert.ok(rel(s.vi, 16 / ((8 - 5.5) / Math.sqrt(2.5) - (2 - 5.5) / Math.sqrt(2.5)) ** 2) < 1e-15);
});

test('survival medians: study values equal R to 1e-14, pooled results equal metafor to 1e-10', () => {
  const svs = Object.fromEntries(ref.survivalsets.map((s) => [s.id, s])); let wy = 0, wp = 0, wt = 0, n = 0;
  for (const c of ref.survival) {
    const r = E.survival(rowsOf(svs[c.id], SV), c.estimand, c.method, 0.95); n++; assert.equal(c.error.trim(), '');
    c.yi.forEach((y, i) => { wy = Math.max(wy, rel(r.yi[i], y), rel(r.sei[i], c.sei[i])); });
    wp = Math.max(wp, rel(r.est, c.est), rel(r.se, c.se), rel(r.lb, c.lb), rel(r.ub, c.ub)); assert.equal(r.k, c.k);
    if (c.tau2 > 1e-10) wt = Math.max(wt, rel(r.tau2, c.tau2)); else assert.ok(r.tau2 < 1e-10);
    assert.ok(Math.abs(r.I2 - c.I2) < 1e-7); assert.ok(rel(r.Q, c.QE) < 1e-11);
  }
  assert.equal(n, 24); assert.ok(wy < 1e-14, 'study ' + wy); assert.ok(wp < 1e-10, 'pooled ' + wp); assert.ok(wt < 1e-7, 'tau2 ' + wt);
  assert.throws(() => E.survival([{ med: 10, medCiLb: 8, medCiUb: 12, medCiLevel: 95 }], 'median_g1'), /0\.95, not 95/);
  assert.throws(() => E.survival([{ med: 10, medCiLb: 8, medCiUb: 12, medCiLevel: 0.95 }], 'ratio_median'), /group 2 needs/);
});

test('the examples are rows of the package data; the wrapper result follows from the example text', () => {
  for (const k of ['twoGroups', 'quartiles', 'survival']) assert.equal(E.EXAMPLES[k], ref.examples[k].text);
  const d = E.parse(E.EXAMPLES.twoGroups); assert.equal(d.rows.length, 17);
  const w = ref.wrapper.find((x) => x.id === 'dat.ck (metamedian)' && x.method === 'mm'), a = E.analyse(d.rows, { method: 'mm' });
  assert.equal(a.twoGroups, true); assert.ok(rel(a.est, w.est) < 1e-13 && rel(a.lb, w.lb) < 1e-13 && rel(a.ub, w.ub) < 1e-13);
  const ww = ref.wrapper.find((x) => x.id === 'dat.ck (metamedian)' && x.method === 'wm'), b = E.analyse(d.rows, { method: 'wm' });
  assert.ok(rel(b.est, ww.est) < 1e-13 && rel(b.lb, ww.lb) < 1e-13 && rel(b.ub, ww.ub) < 1e-13);
  const x = E.analyse(d.rows, { method: 'mm', interval: 'exact' }); assert.ok(x.ub > x.R.ub); assert.ok(x.exact.rCoverage < 0.95 && x.coverage >= 0.95); assert.ok(x.notes.some((t) => /not the 95\.10% it reports/.test(t)));
  const sv = E.analyse(E.parse(E.EXAMPLES.survival).rows, { method: 'wald', estimand: 'difference_median' }); assert.equal(sv.k, 12); assert.ok(Number.isFinite(sv.est));
  const cd = E.analyse(E.parse(E.EXAMPLES.quartiles).rows, { method: 'cd' }); assert.equal(cd.k, 15); assert.ok(cd.scenario.every((s) => s === 'C5' || s === 'C4'));
});

test('the data box: headings, missing values, refusals with the line', () => {
  const d = E.parse('study; med; n\nA; 1.5; 10\nB; NA; 20\n# note\nC; 2; 30'); assert.deepEqual(d.columns, ['label', 'med', 'n']); assert.equal(d.rows[1].med, null); assert.equal(d.rows[2].n, 30);
  assert.deepEqual(E.parse('author\tmed.g1\tn.g1\nA\t1.5\t10\nB\t2\t5').rows[0], { label: 'A', med: 1.5, n: 10 });
  for (const [txt, msg] of [['med, n', /heading line that names the columns, then one line per study/], ['study, median\nA, 1', /"median"\) is not a column this panel knows/], ['study, med, med.g1\nA, 1, 2', /twice/], ['study; med\nA; 1,5', /comma between digits/],
    ['study, med, n\nA, 1,5, 10', /has 4 entries, the heading line has 3\. If commas are decimal marks/], ['study, med\nA, x', /"x" in column med is not a plain number/], ['study, med, n\nA, 1, 0', /sample size must be positive/], ['study, med\nA, NA', /has no numbers/], ['study\nA', /no data column/]])
    assert.throws(() => E.parse(txt), (e) => e.refusal === true && msg.test(e.message), txt);
  const rows = E.parse('study, med, n\nA, 1, 10\nB, NA, 20\nC, 3, 30').rows;
  assert.throws(() => E.analyse(rows, { method: 'mm' }), /Row 2 \(B\) has no median/);
  assert.throws(() => E.analyse(E.parse('study, med\nA, 1\nB, 2').rows, { method: 'wm' }), /Row 1 \(A\) has no sample size/);
  assert.throws(() => E.analyse(E.parse('study, med, med.g2\nA, 1, 0.5\nB, 2, NA').rows, { method: 'mm' }), /Row 2 \(B\) has no median or mean for the second group/);
  assert.throws(() => E.analyse(rows.slice(0, 1), { method: 'mm', level: 95 }), /above 0 and below 1/);
  assert.throws(() => E.analyse(E.parse('study, med\nA, 1\nB, 2\nC, 3').rows, { method: 'mm', interval: 'exact' }), /highest possible coverage is 0\.75/);
});

test('R code and CSV carry the data and the settings', () => {
  const d = E.parse(E.EXAMPLES.twoGroups), a = E.analyse(d.rows, { method: 'mm', interval: 'exact', level: 0.9 }), code = E.rCode(d.rows, d.columns, a);
  assert.match(code, /metamedian\(dat, median_method = "mm", norm\.approx = FALSE, coverage\.prob = 0\.9\)/); assert.match(code, /med\.g1 = c\(NA, 84, 96, 251, NA,/); assert.match(code, /yi\[k - Tn\]/);
  const csv = E.csv(a); assert.match(csv, /^section,item,value,weight_or_variance,note\n/); assert.ok(csv.includes('result,"interval, upper limit",' + a.ub)); assert.ok(csv.includes('result,"coverage of the interval metamedian returns",' + a.exact.rCoverage));
  const s = E.parse(E.EXAMPLES.survival), b = E.analyse(s.rows, { method: 'wald', estimand: 'ratio_median', tau: 'DL' });
  assert.match(E.rCode(s.rows, s.columns, b), /metamedian_survival\(dat, estimand = "ratio_median", method = "DL"\)/); assert.ok(E.csv(b).includes('result,"pooled ratio of medians",' + Math.exp(b.est)));
  const c = E.analyse(E.parse(E.EXAMPLES.quartiles).rows, { method: 'cd', cdModel: 'FE' }); assert.match(E.rCode(E.parse(E.EXAMPLES.quartiles).rows, E.parse(E.EXAMPLES.quartiles).columns, c), /median_method = "cd", cd_method = "FE", coverage\.prob = 0\.95/);
});

test('survival medians: a reversed interval or a median outside its interval is refused (round 16)', () => {
  const ok = { med: 10, medCiLb: 8, medCiUb: 12, medCiLevel: 0.95 };
  assert.doesNotThrow(() => E.survival([ok, { ...ok, med: 11, medCiLb: 9, medCiUb: 13 }], 'median_g1'));
  assert.throws(() => E.survival([ok, { med: 10, medCiLb: 12, medCiUb: 8, medCiLevel: 0.95 }], 'median_g1'), /lower limit.*(above|larger)|reversed|between/i);
  assert.throws(() => E.survival([ok, { med: 11, medCiLb: 13, medCiUb: 9, medCiLevel: 0.95 }], 'median_g1'), /lower limit.*(above|larger)|reversed|between/i);
  assert.throws(() => E.survival([ok, { med: 10, medCiLb: 8, medCiUb: 9, medCiLevel: 0.95 }], 'median_g1'), /median.*(outside|between)|between/i);
  assert.throws(() => E.survival([ok, { med: 10, medCiLb: 11, medCiLevel: 0.95 }], 'median_g1'), /median.*(outside|between)|between/i);   // lower limit alone above the median
  assert.throws(() => E.survival([{ ...ok, med2: 10, medCiLb2: 12, medCiUb2: 8, medCiLevel2: 0.95 }], 'difference_median'), /group 2/);
});
