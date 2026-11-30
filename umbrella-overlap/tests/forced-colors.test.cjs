const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
test('F12: page-local forced-colours CSS gives all buttons system palette and automatic adjustment',()=>{
 const h=fs.readFileSync(path.join(__dirname,'../index.html'),'utf8');
 const css=h.match(/@media\s*\(forced-colors:active\)\s*\{([\s\S]*?)<\/style>/);
 assert.ok(css,'page-local forced-colours override missing');
 assert.match(css[1],/button,\s*button\.primary\s*\{[^}]*forced-color-adjust:auto/);
 for(const declaration of ['background:ButtonFace','color:ButtonText','border-color:ButtonText','outline-color:Highlight']) assert.ok(css[1].includes(declaration),declaration);
});
