'use strict';
// Fail-first: the S3 R validation scripts must not write to a machine-specific
// absolute path. On any machine without C:/Truthcert1 they ran to the end and
// then crashed at the final sink()/write.
const fs = require('fs'), path = require('path');
const dir = path.join(__dirname, '..');
const scripts = fs.readdirSync(dir).filter(f => /^S3_R_.*\.R$/.test(f));
let bad = 0;
for (const f of scripts) {
  const hits = fs.readFileSync(path.join(dir, f), 'utf8').split(/\r?\n/)
    .map((l, i) => [i + 1, l]).filter(([, l]) => /["'][A-Za-z]:[\\/]/.test(l));
  for (const [n, l] of hits) { bad++; console.error(`FAIL ${f}:${n}: ${l.trim()}`); }
}
if (!scripts.length) { console.error('FAIL no S3_R_*.R scripts found'); process.exit(1); }
if (bad) process.exit(1);
console.log(`ok: ${scripts.length} S3 R scripts have no absolute drive paths`);
