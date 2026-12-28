const fs = require('node:fs');
const {spawnSync} = require('node:child_process');
const files = fs.readdirSync('hub/shared/tests/unit').filter(f=>f.endsWith('.test.mjs') &&
  (/engine\/(survival|advancedStatistics|editorialRevisions|partitioned_survival|modelAveraging)\.js/.test(fs.readFileSync('hub/shared/tests/unit/'+f,'utf8')) || f==='hta-src-scripts-parse.test.mjs'));
const result=spawnSync(process.execPath,['--test',...files.map(f=>'hub/shared/tests/unit/'+f)],{encoding:'utf8'});
fs.writeFileSync(__dirname+'/'+process.argv[2],result.stdout+result.stderr);
console.log(result.stdout+result.stderr);
process.exitCode=result.status;
