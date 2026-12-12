import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read = p => readFileSync(new URL('../../'+p, import.meta.url),'utf8');
import Signals from '../RobSignals.js';
import RC from '../../shared/rob-core.js';
test('Extract signals seed answers and every displayed rating agrees with its judge',()=>{for(const rob of [{blinding:'double'},{blinding:'open',intentionToTreat:true},{randomized:true,allocationConcealment:true}]) {const st={framework:'RoB2',suggestion:RC.suggestRoB2('')};Signals.apply(st,rob,RC);for(const d of RC.ROB2_DOMAINS) assert.equal(st.suggestion.verdicts[d.id],d.judge(st.answers[d.id]),d.id);if(rob.blinding) {assert.equal(st.suggestion.support.D2,'');assert.equal(st.suggestion.confidence.D2,undefined);}}});
