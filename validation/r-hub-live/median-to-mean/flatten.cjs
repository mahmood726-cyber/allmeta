// Flatten the freshly generated R oracles (R side of the comparison).
const fs = require('fs'), path = require('path');
const F = process.env.FRESH;
const out = {};
const num = v => (v === 'Inf' ? Infinity : v === '-Inf' ? -Infinity : v);
const m = JSON.parse(fs.readFileSync(path.join(F, 'fivenum-methods-oracle.json'), 'utf8'));
for (const run of m.runs) for (const r of run.rows) out[run.id + '|' + r.id] = { mean: r.mean, sd: r.sd, tval: r.tval, crit: r.crit, sig: r.sig };
m.mixed.studies.forEach((id, i) => { out['mixed|' + id] = { mean: m.mixed.mean[i], sd: m.mixed.sd[i], tval: m.mixed.tval[i] }; });
m.walter.n.forEach((n, i) => { out['walter|n=' + n] = { value: m.walter.value[i] }; });
for (const e of m.errors) out['error|' + e.id] = { message: e.message };
const f = JSON.parse(fs.readFileSync(path.join(F, 'fivenum-oracle.json'), 'utf8'));
for (const c of f.cases) out['skew|' + c.id] = { tval: c.norm.tval, crit: c.norm.crit, sig: c.norm.sig, mean: c.norm.mean, sd: c.norm.sd };
process.stdout.write(JSON.stringify(out));
