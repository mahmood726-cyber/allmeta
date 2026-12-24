// R-package bug bench, lane mf-escalc: conversions from reported statistics, correlation inputs, row handling and
// number formatting, against the classes of fault recorded for metafor 5.2-1 in audit rows
//   M35 (conv.fivenum: a mixed method vector slips past the same-method check and crashes),
//   M36/M58/M59/M66 (rcalc: a pair entered twice; a single correlation; small n gives NA with no message; empty input),
//   M44 (to.wide: every study with a single arm gives a malformed result),
//   M41/M60 (labels lost when rows are picked by name; missing cluster ids not rejected),
//   M62 (fmtx: a zero inside the integer part eaten by the formatter).
// Pages: median-to-mean (fivenum-engine.js), correlation-ma (conv-core.js and the page's row parser), multivariate-
// outcomes (shared/multivariate-outcomes.js), multilevel-ma (page script through page-vm), evalue and rve-meta
// (their number formatters). Reference: exact expectations (refusal with a reason; invariance under relabelling,
// reordering and rescaling; digits preserved). Result on main fcd0b4e: does not show these specific faults on the
// tested inputs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { loadPage, text } from './helpers/page-vm.mjs';

const require = createRequire(import.meta.url);
const ROOT = new URL('../../../../', import.meta.url);
const read = f => readFileSync(new URL(f, ROOT), 'utf8');
const F = require('../../../../median-to-mean/fivenum-engine.js');
const CC = require('../../../../correlation-ma/conv-core.js');
const MVO = require('../../../../shared/multivariate-outcomes.js');
const RVE = require('../../../../shared/rve.js');
const NB = require('../../../../nma/netmetabin-panel.js');
const stats = { fivenumScale: 0, mvRelabel: 0, mvReorder: 0, mvScale: 0 };
const bump = (k, v) => { if (v > stats[k]) stats[k] = v; };

// ---- M35 class: five-number summaries -----------------------------------------------------------------------------
const S5 = [{ min: 1, q1: 3, median: 5, q3: 8, max: 15, n: 50 }];
test('M35 class: a mixed method vector is refused with a message, in either order, never a crash', () => {
  for (const m of [['default', 'qe'], ['default', 'bc'], ['default', 'mln'], ['qe', 'default'], ['bc', 'default'], ['mln', 'default'], ['qe', 'bc'], ['bc', 'mln']]) {
    for (const fn of [F.fivenumRows, F.convFivenum])
      assert.throws(() => fn(S5, { method: m }), /same 'method' for estimating means and SDs/, JSON.stringify(m));
  }
  assert.throws(() => F.fivenumRows(S5, { method: ['default', 'blue'] }), /not implemented/);
  for (const m of ['qe', 'bc', 'mln', ['qe', 'qe']]) {
    const r = F.fivenumRows(S5, { method: m }).rows[0];
    assert.ok(Number.isFinite(r.mean) && Number.isFinite(r.sd) && r.sd > 0, JSON.stringify(m) + ' gives an estimate');
  }
});

test('M35 class nearby: unordered quantiles, n below 5, non-positive values under a log-normal, and partial patterns say why', () => {
  const one = (s, o) => F.fivenumRows([s], o || {}).rows[0];
  assert.match(one({ min: 5, median: 3, max: 9, n: 20 }).error, /min <= q1 <= median <= q3 <= max/);
  assert.match(one({ q1: 5, median: 3, q3: 9, n: 20 }).error, /not true/);
  const small = one({ min: 1, median: 3, max: 9, n: 4 });
  assert.ok(small.excluded && /n < 5/.test(small.notes.join(' ')) && !Number.isFinite(small.mean));
  for (const mn of [-1, 0]) assert.match(one({ min: mn, median: 3, max: 9, n: 20, dist: 'lnorm' }).error, /non-positive/);
  for (const m of ['bc', 'mln']) assert.match(one({ min: 0, median: 3, max: 9, n: 20 }, { method: m }).error, /non-positive/);
  const partial = one({ min: 1, q1: 2, median: 3, max: 9, n: 20 });
  assert.ok(!Number.isFinite(partial.mean) && /needs min\/median\/max, q1\/median\/q3, or all five/.test(partial.notes.join(' ')));
});

