// funnel-plot/sunset.js against R: metaviz 0.4.0 viz_sunset() and the same quantities at full precision
// (funnel-plot/validate/sunset-reference.R, .json).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url);
const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..');
const S = require(join(root, 'funnel-plot', 'sunset.js'));
const ref = JSON.parse(readFileSync(join(root, 'funnel-plot', 'validate', 'sunset-reference.json'), 'utf8'));
const rl = (a, b) => (a === b ? 0 : Math.abs(a - b) / Math.max(Math.abs(a), Math.abs(b), 1e-300));
const get = (id) => ref.cases.find((c) => c.id === id);
const run = (c) => S.analyse(c.es, c.se, { trueEffect: c['true.effect.arg'], alpha: c.alpha, method: c.method });
const usable = ref.cases.filter((c) => !c.error && c.own && !c.own.error);
const rCaption = (c) => c.caption.replace(/d\[(\d\d) \* "%"\]/g, 'd[$1%]').replace(/O = (\d+)L/, 'O = $1');

test('reference: metaviz 0.4.0, 131 calls of viz_sunset, 3 stopped by R; band colours are RColorBrewer RdYlGn', () => {
  assert.match(ref.versions.metaviz, /^0\.4\.0/); assert.equal(ref.cases.length, 131); assert.equal(ref.cases.filter((c) => c.error).length, 3);
  assert.deepEqual(S.COLOURS, ref.versions.colours); assert.equal(usable.length, 127);
  assert.deepEqual(get('homeopath (metaviz, d)')['band.label'], S.BANDS.map((b) => 'Power ' + b));
});

test('power of each study, median power, E, O, chi-square, both p-values, R-Index, d33, d66 and band limits equal full-precision R (127 calls)', () => {
  const w = { summary: 0, power: 0, E: 0, c2: 0, p: 0, R: 0, d: 0, band: 0 }; let n = 0, undefinedTes = 0;
  for (const c of usable) { n++; const r = run(c), tight = c['own.tight'] && !c['own.tight'].error, o = tight ? c['own.tight'] : c.own, pooled = tight ? c['summary.tight'] : c.summary;
    w.summary = Math.max(w.summary, rl(r.summary, pooled)); assert.equal(r.O, o.O, c.id); assert.equal(r.k, c.es.length);
    r.power.forEach((p, i) => { w.power = Math.max(w.power, rl(p, o.power[i])); }); w.power = Math.max(w.power, rl(r.medianPower, o.med)); w.E = Math.max(w.E, rl(r.E, o.E));
    if (o.c2 === null || o.E > r.k * (1 - 1e-9)) { undefinedTes++; assert.ok(Number.isNaN(r.c2) && Number.isNaN(r.pTes), c.id); } else { w.c2 = Math.max(w.c2, rl(r.c2, o.c2)); w.p = Math.max(w.p, rl(r.pTes, o['p.tes']), rl(r.pExcess, o['p.excess'])); }
    w.R = Math.max(w.R, Math.abs(r.R - o.R), Math.abs(r.Rraw - o['R.raw']));
    for (const [a, b] of [[r.d33, o.d33], [r.d66, o.d66]]) { if (b === null) assert.equal(a, null, c.id); else w.d = Math.max(w.d, rl(a, b)); }
    o['band.se'].forEach((b, j) => { if (b === null) assert.equal(r.bandSe[j], null, c.id); else w.band = Math.max(w.band, rl(r.bandSe[j], b)); }); }
  assert.equal(n, 127); assert.ok(undefinedTes >= 4, String(undefinedTes));
  assert.ok(w.summary < 1e-9, 'pooled ' + w.summary); assert.ok(w.power < 1e-8, 'power ' + w.power); assert.ok(w.E < 1e-9, 'E ' + w.E); assert.ok(w.c2 < 1e-7, 'c2 ' + w.c2); assert.ok(w.p < 1e-7, 'p ' + w.p);
  assert.ok(w.R < 1e-9, 'R ' + w.R); assert.ok(w.d < 1e-13, 'd ' + w.d); assert.ok(w.band < 1e-8, 'bands ' + w.band);
  // with common-effect pooling or a given true effect nothing is iterated: agreement to rounding
  let wf = 0; for (const c of usable) { if (c['own.tight']) continue; const r = run(c); r.power.forEach((p, i) => { wf = Math.max(wf, rl(p, c.own.power[i])); }); wf = Math.max(wf, rl(r.E, c.own.E), rl(r.summary, c.summary)); }
  assert.ok(wf < 1e-12, 'fixed ' + wf);
});

