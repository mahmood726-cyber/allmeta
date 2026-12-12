import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read = p => readFileSync(new URL('../../'+p, import.meta.url),'utf8');
import Text from '../RobText.js';
import Evidence from '../RobEvidence.js';
import RC from '../../shared/rob-core.js';

const ex = 'Allocation was not concealed; opaque envelopes were not used.';

test('a negated concealment cue reaches the study as Some concerns plus a warning naming the sentence', () => {
  const st = { id: 'x', label: 'Trial', framework: 'RoB2', text: '', override: {}, confirmed: {} };
  const out = Text.update(st, ex, RC, Evidence);
  assert.equal(out.suggestion.verdicts.D1, 'some');
  assert.equal(out.answers.D1['1.2'], 'NI');
  assert.deepEqual(out.suggestion.warnings.D1, ["negated cue: '" + ex + "' — check manually"]);
  assert.deepEqual(out.suggestion.warnings.D3, []);
});

test('ROBINS-I mapped domains carry the warning too', () => {
  const t = 'Neither participants nor personnel were blinded.';
  const r = RC.suggestRobinsI(t);
  assert.notEqual(r.verdicts.D4, 'low');
  assert.deepEqual(r.warnings.D4, ["negated cue: '" + t + "' — check manually"]);
});

test('the rob page renders each domain warning', () => {
  const h = read('rob/index.html');
  assert.match(h, /st\.suggestion\.warnings/);
  assert.match(h, /class='support cue-warn'/);
});