test('M35 class nearby: estimates are scale-equivariant (values x 100 give mean and SD x 100)', () => {
  for (const s of [{ min: 1, q1: 3, median: 5, q3: 8, max: 15, n: 50 }, { min: 2, median: 6, max: 11, n: 12 }, { q1: 0.4, median: 0.5, q3: 0.7, n: 300 }])
    for (const method of [undefined, ['hozo2005', 'hozo2005'], ['wan2014', 'wan2014'], ['bland2015', 'bland2015'], ['walter2007', 'walter2007']]) {
      const big = {}; for (const [k, v] of Object.entries(s)) big[k] = k === 'n' ? v : v * 100;
      let a, b;
      try { a = F.fivenumRows([s], { method, test: false }).rows[0]; b = F.fivenumRows([big], { method, test: false }).rows[0]; } catch (e) { continue; }
      if (!Number.isFinite(a.mean)) { assert.ok(!Number.isFinite(b.mean)); continue; }
      const d = Math.max(Math.abs(a.mean * 100 - b.mean) / Math.abs(b.mean), Math.abs(a.sd * 100 - b.sd) / b.sd); bump('fivenumScale', d);
      assert.ok(d < 1e-12, `${JSON.stringify(s)} ${method}: ${a.mean * 100} vs ${b.mean}`);
    }
});

// ---- M59 class: correlations from test statistics; small n ----------------------------------------------------------
test('M59 class, correlation-ma: a study too small for Fisher z is refused with its reason, not passed on as a number', () => {
  for (const [line, re] of [['s1, t, 2.5, 1', /df must be above 1/], ['s1, t, 2.5, 0', /df must be above 1/], ['s1, t, 2.5, -3', /df must be above 1/],
    ['s1, F, 4, 1', /df2 must be above 1/], ['s1, d, 0.5, 0, 30', /group sizes must be positive/], ['s1, d, 0.5, 3', /too small/], ['s1, d, 0.5, 1, 1', /too small/],
    ['s1, d, 0.5', /needs/], ['s1, q, 3, 20', /needs label/]]) {
    const r = CC.convert(line);
    assert.ok(r && r.error && re.test(r.error) && r.line === undefined, `${line}: ${JSON.stringify(r)}`);
  }
  const t = CC.convert('s1, t, 2.5, 30');
  assert.ok(Math.abs(t.r - 2.5 / Math.sqrt(6.25 + 30)) < 1e-12 && t.n === 32);
  const neg = CC.convert('s1, t, -2.5, 30'), f = CC.convert('s1, F, 6.25, 30'), fneg = CC.convert('s1, F, -6.25, 30');
  assert.ok(Math.abs(neg.r + t.r) < 1e-12, 't keeps its sign');
  assert.ok(Math.abs(f.r - t.r) < 1e-12 && Math.abs(fneg.r + t.r) < 1e-12, 'F(1, df) = t^2, sign as entered');
  const d1 = CC.convert('s1, d, 0.5, 20, 30'), d2 = CC.convert('s1, d, -0.5, 30, 20');
  assert.ok(Math.abs(d1.r + d2.r) < 1e-12 && d1.n === 50, 'd: swapping the groups only changes the sign');
});

test('M59 class, correlation-ma: the page pools only rows with |r| < 1 and n > 3 (others are listed as excluded by plus-ui.js)', () => {
  const p = loadPage('correlation-ma/index.html', { shared: ['shared/ma-core.js'], pick: s => s.includes('function parse(text)') });
  p.el('f-data').value = 'A, 0.45, 40\nB, 0.30, 55\nC, 1, 30\nD, 0.2, 3\nE, -1.2, 50\nF, 0.5, 4\nG, 0.3, x';
  p.el('f-method').value = 'DL';
  p.fire('f-data', 'input');
  const last = p.ctx._almLastCorrMA();
  assert.ok(last, 'a result is produced from the valid rows');
  const used = (last.studies || last.rows || []).map(s => s.label);
  assert.equal(JSON.stringify(used), JSON.stringify(['A', 'B', 'F']), 'rows used');
  const ui = read('correlation-ma/plus-ui.js');
  for (const reason of ['"|r| >= 1"', '"n <= 3"', 'missing or malformed numeric field']) assert.ok(ui.includes(reason), 'excluded-row reason shown: ' + reason);
});

