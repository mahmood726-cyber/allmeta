// [R-package bug bench, lane nm-core] Inconsistency pages against the netmeta register classes: tiny or huge
// standard errors (rows 1, 2), split/path results that depend on how rows are written (rows 5, 6, 49, 73), a test
// reported where there are no degrees of freedom (row 50), and impact analyses that break with multi-arm studies
// or do not hold tau2 fixed (rows 30, 32, 33). Networks: rbug-nm-core-networks.json (netmeta 3.4-0).
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { harness } from '../../../../nma-inconsistency/tests/numerics-harness.mjs';
import { loadPage, text } from './helpers/page-vm.mjs';
import { R, IDS, rowsOf, scale, variants, twoArmOnly, rel, tracker } from './rbug-nm-core-lib.mjs';

const require = createRequire(import.meta.url);
const SCALES = [1e-8, 1e-4, 1, 1e4, 1e8];
const incoText = rows => rows.map(r => [r.t2, r.t1, r.est, r.se, r.study].join(',')).join('\n');
function inco(rows, model) { const { c, elements } = harness(); elements.get('f-model').value = model; c.__almIncoLoad(incoText(rows)); return c._almLastInco(); }
const key = c => c.split(' vs ').sort().join('|');

test('nma-inconsistency: node splits and the design-by-treatment test are unit-, order- and direction-free', () => {
  const t = tracker();
  for (const id of IDS) for (const model of ['FE', 'DL', 'REML']) {
    const b = inco(rowsOf(id), model);
    assert.ok(b && b.nodeSplit, `${id}/${model}: no result`);
    const v0 = Math.min(...R[id].data.seTE) ** 2, m0 = new Map(b.nodeSplit.map(x => [key(x.comparison), x]));
    const vs = variants(rowsOf(id));
    for (const vn of ['plain', 'shuffled', 'flipped', 'allFlipped']) for (const s of SCALES) {
      const tag = `${id}/${model}/${vn}/x${s}`, r = inco(scale(vs[vn], s), model);
      assert.ok(r && r.nodeSplit, `${tag}: refused (${r && r.reason})`);
      assert.equal(r.nodeSplit.length, b.nodeSplit.length, `${tag}: number of splits`);
      t.bump('tau2', Math.abs(r.tau2 / (s * s) - b.tau2) / Math.max(b.tau2, v0), tag);
      for (const ns of r.nodeSplit) {
        const o = m0.get(key(ns.comparison));
        assert.ok(o, `${tag}: split ${ns.comparison} appeared`);
        assert.equal(ns.p == null, o.p == null, `${tag}: p availability of ${ns.comparison}`);
        if (ns.p != null) { t.bump('split p', Math.abs(ns.p - o.p), tag); t.bump('split difference', Math.abs(Math.abs(ns.diff) / s - Math.abs(o.diff)) / Math.max(Math.abs(o.diff), Math.sqrt(v0)), tag); }
      }
      assert.equal(r.dbt.df, b.dbt.df, `${tag}: design-by-treatment df`);
      t.bump('design-by-treatment Q', Math.abs(r.dbt.Q - b.dbt.Q) / Math.max(1, b.dbt.Q), tag);
    }
  }
  assert.deepEqual(t.over({ tau2: 1e-5, 'split p': 1e-6, 'split difference': 1e-5, 'design-by-treatment Q': 1e-6 }), []);
});

test('nma-inconsistency: direct, indirect and p equal netmeta netsplit (common and DL random)', () => {
  const t = tracker();
  for (const id of ['senn', 'simulated', 'rd100k']) for (const model of ['FE', 'DL']) {
    const ref = R[id].fits.find(f => f.method === 'DL'), sp = ref.split, fe = model === 'FE', r = inco(rowsOf(id), model);
    const y0 = Math.max(...R[id].data.TE.map(Math.abs));
    if (!fe) t.bump('tau2', Math.abs(r.tau2 - ref.tau2) / Math.max(ref.tau2, 1e-12), `${id}`);
    let n = 0;
    for (const ns of r.nodeSplit) {
      const [a, b] = ns.comparison.split(' vs ');
      let i = sp.comp.indexOf(a + ':' + b); if (i < 0) i = sp.comp.indexOf(b + ':' + a);
      assert.ok(i >= 0, `${id}: ${ns.comparison} is not a netmeta comparison`);
      const d = fe ? sp.dirc[i] : sp.dirr[i], ind = fe ? sp.indc[i] : sp.indr[i], p = fe ? sp.pc[i] : sp.pr[i];
      if (!ns.direct || !ns.indirect || ns.p == null || d == null || ind == null || p == null) continue;
      n++;
      const tag = `${id}/${model}/${ns.comparison}`;
      t.bump('direct', Math.abs(Math.abs(ns.direct.mean) - Math.abs(d)) / y0, tag);
      t.bump('indirect', Math.abs(Math.abs(ns.indirect.mean) - Math.abs(ind)) / y0, tag);
      t.bump('p', Math.abs(ns.p - p), tag);
    }
    assert.ok(n >= 3, `${id}/${model}: only ${n} splits compared`);
  }
  assert.deepEqual(t.over({ tau2: 1e-8, direct: 1e-8, indirect: 1e-7, p: 1e-6 }), []);
});

