const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
test('F28: LaTeX and Word preserve model names and distinguish slopes',async()=>{
 const texts=[],sandbox={docx:{}};
 for(const n of ['Document','Paragraph','Table','TableRow','TableCell']) sandbox.docx[n]=function(v){if(typeof v==='string')texts.push(v);return v;};
 sandbox.docx.WidthType={PERCENTAGE:'pct'};sandbox.docx.Packer={toBlob:async()=>({})};
 vm.createContext(sandbox);vm.runInContext(fs.readFileSync(path.join(__dirname,'../js/utils/exports.js'),'utf8'),sandbox);
 const stats=[{treatment:'A',modelLabel:'Log-linear',emax:0.25}];
 const latex=sandbox.exportLatexTables(stats);assert.ok(latex.includes('Log-linear'));assert.ok(latex.includes('Emax / slope'));
 await sandbox.exportDocx({stats});assert.ok(texts.includes('Log-linear'));assert.ok(texts.includes('Emax / slope'));
});
test('F28: batch and ZIP exports refuse unavailable actions',()=>{
 require('../ui-policy.js');const reasons=globalThis.NmaUiPolicy.unavailableControls();
 for(const id of ['exportAll','exportArchive'])assert.match(reasons[id] || '',/not implemented/i);
});
