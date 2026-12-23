import test from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';

const root = fileURLToPath(new URL('../../../../', import.meta.url));
const dir = 'validation/series-b10-b12';
const unit = 'hub/shared/tests/unit';
const env = { ...process.env };
for (const key of Object.keys(env)) {
  if (['NODE_PATH', 'NODE_TEST_CONTEXT', 'SUPP'].includes(key.toUpperCase())) delete env[key];
}
function scratch(t) {
  fs.mkdirSync(join(root, '.codex-scratch'), { recursive: true });
  const path = fs.mkdtempSync(join(root, '.codex-scratch/series-cli-'));
  t.after(() => fs.rmSync(path, { recursive: true, force: true }));
  return path;
}
function write(base, path, contents) {
  fs.mkdirSync(join(base, path, '..'), { recursive: true });
  fs.writeFileSync(join(base, path), contents);
}
function run(args, cwd, extra = {}) {
  const r = spawnSync(process.execPath, args, { cwd, env: { ...env, ...extra }, encoding: 'utf8', timeout: 120000 });
  assert.ifError(r.error);
  assert.equal(r.signal, null, r.stderr);
  return r;
}

for (const scenario of ['missing archived test', 'failing archived test', 'missing supplement', 'failing supplement']) {
  test(`mutation CLI refuses a ${scenario} before publishing results`, t => {
    const cwd = scratch(t);
    const source = scenario === 'missing archived test'
      ? fs.readFileSync(join(root, 'shared/nmi.js')) : Buffer.from('module.exports = 2;\r\n');
    write(cwd, `${dir}/mutate.mjs`, fs.readFileSync(join(root, dir, 'mutate.mjs')));
    write(cwd, 'shared/nmi.js', source);
    const supp = scenario.includes('supplement');
    if (scenario !== 'missing archived test') {
      write(cwd, `${unit}/nmi-r-validation.test.mjs`, scenario === 'failing archived test'
        ? "throw new Error('baseline failure');\n" : "import test from 'node:test'; test('baseline', () => {});\n");
    }
    if (scenario === 'failing supplement') write(cwd, `${unit}/ci-limits-b10-b11.test.mjs`, "throw new Error('supplement failure');\n");
    const r = run([`${dir}/mutate.mjs`, 'nmi'], cwd, supp ? { SUPP: '1' } : {});
    assert.notEqual(r.status, 0, `must reject invalid baseline: ${r.stdout}${r.stderr}`);
    assert.match(r.stderr, /baseline/i);
    assert.doesNotMatch(r.stdout, /killed \d+/);
    assert.deepEqual(fs.readFileSync(join(cwd, 'shared/nmi.js')), source);
    assert.equal(fs.existsSync(join(cwd, dir, 'results')), false, 'no result archive on baseline failure');
  });
}

test('mutation CLI accepts a passing baseline, kills a defect and restores original bytes', t => {
  const cwd = scratch(t);
  const source = 'module.exports = 2;\r\n';
  write(cwd, `${dir}/mutate.mjs`, fs.readFileSync(join(root, dir, 'mutate.mjs')));
  write(cwd, 'shared/nmi.js', source);
  write(cwd, `${unit}/nmi-r-validation.test.mjs`, `import test from 'node:test';
import assert from 'node:assert/strict';
import answer from '../../../../shared/nmi.js';
test('answer', () => assert.equal(answer, 2));
`);
  const r = run([`${dir}/mutate.mjs`, 'nmi'], cwd);
  assert.equal(r.status, 0, r.stdout + r.stderr);
  const result = JSON.parse(fs.readFileSync(join(cwd, dir, 'results/mutation-nmi.json')));
  assert.equal(result.killed, 1);
  assert.equal(result.survived, 0);
  assert.equal(result.syntax, 0);
  assert.equal(result.sourceSha256, createHash('sha256').update(source.replace(/\r\n?/g, '\n')).digest('hex'));
  assert.equal(fs.readFileSync(join(cwd, 'shared/nmi.js'), 'utf8'), source);
});

test('B12 CLI resolves the test-package Playwright installation with NODE_PATH unset', t => {
  const cwd = scratch(t);
  const preload = join(cwd, 'offline.cjs');
  // Keep real CLI dependency resolution and Chromium; block external page requests.
  fs.writeFileSync(preload, `const { createRequire } = require('node:module');
const req = createRequire(${JSON.stringify(join(root, 'hub/shared/tests/package.json'))});
const { chromium } = req('playwright');
const launch = chromium.launch.bind(chromium);
chromium.launch = async (...args) => {
  const browser = await launch(...args);
  const newPage = browser.newPage.bind(browser);
  browser.newPage = async (...args) => {
    const page = await newPage(...args);
    await page.route(/^https?:/, route => route.abort());
    return page;
  };
  return browser;
};
`);
  const output = join(cwd, 'conformance.json');
  const r = run(['--require', preload, join(root, dir, 'b12-conformance.cjs'), root.replaceAll('\\', '/'), output], cwd);
  assert.equal(r.status, 0, r.stdout + r.stderr);
  const rows = JSON.parse(fs.readFileSync(output, 'utf8'));
  assert.equal(rows.length, 53);
  assert.ok(rows.every(row => typeof row.pass === 'boolean'));
});
