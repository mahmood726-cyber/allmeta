import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, mkdirSync, mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../../../', import.meta.url));
const script = process.env.GLMM_REFERENCE_SCRIPT || fileURLToPath(new URL('rare-events-glmm-r-validation.R', import.meta.url));
const reference = JSON.parse(readFileSync(new URL('rare-events-glmm-r-validation.json', import.meta.url), 'utf8'));
const rscript = process.env.RSCRIPT || 'Rscript';
const probe = spawnSync(rscript, ['--vanilla', '-e', 'stopifnot(all(vapply(c("metafor", "metadat", "lme4"), requireNamespace, logical(1), quietly=TRUE)))'], { encoding: 'utf8' });
const unavailable = probe.error || probe.status !== 0;

for (const args of [[], ['1']]) test(`metafor-only stage emits complete JSON (${args.length ? 'part' : 'no part'})`, {
  skip: unavailable ? 'Rscript with metafor, metadat and lme4 required (set RSCRIPT)' : false,
}, () => {
  const result = spawnSync(rscript, ['--vanilla', script, ...args], {
    cwd: root, encoding: 'utf8', timeout: 180000,
    env: { ...process.env, RH_PAGE: '', RH_ONLY: 'sim03', RH_PART: '' },
  });
  assert.equal(result.status, 0, result.error?.message || result.stderr);
  const output = JSON.parse(result.stdout);
  assert.equal(output.cases.length, 1);
  assert.equal(output.cases[0].id, 'sim03');
  for (const m of ['UM.FS', 'UM.RS', 'CM.AL', 'CM.EL']) {
    const fit = output.cases[0][m];
    assert.ok(fit.error || Number.isFinite(fit.beta));
  }
});

for (const id of ['page example', 'sim03', 'sim06']) test(`RH_PAGE generates complete combined JSON: ${id}`, {
  skip: unavailable ? 'Rscript with metafor, metadat and lme4 required (set RSCRIPT)' : false,
}, () => {
  const scratch = path.join(root, '.codex-scratch');
  mkdirSync(scratch, { recursive: true });
  const dir = mkdtempSync(path.join(scratch, 'glmm-generator-'));
  try {
    const c = reference.cases.find(c => c.id === id), models = ['UM.FS', 'UM.RS', 'CM.AL', 'CM.EL'];
    const params = models.map(m => {
      const p = [...c[m].optimum.page_par];
      if (m === 'CM.EL') p[1] = p[1] === 0 ? 'NA' : Math.log(p[1]);
      return `${id}\t${m}\t${p.join(',')}`;
    }).join('\n') + '\n';
    const page = path.join(dir, 'page.tsv');
    writeFileSync(page, params);
    const result = spawnSync(rscript, ['--vanilla', script], {
      cwd: root, encoding: 'utf8', timeout: 180000,
      env: { ...process.env, RH_PAGE: page, RH_ONLY: id, RH_PART: '' },
    });
    assert.equal(result.status, 0, result.error?.message || result.stderr);
    const output = JSON.parse(result.stdout);
    assert.equal(output.cases.length, 1);
    const actual = output.cases[0];
    assert.equal(actual.id, id);
    for (const key of ['e1', 'n1', 'e0', 'n0']) assert.deepEqual(actual[key], c[key]);
    for (const m of models) {
      assert.ok(actual[m].metafor, `${m} metafor missing`);
      assert.ok(actual[m].optimum, `${m} optimum missing`);
      const opt = actual[m].optimum;
      assert.deepEqual(opt.page_par, c[m].optimum.page_par);
      const objective = m === 'CM.EL' ? 'nll_page' : 'dev_page';
      assert.ok(Number.isFinite(opt[objective]), `${m} ${objective}`);
      assert.ok(Math.abs(opt[objective] - c[m].optimum[objective]) < 1e-5, `${m} objective`);
    }
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
