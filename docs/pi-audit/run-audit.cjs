'use strict';
// Run the functional PI audit and print/write the per-folder classification.
// Usage: node docs/pi-audit/run-audit.cjs [app ...] [--json out.json]
const fs = require('fs');
const AU = require('./audit.cjs');

function auditFolder(app) {
  const ad = AU.A[app];
  if (!ad) return { app, cls: 'NOT_CALLABLE', reason: 'no adapter' };
  if (ad.notCallable) return { app, kind: ad.kind, cls: 'NOT_CALLABLE', reason: ad.notCallable, via: ad.via };
  let page;
  try { page = ad.load ? ad.load() : AU.H.loadPage(app, ad.loadOpts); }
  catch (e) { return { app, kind: ad.kind, cls: 'NOT_CALLABLE', reason: 'page load failed: ' + e.message }; }
  const runs = {}, raw = {}, rcheck = {};
  for (const n of AU.FX) {
    let out;
    try { out = ad.run(n, page); } catch (e) { out = { notRun: 'threw: ' + String(e && e.message).slice(0, 160) }; }
    raw[n] = out;
    // Amendment A6: an adapter may report kFit, the number of studies in the fit whose PI the page shows, when
    // that fit is not the fixture itself (pubbias-tests: trim-and-fill fit on k + k0, k0 = the page's own count).
    const kFit = out && Number.isInteger(out.kFit) && out.kFit >= AU.kOf(n) ? out.kFit : AU.kOf(n);
    runs[n] = AU.classifyRun(kFit, out);
    if (ad.method && out && !out.notRun && (!ad.rOnly || ad.rOnly.includes(n))) rcheck[n] = AU.vsR(n, ad.method, out);
  }
  const fc = AU.folderClass(runs);
  return { app, kind: ad.kind, input: ad.input, via: ad.via, method: ad.method, ...fc, runs, rcheck, loadErrors: page.errors, raw };
}

if (require.main === module) {
  const args = process.argv.slice(2);
  const ji = args.indexOf('--json'); let out = null;
  if (ji >= 0) { out = args[ji + 1]; args.splice(ji, 2); }
  const apps = args.length ? args : Object.keys(AU.A);
  const res = [];
  for (const a of apps) {
    const r = auditFolder(a); res.push(r);
    const per = r.runs ? Object.entries(r.runs).map(([n, x]) => n.split('_')[0] + ':' + x.cls + (x.q ? '(' + x.q.toFixed(4) + ')' : '') + (x.note ? '[' + x.note + ']' : '')).join(' ') : r.reason;
    console.log(`${a}\t${r.cls}${r.kLt2 ? '+K<2' : ''}\t${per}\tR:${Object.entries(r.rcheck || {}).map(([n, d]) => n.split('_')[0] + '=' + (d == null ? '-' : d.fit.toExponential(1) + (d.pi == null ? '' : '/' + d.pi.toExponential(1)))).join(',')}`);
  }
  if (out) fs.writeFileSync(out, JSON.stringify(res, null, 1));
}
module.exports = { auditFolder };
