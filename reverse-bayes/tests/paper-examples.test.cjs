const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {execFileSync}=require('node:child_process');
const {page}=require('./page-harness.cjs');
const root=path.resolve(__dirname,'../..');
// Input strings from P26_REFREEZE_TRACE_2026-11-13.md T31, T37, T40;
// default comes from the unchanged HTML inputs. These are regression inputs, not new fitted estimates.
const examples=[null,['diff','0.20733296699462658','0.11884536636329751','0.29582056762595565','0.05'],
 ['diff','0.20733296699462658','0.11884536636329751','0.29582056762595565','0.005'],
 ['ratio','1.080055257356153','0.95075427034577975','1.226940961851704','0.05']];
function original(){
 const shim={...fs,readFileSync(file){return execFileSync('git',['show','8377a747:'+path.relative(root,file).replaceAll('\\','/')],{cwd:root,encoding:'utf8'});}};
 const box={require:n=>n==='node:fs'?shim:require(n),module:{exports:{}},__dirname,console,Blob,URL,setTimeout,TextEncoder};
 vm.runInNewContext(fs.readFileSync(path.join(__dirname,'page-harness.cjs'),'utf8'),box);
 return box.module.exports.page();
}
for(const [i,input] of examples.entries())test('paper/default example '+i+' retains every displayed string and engine number',()=>{
 const before=original(),after=page();
 for(const p of [before,after])if(input){['scale','est','lo','hi','alpha'].forEach((k,j)=>p.nodes[k].value=input[j]);p.nodes.run.click();}
 for(const id of ['rz','rtau','rint','rlim','rps','statement'])assert.equal(after.nodes[id].textContent,before.nodes[id].textContent,id);
 assert.equal(after.nodes.verdict.innerHTML,before.nodes.verdict.innerHTML);
 assert.equal(JSON.stringify(after.context._almLastRevBayes),JSON.stringify(before.context._almLastRevBayes));
});
