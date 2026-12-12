import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read = p => readFileSync(new URL('../../'+p, import.meta.url),'utf8');
import Bus from '../RobBus.js';
test('bus uses selected framework and refuses invalid and duplicate labels',()=>{const out=Bus.labels([null,{label:'Cohort'},{label:'Cohort'},{label:42}],[],'ROBINS-I');assert.deepEqual(out.accepted,[{label:'Cohort',framework:'ROBINS-I'}]);assert.equal(out.refused.length,3);assert.match(out.refused[2],/row 4/);assert.equal(Bus.labels([{label:'Cohort'}],out.accepted,'RoB2').accepted.length,0);assert.equal(Bus.labels({},[],'RoB2').accepted.length,0);});
