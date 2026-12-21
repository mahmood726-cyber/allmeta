// effect-size-converter/recover-2x2.js against R: metafor 4.8-0 conv.2x2, estimraw 1.0.0 estim_raw, and an
// independent enumeration in base R (effect-size-converter/validate/recover-2x2-reference.R, .json).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url);
const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..');
const P = require(join(root, 'effect-size-converter', 'recover-2x2.js'));
const ref = JSON.parse(readFileSync(join(root, 'effect-size-converter', 'validate', 'recover-2x2-reference.json'), 'utf8'));
const nn = (x) => (x === 'NaN' ? NaN : x === 'Inf' ? Infinity : x === '-Inf' ? -Infinity : x);
const same = (x, y) => { y = nn(y); return (Number.isNaN(x) && (y === null || Number.isNaN(y))) || x === y; };
const convArgs = (c) => {
  const o = { n: c.ni, n1: c.n1i, n2: c.n2i, correct: c.correct === undefined ? true : c.correct };
  if (c.ori !== undefined) { o.stat = 'or'; o.value = nn(c.ori); } else if (c.ri !== undefined) { o.stat = 'phi'; o.value = c.ri; } else { o.stat = 'chisq'; o.value = c.x2i; }
  return o;
};
const rawArgs = (c) => ({ measure: c.measure, es: c.es, lb: c.lb, ub: c.ub, m1: c.m1, m2: c.m2, dec: c.dec, e1: c.hasE1 ? c.e1 : null });

test('reference: 74 known tables, 673 conv.2x2 calls, 646 estim_raw calls, each with an enumeration', () => {
  assert.equal(ref.tables.length, 74); assert.equal(ref.conv.length, 673); assert.equal(ref.raw.length, 646); assert.equal(ref.enumerated.length, 646);
  assert.match(ref.provenance.versions.metafor, /^4\.8/); assert.match(ref.provenance.versions.estimraw, /^1\.0\.0/);
});

test('known margins: the four counts equal conv.2x2 in every call; R\'s NA and NaN cases are accounted for', () => {
  let equal = 0, rNA = 0, rNaN = 0;
  for (const c of ref.conv) {
    const r = P.conv2x2(convArgs(c)), id = `${c.id} ${c.note}`, ra = nn(c.ai);
    if (ra === null) { rNA++; assert.equal(r.negative, true, id); assert.equal(r.a, null); assert.match(c.warning, /negative cell frequencies/); continue; }
    if (Number.isNaN(ra)) {                                         // only at an odds ratio of exactly 1: 0/0 in R's formula
      rNaN++; assert.equal(nn(c.ori), 1, id);
      assert.equal(r.a, P._rround(c.n1i * c.n2i / c.ni), id); assert.match(r.notes.join(' '), /returns NaN/);
      continue;
    }
    assert.deepEqual([r.a, r.b, r.c, r.d], [c.ai, c.bi, c.ci, c.di], id); equal++;
    assert.equal(r.a + r.b, c.n1i); assert.equal(r.a + r.c, c.n2i); assert.equal(r.a + r.b + r.c + r.d, c.ni);
  }
  assert.deepEqual({ equal, rNA, rNaN }, { equal: 667, rNA: 1, rNaN: 5 });
});

