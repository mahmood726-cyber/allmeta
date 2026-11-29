'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const path = require('node:path');
test('offline real Chrome UI contract (installed Python Playwright)', { timeout: 120000 }, () => {
  const result = spawnSync('python', [path.join(__dirname, 'parity_b2_browser.py')], { encoding: 'utf8', timeout: 110000 });
  assert.equal(result.status, 0, String(result.error || '') + result.stdout + result.stderr);
  assert.match(result.stdout, /PASS: browser mount/);
});
