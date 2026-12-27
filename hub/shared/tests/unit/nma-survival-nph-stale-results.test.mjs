// nma-survival-nph: after an edit the interval and pooled tables of the previous inputs stayed on screen, unmarked.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const { page } = createRequire(import.meta.url)('../../../../nma-survival-nph/tests/page-harness.cjs');

const fire = (n, type) => (n.listeners[type] || []).forEach(f => f({ type, target: n }));
const EDITS = { data: 's1, A, 1, 3, 100\ns1, B, 1, 50, 100', model: 're', 'tau-method': 'REML', cc: '0.1', 'cc-to': 'only0', reference: 'B' };

for (const [id, value] of Object.entries(EDITS))
  test(`editing ${id} withdraws the tables until the next Fit`, () => {
    const p = page();
    const before = p.render();
    assert.match(before, /Interval 1/); assert.match(before, /Pooled vs A/);
    p.nodes[id].value = value; fire(p.nodes[id], 'input');
    assert.equal(p.render(), '');
    assert.equal(p.nodes.note.hidden, false);
    assert.match(p.nodes.note.textContent, /Inputs changed\. Press Fit/);
    assert.equal(p.ctx.__almNphLast, null);
    p.nodes.run.click();
    assert.match(p.render(), /Interval 1/);
    assert.doesNotMatch(p.nodes.note.textContent, /Inputs changed/);
  });

test('an event that changes nothing keeps the tables', () => {
  const p = page(), before = p.render();
  fire(p.nodes.data, 'input'); fire(p.nodes.model, 'change');
  assert.equal(p.render(), before);
});
