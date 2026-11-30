import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read = p => readFileSync(new URL('../../'+p, import.meta.url),'utf8');
import Traffic from '../RobTraffic.js';
test('traffic handoff refuses incompatible framework and delimiter labels by identity',()=>{const rows=[{id:'a',label:'Cohort',framework:'ROBINS-I'},{id:'b',label:'Smith, trial',framework:'RoB2'},{id:'c',label:'Valid',framework:'RoB2'}];assert.deepEqual(Traffic.validate(rows),['Cohort [a]: only RoB2 is supported','Smith, trial [b]: label contains a CSV delimiter']);assert.deepEqual(Traffic.validate([rows[2]]),[]);for(const sep of ['\n','\r'])assert.equal(Traffic.validate([{...rows[2],label:'A'+sep+'B'}]).length,1);});
