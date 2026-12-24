// R-package bug bench, lane mf-escalc: zero-cell corrections and arm order on the binary-outcome pages, against the
// classes of fault recorded for metafor 5.2-1 in audit rows M09 and M10 (escalc: one variance term built from the
// adjusted count where the unadjusted one belongs, or the reverse; group sizes taken from the wrong version of the
// table). Neither page offers escalc's addvi = FALSE, so the exact rows have no counterpart; the nearby risk is a
// correction that treats the two arms differently. Exact reference: swapping the arms of every study must negate
// every pooled and per-study estimate on the difference / log scale and leave every SE, Q and p-value unchanged.
// Pages: mh-peto (engine block of index.html, run verbatim), fragility (shared/fragility.js per-study effects and
// DerSimonian-Laird pool). Result on main fcd0b4e: does not show these specific faults on the tested inputs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import vm from 'node:vm';

const require = createRequire(import.meta.url);
globalThis.AlmMaCore = require('../../../../shared/ma-core.js');
const Frag = require('../../../../shared/fragility.js');
const html = readFileSync(new URL('../../../../mh-peto/index.html', import.meta.url), 'utf8');
const a0 = html.indexOf('// ---- engine (unchanged from pre-retrofit) ----'), b0 = html.indexOf('// ---- axis state', a0);
assert.ok(a0 >= 0 && b0 > a0, 'mh-peto engine block found');
const MH = vm.createContext({}); vm.runInContext(html.slice(a0, b0), MH);
const stats = { mhPeto: 0, fragility: 0 };
const bump = (k, v) => { if (v > stats[k]) stats[k] = v; };

// e1/n1 vs e2/n2 per study; sets with single zeros, double zeros, all-event arms and unequal arms.
const SETS = {
  ordinary: [[12, 100, 20, 100], [5, 60, 9, 55], [30, 200, 28, 210], [2, 40, 7, 45]],
  singleZeros: [[0, 20, 5, 20], [3, 20, 8, 20], [1, 100, 0, 100], [10, 20, 4, 20]],
  doubleZero: [[0, 50, 0, 50], [0, 20, 5, 20], [3, 20, 8, 20], [4, 80, 0, 75], [6, 30, 2, 33]],
  allEvents: [[20, 20, 18, 20], [15, 15, 15, 15], [9, 12, 12, 12], [7, 10, 4, 10]],
  unequalArms: [[0, 500, 3, 50], [2, 30, 0, 900], [1, 10, 4, 400], [8, 90, 1, 15]],
  rare: [[1, 2000, 0, 2000], [0, 1500, 2, 1500], [3, 5000, 1, 5000], [0, 800, 0, 800], [2, 1200, 5, 1300]],
};
const text = (rows, swap) => rows.map((r, i) => `s${i + 1}, ` + (swap ? [r[2], r[3], r[0], r[1]] : r).join(', ')).join('\n');
const num = x => (typeof x === 'number' && Number.isFinite(x));

// Walk two result objects together: keys in ANTI are negated by the swap, ratio keys invert, the rest must be equal.
const ANTI = new Set(['logEst', 'beta', 'z', 'yi']), SWAPLIMS = new Set(['lo', 'hi']);
function compare(a, b, path, measure, onDiff) {
  if (a === null || b === null) { assert.equal(a, b, path + ': estimable one way round only'); return; }
  if (Array.isArray(a)) { assert.equal(a.length, b.length, path); a.forEach((x, i) => compare(x, b[i], path + '[' + i + ']', measure, onDiff)); return; }
  if (typeof a === 'object') {
    for (const k of Object.keys(a)) {
      if (SWAPLIMS.has(k)) continue;   // limits change places: checked through est/se instead
      compare(a[k], b[k], path + '.' + k, measure, onDiff);
    }
    if ('lo' in a && 'hi' in a && num(a.lo) && num(b.hi)) {
      const ratio = 'logEst' in a;   // {est, logEst, seLog, lo, hi}: limits on the ratio scale
      onDiff(ratio ? Math.abs(Math.log(a.lo) + Math.log(b.hi)) : Math.abs(a.lo + b.hi), path + '.lo');
      onDiff(ratio ? Math.abs(Math.log(a.hi) + Math.log(b.lo)) : Math.abs(a.hi + b.lo), path + '.hi');
    }
    return;
  }
  if (!num(a) || !num(b)) { assert.ok(a === b || (Number.isNaN(a) && Number.isNaN(b)), `${path}: ${a} vs ${b}`); return; }
  const key = path.split('.').pop();
  if (ANTI.has(key)) onDiff(Math.abs(a + b) / Math.max(1, Math.abs(a)), path);
  else if (key === 'est') onDiff(/\.(mh|peto)\.est$/.test(path) && measure !== 'RD' ? Math.abs(Math.log(a) + Math.log(b)) : Math.abs(a + b), path);
  else if (key === 'MH' || key === 'kpos' || key === 'k' || key === 'df') onDiff(Math.abs(a - b) / Math.max(1, Math.abs(a)), path);
  else onDiff(Math.abs(a - b) / Math.max(1, Math.abs(a)), path);
}

