import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read = p => readFileSync(new URL('../../'+p, import.meta.url),'utf8');
test('cue percentages are explicitly uncalibrated',()=>{assert.match(read('rob/index.html'),/Heuristic cue score; not a probability/);});
