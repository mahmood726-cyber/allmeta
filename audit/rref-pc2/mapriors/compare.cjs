// Compares the mapriors page engine (MAPEngine in mapriors/index.html, loaded in a Node vm) with the stored RBesT gMAP results (gmap_ref.json).
//   B1  gMAP posterior functionals: MAP predictive mean / sd / quantiles (response scale), tau mean / median, beta mean / sd.
//       Tolerance (PREREG section 3): |page - R| <= 4 * MCSE_R + 1e-6 * max(1, |R|); the page value is a deterministic quadrature.
//   A2  mixture arithmetic with the page given RBesT's IDENTICAL MAP mixture (automixfit result): robustify(w=0.2), summary, quantiles,
//       ess moment / morita / elir (MAP and robust), postmix on new data.  Tolerances (PREREG): robustify / summary / moment 1e-9,
//       quantiles 1e-7, morita 1e-4, elir 1e-6; relative error |page - R| / max(1, |R|).
// No result here is tuned: tolerances are the pre-registered ones, copied from mapriors/validate/PREREG.md.
//   node audit/rref-pc2/mapriors/compare.cjs [first,last [tag]]  -> compare_results<tag>.json, compare_summary<tag>.txt (parts are merged by merge_compare.cjs)
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm');
const root = path.resolve(__dirname, '..', '..', '..');
const html = fs.readFileSync(path.join(root, 'mapriors', 'index.html'), 'utf8');
function makeStub() { const fn = function () { return makeStub(); }; return new Proxy(fn, { get(_t, p) { if (p === 'value') return ''; if (p === 'textContent' || p === 'innerHTML') return ''; if (p === 'checked') return false; if (p === 'length') return 0; if (p === 'style') return new Proxy({}, { get: () => '', set: () => true }); if (p === 'classList') return { add() {}, remove() {}, toggle() {}, contains() { return false; } }; if (p === 'dataset') return {}; if (p === Symbol.toPrimitive) return () => ''; if (p === 'then') return undefined; return makeStub(); }, set() { return true; }, apply() { return makeStub(); } }); }
const sandbox = { document: { getElementById: () => makeStub(), querySelector: () => makeStub(), querySelectorAll: () => [], createElement: () => makeStub(), createElementNS: () => makeStub(), addEventListener() {}, removeEventListener() {}, body: makeStub(), documentElement: makeStub(), head: makeStub(), scripts: [] },
  localStorage: { getItem() { return null; }, setItem() {}, removeItem() {} }, setTimeout: () => 0, clearTimeout() {}, requestAnimationFrame: () => 0, alert() {}, console, Math, JSON, Date, parseInt, parseFloat, isFinite, isNaN, Array, Object, Number, String, Boolean, Infinity, NaN, undefined, Proxy, Symbol, Promise, Error, Map, Set, URL, TextEncoder, crypto: require('crypto').webcrypto, Blob: function () {} };
