import test from 'node:test';
import assert from 'node:assert/strict';
import Signals from '../RobSignals.js';
import RC from '../../shared/rob-core.js';

// Extract's blinding field is free text on the AI route. Run: node --test rob/tests/blinding-signal.test.mjs
const seeded = blinding => {
  const st = { framework: 'RoB2', suggestion: RC.suggestRoB2('') };
  Signals.apply(st, { blinding }, RC);
  return [st.answers.D2['2.1'], st.answers.D2['2.2'], st.answers.D4['4.3']];
};
const untouched = seeded(undefined);

test('a value that states no design changes no signalling answer', () => {
  for (const v of ['unknown', 'not reported', 'Not stated', 'not specified', 'no information', 'single', 'not double-blind', ''])
    assert.deepEqual(seeded(v), untouched, v);
});
test('a stated open or unblinded trial still seeds awareness', () => {
  for (const v of ['open', 'open-label', 'Open label', 'openlabel', 'none', 'No', 'unblinded', 'non-blinded', 'not blinded', 'no blinding', 'unmasked'])
    assert.deepEqual(seeded(v).slice(0, 2), ['PY', 'PY'], v);
});
test('a stated double- or triple-blind trial still seeds unaware', () => {
  for (const v of ['double', 'double-blind', 'Triple blind'])
    assert.deepEqual(seeded(v), ['PN', 'PN', 'PN'], v);
});
test('a negated design next to a stated open one is read as open', () => {
  for (const v of ['open-label, not double-blind', 'Not double-blind; open label', 'non-double-blind, open'])
    assert.deepEqual(seeded(v).slice(0, 2), ['PY', 'PY'], v);
  for (const v of ['non-double-blind', 'not double- or triple-blind'])
    assert.deepEqual(seeded(v), untouched, v);
});
