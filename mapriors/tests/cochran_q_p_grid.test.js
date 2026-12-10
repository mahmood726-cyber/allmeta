// node mapriors/tests/cochran_q_p_grid.test.js [page]
// [B6] Requirement: the Cochran Q p-value of the prior-data conflict banner equals R's pchisq(Q, df, lower.tail = FALSE)
// to a relative 1e-9, over the grid of mapriors/tests/cochran_q_p.json (written by cochran_q_p.R: df 1-40, 60, 99,
// 150, 399; Q from 0.01 x df to 6 x df and at R's own 0.10 and 0.01 thresholds +- 1e-6 relative, so a banner that
// changes colour on the wrong side of a threshold is caught). Defect on main: a Wilson-Hilferty approximation
// (KNOWN_BUGS_FOR_ALLMETA_LANE "Added 3 Dec": the banner shows 0.072 where R gives 0.073).
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert');
const page = path.resolve(process.argv[2] || path.join(__dirname, '..', 'index.html'));
const R = JSON.parse(fs.readFileSync(path.join(__dirname, 'cochran_q_p.json'), 'utf8'));
function makeStub() {
  const fn = function () { return makeStub(); };
  return new Proxy(fn, { get(_t, p) {
    if (p === 'value' || p === 'textContent' || p === 'innerHTML') return ''; if (p === 'checked') return false;
    if (p === 'length') return 0; if (p === 'style') return new Proxy({}, { get: () => '', set: () => true });
    if (p === 'classList') return { add() {}, remove() {}, toggle() {}, contains() { return false; } };
    if (p === 'dataset') return {}; if (p === Symbol.toPrimitive) return () => ''; if (p === 'then') return undefined;
    return makeStub(); }, set() { return true; }, apply() { return makeStub(); } });
}
const sandbox = { document: { getElementById: () => makeStub(), querySelector: () => makeStub(), querySelectorAll: () => [], createElement: () => makeStub(),
    createElementNS: () => makeStub(), addEventListener() {}, removeEventListener() {}, body: makeStub(), documentElement: makeStub(), head: makeStub(), scripts: [] },
  localStorage: { getItem() { return null; }, setItem() {}, removeItem() {} }, setTimeout: () => 0, clearTimeout() {}, requestAnimationFrame: () => 0,
  alert() {}, console, Math, JSON, Date, parseInt, parseFloat, isFinite, isNaN, Array, Object, Number, String, Boolean,
  Infinity, NaN, undefined, Proxy, Symbol, Promise, Error, Map, Set, URL, TextEncoder, crypto: require('crypto').webcrypto, Blob: function () {},
  Event: function (type) { this.type = type; } };
sandbox.window = sandbox; sandbox.globalThis = sandbox; sandbox.navigator = { userAgent: 'node' }; sandbox.location = { href: '' };
vm.createContext(sandbox);
for (const m of fs.readFileSync(page, 'utf8').matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi)) {
  if (/\bsrc\s*=/i.test(m[1])) continue;
  vm.runInContext(m[2].replace(/^(renderHeader|autoLoadDemo)\(\);[ \t]*\r?$/gm, '//$&'), sandbox);
}
// The p-value exactly as the banner computes it (runAutoConflictDetection): chi2Upper after the fix, 1 - chi2CDF before.
const pPage = (x, df) => vm.runInContext('typeof chi2Upper === "function" ? chi2Upper(' + x + ',' + df + ') : 1 - chi2CDF(' + x + ',' + df + ')', sandbox);
// Lower tail as the page computes it (chi2CDF), compared where R's value is above the double-precision floor.
const pLower = (x, df) => vm.runInContext('chi2CDF(' + x + ',' + df + ')', sandbox);
let fail = 0, worst = 0, worstAt = null, failL = 0, worstL = 0, nL = 0, zeroL = 0;
for (const c of R.cases) {
  const a = pPage(c.Q, c.df), rel = Math.abs(a - c.p) / Math.max(c.p, 1e-300);
  if (!(rel <= 1e-9)) fail++;
  if (!(rel <= worst)) { worst = rel; worstAt = c; }
  if (c.p_lower > 0) { nL++; const b = pLower(c.Q, c.df), rl = Math.abs(b - c.p_lower) / c.p_lower; if (!(rl <= 1e-9)) failL++; if (!(rl <= worstL)) worstL = rl; } else zeroL++;
}
console.log(`lower tail (chi2CDF): checked ${nL} of ${R.cases.length} points (${zeroL} where R's lower tail is exactly 0 are not compared); ${failL} differ from R pchisq(Q, df) by more than 1e-9 relative; worst ${worstL.toExponential(2)}`);
console.log(`${R.cases.length - fail}/${R.cases.length} grid points within 1e-9 relative of R (${R.R}); worst ${worst.toExponential(2)} at Q=${worstAt.Q}, df=${worstAt.df}`);
assert.strictEqual(fail, 0, `${fail} grid points differ from R pchisq by more than 1e-9 relative`);
assert.strictEqual(failL, 0, `${failL} grid points: chi2CDF differs from R pchisq(Q, df) by more than 1e-9 relative`);
