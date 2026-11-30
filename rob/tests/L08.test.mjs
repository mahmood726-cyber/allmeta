import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read = p => readFileSync(new URL('../../'+p, import.meta.url),'utf8');
import E from '../RobEvidence.js';
import RC from '../../shared/rob-core.js';
test('both component excerpts survive without changing verdicts or scores',()=>{const s=RC.suggestRoB2('Computer-generated random sequence. Allocation was not concealed. Participants were blinded. Per-protocol analysis.');const before=JSON.stringify([s.verdicts,s.confidence]);E.combine(s);for(const [id,keys] of [['D1',['sequence','allocation']],['D2',['performance','attrition']]]) for(const key of keys) if(s.raw[key].sentence) assert.ok(s.support[id].includes(s.raw[key].sentence),key);assert.equal(JSON.stringify([s.verdicts,s.confidence]),before);});
test('UI does not truncate engine evidence',()=>{const text='Evidence '.repeat(100)+'END';assert.equal(E.supportText(text),text);});
