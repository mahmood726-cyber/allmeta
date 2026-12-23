// nma/netposet-panel.js against R: netmeta 3.4 netposet() and prcomp() (nma/validate/netposet-reference.R, .json).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url);
const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..');
const N = require(join(root, 'nma', 'netposet-panel.js'));
const ref = JSON.parse(readFileSync(join(root, 'nma', 'validate', 'netposet-reference.json'), 'utf8'));
const mat = (c) => c.P.map((r) => r.map((v) => (v === null ? NaN : v)));
const run = (c) => N.poset(mat(c), { treatments: c.treatments.length === c.n ? c.treatments : undefined, outcomes: c.outcomes.length === c.o ? c.outcomes : undefined });
const get = (id) => ref.cases.find((c) => c.id === id);

test('reference: netmeta 3.4.0, 96 ranking matrices, 5 of them refused by R', () => {
  assert.equal(ref.versions.netmeta, '3.4.0'); assert.equal(ref.cases.length, 96); assert.equal(ref.cases.filter((c) => c.error).length, 5);
  assert.equal(ref.matrixRouteEqualsNetmetaRoute, true);
});

test('the relation M and the counts O are identical to netposet in all 91 matrices R accepts; r0() is R\'s M0 in all', () => {
  let n = 0;
  for (const c of ref.cases) { if (c.error) continue; n++; const r = run(c);
    assert.deepEqual(r.M, c.M, c.id); assert.deepEqual(r.inferior, c.inferior, c.id); assert.deepEqual(r.superior, c.superior, c.id); assert.deepEqual(N.r0(r.M), c.M0, c.id); }
  assert.equal(n, 91);
});

test('direct steps: equal to R\'s M0 whenever no two treatments have the same values on every outcome (86 matrices)', () => {
  let same = 0, tied = 0;
  for (const c of ref.cases) { if (c.error) continue; const r = run(c);
    if (r.ties.length) { tied++; assert.notDeepEqual(r.cover, c.M0, c.id); continue; }
    same++; assert.deepEqual(r.cover, c.M0, c.id);
    // and it is the transitive reduction: M is recovered as the paths through direct steps
    const reach = r.cover.map((x) => x.slice()); for (let k = 0; k < r.n; k++) for (let i = 0; i < r.n; i++) for (let j = 0; j < r.n; j++) if (reach[i][k] && reach[k][j]) reach[i][j] = 1;
    assert.deepEqual(reach, r.M, c.id); }
  assert.equal(same, 86); assert.equal(tied, 5);
});

test('identical treatments: netmeta writes -1 on the diagonal and drops the steps to the other treatments; the page keeps them', () => {
  let c = get('two identical treatments at the top'), r = run(c);
  assert.deepEqual(c.M0, [[-1, 1, 0, 0], [1, -1, 0, 0], [0, 0, 0, 1], [0, 0, 0, 0]]);       // R: A and B joined to nothing below
  assert.deepEqual(r.cover, [[0, 0, 1, 0], [0, 0, 1, 0], [0, 0, 0, 1], [0, 0, 0, 0]]); assert.deepEqual(r.ties, [[0, 1]]); assert.deepEqual(r.level, [0, 0, 1, 2]);
  assert.match(r.notes.join(' '), /A = B/); assert.match(r.notes.join(' '), /-1 on the diagonal/);
  c = get('three identical treatments in the middle'); r = run(c);
  assert.ok(c.M0.every((row, i) => row.every((v, j) => (i === j && i >= 1 && i <= 3 ? v === -1 : v === 0))));                 // R: no step left at all
  assert.deepEqual(r.cover, [[0, 1, 1, 1, 0], [0, 0, 0, 0, 1], [0, 0, 0, 0, 1], [0, 0, 0, 0, 1], [0, 0, 0, 0, 0]]); assert.deepEqual(r.level, [0, 1, 1, 1, 2]);
  c = get('all values equal'); r = run(c); assert.equal(r.classes.length, 1); assert.equal(r.comparable, 6); assert.ok(r.cover.every((row) => row.every((v) => v === 0)));
  // for each tied matrix: collapsing the tied treatments to one and asking netmeta's rule gives the page's steps
  for (const id of ['two identical treatments in the middle', 'identical pairs at the top and at the bottom']) { c = get(id); r = run(c);
    const reps = r.classes.map((g) => g[0]), sub = N.poset(reps.map((i) => mat(c)[i]));
    assert.deepEqual(N.r0(sub.M), r.coverClass, id); assert.deepEqual(sub.cover, r.coverClass, id); }
});

