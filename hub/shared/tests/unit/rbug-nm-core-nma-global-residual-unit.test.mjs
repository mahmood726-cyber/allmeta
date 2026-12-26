// [R-package bug bench, lane nm-core] nma-global-inconsistency, residual plot. A design used to be coloured
// "inconsistent" when its residual exceeded 0.3 in outcome units, and the axis had a floor of 0.1 in outcome
// units, so the same data written in another unit (mmHg and kPa, proportion and percent) was coloured and drawn
// differently. Rule now: a design is coloured when its standardised residual (residual / its standard error under
// the consistency model) exceeds 1.96 in absolute value; the axis is scaled by the residuals and their standard
// errors only. The test statistics themselves never depended on the unit.
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadPage } from './helpers/page-vm.mjs';

const rows = [['A', 'B', 0.5, 0.1], ['A', 'B', 0.45, 0.12], ['B', 'C', 0.2, 0.1], ['B', 'C', 0.25, 0.11], ['A', 'C', 1.6, 0.1], ['A', 'C', 1.5, 0.12], ['C', 'D', 0.1, 0.1], ['A', 'D', 0.9, 0.15], ['B', 'D', 0.2, 0.14]];
const p = loadPage('nma-global-inconsistency/index.html', { pick: s => s.includes('function fit(') });
const draw = (rws, s) => { p.ctx.__almNgiLoad(rws.map(([a, b, y, se]) => [a, b, y * s, se * s].join(', ')).join('\n')); return p.el('plot').innerHTML; };
const colours = svg => (svg.match(/var\(--(incon|cons)\)/g) || []).join(' ');
const xs = svg => [...svg.matchAll(/<circle cx="([-\d.e]+)"/g)].map(m => +m[1]);
const zs = svg => [...svg.matchAll(/z = (-?[\d.]+|n\/a)/g)].map(m => m[1]);
const SCALES = [1e-6, 0.01, 0.1, 10, 100, 1e6];

test('the residual plot colours the same designs whatever unit the outcome is written in', () => {
  const base = draw(rows, 1);
  assert.match(colours(base), /incon/, 'the example has a design past the threshold');
  assert.match(colours(base), /cons/, 'and one inside it');
  for (const s of SCALES) assert.equal(colours(draw(rows, s)), colours(base), `unit x${s}`);
});

test('the points sit at the same place on the axis whatever the unit (no floor in outcome units)', () => {
  const base = xs(draw(rows, 1));
  assert.ok(base.length >= 4);
  for (const s of SCALES) xs(draw(rows, s)).forEach((x, i) => assert.ok(Math.abs(x - base[i]) < 1e-6, `unit x${s}, point ${i}: ${x} vs ${base[i]}`));
});

test('the colour follows the standardised residual, 1.96, not the size of the residual', () => {
  // small residuals, very precise studies: |residual| < 0.3 yet many standard errors from the prediction
  const precise = [['A', 'B', 0.10, 0.01], ['B', 'C', 0.10, 0.01], ['A', 'C', 0.30, 0.01], ['A', 'C', 0.31, 0.012]];
  const a = draw(precise, 1);
  assert.match(colours(a), /incon/, 'a 0.1 gap at SE 0.01 is flagged');
  // large residuals, very imprecise studies: |residual| > 0.3 yet well inside noise
  const vague = [['A', 'B', 1.0, 2], ['B', 'C', 1.0, 2], ['A', 'C', 3.0, 2], ['A', 'C', 3.2, 2.2]];
  const b = draw(vague, 1);
  assert.doesNotMatch(colours(b), /incon/, 'a gap of 1 at SE 2 is not flagged');
  // the standardised residual is printed and agrees with the hand value for the three-design triangle
  const z = zs(a).map(Number);
  assert.equal(z.length, 3);
  // triangle with one loop: every design has the same |z| = |loop inconsistency| / its SE
  const vAC = 1 / (1 / 0.01 ** 2 + 1 / 0.012 ** 2), mAC = (0.30 / 0.01 ** 2 + 0.31 / 0.012 ** 2) * vAC;
  const hand = Math.abs(mAC - 0.2) / Math.sqrt(vAC + 2 * 0.01 ** 2);
  z.forEach(v => assert.ok(Math.abs(Math.abs(v) - hand) < 0.006, `${v} vs ${hand}`));
});

