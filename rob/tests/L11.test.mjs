import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read = p => readFileSync(new URL('../../'+p, import.meta.url),'utf8');
import Intake from '../RobIntake.js';
test('Extract refuses null, unsupported and repeated identities with row names',()=>{const title='Long title '.repeat(10);const r={title,design:'randomized trial'};const out=Intake.records([null,{title:'Unknown',design:'review'},r,r],[]);assert.equal(out.accepted.length,1);assert.equal(out.accepted[0].label,title.trim());assert.equal(out.refused.length,3);assert.match(out.refused[0],/row 1/);assert.match(out.refused[1],/Unknown.*unsupported design/);assert.match(out.refused[2],/duplicate identity/);assert.equal(Intake.records([r],out.accepted).accepted.length,0);});
