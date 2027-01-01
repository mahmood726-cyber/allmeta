// The page's own engine on the inputs stored in the freshly generated R oracles: fivenum-engine.js (methods grid,
// mixed dist, errors, Walter-Yao range) and the page's skewness diagnostics (index.html via the test harness).
const fs = require('fs'), path = require('path');
const ROOT = path.resolve(__dirname, '../../../median-to-mean');
const F = process.env.FRESH;
const E = require(path.join(ROOT, 'fivenum-engine.js'));
const { page } = require(path.join(ROOT, 'tests/page-harness.cjs'));
const m = JSON.parse(fs.readFileSync(path.join(F, 'fivenum-methods-oracle.json'), 'utf8'));
const byId = Object.fromEntries(m.studies.map(s => [s.id, s]));
const out = {};
for (const run of m.runs) {
  const studies = run.rows.map(r => Object.assign({}, byId[r.id], { dist: run.dist }));
  const res = E.fivenumRows(studies, { method: run.method.length === 1 ? run.method[0] : run.method, test: run.test, transf: run.transf });
  res.rows.forEach((o, i) => { out[run.id + '|' + run.rows[i].id] = { mean: o.mean, sd: o.sd, tval: o.tval, crit: o.crit, sig: o.sig }; });
}
{
  const mx = m.mixed;
  const res = E.fivenumRows(mx.studies.map((id, i) => Object.assign({}, byId[id], { dist: mx.dist[i] })), { test: false });
  res.rows.forEach((o, i) => { out['mixed|' + mx.studies[i]] = { mean: o.mean, sd: o.sd, tval: o.tval }; });
}
m.walter.n.forEach(n => { out['walter|n=' + n] = { value: E.expectedRange(n) }; });
const msg = {};
const grab = (id, fn) => { try { fn(); msg[id] = 'no error'; } catch (e) { msg[id] = e.message; } };
grab('unordered', () => E.convFivenum([{ min: 1, q1: 2, median: 3, q3: 4, max: 5, n: 20 }, { min: 1, q1: 5, median: 4, q3: 6, max: 9, n: 20 }]));
grab('lnorm-nonpositive', () => E.convFivenum([{ min: 1, median: 3, max: 5, n: 20, dist: 'lnorm' }, { min: 0, median: 4, max: 9, n: 20, dist: 'lnorm' }]));
for (const e of m.errors) out['error|' + e.id] = { message: msg[e.id] };
const f = JSON.parse(fs.readFileSync(path.join(F, 'fivenum-oracle.json'), 'utf8'));
const blank = { a: '', q1: '', m: '', q3: '', b: '' };
for (const c of f.cases) {
  const p = page(); const v = { scenario: c.scenario, n: String(c.n) };
  for (const k of ['a', 'q1', 'm', 'q3', 'b']) v[k] = c[k] == null ? '' : String(c[k]);
  p.set(Object.assign({}, blank, v));
  const r = p.ctx.__almM2MFivenum(); const est = p.ctx.__almLastM2M().estimates; const last = est[est.length - 1];
  out['skew|' + c.id] = { tval: r.skew.tval, crit: r.skew.crit, sig: r.skew.sig, mean: last.mean, sd: last.sd };
}
process.stdout.write(JSON.stringify(out));
