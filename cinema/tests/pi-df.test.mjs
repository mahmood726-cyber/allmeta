import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import vm from 'node:vm';
import { loadPage } from '../../hub/shared/tests/unit/helpers/page-vm.mjs';

const require = createRequire(import.meta.url);
const E = globalThis.AlmNmaMultiarm = require('../../shared/nma-multiarm-v1.js');
const D = globalThis.AlmNmaDisplays = require('../../nma/displays-panel.js');
const C = require('../cinema-data.js');
const input = readFileSync(new URL('pi-df-input.csv', import.meta.url), 'utf8');
const rows = C.parseRows(input).rows;
const assess = (opts = {}, data = rows) => C.assess(data, { delta: 0.5, ...opts });
const near = (a, b) => assert.ok(Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(b)), `${a} vs ${b}`);

test('current main default is unchanged; draft k-2, k-1 and z choices are selectable', () => {
  const old = E.analyse(rows), d = assess();
  assert.equal(d.piDfRule, 'residual');
  assert.equal(d.piDf, old.df);
  assert.notEqual(d.piDf, d.k - 2, 'default must not silently become the old draft default');
  for (const c of d.comparisons) {
    const i = old.treatments.indexOf(c.t1), j = old.treatments.indexOf(c.t2);
    assert.equal(c.piLower, old.predict.lower[i][j]);
    assert.equal(c.piUpper, old.predict.upper[i][j]);
  }
  const k2 = assess({ piDfRule: 'k-2' }), k1 = assess({ piDfRule: 'k-1' }), z = assess({ piDfRule: 'z' });
  assert.equal(k2.piDf, d.k - 2);
  assert.equal(k1.piDf, d.k - 1);
  assert.equal(z.piDf, Infinity);
  assert.equal(z.tq, D.Z975);
  assert.ok(z.tq < k1.tq && k1.tq < k2.tq);
  assert.throws(() => assess({ piDfRule: 'k-3' }), /piDfRule/);
});

test('numeric df overrides every rule, including normal; invalid options are rejected', () => {
  for (const rule of ['residual', 'k-2', 'k-1', 'z']) {
    const r = assess({ piDfRule: rule, piDf: 3.5 });
    assert.equal(r.piDf, 3.5);
    near(r.tq, E._dist.qtUpper(0.025, 3.5));
  }
  for (const piDf of [0, -1, NaN, Infinity, '4']) assert.throws(() => assess({ piDf }), /piDf/);
});

test('multi-arm studies count once; small networks and common effects have explicit availability', () => {
  const multi = C.parseRows('M,A,B,0.2,0.2\nM,A,C,0.4,0.2\nM,B,C,0.2,0.2\nS,A,B,0.5,0.2\nT,A,C,0.7,0.2').rows;
  const m = assess({ piDfRule: 'k-1' }, multi);
  assert.ok(m.ok);
  assert.equal(m.k, 3);
  assert.equal(m.piDf, 2);
  const small = rows.slice(0, 2);
  assert.equal(assess({}, small).tq, null);
  assert.equal(assess({ piDfRule: 'k-2' }, small).comparisons[0].piLower, null);
  assert.ok(assess({ piDfRule: 'k-1' }, small).tq > 0);
  assert.ok(assess({ piDfRule: 'z' }, small).tq > 0);
  assert.equal(assess({ piDfRule: 'z' }, rows.slice(0, 1)).tq, null);
  for (const rule of ['residual', 'k-2', 'k-1', 'z']) {
    const r = assess({ model: 'common', piDfRule: rule });
    assert.equal(r.tq, null);
    assert.ok(r.comparisons.every(c => c.piLower === null && !c.domains.hetero.assessed));
  }
});

test('all selected intervals and displayed interval text agree with independent base R', () => {
  const lines = readFileSync(new URL('../validate/pi-df-reference.tsv', import.meta.url), 'utf8').trim().split(/\r?\n/);
  const header = lines.shift().split('\t');
  for (const line of lines) {
    const ref = Object.fromEntries(line.split('\t').map((v, i) => [header[i], v]));
    const a = assess(ref.rule === 'override' ? { piDfRule: 'z', piDf: 3.5 } : { piDfRule: ref.rule });
    const c = a.comparisons.find(c => c.label === ref.comparison);
    assert.equal(a.piDf, ref.piDf === 'Inf' ? Infinity : +ref.piDf);
    for (const key of ['tq', 'tau2']) near(a[key], +ref[key]);
    for (const key of ['est', 'se', 'piLower', 'piUpper']) near(c[key], +ref[key]);
    assert.ok(c.domains.hetero.text.includes(`95% prediction interval ${(+ref.piLower).toFixed(3)} to ${(+ref.piUpper).toFixed(3)}`));
  }
});

test('page selector drives actual assessment, status and JSON result', () => {
  const p = loadPage('cinema/index.html', {
    shared: ['shared/nma-multiarm-v1.js', 'nma/displays-panel.js', 'cinema/cinema-data.js'],
    pick: s => /DEFAULT_ROWS/.test(s), globals: { MutationObserver: class { observe() {} disconnect() {} } }
  });
  assert.match(p.html, /id="net-pidf"><option value="residual">/);
  p.el('net-data').value = input;
  p.el('net-delta').value = '0.5';
  p.el('net-model').value = 'random';
  p.el('net-rob-rule').value = p.el('net-ind-rule').value = 'average';
  const rendered = [];
  p.el('body').appendChild = tr => rendered.push(tr.innerHTML);
  for (const rule of ['residual', 'k-2', 'k-1', 'z']) {
    rendered.length = 0;
    p.el('net-pidf').value = rule;
    p.fire('btn-assess');
    const expected = assess({ piDfRule: rule });
    assert.ok(p.el('net-status').textContent.includes(`Prediction-interval df: ${rule === 'z' ? 'normal quantile (z)' : expected.piDf + ' (' + rule + ')'}`));
    const out = JSON.parse(vm.runInContext('exportJson()', p.ctx));
    assert.equal(out.network.piDfRule, rule);
    assert.equal(out.network.piDf, rule === 'z' ? null : expected.piDf);
    assert.equal(out.network.predictionIntervalAvailable, true);
    assert.ok(rendered[0].includes(expected.comparisons[0].domains.hetero.text));
  }
});
