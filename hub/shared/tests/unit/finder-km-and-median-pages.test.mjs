// The finder sent people who have Kaplan-Meier curves to the Pairwise page and people who have medians to the effect-size
// converter; neither page can do that. A recommendation that names a method must lead to a page that has it.
// Run from the repository root: node --test hub/shared/tests/unit/finder-km-and-median-pages.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const root = new URL('../../../../', import.meta.url);
const read = (p) => readFileSync(new URL(p, root), 'utf8');
const nodes = JSON.parse(read('finder/decision-tree.json')).nodes;
const opts = Object.values(nodes).flatMap((n) => n.options);
const recos = opts.flatMap((o) => o.recommend || []);

test('every page recommended for Guyot reconstruction or for Wan / Luo / Shi names that method itself', () => {
  for (const word of ['Guyot', 'Wan / Luo']) {
    const hits = recos.filter((r) => r.why.includes(word));
    assert.ok(hits.length > 0, word);
    for (const r of hits) assert.match(read(r.app + '/index.html'), new RegExp(word.split(' ')[0] + '\\b'), `${r.app}: ${word}`);
  }
});
test('both Kaplan-Meier answers lead to the reconstruction page', () => {
  const km = opts.filter((o) => /KM curves/.test(o.label));
  assert.equal(km.length, 2);
  for (const o of km) assert.equal(o.recommend[0].app, 'km-reconstructor', o.label);
});