sandbox.window = sandbox; sandbox.globalThis = sandbox; sandbox.navigator = { userAgent: 'node' }; sandbox.location = { href: '' };
vm.createContext(sandbox);
for (const m of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi)) { if (/\bsrc\s*=/i.test(m[1])) continue; vm.runInContext(m[2].replace(/^(renderHeader|autoLoadDemo)\(\);[ \t]*\r?$/gm, '//$&'), sandbox); }
const E = vm.runInContext('MAPEngine', sandbox);
const ref = JSON.parse(fs.readFileSync(path.join(__dirname, 'gmap_ref.json'), 'utf8'));
const rel = (a, b) => Math.abs(a - b) / Math.max(1, Math.abs(b));
const rows = [], arr = v => (Array.isArray(v) ? v : [v]);
const mixOf = (family, m, sigma) => ({ family, sigma, comps: arr(m.w).map((w, i) => family === 'beta' ? { w, a: arr(m.p1)[i], b: arr(m.p2)[i] } : { w, m: arr(m.p1)[i], s: arr(m.p2)[i] }) });
const SEL = (process.argv[2] || '').split(',').map(Number); const LIST = Object.values(ref.results).filter(c => !SEL[0] || (c.index >= SEL[0] && c.index <= SEL[1]));
const TAG = process.argv[3] || '';
for (const c of LIST) { const t0 = Date.now(); process.stderr.write(`[${c.index}] ${c.id} ... `);
  const fam = c.family === 'binary' ? 'binomial' : 'normal';
  const row = { id: c.id, index: c.index, k: arr(c.data.r || c.data.y).length, checks: [] };
  const add = (scope, name, page, rv, tol, mcse) => { const d = Math.abs(page - rv); const lim = tol != null ? tol * Math.max(1, Math.abs(rv)) : 4 * (mcse || 0) + 1e-6 * Math.max(1, Math.abs(rv)); const ok = Number.isFinite(page) && Number.isFinite(rv) && (tol != null ? rel(page, rv) <= tol : d <= lim);
    row.checks.push({ scope, name, page, R: rv, absDiff: d, relDiff: rel(page, rv), mcse: mcse ?? null, z: mcse ? (page - rv) / mcse : null, tol: tol ?? '4MCSE+1e-6', ok }); };
  if (c.error) { row.status = 'RBesT gMAP error: ' + c.error; rows.push(row); continue; }
  row.oracleFlag = (c.divergent > 0 ? 'divergent=' + c.divergent + ' ' : '') + (c.maxRhat > 1.01 ? 'Rhat=' + c.maxRhat.toFixed(4) : '');
  let g; try { const d = c.data, opts = fam === 'binomial' ? { family: 'binomial', data: arr(d.r).map((r, i) => ({ r, n: arr(d.n)[i] })), tauScale: c.priors.tau, betaMean: 0, betaSD: c.priors.beta }
      : { family: 'normal', data: arr(d.y).map((y, i) => ({ y, se: arr(d.se)[i] })), tauScale: c.priors.tau, betaMean: 0, betaSD: c.priors.beta, sigma: c.priors.sigma }; g = E.gMAP(opts); } catch (e) { row.status = 'page error: ' + e.message; rows.push(row); continue; }
  for (const k of ['mean', 'sd', 'q2_5', 'q50', 'q97_5']) add('B1', 'predictive.' + k, g.predictive[k], c.predictive[k].v, null, c.predictive[k].mcse);
  add('B1', 'tau.mean', g.tau.mean, c.tau.mean.v, null, c.tau.mean.mcse); add('B1', 'tau.median', g.tau.median, c.tau.median.v, null, c.tau.median.mcse);
  add('B1', 'beta.mean', g.beta.mean, c.beta.mean.v, null, c.beta.mean.mcse); add('B1', 'beta.sd', g.beta.sd, c.beta.sd.v, null, c.beta.sd.mcse);
  if (c.mixture && c.mixture.map) { const sg = c.priors.sigma; const mm = mixOf(c.family === 'binary' ? 'beta' : 'normal', c.mixture.map, sg);
    const S = (m, R, tag) => { const s = E.summary(m); add('A2', tag + 'summary.mean', s.mean, R.summary.mean, 1e-9); add('A2', tag + 'summary.sd', s.sd, R.summary.sd, 1e-9);
      [['q2_5', .025], ['q50', .5], ['q97_5', .975]].forEach(([n, p]) => add('A2', tag + 'quantile.' + n, E.qmix(m, p), R.summary[n], 1e-7));
      for (const [meth, tol] of [['moment', 1e-9], ['morita', 1e-4], ['elir', 1e-6]]) { let v = NaN; try { v = E.ess(m, meth, sg); } catch (e) { v = NaN; } if (R.ess[meth] != null) add('A2', tag + 'ess.' + meth, v, R.ess[meth], tol); } };
    S(mm, c.mixture.map, 'map.');
    if (c.mixture.robust0_2 || c.mixture['robust0.2']) { const R = c.mixture['robust0.2']; const mean = c.family === 'binary' ? 0.5 : c.mixture.map.summary.mean; const rb = E.robustify(mm, 0.2, mean, 1, sg);
      rb.comps.forEach((cp, i) => { add('A2', 'robust.w' + i, cp.w, R.w[i], 1e-9); add('A2', 'robust.p1_' + i, c.family === 'binary' ? cp.a : cp.m, arr(R.p1)[i], 1e-9); add('A2', 'robust.p2_' + i, c.family === 'binary' ? cp.b : cp.s, arr(R.p2)[i], 1e-9); });
      S(mixOf(c.family === 'binary' ? 'beta' : 'normal', R, sg), R, 'robust.'); }
    if (c.mixture.postmix && c.mixture.postmix.mix) { const P = c.mixture.postmix; const pm = E.postmix(mm, c.family === 'binary' ? { r: P.r, n: P.n } : { m: P.m, n: P.n, sigma: sg }); const s = E.summary(pm);
      add('A2', 'postmix.mean', s.mean, P.summary.mean, 1e-9); add('A2', 'postmix.sd', s.sd, P.summary.sd, 1e-9); } }
  row.status = 'compared'; rows.push(row); process.stderr.write(((Date.now() - t0) / 1000).toFixed(1) + 's\n');
}
const all = rows.flatMap(r => r.checks.map(x => ({ id: r.id, flag: r.oracleFlag, ...x })));
const agg = (f) => { const x = all.filter(f); return { n: x.length, ok: x.filter(y => y.ok).length, maxAbsZ: Math.max(0, ...x.filter(y => y.z != null).map(y => Math.abs(y.z))) }; };
const names = [...new Set(all.map(x => x.scope + ' ' + x.name.replace(/^(map|robust)\./, '$1.').replace(/_\d$|\d$/, '#')))];
const byName = {}; all.forEach(x => { const k = x.scope + ' ' + x.name.replace(/(\.w|\.p1_|\.p2_)\d/, '$1#'); const b = (byName[k] ||= { n: 0, ok: 0, maxRel: 0 }); b.n++; b.ok += x.ok ? 1 : 0; b.maxRel = Math.max(b.maxRel, x.relDiff); });
const failing = all.filter(x => !x.ok);
const summary = { configurations: rows.length, compared: rows.filter(r => r.status === 'compared').length, notCompared: rows.filter(r => r.status !== 'compared').map(r => r.id + ': ' + r.status), oracleFlagged: rows.filter(r => r.oracleFlag).map(r => r.id + ' ' + r.oracleFlag),
  B1: agg(x => x.scope === 'B1'), A2: agg(x => x.scope === 'A2'), byCheck: byName, failingChecks: failing.length };
fs.writeFileSync(path.join(__dirname, 'compare_results' + TAG + '.json'), JSON.stringify({ versions: ref.versions, summary, rows }, null, 1));
const lines = [JSON.stringify(summary, null, 1), '', 'worst B1 (|z|):', ...all.filter(x => x.scope === 'B1' && x.z != null).sort((a, b) => Math.abs(b.z) - Math.abs(a.z)).slice(0, 10).map(x => `  ${x.id} ${x.name}: page ${x.page.toPrecision(6)} R ${x.R.toPrecision(6)} z=${x.z.toFixed(2)} ${x.flag || ''}`),
  'worst A2 (relative):', ...all.filter(x => x.scope === 'A2').sort((a, b) => b.relDiff - a.relDiff).slice(0, 10).map(x => `  ${x.id} ${x.name}: page ${x.page} R ${x.R} rel ${x.relDiff.toExponential(2)} tol ${x.tol}`)];
fs.writeFileSync(path.join(__dirname, 'compare_summary' + TAG + '.txt'), lines.join('\n') + '\n'); console.log(lines.join('\n'));
