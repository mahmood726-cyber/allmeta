import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const require = createRequire(import.meta.url);
const E = require('../../../../quantile-ma/pool-medians.js');
const root = new URL('../../../../', import.meta.url);

// Recording DOM for the real panel, with a VM watchdog for synchronous tick loops.
function panel(data, interval = 'normal') {
  const els = new Map();
  function element(tag = 'div') {
    return { tagName: tag.toUpperCase(), style: {}, attrs: {}, children: [], value: '', textContent: '',
      setAttribute(k, v) { this.attrs[k] = String(v); }, getAttribute(k) { return this.attrs[k] ?? null; },
      append(...nodes) { this.children.push(...nodes); }, replaceChildren(...nodes) { this.children = nodes; },
      addEventListener() {} };
  }
  const el = id => { if (!els.has(id)) els.set(id, element()); return els.get(id); };
  const document = { readyState: 'complete', getElementById: el,
    createElement: element, createElementNS: (_, tag) => element(tag) };
  const ctx = vm.createContext({ document });
  for (const file of ['shared/upper-tail.js', 'shared/ma-core.js', 'quantile-ma/pool-medians.js']) {
    vm.runInContext(readFileSync(new URL(file, root), 'utf8'), ctx, { timeout: 1000 });
  }
  for (const [id, value] of Object.entries({ 'pm-data': data, 'pm-method': 'mm', 'pm-level': '0.95',
    'pm-interval': interval, 'pm-cdmodel': 'RE', 'pm-estimand': 'median_g1', 'pm-tau': 'REML' })) el(id).value = value;
  vm.runInContext('AlmPoolMedians.panel.calculate()', ctx, { timeout: 1000 });
  return { el, result: ctx.AlmPoolMedians.panel.last() };
}

test('plot terminates for adjacent floating-point medians with finite advancing ticks', () => {
  const { el } = panel('med\n1\n1.0000000000000002');
  assert.equal(el('pm-status').textContent, 'Calculated for 2 studies.');
  const nodes = el('pm-svg').children;
  assert.ok(nodes.length < 100, `unbounded SVG: ${nodes.length}`);
  const ticks = nodes.filter(n => n.tagName === 'TEXT' && n.attrs['text-anchor'] === 'middle' && n.attrs['font-size'] === '10');
  assert.ok(ticks.length > 0);
  ticks.forEach((t, i) => {
    const x = Number(t.attrs.x);
    assert.ok(Number.isFinite(x) && x >= 150 && x <= 580);
    if (i) assert.ok(x > Number(ticks[i - 1].attrs.x), 'tick coordinates must advance');
  });
});

const good = { label: 'B', med: 6, q1: 3, q3: 9, n: 100 };
for (const [name, bad, reason] of [
  ['reversed quartiles', { med: 5, q1: 8, q3: 2, n: 100 }, /q1.*median.*q3/i],
  ['median outside quartiles', { med: 10, q1: 2, q3: 8, n: 100 }, /q1.*median.*q3/i],
  ['reversed limits', { medCiLb: 8, medCiUb: 2, alpha1: 0.025, alpha2: 0.025 }, /lower.*upper/i],
  ['tails summing above one', { medCiLb: 2, medCiUb: 8, alpha1: 0.8, alpha2: 0.8 }, /alpha.*sum/i],
  ['negative tail', { medCiLb: 2, medCiUb: 8, alpha1: -0.1, alpha2: 0.025 }, /alpha.*sum/i],
  ['tails summing to one', { medCiLb: 2, medCiUb: 8, alpha1: 0.2, alpha2: 0.8 }, /alpha.*sum/i],
]) {
  test(`confidence distributions refuse ${name} before variance computation`, () => {
    for (const cdModel of ['FE', 'RE']) {
      assert.throws(() => E.analyse([{ ...bad, label: 'A' }, good], { method: 'cd', cdModel }),
        e => e.refusal === true && /Row 1 \(A\)/.test(e.message) && reason.test(e.message));
    }
  });
}

for (const label of ['B', '']) {
  test(`TSV preserves empty terminal n and label ${JSON.stringify(label)}`, () => {
    const tsv = `study\tmed\tn\nA\t5\t100\n${label}\t6\t`;
    const d = E.parse(tsv);
    assert.deepEqual(d.rows, E.parse(tsv.replaceAll('\t', ',')).rows);
    assert.equal(d.rows[1].n, null);
    assert.equal(E.analyse(d.rows, { method: 'mm' }).est, 5.5);
    assert.throws(() => E.analyse(d.rows, { method: 'wm' }), /no sample size/);
  });
}

const tied = 'med\n3.5\n3.5\n3.5\n3.5\n3.5\n3.5';
test('exact interval note states the continuous-distribution benchmark and ties caveat', () => {
  const r = E.analyse(E.parse(tied).rows, { method: 'mm', interval: 'exact' });
  assert.equal(r.lb, 3.5); assert.equal(r.ub, 3.5); assert.equal(r.R.ub, 3.5);
  assert.equal(r.coverage, 0.96875); assert.equal(r.exact.rCoverage, 0.875);
  assert.match(r.notes.join(' '), /continuous.*benchmark/i);
  assert.match(r.notes.join(' '), /ties.*discrete.*100%/i);
});

test('both exact coverage rows in CSV carry the distribution assumption', () => {
  const r = E.analyse(E.parse(tied).rows, { method: 'mm', interval: 'exact' });
  const rows = E.csv(r).split('\n').filter(l => l.startsWith('result,"coverage'));
  assert.equal(rows.length, 2);
  for (const row of rows) assert.match(row, /continuous.*benchmark.*ties.*discrete/i);
});

test('both exact coverage values in the panel are labeled as continuous benchmarks', () => {
  const { el } = panel(tied, 'exact');
  for (const key of ['coverage', 'r.coverage']) {
    const row = el('pm-body').children.find(tr => tr.children[1].attrs['data-key'] === key);
    assert.match(row.children.map(n => n.textContent).join(' '), /continuous.*benchmark/i);
  }
});
