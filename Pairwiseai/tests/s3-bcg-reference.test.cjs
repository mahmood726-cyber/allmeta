// The BCG per-study "JS" values typed into the S3 R validation scripts must be the log risk ratios and variances of
// metadat::dat.bcg (escalc measure "RR"), as recorded in shared/canonical-datasets.js, and the scripts must compare them
// with escalc(measure = "RR"). Before this fix the vectors matched neither OR nor RR (68 of 92 checks FAILed in
// S3_Validation_Results_Complete.txt) while the supplement reports 108/112.
'use strict';
const fs = require('fs'), path = require('path'), assert = require('assert');
const root = path.join(__dirname, '..');
const bcg = require('../../shared/canonical-datasets.js').DATASETS.bcg.effect_se;
const nums = s => s.match(/-?\d+\.\d+/g).map(Number);
for (const file of ['S3_R_Validation_Code.R', 'S3_R_Validation_Complete.R']) {
  const src = fs.readFileSync(path.join(root, file), 'utf8');
  const yi = nums(/js_yi\s*<-\s*c\(([^)]*)\)/.exec(src)[1]);
  const vi = nums(/js_vi\s*<-\s*c\(([^)]*)\)/.exec(src)[1]);
  assert.strictEqual(yi.length, 13, file + ': 13 studies');
  bcg.forEach((s, i) => {
    assert.ok(Math.abs(yi[i] - s.yi) <= 5e-5, `${file}: js_yi[${i + 1}] ${yi[i]} != dat.bcg log RR ${s.yi}`);
    assert.ok(Math.abs(vi[i] - s.vi) <= 5e-5, `${file}: js_vi[${i + 1}] ${vi[i]} != dat.bcg variance ${s.vi}`);
  });
  assert.ok(/bcg_rr\s*<-\s*escalc\(measure\s*=\s*"RR"/.test(src), file + ': per-study check must use escalc measure "RR"');
}
console.log('s3-bcg-reference ok');
