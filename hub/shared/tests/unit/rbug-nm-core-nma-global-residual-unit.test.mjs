// [R-package bug bench, lane nm-core] nma-global-inconsistency, residual plot: a design is coloured "inconsistent"
// when its residual exceeds 0.3 in outcome units, and the axis has a floor of 0.1 in outcome units. The same data
// written in another unit (mmHg and kPa, proportion and percent) is therefore coloured differently. The test
// statistics themselves do not change. Marked todo: the replacement rule is a decision (see the pull request).
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadPage } from './helpers/page-vm.mjs';

const rows = [['A', 'B', 0.5, 0.1], ['A', 'B', 0.45, 0.12], ['B', 'C', 0.2, 0.1], ['B', 'C', 0.25, 0.11], ['A', 'C', 1.6, 0.1], ['A', 'C', 1.5, 0.12], ['C', 'D', 0.1, 0.1], ['A', 'D', 0.9, 0.15], ['B', 'D', 0.2, 0.14]];
const p = loadPage('nma-global-inconsistency/index.html', { pick: s => s.includes('function fit(') });
const colours = s => { p.ctx.__almNgiLoad(rows.map(([a, b, y, se]) => [a, b, y * s, se * s].join(', ')).join('\n')); return (p.el('plot').innerHTML.match(/var\(--(incon|cons)\)/g) || []).join(' '); };

test('the residual plot colours the same designs whatever unit the outcome is written in', { todo: 'decision needed: the colour rule is 0.3 in outcome units' }, () => {
  const base = colours(1);
  assert.match(base, /incon/, 'the example has a design past the threshold in unit x1');
  for (const s of [0.01, 0.1, 10, 100]) assert.equal(colours(s), base, `unit x${s}`);
});
