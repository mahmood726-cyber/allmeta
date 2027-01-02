// The automatic RMST restriction time must not pass the end of follow-up of any arm in any trial.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..', '..');
for (const file of ['dev/modules/02_01_math-utils.js', 'ipd-meta-pro.html']) {
  const src = fs.readFileSync(path.join(root, file), 'utf8').replace(/\r\n/g, '\n');
  test('limit is the shortest follow-up of any study arm: ' + file, () => {
    const m = src.match(/function ipdFollowUpLimit\([\s\S]*?\n}\n/);
    assert.ok(m, 'ipdFollowUpLimit is defined');
    const limit = new Function(m[0] + 'return ipdFollowUpLimit;')();
    const rows = [
      { s: 'short', a: 0, time: 12 }, { s: 'short', a: 1, time: 18.1 },
      { s: 'long', a: 0, time: 40 }, { s: 'long', a: 1, time: 57 }
    ];
    assert.strictEqual(limit(rows, 'time', 's', 'a'), 12);
    assert.strictEqual(limit(rows.slice(2), 'time', 's', 'a'), 40);
    assert.strictEqual(limit([], 'time', 's', 'a'), Infinity);
  });
  test('every automatic restriction time uses it: ' + file, () => {
    if (!file.endsWith('.html')) return;
    assert.match(src, /tau = Math\.min\(survivalQuantile\(allTimes, 0\.80\), ipdFollowUpLimit\(/);
    assert.match(src, /const tau = Math\.min\(tauAsked, followUp\);/);
    assert.match(src, /const tau = Math\.min\(maxTime \* 0\.8, ipdFollowUpLimit\(/);
  });
}
