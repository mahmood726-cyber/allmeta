const test=require('node:test'),assert=require('node:assert/strict');
require('../ui-policy.js');
test('F19: unsupported dose-model inference controls carry explicit refusals',()=>{
 const reasons=globalThis.NmaUiPolicy.unavailableControls();
 for(const id of ['useKnappHartung','showPredictionInterval','runExactCI']) assert.match(reasons[id] || '', /not implemented|unavailable/i,id);
});
