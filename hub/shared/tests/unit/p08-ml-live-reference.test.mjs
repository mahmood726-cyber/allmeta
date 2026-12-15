import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

// Codex #311: the live/desktop R reference (validate/reference.R) must still fit
// corpus models that the archived R reference fitted. These 16 configurations
// were refused by the min(vi)-unit rule with a fixed 1e-12 threshold.
const base = new URL('../../../../meta-regression/validate/', import.meta.url);
const ids = [
  'dat.berkey1998::yi::3::interaction', 'dat.berkey1998r::yi::2::interaction',
  'dat.feng2019::PLO::2::interaction', 'dat.feng2019::PLO::3::interaction',
  'dat.laopaiboon2015::RR::2::interaction', 'dat.laopaiboon2015::RR::3::interaction',
  'dat.lehmann2018::yi::2::interaction', 'dat.linde2005::RR::2::interaction',
  'dat.linde2005::RR::3::interaction', 'dat.lopez2019::diff::2::additive',
  'dat.lopez2019::diff::2::interaction', 'dat.lopez2019::diff::3::additive',
  'dat.obrien2003::PLO::2::additive', 'dat.obrien2003::PLO::2::interaction',
  'dat.obrien2003::PLO::3::additive', 'dat.obrien2003::PLO::3::interaction',
];
const corpus = JSON.parse(readFileSync(new URL('plus/corpus.json', base), 'utf8'));
const refs = JSON.parse(readFileSync(new URL('plus/reference.json', base), 'utf8'));
const rscript = [process.env.RSCRIPT, 'C:/Program Files/R/R-4.6.0/bin/Rscript.exe', 'Rscript'].filter(Boolean)
  .find(p => p === 'Rscript' ? spawnSync(p, ['--version']).status === 0 : existsSync(p));
const ready = rscript && spawnSync(rscript, ['-e',
  'quit(status=!(requireNamespace("metafor",quietly=TRUE)&&requireNamespace("jsonlite",quietly=TRUE)))']).status === 0;

test('live R reference fits the corpus models the archive fitted', { skip: !ready && 'Rscript with metafor and jsonlite not found' }, () => {
  const dir = mkdtempSync(join(tmpdir(), 'p08-live-'));
  try {
    const input = join(dir, 'in.json'), script = join(dir, 'run.R');
    writeFileSync(input, JSON.stringify(ids.map(id => corpus.find(c => c.id === id))));
    writeFileSync(script, [
      'suppressPackageStartupMessages({library(metafor);library(jsonlite)})',
      'a <- commandArgs(TRUE); source(a[1])',
      'cs <- fromJSON(a[2], simplifyVector=FALSE)',
      'out <- lapply(cs, function(c) { c$mods <- lapply(c$mods, unlist); r <- suppressWarnings(plus_reference(c))',
      '  list(id=c$id, status=r$status, reason=if(is.null(r$reason)) "" else r$reason,',
      '       tau2=if(r$status=="ok") r$full$tau2 else NA, LRT=if(r$status=="ok") r$comparison$LRT else NA) })',
      'cat("JSON:", toJSON(out, auto_unbox=TRUE, digits=NA), "\\n", sep="")',
    ].join('\n'));
    const run = spawnSync(rscript, ['--vanilla', script, fileURLToPath(new URL('reference.R', base)), input],
      { encoding: 'utf8', maxBuffer: 1 << 24 });
    const line = run.stdout.split('\n').find(l => l.startsWith('JSON:'));
    assert.ok(line, run.stderr);
    for (const r of JSON.parse(line.slice(5))) {
      const archived = refs.find(x => x.id === r.id).result;
      assert.equal(r.status, archived.status, `${r.id}: ${r.reason}`);
      assert.ok(Math.abs(r.LRT - archived.comparison.LRT) <= 1e-6 * Math.max(1, archived.comparison.LRT), `${r.id} LRT ${r.LRT} vs ${archived.comparison.LRT}`);
      assert.ok(Math.abs(r.tau2 - archived.full.tau2) <= 1e-6 * Math.max(1e-6, archived.full.tau2), `${r.id} tau2 ${r.tau2} vs ${archived.full.tau2}`);
    }
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
