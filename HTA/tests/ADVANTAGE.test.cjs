const {test}=require('node:test');const assert=require('node:assert/strict');
const {spawnSync}=require('node:child_process');const path=require('node:path');
const {ExpressionParser}=require('../src/parser/expression');
test('finite-literal diagnostic refuses overflow that default R parsing accepts',()=>{
 const r=spawnSync(process.env.RSCRIPT || 'Rscript',['--vanilla',path.join(__dirname,'finite-literal-reference.R')],{encoding:'utf8',timeout:30000});
 assert.equal(r.status,0,r.stderr); assert.match(r.stdout,/R_DEFAULT_LITERAL=Inf/);console.log(r.stdout.trim());
 assert.throws(()=>ExpressionParser.evaluate('1e999'),/Invalid numeric literal: 1e999/);
});
