const {test}=require('node:test');
const assert=require('node:assert/strict');
const html=require('node:fs').readFileSync(require('node:path').join(__dirname,'../index.html'),'utf8');
test('local primary buttons specify dark and forced-colour text/background pairs',()=>{
 assert.match(html,/@media \(prefers-color-scheme:dark\)\s*\{\s*button.primary\s*\{[^}]*color:\s*#141618/);
 assert.match(html,/@media \(forced-colors:active\)\s*\{\s*button.primary\s*\{[^}]*background:\s*ButtonFace;[^}]*color:\s*ButtonText;[^}]*border:\s*1px solid ButtonText/);
});