test('known margins: unrounded statistics of the 74 tables give the table back; the statistics put back through the formulas equal R', () => {
  const stats = new Map(ref.stats.map((s) => [s.id, s]));
  let back = 0, pvals = 0;
  for (const t of ref.tables) {
    const s = stats.get(t.id), n = t.a + t.b + t.c + t.d, base = { n, n1: t.a + t.b, n2: t.a + t.c }, k = P.tableStats(t.a, t.b, t.c, t.d);
    const rel = (x, y) => (x === y ? 0 : Math.abs(x - y) / Math.max(1e-300, Math.abs(y)));
    if (Number.isFinite(nn(s.or))) assert.ok(rel(k.or, s.or) < 1e-13, `or ${t.id}`); else assert.ok(!Number.isFinite(k.or));
    assert.ok(Math.abs(k.phi - s.phi) < 1e-14 && rel(k.chisq, s.x2plain) < 1e-11 && Math.abs(k.yates - s.x2yates) < 1e-11 * (1 + s.x2yates), `stats ${t.id}`);
    assert.ok(rel(k.p, s.pplain) < 1e-9 && rel(k.pYates, s.pyates) < 1e-9, `p ${t.id} ${k.p} ${s.pplain}`);
    for (const [stat, value, extra] of [['or', nn(s.or)], ['phi', s.phi], ['chisq', (s.sign || 1) * s.x2plain, { correct: false }]]) {
      if (!Number.isFinite(value)) continue;
      const r = P.conv2x2(Object.assign({ stat, value }, base, extra));
      assert.deepEqual([r.a, r.b, r.c, r.d], [t.a, t.b, t.c, t.d], `${stat} ${t.id}`); back++;
    }
    // Yates: R's inverse assumes |ad - bc| >= n/2; where the correction is capped (statistic 0) the table cannot come back
    if (s.x2yates > 0) { const r = P.conv2x2(Object.assign({ stat: 'chisq', value: (s.sign || 1) * s.x2yates, correct: true }, base)); assert.deepEqual([r.a, r.b, r.c, r.d], [t.a, t.b, t.c, t.d], `yates ${t.id}`); back++; }
    // from the p-value with the direction (the page's own route: R needs qchisq first)
    if (s.pplain > 1e-300 && s.pplain < 1) { const r = P.conv2x2(Object.assign({ stat: 'p', value: s.pplain, direction: s.sign || 1, correct: false }, base)); assert.deepEqual([r.a, r.b, r.c, r.d], [t.a, t.b, t.c, t.d], `p ${t.id}`); pvals++; }
    // the true table is always among the tables that fit the rounded statistic
    if (Number.isFinite(nn(s.or))) { const v = Number(nn(s.or).toFixed(2)); assert.ok(P.fitting2x2(Object.assign({ stat: 'or', value: v, dec: 2 }, base)).some((x) => x.a === t.a), `fit or ${t.id}`); }
    assert.ok(P.fitting2x2(Object.assign({ stat: 'phi', value: Number(s.phi.toFixed(2)), dec: 2 }, base)).some((x) => x.a === t.a), `fit phi ${t.id}`);
  }
  assert.deepEqual({ back, pvals }, { back: 288, pvals: 72 });
});

test('known margins: rounding to 2 decimals does not always give the table back; the list of fitting tables always contains it', () => {
  const tabs = new Map(ref.tables.map((t) => [t.id, t]));
  let rounded = 0, wrong = 0, ambiguous = 0;
  for (const c of ref.conv.filter((x) => / 2 decimals$/.test(x.note) && x.ori !== undefined)) {
    const t = tabs.get(c.id), o = convArgs(c), r = P.conv2x2(o), all = P.fitting2x2(Object.assign({ dec: 2 }, o));
    rounded++;
    assert.ok(all.some((x) => x.a === t.a), `true table listed ${c.id}`);
    if (r.a !== t.a) wrong++;
    if (all.length > 1) ambiguous++;
  }
  assert.deepEqual({ rounded, wrong, ambiguous }, { rounded: 71, wrong: 4, ambiguous: 6 });
});

test('estimate, interval and group sizes: every estim_raw result is reproduced, in the same order (646 calls)', () => {
  let ranges = 0, tables = 0, none = 0, naCells = 0;
  for (const c of ref.raw) {
    const r = P.estimRaw(rawArgs(c)), id = `${c.id} ${c.measure}`;
    assert.ok(!c.error && (!c.warning || /NaNs produced/.test(c.warning)), id);        // sqrt of a negative discriminant
    if (c.hasE1) {
      assert.equal(r.kind, 'tables');
      if (c.none) { none++; assert.equal(r.tables.length, 0, id); assert.match(c.message, /No raw data satisfying/); continue; }
      tables++;
      assert.deepEqual(r.tables.map((t) => [t.a, t.b, t.c, t.d]), c.a.map((a, i) => [a, c.b[i], c.c[i], c.d[i]]), id);
      assert.deepEqual(c.rows, c.a.map((_, i) => `Solution ${i + 1}`));
    } else {
      ranges++;
      const sols = c.measure === 'rr' ? [[c.a, c.b, c.c, c.d]] : [[c.s1a, c.s1b, c.s1c, c.s1d], [c.s2a, c.s2b, c.s2c, c.s2d]];
      assert.equal(r.solutions.length, sols.length);
      sols.forEach((s, i) => ['a', 'b', 'c', 'd'].forEach((k, j) => {
        const p = r.solutions[i];
        assert.ok(same(p.point[k], s[j][0]) && same(p.min[k], s[j][1]) && same(p.max[k], s[j][2]), `${id} solution ${i + 1} ${k}`);
        if (Number.isNaN(p.min[k])) { naCells++; assert.ok(p.noRealSolution > 0); }
      }));
    }
  }
  assert.deepEqual({ ranges, tables, none, naCells }, { ranges: 323, tables: 295, none: 28, naCells: 736 });
});

