const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {spawnSync}=require('node:child_process');
module.exports=function run(script,name) {
 // Scripts and output go to a temp dir: tests must not rewrite the committed r-evidence/ files or need the uncommitted _cx/.
 const dir=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'m2m-r-'));
 const file=path.join(dir,name+'.R'); fs.writeFileSync(file,script,'utf8');
 const r=spawnSync(process.env.RSCRIPT||'Rscript',['--vanilla',file],{encoding:'utf8',timeout:120000});
 fs.writeFileSync(path.join(dir,name+'.R-output.txt'),String(r.stdout||'')+String(r.stderr||'')+'\nexit: '+r.status,'utf8');
 assert.equal(r.status,0,String(r.error||'')+r.stderr);
 return r.stdout;
};