test('a design with no indirect evidence has no standardised residual and is not coloured', () => {
  const tree = [['A', 'B', 0.5, 0.1], ['A', 'B', 0.4, 0.1], ['B', 'C', 0.2, 0.1]];
  const svg = draw(tree, 1);
  assert.doesNotMatch(colours(svg), /incon/);
  assert.equal(zs(svg).length, 2); assert.ok(zs(svg).every(v => v === 'n/a'), JSON.stringify(zs(svg)));
  // The residuals are 0 up to rounding; the axis must not stretch that rounding over its whole width.
  const mid = +svg.match(/<line x1="([\d.]+)"/)[1];
  for (const s of [1, ...SCALES]) assert.deepEqual(xs(draw(tree, s)), [mid, mid], `unit x${s}`);
});

test('the plot says which rule it uses', () => {
  const svg = draw(rows, 1);
  assert.match(svg, /standardised residual/i);
  assert.match(svg, /1\.96/);
});

test('the printed z stands to the right of every point, also when the largest residual is positive', () => {
  for (const sign of [1, -1]) {
    const svg = draw(rows.map(([a, b, y, se]) => [a, b, sign * y, se]), 1);
    const right = Math.max(...xs(svg)) + 4;
    // the label ends at x (text-anchor end) and is at most 11 characters of 10 px type, about 5 px each
    const labels = [...svg.matchAll(/<text x="([\d.]+)"[^>]*>z = ([^<]*)/g)].map(m => +m[1] - 5 * (4 + m[2].length));
    assert.ok(labels.length && Math.min(...labels) > right, `label starts at ${Math.min(...labels)}, points reach ${right}`);
  }
});

test('a design far more precise than the rest keeps its z, and one without indirect evidence still has none', () => {
  // By hand: direct 0.1 (SE se), indirect A-C + C-B = 0.6 - 0.1 = 0.5 (variance 0.02): z = -0.4 / sqrt(0.02 + se^2).
  for (const se of [1e-6, 1e-5, 1e-4, 1e-3, 0.05]) {
    const got = zs(draw([['A', 'B', 0.1, se], ['B', 'C', 0.1, 0.1], ['A', 'C', 0.6, 0.1]], 1)).map(Number), hand = 0.4 / Math.sqrt(0.02 + se * se);
    got.forEach((v, i) => assert.ok(Math.abs(Math.abs(v) - hand) < 0.006, `SE ${se}, design ${i}: z ${v}, by hand ${hand}`));
    assert.ok(got[0] < 0, `SE ${se}: ${got[0]}`);
  }
  // A-B lies on no loop although the network has one
  const svg = draw([['A', 'B', 0.1, 1e-6], ['B', 'C', 0.1, 0.1], ['B', 'D', 0.4, 0.1], ['C', 'D', 0.1, 0.1]], 1);
  assert.equal(zs(svg)[0], 'n/a'); assert.ok(zs(svg).slice(1).every(v => v !== 'n/a'));
});

test('several designs far more precise than the rest: one loop still gives every design the same z', () => {
  // One loop of five designs, so every |z| = |sum of the effects round the loop| / sqrt(sum of the variances).
  const loop = [['B', 'A', -0.252, 0.29654243], ['C', 'B', -0.827, 0.01674278], ['D', 'C', -0.829, 5.7e-7], ['E', 'D', 0.884, 0.00007677], ['A', 'E', 0.311, 0.00000585]];
  const hand = Math.abs(loop.reduce((t, r) => t + r[2], 0)) / Math.sqrt(loop.reduce((t, r) => t + r[3] ** 2, 0));
  zs(draw(loop, 1)).forEach((v, i) => assert.ok(Math.abs(Math.abs(Number(v)) - hand) < 0.006, `design ${i}: z ${v}, by hand ${hand}`));
});
