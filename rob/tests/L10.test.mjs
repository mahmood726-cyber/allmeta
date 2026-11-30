import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read = p => readFileSync(new URL('../../'+p, import.meta.url),'utf8');
import Text from '../RobText.js';
import Evidence from '../RobEvidence.js';
import RC from '../../shared/rob-core.js';
test('updating methods preserves identity and resets decisions',()=>{const st={id:'x',label:'Trial',framework:'RoB2',text:'old',override:{D1:'low'},confirmed:{D1:true}};const out=Text.update(st,'Allocated by alternation.',RC,Evidence);assert.equal(out.text,'Allocated by alternation.');assert.equal(out.id,st.id);assert.equal(out.suggestion.verdicts.D1,'high');assert.deepEqual(out.override,{});assert.deepEqual(out.confirmed,{});assert.deepEqual(out.answers,out.suggestion.answers);assert.equal(st.text,'old');});
