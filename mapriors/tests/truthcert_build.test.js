// node mapriors/tests/truthcert_build.test.js [page]
// [B6] The paper says the exported file "records the version of the code that produced them". The MAP-prior
// TruthCert bundle had only bundle format version '1.0' and no allmeta build stamp (unlike the other Bayesian pages).
// Requirement: the page loads shared/build-info.js and the bundle carries build {app,version,sha,builtAt}; the
// result hash (sha256 of data+results) is unchanged by it; with no build info the stamp says "unknown".
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm'), crypto = require('crypto');
const page = path.resolve(process.argv[2] || path.join(__dirname, '..', 'index.html'));
const html = fs.readFileSync(page, 'utf8');
let pass = 0, fail = 0;
const ok = (n, c, i) => { if (c) pass++; else fail++; console.log((c ? 'PASS ' : 'FAIL ') + n + (c ? '' : ' :: ' + i)); };
ok('B1 page loads ../shared/build-info.js', /<script src="\.\.\/shared\/build-info\.js"><\/script>/.test(html), 'no script tag');
const a = html.indexOf('async function generateTruthCert()');
const b = html.indexOf('async function renderTruthCert()');
ok('B2 generateTruthCert found', a > 0 && b > a, 'not found');
const src = html.slice(a, b);
function run(buildInfo) {
  const ctx = { studies: [{ study: 'S1', yi: 0.1 }], getEndpointType: () => 'binary', mapResult: undefined, TextEncoder,
    crypto: crypto.webcrypto, document: { getElementById: () => null }, window: { AlmBuildInfo: buildInfo }, Date, JSON, Array, Uint8Array, String, parseFloat };
  vm.createContext(ctx);
  vm.runInContext(src + '\nthis.__f = generateTruthCert;', ctx);
  return ctx.__f();
}
(async () => {
  const withInfo = await run({ app: 'allmeta', version: 'v1.10.0', sha: 'a'.repeat(40), builtAt: '2026-12-22T00:00:00Z' });
  ok('B3 bundle.build records version and sha', withInfo.build && withInfo.build.version === 'v1.10.0' && withInfo.build.sha === 'a'.repeat(40), JSON.stringify(withInfo.build));
  const without = await run(undefined);
  ok('B4 no build info -> "unknown", not silently absent', without.build && without.build.sha === 'unknown', JSON.stringify(without.build));
  ok('B5 result hash unchanged by build stamp', withInfo.sha256 === without.sha256, withInfo.sha256 + ' vs ' + without.sha256);
  console.log(pass + '/' + (pass + fail) + ' passed');
  process.exit(fail ? 1 : 0);
})();