test('M09/M10 class, mh-peto: swapping the arms mirrors MH, Peto, both side-by-side conventions, Q and the association tests', () => {
  let n = 0;
  for (const [name, rows] of Object.entries(SETS)) for (const measure of ['OR', 'RR', 'RD']) {
    const A = MH.analyse(MH.parse(text(rows, false)), measure), B = MH.analyse(MH.parse(text(rows, true)), measure);
    // RR is not symmetric under exchanging events and non-events, but it is antisymmetric under exchanging the arms.
    compare(JSON.parse(JSON.stringify(A)), JSON.parse(JSON.stringify(B)), name + '/' + measure, measure, (d, where) => {
      bump('mhPeto', d); n++;
      assert.ok(d < 1e-9, `${where}: differs by ${d} after swapping the arms`);
    });
  }
  assert.ok(n > 400, 'compared ' + n + ' numbers');
});

test('M09/M10 class, mh-peto: a table with a zero has 1/2 added to all four cells for its own estimate and variance', () => {
  const r = MH.escalcMH(MH.parse('s1, 0, 20, 5, 20\ns2, 3, 20, 8, 20'), 'OR');
  assert.ok(Math.abs(r.yi[0] - Math.log((0.5 * 15.5) / (20.5 * 5.5))) < 1e-12);
  assert.ok(Math.abs(r.vi[0] - (1 / 0.5 + 1 / 20.5 + 1 / 5.5 + 1 / 15.5)) < 1e-12);
  assert.ok(Math.abs(r.vi[1] - (1 / 3 + 1 / 17 + 1 / 8 + 1 / 12)) < 1e-12, 'a table without a zero is left alone');
  const rr = MH.escalcMH(MH.parse('s1, 0, 20, 5, 20\ns2, 3, 20, 8, 20'), 'RR');
  assert.ok(Math.abs(rr.vi[0] - (1 / 0.5 - 1 / 21 + 1 / 5.5 - 1 / 21)) < 1e-12, 'RR variance uses the corrected group sizes with the corrected counts');
});

test('M09/M10 class, fragility: per-study effects and the DL pool mirror when the arms are swapped', () => {
  let n = 0;
  for (const [name, rows] of Object.entries(SETS)) for (const measure of ['OR', 'RR', 'RD']) {
    const cols = swap => { const a = [], b = [], c = [], d = [];
      for (const r of rows) { const [e1, n1, e2, n2] = swap ? [r[2], r[3], r[0], r[1]] : r; a.push(e1); b.push(n1 - e1); c.push(e2); d.push(n2 - e2); }
      return [a, b, c, d]; };
    const [a, b, c, d] = cols(false), [a2, b2, c2, d2] = cols(true);
    for (let i = 0; i < rows.length; i++) {
      const x = Frag._escalc(a[i], b[i], c[i], d[i], measure, false), y = Frag._escalc(a2[i], b2[i], c2[i], d2[i], measure, false);
      const dd = Math.max(Math.abs(x.yi + y.yi), Math.abs(x.vi - y.vi) / x.vi); bump('fragility', dd); n++;
      assert.ok(dd < 1e-12, `${name}/${measure} study ${i + 1}`);
    }
    const p = Frag._pool(a, b, c, d, measure, false), q = Frag._pool(a2, b2, c2, d2, measure, false);
    const dd = Math.max(Math.abs(p.mu + q.mu), Math.abs(p.ciLo + q.ciHi), Math.abs(p.ciHi + q.ciLo)); bump('fragility', dd); n++;
    assert.ok(dd < 1e-10, `${name}/${measure} pooled: ${p.mu} vs ${q.mu}`);
  }
  assert.ok(n > 80);
});

test('largest differences (printed for the record)', () => {
  console.log('rbug mf-escalc arm-swap max differences:', JSON.stringify(stats));
});
