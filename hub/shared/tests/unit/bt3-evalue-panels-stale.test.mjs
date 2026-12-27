// The seven optional panels of the E-value page kept their result on screen after an input was edited. The interaction
// result lists no inputs, so nothing showed that it belonged to other numbers.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const load = createRequire(import.meta.url)('../../../../evalue/tests/page-harness.cjs');
const PANELS = [['parity-panel', 'parity-run', 'parity-output'], ['selection-panel', 'selection-run', 'selection-output'],
  ['multi-panel', 'multi-run', 'multi-output'], ['bias-set-panel', 'bias-set-run', 'bias-set-output'],
  ['ic-b5-panel', 'ic-b5-run', 'ic-b5-output'], ['ic-b5-prop-panel', 'ic-b5-prop-run', 'ic-b5-prop-output'],
  ['meta-b6-panel', 'meta-b6-run', 'meta-b6-output']];

for (const [panel, run, output] of PANELS) {
  test(`${panel}: editing an input withdraws the result, running again restores it`, () => {
    const page = load(), el = (id) => page.els.get(id);
    el('parity-function').value = 'evalues.RR'; el('selection-measure').value = 'RR';
    el('multi-measure').value = 'RR'; el('multi-set').value = 'combined'; el('bias-set-mode').value = 'general';
    el('ic-b5-stat').value = 'est'; el('ic-b5-direction').value = 'multi';
    const edit = () => (el(panel).listeners.input || []).forEach((f) => f({ target: {} }));   // input events bubble to the panel
    edit();
    assert.equal(el(output).textContent, '', 'nothing is announced before the first result');
    el(run).listeners.click[0]();
    const result = el(output).textContent;
    assert.doesNotThrow(() => JSON.parse(result));
    edit();
    assert.match(el(output).textContent, /^Inputs changed since the last result/);
    el(run).listeners.click[0]();
    assert.equal(el(output).textContent, result);
  });
}
