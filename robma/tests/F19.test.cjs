const {test}=require('node:test'),a=require('node:assert/strict'),fs=require('node:fs');
test('CSP permits WASM compilation without permitting JavaScript eval',()=>{
 const h=fs.readFileSync('robma/index.html','utf8'),p=h.match(/Content-Security-Policy" content="([^"]+)/)[1];
 a.match(p,/script-src[^;]*'wasm-unsafe-eval'/);a.doesNotMatch(p,/(?:^| )'unsafe-eval'/);
});
