import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read = p => readFileSync(new URL('../../'+p, import.meta.url),'utf8');
test('benchmark comparison has no superiority verdict',()=>{for(const p of ['benchmark/run_rob_benchmark.mjs','benchmark/data/rob/rob-benchmark-results.json']) assert.doesNotMatch(read(p),/BEATS RobotReviewer|below RobotReviewer|within RobotReviewer/);});