test('what metaviz draws: axis limits, significance contours and its 1,000-point power bands are reproduced', () => {
  let n = 0, w = 0, wg = 0, gridErr = 0;
  for (const c of usable) { if (c['own.tight'] || /y limit|exp on/.test(c.id)) continue; const r = run(c), yl = [Math.min(...c.ylim), Math.max(...c.ylim)];
    if (c['y.axis'] === 'se') { n++; assert.equal(yl[0], 0); w = Math.max(w, rl(r.yLimit[1], yl[1]), rl(r.xLimit[0], c.xlim[0]), rl(r.xLimit[1], c.xlim[1]), rl(r.sig.x95, c['sig.x'][2]), rl(r.sig.x99, c['sig.x'][3]));
      assert.deepEqual(c['sig.y'], [yl[1], 0, yl[1], yl[1], 0, yl[1]]);
      // the grid point is within one step (0.1% of the axis) of the exact limit from the exact limit, where that limit is on the axis
      r.bandSe.forEach((s, j) => { if (s !== null && s < yl[1] && r.trueEffect !== 0) gridErr = Math.max(gridErr, Math.abs(c['band.end'][j] - s) / yl[1]); }); }
    const g = S.bandsGrid(yl, r.trueEffect, c.alpha, c['y.axis']);
    c['band.start'].forEach((b, j) => { wg = Math.max(wg, Math.abs(g.start[j] - b) / yl[1], Math.abs(g.end[j] - c['band.end'][j]) / yl[1]); }); }
  assert.ok(n >= 60, String(n)); assert.ok(w < 1e-14, 'limits ' + w); assert.ok(wg < 1e-12, 'grid ' + wg); assert.ok(gridErr > 1e-4 && gridErr < 1.01e-3, 'grid error ' + gridErr);
});

test('the text metaviz prints under the plot is reproduced, except d33 / d66 where its root tolerance of 0.001 moves the second decimal', () => {
  let same = 0, dOnly = 0;
  for (const c of usable) { if (c['own.tight'] || /exp on/.test(c.id)) continue; const mine = S.caption(run(c)), theirs = rCaption(c);
    if (mine === theirs) { same++; continue; }
    if (c.id === 'simulated, small unit (SE around 0.002) | true effect 0.3') {                               // E = k = 15, O = 10: R divides by zero and prints an 'excess'
      assert.match(theirs, /E = 15, O = 10, p\[TES\] < 0\.001/); assert.match(mine, /p\[TES\]NANA/); assert.equal(c.own.c2, 'Inf'); continue; }
    const strip = (t) => t.replace(/d\[33%\] = [^,]+, d\[66%\] = [^|]+\|/, '|'); assert.equal(strip(mine), strip(theirs), c.id); dOnly++;
    const d = /d\[33%\] = ([\d.]+), d\[66%\] = ([\d.]+)/.exec(theirs), r = run(c); assert.ok(Math.abs(Number(d[1]) - r.d33) < 0.0075 && Math.abs(Number(d[2]) - r.d66) < 0.0075, c.id); }
  assert.ok(same >= 80, String(same)); assert.ok(dOnly >= 3 && dOnly <= 8, String(dOnly));
  assert.equal(rCaption(get('homeopath (metaviz, d)')), 'alpha = 0.05, delta = -0.25 | med[power] = 14.3%, d[33%] = 0.43, d[66%] = 0.67 | E = 9.45, O = 15, p[TES] = 0.047, R-Index = 0.8%');
});

test('unit of measurement: metaviz prints d33 = 0 for small-unit data and "> 10" for large-unit data; the page gives the value', () => {
  let c = get('simulated, small unit (SE around 0.002)'), r = run(c);
  assert.match(rCaption(c), /d\[33%\] = 0, d\[66%\] = 0\.01 /); assert.ok(r.d33 > 0.002 && r.d33 < 0.004, String(r.d33)); assert.ok(rl(r.d33, c.own.d33) < 1e-13); assert.equal(S.sig(r.d33).length >= 5, true);
  c = get('simulated, large unit (SE around 50)'); r = run(c);
  assert.match(rCaption(c), /d\[33%\] = > 10, d\[66%\] = > 10 /); assert.ok(r.d33 > 50 && r.d66 > r.d33); assert.ok(rl(r.d66, c.own.d66) < 1e-13);
  // d33 and d66 scale with the unit, as they must
  const base = S.analyse([0.2, 0.5, 0.1], [0.1, 0.2, 0.15]), scaled = S.analyse([200, 500, 100], [100, 200, 150]);
  assert.ok(rl(scaled.d33, 1000 * base.d33) < 1e-12); assert.ok(rl(scaled.medianPower, base.medianPower) < 1e-12); assert.ok(rl(scaled.pTes, base.pTes) < 1e-10);
  c = get('homeopath | alpha 0.4 (above 0.33)'); r = run(c); assert.equal(r.d33, null); assert.ok(r.d66 > 0); assert.match(S.caption(r), /d\[33%\] = n\.a\./);
  assert.equal(get('homeopath | alpha 0.4 with exp on the x axis').error, 'non-numeric argument to mathematical function');   // metaviz stops when it transforms "n.a."
});