test('nma-inconsistency: a star network has nothing to test, and says so with df 0 and no p-value (row 50)', () => {
  for (const model of ['FE', 'DL']) for (const s of SCALES) {
    const r = inco(scale(rowsOf('star'), s), model);
    assert.equal(r.dbt.df, 0); assert.equal(r.dbt.p, null);
    assert.ok(r.nodeSplit.every(ns => ns.p == null), 'no split p-value without indirect evidence');
  }
});

test('net-impact: study impact works with multi-arm studies, holds tau2 as given, and is unit- and order-free', () => {
  const N = require('../../../../nma-inconsistency/net-impact.js');
  const { c: page } = harness();
  const csv = rows => rows.map(r => [r.t2, r.t1, r.est, r.se, r.study].map(x => '"' + x + '"').join(',')).join('\n');
  const t = tracker();
  for (const id of ['senn', 'simulated', 'rd100k', 'star']) for (const frac of [0, 0.5]) {
    const base = rowsOf(id), tau2 = frac * Math.max(...base.map(r => r.se)) ** 2, vs = variants(base);
    const b = N.impact({ fitNMA: page.fitNMA }, page.parse(csv(base)), tau2);
    assert.ok(b.matrix.length === b.studies.length && b.matrix.flat().some(v => v > 0), `${id}: empty impact matrix`);
    for (const vn of ['shuffled', 'flipped']) for (const s of SCALES) {
      const tag = `${id}/tau2 ${frac}/${vn}/x${s}`;
      const im = N.impact({ fitNMA: page.fitNMA }, page.parse(csv(scale(vs[vn], s))), tau2 * s * s);
      const si = im.studies.map(x => b.studies.indexOf(x)), ci = im.comparisons.map(c => b.comparisons.findIndex(d => d.join('|') === c.join('|')));
      assert.ok(!si.includes(-1) && !ci.includes(-1), `${tag}: labels changed`);
      im.matrix.forEach((row, i) => row.forEach((v, j) => { const o = b.matrix[si[i]][ci[j]]; assert.equal(v == null, o == null, tag); if (v != null) t.bump('impact', Math.abs(v - o), tag); }));
    }
  }
  assert.deepEqual(t.over({ impact: 1e-9 }), []);
});

test('nma-global-inconsistency: Q, the Q difference, p and estimates are unit- and order-free (1e-12 to 1e12)', () => {
  const p = loadPage('nma-global-inconsistency/index.html', { pick: s => s.includes('function fit(') });
  const run = rows => { p.ctx.__almNgiLoad(rows.map(r => [r.t1, r.t2, r.est, r.se].join(', ')).join('\n')); return { r: p.ctx._almLastNgi(), msg: text(p.el('lr-result').innerHTML) }; };
  const t = tracker();
  for (const [id, base] of Object.entries({ senn: twoArmOnly('senn'), simulated: twoArmOnly('simulated'), rd100k: twoArmOnly('rd100k'), k1tri: rowsOf('k1tri') })) {
    const b = run(base).r; assert.ok(b, `${id}: refused`);
    const vs = variants(base), v0 = Math.min(...base.map(r => r.se)) ** 2, y0 = Math.max(...base.map(r => Math.abs(r.est)));
    for (const vn of ['plain', 'shuffled', 'flipped']) for (const s of [1e-12, ...SCALES, 1e12]) {
      const tag = `${id}/${vn}/x${s}`, r = run(scale(vs[vn], s)).r;
      assert.ok(r, `${tag}: refused`);
      t.bump('consistency Q', rel(r.cons.Q, b.cons.Q, 1e-9), tag);
      t.bump('Q difference', Math.abs(r.dQ - b.dQ) / Math.max(1, b.dQ), tag);
      assert.equal(r.dDf, b.dDf, tag);
      if (!(Number.isNaN(r.p) && Number.isNaN(b.p)) && !(r.p == null && b.p == null)) t.bump('p', Math.abs(r.p - b.p), tag);
      t.bump('tau2', Math.abs(r.cons.tau2 / (s * s) - b.cons.tau2) / Math.max(b.cons.tau2, v0), tag);
      for (const k of Object.keys(b.estimates)) t.bump('estimate', Math.abs(r.estimates[k] / s - b.estimates[k]) / y0, tag);
    }
  }
  assert.deepEqual(t.over({ 'consistency Q': 1e-8, 'Q difference': 1e-8, p: 1e-8, tau2: 1e-8, estimate: 1e-9 }), []);
  const star = run(rowsOf('star'));
  assert.ok(!star.r || star.r.dDf === 0, 'star network: no inconsistency degrees of freedom');
  assert.match(star.msg, /not testable|cannot be tested|no loop|nothing to test/i);
});