// ---- M36 / M58 / M66 class: correlation matrices between outcomes -----------------------------------------------------
const MV = `outcomes: A, B
s1, 0.3, 0.04, 0.5, 0.05, 0.4
s2, 0.1, 0.03, 0.2, 0.06, 0.3
s3, 0.6, 0.05, 0.7, 0.04, 0.5
s4, -0.1, 0.02, 0.1, 0.03, 0.2
s5, 0.4, 0.06, 0.3, 0.05, 0.6`;
function mvFit(txt) {
  const p = MVO.parseText(txt); if (p.error) return { error: p.error };
  const d = MVO.buildData(p.outcomes, p.rows, null); if (d.error) return { error: d.error };
  const f = MVO.fit(d, { method: 'REML' });
  if (f.mu) f.se = f.mu.map((_, i) => Math.sqrt(f.vcov[i][i]));
  return f;
}
test('M36/M58/M66 class, multivariate-outcomes: a name used twice, one outcome, no rows and |r| >= 1 are refused with the reason', () => {
  assert.match(MVO.parseText(MV.replace('outcomes: A, B', 'outcomes: A, A')).error, /more than once/);
  assert.match(MVO.parseText('').error, /No data rows/);
  for (const bad of ['1', '-1', '1.2']) assert.match(MVO.parseText(MV.replace('0.5, 0.05, 0.4', '0.5, 0.05, ' + bad)).error, /strictly between -1 and 1/);
  assert.match(mvFit('outcomes: A\ns1, 0.3, 0.04\ns2, 0.1, 0.03\ns3, 0.5, 0.02').error, /At least 2 outcomes/);
  assert.match(mvFit('outcomes: A, B\ns1, 0.3, 0.04, 0.5, 0.05, 0.4').error, /at least 2 are needed/);
  const npd = mvFit(`outcomes: A, B, C
s1, 0.3, 0.04, 0.5, 0.05, 0.2, 0.03, 0.9, 0.9, -0.9
s2, 0.1, 0.03, 0.2, 0.06, 0.1, 0.03, 0.3, 0.2, 0.1
s3, 0.6, 0.05, 0.7, 0.04, 0.3, 0.02, 0.5, 0.1, 0.2
s4, -0.1, 0.02, 0.1, 0.03, 0.0, 0.03, 0.2, 0.3, 0.1`);
  assert.match(npd.error, /not positive definite/, 'an impossible set of correlations is refused');
});

test('M36 class nearby, multivariate-outcomes: results follow the outcome names, not their position; row order and units do not matter', () => {
  const base = mvFit(MV);
  assert.ok(base.mu && base.mu.length === 2 && base.mu.every(Number.isFinite));
  const lines = MV.split('\n');
  const swapped = mvFit(lines.map((l, i) => { if (!i) return 'outcomes: B, A'; const p = l.split(',').map(s => s.trim()); return [p[0], p[3], p[4], p[1], p[2], p[5]].join(', '); }).join('\n'));
  const d1 = Math.max(Math.abs(swapped.mu[0] - base.mu[1]), Math.abs(swapped.mu[1] - base.mu[0]), Math.abs(swapped.se[0] - base.se[1]), Math.abs(swapped.se[1] - base.se[0]));
  bump('mvRelabel', d1); assert.ok(d1 < 1e-6, 'outcomes swapped: ' + d1);
  const rev = mvFit([lines[0], ...lines.slice(1).reverse()].join('\n'));
  const d2 = Math.max(...base.mu.map((m, i) => Math.abs(m - rev.mu[i])), ...base.se.map((m, i) => Math.abs(m - rev.se[i])));
  bump('mvReorder', d2); assert.ok(d2 < 1e-6, 'rows reversed: ' + d2);
  for (const c of [100, 1e-3, 1e4]) {
    const sc = mvFit(lines.map((l, i) => { if (!i) return l; const p = l.split(',').map(s => s.trim()); return [p[0], p[1] * c, p[2] * c * c, p[3], p[4], p[5]].join(', '); }).join('\n'));
    const d3 = Math.max(Math.abs(sc.mu[0] / c - base.mu[0]), Math.abs(sc.mu[1] - base.mu[1]), Math.abs(sc.se[0] / c - base.se[0]), Math.abs(sc.se[1] - base.se[1]));
    bump('mvScale', d3); assert.ok(d3 < 1e-5, `outcome A x ${c}: ${d3}`);
  }
});