test('missing values, values equal only as decimals, and the help-page matrix', () => {
  let c = get('one missing value'), r = run(c);
  assert.deepEqual(r.missing, [1]); assert.equal(r.inferior[1] + r.superior[1], 0); assert.match(r.notes.join(' '), /cannot be compared with any other \(as in netmeta\): B/); assert.ok(!r.top.includes(1));
  c = get('0.1 + 0.2 against 0.3: equal as decimals, unequal as doubles'); r = run(c); assert.equal(c.P[0][0], 0.30000000000000004); assert.equal(r.M[0][1], 1); assert.equal(r.M[1][0], 0); assert.equal(c.M[1][0], 0);
  c = get('help: Ribassin-Majed 2017, four outcomes'); r = run(c);
  assert.deepEqual(r.treatments, ['RT', 'IC-RT', 'IC-CRT', 'CRT', 'CRT-AC', 'RT-AC', 'IC-RT-AC']); assert.deepEqual(r.top.map((i) => r.treatments[i]), ['IC-CRT', 'CRT-AC', 'IC-RT-AC']);
  assert.equal(r.comparable, 8); assert.equal(r.pairs, 21); assert.deepEqual(r.level, [2, 1, 0, 1, 0, 1, 0]);
  const d = N.parse(N.EXAMPLE); assert.deepEqual(d.P, c.P); assert.deepEqual(d.treatments, c.treatments); assert.deepEqual(d.outcomes, c.outcomes);
  c = get('chain: same order on every outcome'); r = run(c); assert.equal(r.comparable, r.pairs); assert.match(r.notes.join(' '), /single chain/); assert.deepEqual(r.level, [5, 4, 3, 2, 1, 0]);
  c = get('antichain: opposite order on two outcomes'); r = run(c); assert.equal(r.comparable, 0); assert.match(r.notes.join(' '), /No two treatments can be ordered/); assert.equal(r.top.length, 5);
  c = get('no names'); assert.match(c.warnings.join(' '), /labelled 'A' to 'B'/); r = run(c); assert.deepEqual(r.treatments, ['a', 'b', 'c']); assert.deepEqual(r.outcomes, ['A', 'B']);
});

test('what R refuses is refused with a reason', () => {
  const expectR = { 'one treatment': 'subscript out of bounds', 'one outcome': 'Minimum number of two outcomes (equal to number of columns of ranking matrix).', 'a value above 1': 'All elements of ranking matrix must be between 0 and 1.',
    'a negative value': 'All elements of ranking matrix must be between 0 and 1.', 'percentages instead of proportions': 'All elements of ranking matrix must be between 0 and 1.' };
  const page = { 'one treatment': /At least two treatments/, 'one outcome': /At least two outcomes/, 'a value above 1': /between 0 and 1.*row 2, column 1 is 1\.5/, 'a negative value': /row 2, column 1 is -0\.1/, 'percentages instead of proportions': /between 0 and 1/ };
  for (const c of ref.cases.filter((x) => x.error)) { assert.equal(c.error, expectR[c.id], c.id); assert.throws(() => run(c), (e) => e.refusal === true && page[c.id].test(e.message), c.id); }
  assert.throws(() => N.poset([[0.1, 0.2], [0.3]]), (e) => e.refusal === true && /Row 2 has 1 values/.test(e.message));
  assert.throws(() => N.poset([[0.1, 0.2], [0.3, 0.4]], { treatments: ['A', 'A'] }), (e) => e.refusal === true && /same name/.test(e.message));
});

test('principal components equal prcomp(P, scale = TRUE) up to the sign of a component (82 matrices, below 3e-14); R\'s errors are refusals', () => {
  let n = 0, worst = 0, wsd = 0; const errs = {};
  for (const c of ref.cases) { if (c.error) continue;
    if (c['pc.error']) { errs[c['pc.error']] = (errs[c['pc.error']] || 0) + 1;
      assert.throws(() => N.prcomp(mat(c)), (e) => e.refusal === true && (/missing/.test(c['pc.error']) ? /need a value for every treatment/ : /same value for every treatment/).test(e.message), c.id); continue; }
    n++; const pc = N.prcomp(mat(c)), sd = c['pc.sdev'], top = sd[0]; assert.equal(pc.sdev.length, sd.length, c.id); assert.equal(sd.length, Math.min(c.n, c.o));
    sd.forEach((s, k) => { wsd = Math.max(wsd, Math.abs(s - pc.sdev[k]) / top);
      if (s < 1e-12 * top || sd.some((t, j) => j !== k && Math.abs(t - s) < 1e-8 * top)) return;            // direction not unique
      let dot = 0; c['pc.x'].forEach((row, i) => { dot += row[k] * pc.x[i][k]; }); const sg = dot < 0 ? -1 : 1;
      c['pc.x'].forEach((row, i) => { worst = Math.max(worst, Math.abs(row[k] - sg * pc.x[i][k]) / top); });
      c['pc.rotation'].forEach((row, i) => { worst = Math.max(worst, Math.abs(row[k] - sg * pc.rotation[i][k])); }); });
    pc.rotation[0].forEach((_, k) => { if (pc.sdev[k] > 1e-12 * top) assert.ok(pc.rotation.reduce((a, row) => a + row[k], 0) >= 0, c.id); });   // the page's sign rule
    c['pc.center'].forEach((v, k) => assert.ok(Math.abs(v - pc.center[k]) < 1e-15)); c['pc.scale'].forEach((v, k) => assert.ok(Math.abs(v - pc.scale[k]) < 1e-15)); }
  assert.equal(n, 82); assert.ok(worst < 3e-14, 'scores ' + worst); assert.ok(wsd < 1e-14, 'sdev ' + wsd);
  assert.deepEqual(errs, { "infinite or missing values in 'x'": 5, 'cannot rescale a constant/zero column to unit variance': 4 });
  // the five-outcome example of the netposet help page has a missing P-score, so R's biplot of it stops
  const c = get('Linde2015, five outcomes, random effects P-scores'); assert.equal(c.plot, "infinite or missing values in 'x'"); assert.equal(c.P.flat().filter((v) => v === null).length, 1);
});