test('test of excess significance: metaviz gives a two-sided p-value, small also when fewer studies are significant than expected', () => {
  const c = get('dat.raudenbush1985 (SMD) | true effect 0.3'), r = run(c);
  assert.equal(r.O, 3); assert.ok(r.E > 8 && r.E < 8.2); assert.match(rCaption(c), /E = 8\.08, O = 3, p\[TES\] = 0\.018/);
  assert.ok(r.pTes < 0.02); assert.ok(r.pExcess > 0.99); assert.match(r.notes.join(' '), /Fewer studies are significant than expected \(3 against 8\.08\)/); assert.match(r.notes.join(' '), /not evidence of an excess/);
  const h = run(get('homeopath (metaviz, d)')); assert.ok(h.O > h.E); assert.ok(rl(h.pExcess, h.pTes / 2) < 1e-15); assert.doesNotMatch(h.notes.join(' '), /Fewer studies/);
  // every study with power 1: 0/0 in the chi-square; metaviz prints "NANA"
  const p1 = get('simulated, every study with power near 1'), r1 = run(p1);
  assert.match(rCaption(p1), /p\[TES\]NANA/); assert.ok(Number.isNaN(r1.pTes)); assert.equal(r1.E, r1.k); assert.match(r1.notes.join(' '), /not defined \(metaviz prints "NANA"\)/);
  const inf = run(get('simulated, small unit (SE around 0.002) | true effect 0.3')); assert.ok(Number.isNaN(inf.pTes)); assert.equal(inf.O, 10); assert.match(inf.notes.join(' '), /"< 0\.001" from a division by zero although fewer studies are significant/); assert.match(S.caption(r1), /p\[TES\]NANA/);
  assert.equal(S.fmtP(NaN), 'not defined');
});

test('power function, critical value and true effect 0', () => {
  assert.ok(Math.abs(S.zcrit(0.05) - 1.959963984540054) < 1e-15); assert.ok(Math.abs(S.zcrit(0.01) - 2.5758293035489) < 1e-13);
  assert.ok(Math.abs(S.power(0.1, 0, 0.05) - 0.05) < 1e-15); assert.equal(S.power(0.1, 0.3, 0.05), S.power(0.1, -0.3, 0.05));
  assert.ok(Math.abs(S.power(1, S.ncpFor(0.8, 0.05), 0.05) - 0.8) < 1e-14); assert.ok(Math.abs(S.ncpFor(0.8, 0.05) - 2.8015) < 1e-3);                // the familiar 2.80
  assert.ok(Number.isNaN(S.ncpFor(0.04, 0.05)));
  const c = get('homeopath | true effect 0'), r = run(c);
  assert.ok(r.bandSe.every((b) => b === null)); assert.ok(r.power.every((p) => Math.abs(p - 0.05) < 1e-15)); assert.match(r.notes.join(' '), /no power bands/); assert.ok(rl(r.E, 0.05 * r.k) < 1e-14);
  const one = run(get('one study')); assert.equal(one.k, 1); assert.match(one.notes.join(' '), /With 1 study the chi-square test/);
  const edge = run(get('z exactly at 1.96')); assert.equal(edge.O, get('z exactly at 1.96').own.O);
});

