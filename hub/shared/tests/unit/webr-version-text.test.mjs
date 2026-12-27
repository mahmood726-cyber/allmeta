// Page text and fallback URLs that name the self-hosted webR version must match the version pinned in
// shared/webr-runner.js (and bundled in r-shiny/shinylive/webr). Pages that deliberately load a different
// CDN build (v0.4.4 in older apps) are not covered: they name what they actually load.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
const root=path.resolve(import.meta.dirname,'../../../..');
const rd=f=>fs.readFileSync(path.join(root,f),'utf8');
const pinned=/w\.version !== '(\d+\.\d+\.\d+)'/.exec(rd('shared/webr-runner.js'))[1];
const files=['webr-validator/index.html','webr-studio/index.html','IPD-Meta-Pro/ipd-meta-pro.html','IPD-Meta-Pro/src/diagnostic-plots.js','shared/alm-validate.js'];
test('webR runner pins 0.5.x and the bundled build agrees',()=>{
  assert.match(pinned,/^0\.5\.\d+$/);
  assert.ok(rd('r-shiny/shinylive/webr/webr.mjs').includes(pinned),'bundled webr.mjs does not mention '+pinned);
});
for(const f of files) test('no stale 0.5.x webR version in '+f,()=>{
  const bad=[];
  for(const m of rd(f).matchAll(/web-?r[^\n]{0,60}?v?(0\.5\.\d+)|r-wasm\.org\/v(0\.5\.\d+)\//gi)){
    const v=m[1]||m[2]; if(v!==pinned) bad.push(m[0].slice(-40));
  }
  assert.deepEqual(bad,[],'expected '+pinned);
});
