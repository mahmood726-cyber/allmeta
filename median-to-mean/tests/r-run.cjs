const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {spawnSync}=require('node:child_process');
module.exports=function run(script,name) {
 const dir=path.join(__dirname,'r-evidence'); fs.mkdirSync(dir,{recursive:true});
 const file=path.join(dir,name+'.R'); fs.writeFileSync(file,script,'utf8');
 const r=spawnSync(process.env.RSCRIPT||'Rscript',['--vanilla',file],{encoding:'utf8',timeout:120000});
 fs.writeFileSync(path.resolve(__dirname,'../../_cx',name+'.R-output.txt'),String(r.stdout||'')+String(r.stderr||'')+'\nexit: '+r.status,'utf8');
 assert.equal(r.status,0,String(r.error||'')+r.stderr);
 return r.stdout;
};