test('all tables that fit: equal to the enumeration in base R; what estim_raw misses and what it lists wrongly is counted', () => {
  const en = new Map(ref.enumerated.map((e) => [e.id, e]));
  const count = { enumerated: 0, truthFits: 0, withE1: 0, rawHasTruth: 0, rawNoneButFits: 0, rawListsNonFitting: 0, rawMissesFitting: 0, unique: 0 };
  for (const c of ref.raw) {
    const e = en.get(c.id), f = P.fittingRaw(rawArgs(c), 1e9), keys = new Set((e.a || []).map((a, i) => `${a},${e.c[i]}`));
    assert.equal(f.rows.length, e.n, c.id); assert.ok(f.rows.every((t) => keys.has(`${t.a},${t.c}`)), c.id); count.enumerated++;
    const truth = f.rows.some((t) => t.a === c.truth[0] && t.c === c.truth[1]);
    // the reported values come from the true table, so it must be among the tables that fit
    assert.ok(truth, `truth fits ${c.id}`); count.truthFits++;
    if (!c.hasE1) continue;
    count.withE1++;
    const r = P.estimRaw(rawArgs(c));
    if (f.rows.length === 1) count.unique++;
    if (r.tables.some((t) => t.a === c.truth[0] && t.c === c.truth[1])) count.rawHasTruth++;
    if (r.tables.length === 0 && f.rows.length > 0) count.rawNoneButFits++;
    if (r.tables.some((t) => !t.fits)) count.rawListsNonFitting++;
    if (f.rows.some((t) => !r.tables.some((x) => x.a === t.a && x.c === t.c))) count.rawMissesFitting++;
    for (const t of r.tables) assert.equal(t.fits, keys.has(`${t.a},${t.c}`), `${c.id} fits flag`);
  }
  assert.deepEqual(count, { enumerated: 646, truthFits: 646, withE1: 323, rawHasTruth: 276, rawNoneButFits: 28, rawListsNonFitting: 42, rawMissesFitting: 51, unique: 281 });
  assert.equal(P.fittingRaw({ measure: 'rr', es: 0.6, lb: 0.4, ub: 0.9, m1: 3000, m2: 3000, dec: 1 }).skipped, true);   // 9 million candidates: not enumerated
});

test('the worked examples of ?estim_raw and ?conv.2x2', () => {
  const rr = P.estimRaw({ es: 0.6, lb: 0.4, ub: 0.9, m1: 352, m2: 376, dec: 1, measure: 'rr' }).solutions[0];
  assert.deepEqual([rr.min.a, rr.max.a, rr.min.c, rr.max.c], [22, 47, 38, 87]);
  const or = P.estimRaw({ es: 0.6207, lb: 0.3382, ub: 1.1391, m1: 355, m2: 366, dec: 4, measure: 'or' }).solutions;
  assert.deepEqual([or[0].point.a, or[0].point.c, or[1].point.a, or[1].point.c], [18, 29, 327, 348]);
  assert.deepEqual(P.estimRaw({ es: 0.6, lb: 0.3, ub: 1.1, m1: 355, m2: 366, e1: 47, dec: 1, measure: 'or' }).tables.map((t) => [t.a, t.c, t.fits]), [[17, 30, false], [18, 29, true]]);
  assert.deepEqual(P.estimRaw({ es: -0.0783, lb: -0.1387, ub: -0.018, m1: 373, m2: 357, e1: 163, dec: 4, measure: 'rd' }).tables.map((t) => [t.a, t.c]), [[69, 94]]);
  const c = P.conv2x2({ n: 240, n1: 122, n2: 56, stat: 'or', value: 2.05 }); assert.deepEqual([c.a, c.b, c.c, c.d], [36, 86, 20, 98]);
  assert.equal(P.conv2x2({ n: 400, n1: 200, n2: 50, stat: 'phi', value: 0.54 }).negative, true);
});

