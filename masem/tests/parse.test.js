"use strict";
// Page parser: NA handling, with a stubbed DOM.
const fs=require('fs'),path=require('path'),vm=require('vm'),assert=require('assert');
const html=fs.readFileSync(path.join(__dirname,'..','index.html'),'utf8'),js=html.slice(html.lastIndexOf('<script>')+8,html.lastIndexOf('</script>'));
const el=()=>({onclick:null,value:'',innerHTML:'',textContent:''});const ctx={Math,console,document:{getElementById:()=>el()}};vm.createContext(ctx);vm.runInContext(js+';this.P=parseData;',ctx);
const ok=ctx.P('n=50\n1 0.3 NA\n0.3 1 NA\nNA NA NA\n\nn=60\n1 0.2 0.1\n0.2 1 0.4\n0.1 0.4 1');assert.strictEqual(ok.length,2);assert.ok(Number.isNaN(ok[0].R[2][2]));
assert.throws(()=>ctx.P('n=50\n1 0.3 0.2\n0.3 1 NA\n0.2 NA NA'),/missing variable must be NA/);
assert.throws(()=>ctx.P('n=50\n1 0.3\n0.3 1.2'),/diagonal/);
console.log('PASS parser');
