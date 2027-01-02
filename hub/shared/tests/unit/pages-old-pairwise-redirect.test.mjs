// The deployed site must not serve the older Pairwise copies, which give wrong numbers: pages.yml replaces them.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../../../', import.meta.url)), NOW = 'TruthCert-PairwisePro-v1.0-bundle.html';
const run = (...a) => spawnSync('bash', ['scripts/redirect_old_pairwise.sh', ...a], { cwd: root, encoding: 'utf8' });

test('pages.yml runs the replacement on the site copy, after the copy and before the upload', () => {
  const y = readFileSync(join(root, '.github/workflows/pages.yml'), 'utf8'), at = s => { assert.ok(y.includes(s), s); return y.indexOf(s); };
  assert.ok(at('./ _site/') < at('bash scripts/redirect_old_pairwise.sh _site') && at('bash scripts/redirect_old_pairwise.sh _site') < at('actions/upload-pages-artifact'));
});

test('every page that holds an older copy of the engine is replaced; every other page is left alone', { skip: process.platform === 'win32' }, t => {
  const dir = mkdtempSync(join(tmpdir(), 'alm-old-pairwise-')); t.after(() => rmSync(dir, { recursive: true, force: true }));
  mkdirSync(join(dir, 'Pairwiseai'));
  const src = join(root, 'Pairwiseai'), pages = readdirSync(src).filter(f => f.endsWith('.html')), read = (d, f) => readFileSync(join(d, f), 'utf8');
  for (const f of pages) writeFileSync(join(dir, 'Pairwiseai', f), read(src, f));
  const r = run(dir); assert.equal(r.status, 0, r.stderr);
  const site = join(dir, 'Pairwiseai'), changed = pages.filter(f => read(site, f) !== read(src, f));
  const engine = pages.filter(f => f !== NOW && /function petersTest|src="app(\.min)?\.js"/.test(read(src, f)));
  assert.equal(engine.length, 6); assert.deepEqual(changed, engine); assert.deepEqual(readdirSync(site).sort(), [...pages].sort());
  for (const f of changed) { const h = read(site, f); assert.ok(h.includes(`url=./${NOW}"`) && h.includes(`<a href="./${NOW}">`) && !h.includes('<script'), f); }
});

test('the deploy stops when the current page is missing', { skip: process.platform === 'win32' }, t => {
  const dir = mkdtempSync(join(tmpdir(), 'alm-old-pairwise-')); t.after(() => rmSync(dir, { recursive: true, force: true }));
  mkdirSync(join(dir, 'Pairwiseai')); const r = run(dir); assert.notEqual(r.status, 0); assert.match(r.stderr, /missing/); assert.deepEqual(readdirSync(join(dir, 'Pairwiseai')), []);
});
