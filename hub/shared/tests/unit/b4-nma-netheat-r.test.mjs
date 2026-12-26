// nma/netheat-panel.js against netmeta 3.4-0 netheat(), decomp.design(), nma_krahn() and tau.within() on the 12
// networks of nma/validate/displays-input.csv (nma/validate/netheat-reference.R -> netheat-reference.json).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../../../..');
globalThis.AlmNmaMultiarm = require(path.join(root, 'shared/nma-multiarm-v1.js'));
const N = require(path.join(root, 'nma/netheat-panel.js'));
const fx = JSON.parse(fs.readFileSync(path.join(root, 'nma/validate/netheat-reference.json'), 'utf8'));
const csv = fs.readFileSync(path.join(root, 'nma/validate/displays-input.csv'), 'utf8').split(/\r?\n/).slice(1).filter(Boolean).map((l) => l.split('\t'));
const byName = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
const data = (id) => { const rows = csv.filter((r) => r[0] === id).map((r) => ({ study: r[1], t1: r[2], t2: r[3], est: +r[4], se: +r[5] })); return { rows, trts: [...new Set(rows.flatMap((r) => [r.t1, r.t2]))].sort(byName) }; };
function tally() {
  const m = {};
  return { rec(name, a, b, where) {
    const A = [a].flat(Infinity), B = [b].flat(Infinity); assert.equal(A.length, B.length, `${name} ${where}: length`);
    const o = m[name] = m[name] || { n: 0, d: 0, w: '' };
    for (let i = 0; i < A.length; i++) {
      if (A[i] === null) { assert.ok(!Number.isFinite(B[i]), `${name} ${where}: R has NA at ${i}, page ${B[i]}`); continue; }
      const d = Math.abs(A[i] - B[i]) / Math.max(1, Math.abs(A[i])); o.n++; if (!(d <= o.d)) { o.d = d; o.w = where; }
    } },
    print(t) { for (const [k, v] of Object.entries(m)) t.diagnostic(`${k}: n = ${v.n}, max diff = ${v.d.toExponential(2)} (${v.w})`); }, m };
}

