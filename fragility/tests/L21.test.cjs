const {test}=require('node:test'); const assert=require('node:assert/strict'); const fs=require('node:fs'); const path=require('node:path');
const html=fs.readFileSync(path.join(__dirname,'../index.html'),'utf8'), r=fs.readFileSync(path.join(__dirname,'../r-check.js'),'utf8');
test('L21: results announce updates; scroll areas are named and focusable; dark/high-contrast buttons have local rules',()=>{
 assert.ok(/id="tbody"[^>]*aria-live="polite"/.test(html),'missing result live region');
 assert.ok(/id="mods"[^>]*tabindex="0"[^>]*aria-label=/.test(html),'modifications not keyboard focusable');
 assert.ok(/id="rcheck-out"[^>]*tabindex="0"[^>]*aria-label=/.test(r),'R output not keyboard focusable');
 assert.ok(html.includes('--button-ink:#141618'),'missing dark button ink');
 assert.ok(html.includes('color: var(--button-ink)'),'button does not use theme ink');
 assert.ok(html.includes('@media (forced-colors: active)'),'missing local forced-color overrides');
});