test('helpers and refusals', () => {
  assert.deepEqual([0.5, 1.5, 2.5, -0.5, -1.5, 2.4999, 2.5001].map(P._rround).map((x) => x + 0), [0, 2, 2, 0, -2, 2, 3]);
  assert.deepEqual(['0.6', '2.05', '12', '-0.0783', '1.50', '5e-3', '.25'].map(P._decimalsOf), [1, 2, 0, 4, 2, 3, 2]);
  assert.equal(P._seq10(0.6, 1).length, 10); assert.ok(Math.abs(P._seq10(0.6, 1)[0] - 0.55) < 1e-15 && Math.abs(P._seq10(0.6, 1)[9] - 0.64) < 1e-15);
  assert.ok(Math.abs(P._qchisq1Upper(0.05) - 3.841458820694124) < 1e-12);                                  // qchisq(0.05, 1, lower.tail = FALSE)
  for (const s of ref.stats) if (s.pplain > 1e-300 && s.pplain < 1) assert.ok(Math.abs(P._qchisq1Upper(s.pplain) - s.x2plain) < 1e-9 * (1 + s.x2plain), `qchisq ${s.id}`);
  const refuse = (fn, re) => assert.throws(fn, (e) => e.refusal === true && re.test(e.message), String(re));
  refuse(() => P.conv2x2({ n: 100, n1: 120, n2: 30, stat: 'or', value: 2 }), /larger than the total/);
  refuse(() => P.conv2x2({ n: 100, n1: 20, n2: 30, stat: 'or', value: -2 }), /cannot be negative/);
  refuse(() => P.conv2x2({ n: 100, n1: 20, n2: 30, stat: 'phi', value: 1.2 }), /between -1 and 1/);
  refuse(() => P.conv2x2({ n: 100, n1: 20, n2: 30, stat: 'p', value: 0 }), /above 0 and at most 1/);
  refuse(() => P.conv2x2({ n: 100, n1: 0, n2: 30, stat: 'chisq', value: 3 }), /no association to recover/);
  refuse(() => P.estimRaw({ measure: 'rr', es: 0.6, lb: 0.9, ub: 0.4, m1: 10, m2: 10 }), /lower limit must be below/);
  refuse(() => P.estimRaw({ measure: 'or', es: 0.6, lb: -0.1, ub: 0.9, m1: 10, m2: 10 }), /estimate must lie within|above 0/);
  refuse(() => P.estimRaw({ measure: 'rd', es: 5, lb: 1, ub: 9, m1: 10, m2: 10 }), /proportions, not percentages/);
  refuse(() => P.estimRaw({ measure: 'rr', es: 0.6, lb: 0.4, ub: 0.9, m1: 10.5, m2: 10 }), /whole numbers/);
  refuse(() => P.estimRaw({ measure: 'xx', es: 0.6, lb: 0.4, ub: 0.9, m1: 10, m2: 10 }), /choose risk ratio/);
  assert.match(P.rScript1({ stat: 'p', value: 0.03, direction: -1, correct: true }, { n: 72, n1: 42, n2: 40 }), /conv\.2x2\(x2i = -qchisq\(0\.03, df = 1, lower\.tail = FALSE\), ni = 72, n1i = 42, n2i = 40, correct = TRUE\)/);
  assert.match(P.rScript2({ es: 0.6, lb: 0.3, ub: 1.1, m1: 355, m2: 366, e1: 47, dec: 1, measure: 'or' }), /estim_raw\(es = 0\.6, lb = 0\.3, ub = 1\.1, m1 = 355, m2 = 366, e1 = 47, dec = 1, measure = "or"\)/);
});

test('odds ratio 0: a is the smallest value the margins allow, as in metafor 4.8 conv.2x2', () => {
  const g = (n, n1, n2) => { const r = P.conv2x2({ n, n1, n2, stat: 'or', value: 0 }); return [r.a, r.b, r.c, r.d]; };
  assert.deepEqual(g(100, 60, 60), [20, 40, 40, 0]);   // conv.2x2(ori = 0, ni = 100, n1i = 60, n2i = 60)
  assert.deepEqual(g(100, 30, 40), [0, 30, 40, 30]);
  assert.deepEqual(g(100, 50, 50), [0, 50, 50, 0]);
});

test('odds ratio with an empty or full margin: table kept as conv.2x2 gives it, but the odds ratio is said to be undefined there', () => {
  const r = P.conv2x2({ n: 100, n1: 0, n2: 30, stat: 'or', value: 2 });
  assert.deepEqual([r.a, r.b, r.c, r.d], [0, 0, 30, 70]);
  assert.ok(r.notes.some((t) => /odds ratio is undefined/.test(t)), r.notes.join(' | '));
  const f = P.conv2x2({ n: 100, n1: 100, n2: 30, stat: 'or', value: 2 });
  assert.ok(f.notes.some((t) => /odds ratio is undefined/.test(t)));
  const ok = P.conv2x2({ n: 100, n1: 40, n2: 30, stat: 'or', value: 2 });
  assert.ok(!ok.notes.some((t) => /undefined/.test(t)));
});
