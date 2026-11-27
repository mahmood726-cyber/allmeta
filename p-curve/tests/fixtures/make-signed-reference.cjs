// Builds p-curve/tests/fixtures/signed-r-reference.json from the frozen R reference of lane pcxref/pcxref2 (R 4.6.0, puniform 0.2.8,
// tightened optimisers; read only). Reference items that the protocol marks REFERENCE UNRESOLVED are listed in "unresolved" and not asserted.
const fs = require('fs'), crypto = require('crypto');
const X = 'F:/claude-temp/lanes/pcxref2-work/ext/';
const st = JSON.parse(fs.readFileSync(X + 'results/ref-stat.json', 'utf8')).configurations, sr = JSON.parse(fs.readFileSync(X + 'results/ref-star.json', 'utf8')).configurations;
const cfg = new Map(JSON.parse(fs.readFileSync(X + 'corpus/configurations.json', 'utf8')).map(c => [c.id, c]));
const S = new Map(st.map(r => [r.id, r])), T = new Map(sr.map(r => [r.id, r]));
const un = new Set(['unresolved_mp_star.txt', 'unresolved_pu.txt'].flatMap(f => fs.readFileSync(X + 'expected/' + f, 'utf8').split(/\r?\n/).filter(Boolean)));
const PB = ['fe_est', 'fe_se', 'fe_z', 'fe_pval1', 'fe_ci_lb', 'fe_ci_ub', 'fe_Q', 'fe_Qp', 'pb_K', 'pb_ksig', 'pb_L', 'pb_p'];
const PU = ['pu_ksig', 'pu_est', 'pu_ci_lb', 'pu_ci_ub', 'pu_L0', 'pu_pval0'];
const ST = ['star_K', 'star_ksig', 'star_est', 'star_ci_lb', 'star_ci_ub', 'star_L0', 'star_pval0', 'star_tau2', 'star_tau2_lb', 'star_tau2_ub', 'star_Lhet', 'star_pval_het', 'star_loglik'];
const ids = process.argv.slice(3), out = { source: 'R 4.6.0 + puniform 0.2.8 reference of P25 addendum 2 (lanes pcxref/pcxref2), ref-stat.json sha256 ' +
  crypto.createHash('sha256').update(fs.readFileSync(X + 'results/ref-stat.json')).digest('hex') + ', ref-star.json sha256 ' + crypto.createHash('sha256').update(fs.readFileSync(X + 'results/ref-star.json')).digest('hex'), configurations: [] };
for (const id of ids) {
  const r = S.get(id), s = T.get(id) || {}, c = cfg.get(id); if (!r || !c) throw new Error('no ' + id);
  const v = {}, unresolved = [];
  for (const q of PB.concat(PU)) v[q] = r[q] === undefined ? null : r[q];
  for (const q of ST) v[q] = s[q] === undefined ? null : s[q];
  const d = s.diag; const starRes = !d || !d.cert || Object.entries(d.cert).every(([k, x]) => k === 'numgrad' || x.ok);
  for (const q of ST) if ((!starRes && s.star_status && s.star_status.ok && !['star_K', 'star_ksig'].includes(q)) || un.has(id + ' @ ' + q)) unresolved.push(q);
  if (s.star_status && s.star_status.ok && s.star_tau2 === 0 && s.star_pval_het !== 0.5 && !unresolved.includes('star_pval_het')) unresolved.push('star_pval_het');   // AMENDMENT_1 M6
  for (const q of PU) if (un.has(id + ' @ ' + q)) unresolved.push(q);
  if (r.pu_cert) for (const [q, x] of Object.entries(r.pu_cert)) if (v[q] !== null && !(x <= 1e-9 && r.pu_second[q] <= 1e-9) && !unresolved.includes(q)) unresolved.push(q);   // F1
  out.configurations.push({ id, text: c.text, pb_status: r.pb_status, pu_status: r.pu_status, star_status: s.star_status || null, star_codes: s.star_codes || null,
    signed_counts: r.signed_counts || null, star_tau2_ub_at_box: s.star_tau2_ub_at_box === undefined ? null : s.star_tau2_ub_at_box, values: v, unresolved });
}
fs.writeFileSync(process.argv[2], JSON.stringify(out, null, 1) + '\n');
console.log(out.configurations.map(c => c.id + ' unresolved=' + c.unresolved.join(',')).join('\n'));
