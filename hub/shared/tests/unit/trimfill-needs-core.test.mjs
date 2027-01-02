import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
// Loads trimfill.js WITHOUT shared/ma-core.js in a fresh context: must refuse instead of pooling fixed-effect silently.
test('trimfill without ma-core refuses instead of a silent fixed-effect fallback',()=>{
  const require=createRequire(import.meta.url);
  const saved=globalThis.AlmMaCore; delete globalThis.AlmMaCore;
  const path=require.resolve('../../../../shared/trimfill.js'); delete require.cache[path];
  const T=require(path);
  try{
    assert.throws(()=>T.trimAndFill([0.1,0.5,0.3,0.9,0.2],[0.04,0.02,0.09,0.05,0.03],{method:'DL'}),/ma-core/);
  } finally { if(saved) globalThis.AlmMaCore=saved; }
});
