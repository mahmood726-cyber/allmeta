// node mapriors/tests/pi_planted.test.js
// Planted defects pre-registered in mapriors/PI_FIX_PROTOCOL.md. Each mutation is applied to the page source in
// memory (written to a temporary copy, the page itself is not touched) and pi_t.test.js is run on the copy; the
// defect counts as detected when that run reports fewer passes than checks. The unmutated page is the control and
// must pass every check. A mutation whose target text is not found exactly once is a failure of this test (it
// would otherwise "detect" nothing and look like a pass).
'use strict';
const fs = require('fs'), path = require('path'), os = require('os'), assert = require('assert');
const { spawnSync } = require('child_process');
const page = path.join(__dirname, '..', 'index.html'), runner = path.join(__dirname, 'pi_t.test.js');
const src = fs.readFileSync(page, 'utf8');
const PLANTS = [
  { id: 'P1 qnorm for qt', from: 'const crit = studentTQuantile(1 - (1 - level) / 2, df);', to: 'const crit = normalQuantile(1 - (1 - level) / 2);' },
  { id: 'P2 df = k - 2', from: 'const df = k - 1;', to: 'const df = k - 2;' },
  { id: 'P3 tau2 dropped', from: 'Math.hypot(Math.sqrt(tau2), se)', to: 'Math.hypot(0, se)' },
  { id: 'P4 R code without test="t"', from: 'res_t <- rma(yi, vi, method="REML", test="t", control=', to: 'res_t <- rma(yi, vi, method="REML", control=' },
];
function run(html, tag) {
  const f = path.join(os.tmpdir(), `mapriors_pi_${tag}_${process.pid}.html`);
  fs.writeFileSync(f, html);
  try {
    const r = spawnSync(process.execPath, [runner, f], { encoding: 'utf8', timeout: 600000 });
    const m = /(\d+)\/(\d+) PASS\s*$/m.exec(r.stdout ?? '');
    if (!m) throw Error('no "n/N PASS" line from pi_t.test.js: ' + (r.stdout ?? '').slice(-400) + (r.stderr ?? '').slice(-400));
    return { passed: Number(m[1]), total: Number(m[2]), fails: (r.stdout.match(/^FAIL .*/gm) ?? []).map(l => l.slice(5, 90)) };
  } finally { fs.unlinkSync(f); }
}
let passed = 0, total = 0, detected = 0;
function test(name, f) { total++; try { f(); passed++; console.log('PASS ' + name); } catch (e) { console.log('FAIL ' + name + ': ' + e.message); } }
test('control: unmutated page passes every pi_t check', () => {
  const r = run(src, 'control'); assert.ok(r.total >= 34 && r.passed === r.total, `${r.passed}/${r.total}: ${r.fails.join(' ; ')}`);
});
for (const p of PLANTS) {
  test(`${p.id}: detected`, () => {
    const n = src.split(p.from).length - 1;
    assert.strictEqual(n, 1, `target text found ${n} times (expected exactly 1): ${p.from}`);
    const r = run(src.replace(p.from, p.to), p.id.split(' ')[0]);
    assert.ok(r.passed < r.total, `not detected: ${r.passed}/${r.total} still pass`);
    detected++; console.log(`  ${p.id}: ${r.total - r.passed}/${r.total} checks fail, e.g. ${r.fails[0]}`);
  });
}
console.log(`planted detected ${detected}/${PLANTS.length}`);
console.log(`${passed}/${total} PASS`); process.exitCode = passed === total ? 0 : 1;
