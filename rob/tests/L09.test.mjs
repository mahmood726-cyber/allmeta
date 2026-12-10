import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read = p => readFileSync(new URL('../../'+p, import.meta.url),'utf8');
import E from '../RobEdit.js';
import RC from '../../shared/rob-core.js';
test('answer edits invalidate model evidence and confirmation',()=>{const suggestion=RC.suggestRoB2('Computer-generated random sequence.');const st={suggestion,answers:structuredClone(suggestion.answers),override:{D1:'low'},confirmed:{D1:true}};E.answer(st,'D1','1.1','N',RC);assert.equal(st.suggestion.verdicts.D1,'high');assert.equal(st.suggestion.support.D1,'');assert.equal(st.suggestion.confidence.D1,undefined);assert.equal(st.override.D1,undefined);assert.equal(st.confirmed.D1,false);});
