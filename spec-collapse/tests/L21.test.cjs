const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),cp=require('node:child_process');
const {page}=require('./harness.cjs'); const rv=require('../r-verify.js');
test('L21: a reference fit error prints runtime and terminal NOT CHECKABLE',()=>{
 const script=rv.buildScript(page().ctx.__lastSpec);
 // Deliberately force a fitting error, independent of optimizer/platform behaviour.
 const broken=script.replace('ctl <- list(', 'stop("forced reference failure")\nctl <- list(');
 const dir=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'spec-reference-'));
 const f=path.join(dir,'reference-error-check.R');fs.writeFileSync(f,broken);
 const r=cp.spawnSync(process.env.RSCRIPT,['--vanilla',f],{encoding:'utf8',timeout:180000});
 fs.writeFileSync(path.join(dir,'L21.R.txt'),r.stdout+r.stderr);
 assert.equal(r.status,0,r.stdout+r.stderr);
 assert.match(r.stdout,/R version.*metafor/);
 assert.match(r.stdout,/^NOT CHECKABLE: forced reference failure$/m);
 assert.doesNotMatch(r.stdout,/^MATCH/m);
});