test('the fixture is the output of the committed R script on the committed input', () => {
  assert.match(fx.versions.netmeta, /^3\.4[.-]0$/);
  assert.equal(fx.networks.length, 12);
  assert.equal(fx.networks.filter((n) => n.heat.common.diff).length, 10);
  assert.match(fs.readFileSync(path.join(root, 'nma/validate/netheat-reference.R'), 'utf8'), /body\(nh\)\[\[length\(body\(nh\)\)\]\] <- quote\(return\(/);
});

test('design-based model: designs, direct and network estimates, covariance matrix and tau within designs equal netmeta', (t) => {
  const T = tally();
  for (const net of fx.networks) {
    const d = data(net.id), K = N.krahn(d.rows, d.trts, 0), h = N.heat(d.rows, d.trts, {}), k = net.krahn;
    assert.deepEqual(K.rows.map((r) => r.design), k.design, net.id); assert.deepEqual(K.rows.map((r) => r.comparison), k.comparison, net.id);
    assert.deepEqual(K.rows.map((r) => r.narms), k.narms, net.id); assert.deepEqual(K.rows.map((r) => r.freq), k.freq, net.id);
    assert.deepEqual(d.trts, k.trts, net.id); assert.equal(h.nDesigns, k.d, net.id);
    T.rec('direct estimate', k.TE_dir, K.y, net.id); T.rec('direct SE', k.seTE_dir, K.rows.map((r) => r.seDir), net.id); T.rec('covariance matrix', k.V, K.V, net.id);
    T.rec('network estimate', k.TE_net, h.TEnet, net.id); T.rec('tau within designs', net.tauw.tau_within, h.tauWithin, net.id);
  }
  T.print(t);
  for (const [k, v] of Object.entries(T.m)) assert.ok(v.d < 1e-12, `${k} ${v.d} ${v.w}`);
  assert.ok(fx.networks.some((n) => n.krahn.narms.some((x) => x > 2)), 'multi-arm designs are covered');
});

test('decomposition of Q, Q within designs and Q after detaching each design equal decomp.design()', (t) => {
  const T = tally();
  for (const net of fx.networks) {
    const d = data(net.id), h = N.heat(d.rows, d.trts, {}), R = net.decomp;
    T.rec('Q total / within / between', R.Q, [h.decomp.total.Q, h.decomp.within.Q, h.decomp.between.Q], net.id);
    assert.deepEqual([h.decomp.total.df, h.decomp.within.df, h.decomp.between.df], R.df, net.id);
    T.rec('p of Q', R.pval, [h.decomp.total.p, h.decomp.within.p, h.decomp.between.p], net.id);
    const hd = h.hetDesign.filter((x) => R.het_design.includes(x.design));
    assert.deepEqual(hd.map((x) => x.design), R.het_design, net.id);
    T.rec('Q within a design', R.het_Q, hd.map((x) => x.Q), net.id); assert.deepEqual(hd.map((x) => x.df), R.het_df, net.id);
    const det = h.detach.filter((x) => x.estimable);
    assert.deepEqual(det.map((x) => x.design), R.detach_design, net.id);
    T.rec('Q after detaching', R.detach_Q, det.map((x) => x.Q), net.id); assert.deepEqual(det.map((x) => x.df), R.detach_df, net.id);
    T.rec('p after detaching', R.detach_p, det.map((x) => x.p), net.id);
  }
  T.print(t);
  for (const [k, v] of Object.entries(T.m)) assert.ok(v.d < 1e-11, `${k} ${v.d} ${v.w}`);
});

test('net heat plot: cell values, hat elements, designs left out and the clustering order equal netheat(), common and random', (t) => {
  const T = tally(); let drawn = 0, refused = 0;
  for (const net of fx.networks) for (const model of ['common', 'random']) {
    const d = data(net.id), R = net.heat[model], h = N.heat(d.rows, d.trts, { random: model === 'random' }), where = net.id + ' ' + model;
    assert.ok(!R.error, where);
    if ('none' in R) { assert.equal(h.available, false, where); assert.match(R.none[0], /small number of designs|does not contain any loop/); assert.match(h.reason, /only \d designs?|no loop/); refused++; continue; }
    assert.equal(h.available, true, where); drawn++;
    T.rec('inconsistency per design row', R.Qinc, h.Qinc, where);
    T.rec('residuals after detaching', R.residuals, h.residuals, where);
    T.rec('cell value (before ordering)', R.diff, h.diff, where);
    assert.deepEqual(h.dropped.map((x) => x + 1), R.wi, where + ': designs that cannot be detached');
    assert.deepEqual(h.order.map((x) => x + 1), R.order, where + ': clustering order');
    T.rec('clustering heights', R.height, h.height, where);
    T.rec('cell value (as drawn)', R.t1, h.cells.map((r) => r.map((c) => -c.value)), where);
    T.rec('hat element (as drawn)', R.Hp, h.cells.map((r) => r.map((c) => c.hat)), where);
    if (model === 'random') assert.ok(Math.abs(h.tau - net.tauw.tau_within) < 1e-12, where);
  }
  T.print(t); t.diagnostic(`plots compared: ${drawn}; refused by R and the page alike: ${refused}`);
  for (const [k, v] of Object.entries(T.m)) assert.ok(v.d < 1e-11, `${k} ${v.d} ${v.w}`);
  assert.equal(drawn, 20); assert.equal(refused, 4);
});

test('hclust order with ties, refusals, drawing, CSV and R code', () => {
  // ties: for an all-equal distance matrix R merges 1 and 2 first and gives order 4 3 1 2; second case R gives 2 1 3
  const eq = [[0, 1, 1, 1], [1, 0, 1, 1], [1, 1, 0, 1], [1, 1, 1, 0]];
  assert.deepEqual(N.hclustOrder(eq).order, [3, 2, 0, 1]); assert.deepEqual(N.hclustOrder(eq).merge, [[-1, -2], [-3, 1], [-4, 2]]);
  assert.deepEqual(N.hclustOrder([[0, 5, 1], [5, 0, 4], [1, 4, 0]]).order, [1, 0, 2]);
  assert.deepEqual(N.hclustOrder([[0]]).order, [0]);
  const d = data('Senn2013'), h = N.heat(d.rows, d.trts, {});
  const svg = N.svg(h);
  assert.equal((svg.match(/class="nh-cell"/g) || []).length, h.cells.length ** 2); assert.match(svg, /<title id="nh-svg-title">Net heat plot<\/title>/);
  assert.equal(N.colour(0), 'rgb(255,255,255)'); assert.equal(N.colour(100), N.colour(8)); assert.notEqual(N.colour(3), N.colour(-3));
  const csvOut = N.toCSV(h).split('\n');
  assert.equal(csvOut[0], 'section,row,column,value,hat,df,p'); assert.equal(csvOut.filter((l) => l.startsWith('net heat,')).length, h.cells.length ** 2);
  assert.ok(csvOut.some((l) => l.startsWith('decomposition,Q between designs,')));
  const code = N.rScript(d.rows, { random: true });
  assert.match(code, /netmeta\(TE = est, seTE = se, treat1 = t2, treat2 = t1, studlab = study, data = dat, reference\.group = ""\)/); assert.match(code, /netheat\(nm, random = TRUE\)/);
  assert.throws(() => N.krahn([{ study: 'a', t1: 'A', t2: 'B', est: 1, se: 1 }], ['A', 'B'], 0), /at least three treatments/);
  assert.throws(() => N.heat([{ study: 's', t1: 'A', t2: 'B', est: 1, se: 0.1 }, { study: 's', t1: 'A', t2: 'C', est: 1, se: 0.1 }, { study: 's', t1: 'B', t2: 'C', est: 0, se: 5 }], ['A', 'B', 'C'], {}), /not consistent with each other/);
  assert.throws(() => N.heat([{ study: 's1', t1: 'A', t2: 'B', est: 1, se: 0.1 }, { study: 's2', t1: 'C', t2: 'D', est: 1, se: 0.1 }], ['A', 'B', 'C', 'D'], {}), /not connected/);
  const html = fs.readFileSync(path.join(root, 'nma/index.html'), 'utf8');
  assert.match(html, /<section class="panel" id="alm-netheat"/); assert.ok(html.indexOf('<script src="displays-panel.js">') < html.indexOf('<script src="netheat-panel.js">'));
  assert.ok(html.indexOf('<script src="../shared/upper-tail.js">') < html.indexOf('<script src="netheat-panel.js">'));
});