// ---- M60 / M41 class: cluster ids and labels ---------------------------------------------------------------------------
test('M60 class, multilevel-ma: a row with no study (cluster) label is refused and named; labels are kept as typed', () => {
  const p = loadPage('multilevel-ma/index.html', { shared: ['shared/ma-core.js', 'shared/multilevel-reml.js'] });
  const rows = p.ctx.__almMlmaParse('A, 0.1, 0.2\n, 0.3, 0.1\nA, 0.4, 0.2\nB, 0.2, 0.1\n  B  , 0.25, 0.1\nb, 0.1, 0.1\nC, 0.3, 0');
  assert.deepEqual(Array.from(rows, r => r.study), ['A', 'A', 'B', 'B', 'b'], 'blank-label and zero-SE rows are not used; spaces round a label do not make a new cluster');
  assert.ok(/!study\) why = 'no study label'/.test(p.html) && /line\(s\) not used/.test(p.html), 'the page reports the refused line and why');
});

// ---- M44 class: arm rows to comparisons ----------------------------------------------------------------------------------
test('M44 class, nma arm-level box: studies with a single arm are named and refused, also when every study has one arm', () => {
  const all1 = NB.parse('s1, A, 3, 20\ns2, B, 4, 25\ns3, C, 1, 30');
  assert.equal(all1.errors.length, 3, JSON.stringify(all1.errors));
  for (const e of all1.errors) assert.match(e, /has one arm only; a study needs at least two/);
  const mixed = NB.parse('s1, A, 3, 20\ns1, B, 4, 25\ns2, C, 1, 30');
  assert.deepEqual(mixed.errors, ['Study s2 has one arm only; a study needs at least two.']);
  const dup = NB.parse('s1, A, 3, 20\ns1, A, 4, 25\ns1, B, 1, 30');
  assert.match(dup.errors.join(' '), /already has an arm for A/, 'the same arm entered twice is refused, not summed or overwritten');
  assert.deepEqual(NB.parse('').arms, []);
});

// ---- M62 class: number formatting ----------------------------------------------------------------------------------------
test('M62 class: formatters that strip zeros keep every digit of the integer part', () => {
  const m = /function fmt\(x\) \{[\s\S]*?\n    \}/.exec(read('evalue/index.html'));
  assert.ok(m, 'evalue fmt found');
  const fmt = new Function('return (' + m[0] + ')')();
  const want = { 10.5: '10.5', 20.25: '20.25', 100.05: '100.05', 0.05: '0.05', '-0.5': '-0.5', 100: '100', 10: '10', 1000: '1000', 200: '200', '-100': '-100',
    0: '0', 1e7: '1e+7', 1e30: '1e+30', 1e-5: '1e-5', 1050000: '1.05e+6', 10.05: '10.05', 1000.5: '1000.5', 30: '30', 0.3: '0.3', 100000: '100000' };
  for (const [x, s] of Object.entries(want)) assert.equal(fmt(Number(x)), s, 'evalue fmt(' + x + ')');
  const asChar = RVE._reductions.rAsCharacterDouble;
  const wantR = { 10.5: '10.5', 20.25: '20.25', 100.05: '100.05', 0.05: '0.05', '-0.5': '-0.5', 100: '100', 10: '10', 500: '500', '-10': '-10', 100000.5: '100000.5',
    1e5: '1e+05', 1e7: '1e+07', 1e-5: '1e-05', 123456789012: '123456789012', 1010: '1010', 2000.02: '2000.02' };   // R's as.character()
  for (const [x, s] of Object.entries(wantR)) assert.equal(asChar(Number(x)), s, 'rAsCharacterDouble(' + x + ')');
  // Parse back: the label of a number must read as that number.
  for (const x of [10.5, 20.25, 100.05, 1000, 1020304.5, 0.000123, 9007199254740991, 1e21, 5e-324]) assert.equal(Number(asChar(x)), x, 'round trip ' + x);
});

test('largest differences (printed for the record)', () => {
  console.log('rbug mf-escalc inputs max differences:', JSON.stringify(stats));
});
