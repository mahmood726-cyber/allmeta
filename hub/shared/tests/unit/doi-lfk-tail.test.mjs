import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { loadPage, text } from './helpers/page-vm.mjs';

const reference = JSON.parse(readFileSync(new URL('./doi-lfk-tail-reference.json', import.meta.url)));
const source = file => readFileSync(new URL('../../../../' + file, import.meta.url), 'utf8');
const close = (actual, expected, label) => assert.ok(Number.isFinite(actual) && Math.abs(actual - expected) < 1e-6,
  `${label}: ${actual} vs R ${expected}`);

for (const core of [false, true]) {
  const ctx = vm.createContext({});
  if (core) vm.runInContext(source('shared/ma-core.js'), ctx);
  vm.runInContext(source('shared/doi-lfk.js'), ctx);
  for (const ref of reference.cases) {
    test(`LFK ${core ? 'shared core' : 'fallback'}: ${ref.name} agrees with independent R tails`, () => {
      const result = ctx.AlmDoiLFK.lfk(ref.te, ref.se);
      close(result.lfk, ref.lfk, 'LFK');
      close(result.TEj, ref.TEj, 'TEj');
      result.points.forEach((p, i) => close(p.z, ref.z[i], `z[${i}]`));
    });
  }
}

test('funnel-plot renders the H012 index in both the stat card and Doi plot', () => {
  const ref = reference.cases.find(c => c.name === 'upper-1e-15');
  const data = ref.te.map((yi, i) => `${['precise', 'middle', 'last'][i]}, ${yi}, ${ref.se[i]}`).join('\n');
  const p = loadPage('funnel-plot/index.html', {
    shared: ['shared/ma-core.js', 'shared/trimfill.js', 'shared/doi-lfk.js'],
    pick: s => s.includes('"funnel-plot-v1"') && s.includes('function render()'),
    storage: { 'funnel-plot-v1': JSON.stringify({ data, center: 'fe', nullVal: '0', title: 'H012', effect: 'Effect' }) },
  });
  close(p.ctx._almLastLFK().lfk, ref.lfk, 'page LFK');
  assert.match(text(p.el('stats-wrap').innerHTML), /LFK index 20\.62 \(verdict withheld: k<5\)/);
  assert.match(text(p.el('doi-host').innerHTML), /LFK = 20\.62/);
});
