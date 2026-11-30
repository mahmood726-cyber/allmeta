import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read = p => readFileSync(new URL('../../'+p, import.meta.url),'utf8');
test('benchmark tests require reproduction, not superiority',()=>{const s=read('rob/tests/test_rob_core.py');assert.doesNotMatch(s,/BEATS RobotReviewer|avgMacroF1"\] > rr/);assert.match(s,/assert h2h == frozen/);});
