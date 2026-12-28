import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { loadPage, text } from './helpers/page-vm.mjs';

const require = createRequire(import.meta.url);
const T = require(process.env.B4_MISSED_MODULE || '../../../../shared/transitivity-v1.js');
const F = JSON.parse(readFileSync(new URL('./b4-missed-reference.json', import.meta.url))).transitivity;
const close = (a, b, label) => assert.ok(Number.isFinite(a) && Math.abs(a - b) <= 1e-6, `${label}: ${a} vs R ${b}`);
const modifiers = [{ id: 'm', name: 'modifier' }];
const trials = values => values.map((v, i) => ({ node: `node${i}`, mods: { m: v } }));

test('transitivity spread: sample SD retains small variation around a large modifier location', () => {
  const r = T.assessTransitivity({ modifiers, trials: trials(F.spread_values.map(Number)) }).modifiers[0];
  close(r.spread, F.spread, 'sample SD');
});

test('transitivity unscreened count: a nonpositive modifier with a sub-unit range still needs review', () => {
  const r = T.assessTransitivity({ modifiers, trials: trials(F.range_values) });
  close(r.modifiers[0].range, F.range, 'range');
  assert.equal(r.notScreened, F.not_screened);
});

test('transitivity verdict: the numeric range is displayed to four significant digits', () => {
  const shared = process.env.B4_MISSED_MODULE
    ? pathToFileURL(process.env.B4_MISSED_MODULE).href : 'shared/transitivity-v1.js';
  const p = loadPage('transitivity/index.html', { shared: [shared], pick: s => /assessTransitivity/.test(s) });
  p.el('f-transit').value = 'trial,node,modifier\n' + F.range_values.map((v, i) => `synthetic${i},node${i},${v}`).join('\n');
  p.fire('btn-run');
  const verdict = text(p.el('transit-out').innerHTML);
  const match = verdict.match(/modifier \(range ([^)]+)\)/);
  assert.ok(match, verdict);
  assert.equal(match[1], String(F.short_range));
});

test('representativeness status: equal zero means need no scale to establish zero difference', () => {
  const r = T.assessRepresentativeness({ modifiers,
    trial: { m: { mean: F.zero_trial } }, target: { m: { mean: F.zero_target } }
  }).modifiers[0];
  close(r.diff, F.zero_diff, 'zero difference');
  assert.equal(r.status, F.zero_status);
});

test('representativeness direction: a positive sub-unit trial-minus-target difference is over-representation', () => {
  const r = T.assessRepresentativeness({ modifiers,
    trial: { m: { mean: F.positive_trial } }, target: { m: { mean: F.positive_target } }
  }).modifiers[0];
  close(r.diff, F.positive_diff, 'positive difference');
  assert.equal(r.direction, F.positive_direction);
});
