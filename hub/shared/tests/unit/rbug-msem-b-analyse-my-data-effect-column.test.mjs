// allmeta vs metaSEM 2.0 register, lane B, class M9 (rows 21-23, 72: a column whose name collides with an internal
// name, so the wrong column is used without a message).
// "Analyse my data" gives each column a role from its header. The effect role accepts yi, est, effect ... and also
// short names such as g, d, or, rr, md, es; the LEFTMOST matching column won. A subgroup or moderator column
// called g (or d) placed before yi was therefore pooled as the effect, the real yi column was ignored, and the
// page never said which columns it had used: 12 studies with yi pooled 0.554, with a group code column g = 1/2
// before yi the page printed "Pooled effect: 1.50".
// Wanted: the most specific name wins (yi before g), the columns used are named, and a second column that also
// looks like the same role is reported as not used. Same for sei next to se, and for vi next to se.
// Reference: REML by hand on the 12 rows below (score bisection + inverse-variance mean, lane-B reference file):
// tau2 0.148390, pooled 0.553774. The page shows 0.554 for study, yi, sei.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const A = require('../../../../shared/analyse-my-data.js');

// first 12 complete studies of the lane-B simulated set (seed 20261224): yi, sei; g = subgroup code
const ROWS = [[1.1777, 0.128], [-0.4737, 0.153], [0.7828, 0.108], [0.4744, 0.079], [0.9098, 0.117], [0.545, 0.087], [0.6333, 0.111], [0.2529, 0.063], [0.9199, 0.146], [0.5635, 0.153], [0.3501, 0.104], [0.5006, 0.136]];
const REF_MU = 0.553774, REF_TAU2 = 0.148390;
const csv = (head, cells) => head.join(',') + '\n' + ROWS.map((r, i) => cells(r, i).join(',')).join('\n');
const pooled = (text) => { const t = A.parseTable(text), d = A.detect(t), fx = A.toEffects(t, d, {}); return { d, fx, an: A.analyse(fx, {}) }; };
const plain = pooled(csv(['study', 'yi', 'sei'], (r, i) => ['S' + (i + 1), r[0], r[1]]));

test('reference: study, yi, sei pools 12 studies', () => {
  assert.equal(plain.fx.studies.length, 12);
  assert.ok(Math.abs(plain.an.mu - REF_MU) < 5e-7 && Math.abs(plain.an.tau2 - REF_TAU2) < 5e-7, plain.an.mu + ' ' + plain.an.tau2);
  assert.deepEqual(plain.fx.studies.slice(0, 2).map((s) => [s.yi, +s.vi.toFixed(6)]), [[1.1777, 0.016384], [-0.4737, 0.023409]]);
});

for (const name of ['g', 'd', 'es', 'or', 'md', 'ratio']) {
  test('a column called ' + name + ' before yi is not taken as the effect; yi is used and ' + name + ' is named as not used', () => {
    const r = pooled(csv(['study', name, 'yi', 'sei'], (row, i) => ['S' + (i + 1), 1 + (i % 2), row[0], row[1]]));
    assert.equal(r.d.type, 'effect-se');
    assert.equal(r.d.headers[r.d.mapping.est], 'yi');
    assert.deepEqual(r.fx.studies.map((s) => s.yi), plain.fx.studies.map((s) => s.yi));
    assert.ok(Math.abs(r.an.mu - plain.an.mu) < 1e-12, 'pooled ' + r.an.mu + ' vs ' + plain.an.mu);
    const text = r.d.reasons.join(' ');
    assert.match(text, /effect[^.]*\byi\b/i, 'names the effect column: ' + text);
    assert.match(text, /standard error[^.]*\bsei\b/i, 'names the SE column: ' + text);
    assert.match(text, new RegExp('\\b' + name + '\\b[^.]*not used'), 'says ' + name + ' is not used: ' + text);
  });
}

test('the only effect-like column is still used when it has a short name (study, d, se), and the columns are named', () => {
  const r = pooled(csv(['study', 'd', 'se'], (row, i) => ['S' + (i + 1), row[0], row[1]]));
  assert.equal(r.d.headers[r.d.mapping.est], 'd');
  assert.ok(Math.abs(r.an.mu - plain.an.mu) < 1e-12);
  assert.match(r.d.reasons.join(' '), /effect[^.]*\bd\b/i);
  assert.doesNotMatch(r.d.reasons.join(' '), /not used/);
});

test('se next to sei: se is the standard error and sei is named as not used; vi next to se: the page says which one it used', () => {
  const a = pooled(csv(['study', 'yi', 'sei', 'se'], (row, i) => ['S' + (i + 1), row[0], 9, row[1]]));
  assert.equal(a.d.headers[a.d.mapping.se], 'se');
  assert.ok(Math.abs(a.an.mu - plain.an.mu) < 1e-12);
  assert.match(a.d.reasons.join(' '), /\bsei\b[^.]*not used/);
  const b = pooled(csv(['study', 'yi', 'vi', 'se'], (row, i) => ['S' + (i + 1), row[0], (row[1] * row[1]).toFixed(6), (3 * row[1]).toFixed(4)]));
  assert.match(b.d.reasons.join(' '), /standard error[^.]*\bse\b/);
  assert.match(b.d.reasons.join(' '), /\bvi\b[^.]*not used/);
});

for (const name of ['hedgesg', 'oddsratio', 'cohensd']) {
  test('a subgroup column called g loses to ' + name, () => {
    const d = A.detect(A.parseTable('study,g,' + name + ',sei\nA,1,0.5,0.2\nB,2,0.7,0.3'));
    assert.equal(d.headers[d.mapping.est], name);
  });
}