test('refusals, reading the data box, R code and CSV', () => {
  const R = (f, re) => assert.throws(f, (e) => e.refusal === true && re.test(e.message), String(re));
  assert.equal(get('negative standard error').error, 'Non-positive standard errors supplied'); R(() => S.analyse([0.1, 0.2], [0.1, -0.2]), /Study 2: the standard error must be positive/);
  assert.equal(get('alpha 0').error, 'sig_level must be a numeric value greater than 0 and smaller than 1'); R(() => S.analyse([0.1], [0.1], { alpha: 0 }), /above 0 and below 1/); R(() => S.analyse([0.1], [0.1], { alpha: 1 }), /above 0 and below 1/);
  R(() => S.analyse([0.1, NaN], [0.1, 0.2]), /Study 2: the effect size/); R(() => S.analyse([], []), /At least one study/); R(() => S.analyse([0.1], [0.1], { method: 'PM' }), /FE, DL or REML/); R(() => S.analyse([0.1], [0.1], { trueEffect: 'x' }), /true effect is not a number/);
  assert.deepEqual(S.parse('label, estimate, SE\nA, 0.2, 0.1\n# note\nB\t-0.3\t0.2\nC; 1e-1; .05'), { labels: ['A', 'B', 'C'], es: [0.2, -0.3, 0.1], se: [0.1, 0.2, 0.05] });
  R(() => S.parse('A; 0,2; 0,1'), /comma between digits/); R(() => S.parse('A, 0,2, 0,1'), /three entries.*decimal marks/); R(() => S.parse('A, 0.2, 0'), /must be positive/); R(() => S.parse('A, x, 0.1'), /estimate "x" is not a plain number/); R(() => S.parse(''), /at least one study/);
  const c = get('homeopath (metaviz, d)'), r = run(c), code = S.rCode(r);
  assert.match(code, /^library\(metaviz\)/); assert.match(code, /viz_sunset\(dat\)\n/); assert.match(code, /p\.excess = if \(O > E\)/);
  const r2 = S.analyse(c.es, c.se, { trueEffect: 0.3, alpha: 0.01, method: 'DL' }); assert.match(S.rCode(r2), /viz_sunset\(dat, true_effect = 0\.3, method = "DL", sig_level = 0\.01\)/); assert.match(S.rCode(r2), /delta <- 0\.3\n/);
  const csv = S.csv(r, c.es.map((_, i) => 'S' + (i + 1))).trim().split('\n'); assert.equal(csv[0], 'section,item,effect,se,p_two_sided,power,value'); assert.equal(csv.filter((l) => l.startsWith('study,')).length, 54);
  assert.ok(csv.includes('summary,median power,,,,,' + r.medianPower)); assert.ok(csv.includes('summary,observed number of significant studies,,,,,15')); assert.equal(csv.filter((l) => l.startsWith('power band,')).length, 8);
  assert.equal(S._rround(0.125, 2), 0.12); assert.equal(S._rround(2.5, 0), 2); assert.equal(S._rround(14.2968, 1), 14.3);
});

test('a first line is a heading only with no digit; a first data row with two bad numbers is refused, not dropped', () => {
  const R2 = (fn, re) => assert.throws(fn, (e) => re.test(e.message));
  R2(() => S.parse('S1, abc, def\nB, 0.3, 0.2'), /estimate "abc" is not a plain number/);
  R2(() => S.parse('Study 2020, x, y\nB, 0.3, 0.2'), /not a plain number/);
  assert.deepEqual(S.parse('label, estimate, SE\nA, 0.2, 0.1'), { labels: ['A'], es: [0.2], se: [0.1] });
});

// ---- round 15 ----
test('a label with a comma is read as a label when the last two fields are the numbers; decimal commas are still refused', () => {
  assert.deepEqual(S.parse('Smith, Jr., 0.2, 0.1\nB, 0.5, 0.2'), { labels: ['Smith, Jr.', 'B'], es: [0.2, 0.5], se: [0.1, 0.2] });
  assert.throws(() => S.parse('A, 0,2, 0,1'), /three entries.*decimal marks/);
  assert.throws(() => S.parse('A, 0.2, 0.1, 0.3'), /three entries/);
  assert.throws(() => S.parse('A, B, x, 0.1'), /three entries/);
});
test('power within rounding of 1 but not exactly 1: the note about R printing an enormous chi-square only when fewer studies are significant than expected', () => {
  // O < k: one study is not significant, so R divides by a tiny non-zero number and prints an enormous chi-square
  const r = S.analyse([2, 2.01, 0, 2.02], [0.01, 0.02, 0.015, 0.012], { trueEffect: 2 });
  assert.ok(Number.isNaN(r.c2)); assert.ok(r.O < r.k);
  assert.match(r.notes.join(' '), /R .*enormous chi-square|chi-square of the order of billions/);
  // O = k: R gives chi-square about 2e-9 and p about 0.99996, not an enormous number: the note must not say so
  const a = S.analyse([2, 2.01, 1.99], [0.01, 0.02, 0.015], { trueEffect: 2 });
  assert.ok(Number.isNaN(a.c2)); assert.equal(a.O, a.k);
  assert.doesNotMatch(a.notes.join(' '), /enormous chi-square|order of billions/);
});