test('layout, reading the data box, R code and CSV', () => {
  const d = N.parse(N.EXAMPLE), r = N.poset(d.P, d), lay = N.layout(r);
  assert.equal(lay.levels, 3); assert.deepEqual(lay.rows.map((x) => x.map((a) => r.treatments[r.classes[a][0]])), [['IC-CRT', 'CRT-AC', 'IC-RT-AC'], ['IC-RT', 'CRT', 'RT-AC'], ['RT']]);
  lay.pos.forEach((p) => assert.ok(p > 0 && p < 1));
  assert.deepEqual(N.parse('t\tA\tB\nx y\t0.1\tNA\nz\t0.5\t0.2').P, [[0.1, NaN], [0.5, 0.2]]); assert.deepEqual(N.parse('t;A;B\nx;0.1;0.3\nz;0.5;0.2').treatments, ['x', 'z']); assert.deepEqual(N.parse('t,A,B\nx,0.1,0.3\nz,0.5,0.2').P, [[0.1, 0.3], [0.5, 0.2]]);
  const R = (text, re) => assert.throws(() => N.parse(text), (e) => e.refusal === true && re.test(e.message), String(re));
  R('t A B\nx 0,1 0,3\nz 0,5 0,2', /comma between digits/); R('t;A;B\nx;0,1;0,3\nz;0,5;0,2', /comma between digits/); R('t,A,B\nx,0,1,0,3\nz,0,5,0,2', /If commas are decimal marks/);
  R('t A B\nx 15 33\nz 63 70', /percentages, divide them by 100/); R('t A B\nx 0.1 abc\nz 0.5 0.2', /"abc" is not a plain number/); R('t A B\nx 0.1\nz 0.5 0.2', /line 2 has 2 entries, the heading line has 3/);
  R('x 0.1 0.2\nz 0.5 0.2\ny 0.1 0.1', /must name the outcomes/); R('t A\nx 0.1\nz 0.5', /at least two outcomes/); R('t A B\nx 0.1 0.2', /at least two treatments/);
  const code = N.rCode(r); assert.match(code, /nrow = 7, byrow = TRUE/); assert.match(code, /c\("RT", "IC-RT", "IC-CRT", "CRT", "CRT-AC", "RT-AC", "IC-RT-AC"\)/); assert.match(code, /po <- netposet\(P\)/); assert.match(code, /plot\(po, "biplot"\)/); assert.match(code, / {2}0\.15, 0\.04, 0\.09, 0\.16,/);
  const tied = N.poset([[0.9, 0.8], [0.9, 0.8], [0.5, NaN]], { treatments: ['A', 'B', 'C'], outcomes: ['x', 'y'] }), tc = N.rCode(tied); assert.match(tc, /0\.5, NA/); assert.match(tc, /A and B have the same values/); assert.doesNotMatch(tc, /biplot/);
  const csv = N.csv(r).trim().split('\n'); assert.equal(csv[0], 'table,treatment,item,value'); assert.ok(csv.includes('ranking,RT,OS,0.15')); assert.ok(csv.includes('order,CRT-AC,at least as good as (number of treatments),3'));
  assert.ok(csv.includes('at least as good on every outcome,CRT-AC,CRT,direct step')); assert.ok(csv.includes('at least as good on every outcome,CRT-AC,RT,through another treatment')); assert.equal(csv.filter((l) => l.startsWith('at least as good on every outcome,')).length, 8);
});
