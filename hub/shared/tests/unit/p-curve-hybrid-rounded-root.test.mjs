import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { mkdirSync, mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';

const require = createRequire(import.meta.url);
const P = require('../../../../p-curve/puni-star.js');
const root = fileURLToPath(new URL('../../../../', import.meta.url));
const rscript = process.env.RSCRIPT || 'Rscript';
// Independent two-study equation: log Q(original)/Q(critical) = log Phi(replication).
// No sum of probabilities close to one is evaluated in this oracle.
function reference(original, fromRepo = false) {
  const code = `
    y <- ${original}; D <- list(yi=c(y,.1), vi=c(.04,.02), ycv=qnorm(.975)*sqrt(c(.04,.02)))
    CONV <- c(TRUE,FALSE)
    f <- function(d) pnorm(y,d,.2,lower.tail=FALSE,log.p=TRUE) -
      pnorm(D$ycv[1],d,.2,lower.tail=FALSE,log.p=TRUE) - pnorm(.1,d,sqrt(.02),log.p=TRUE)
    ${fromRepo ? `for (e in parse('p-curve/validate/hybrid-reference.R')) {
      if (is.call(e) && identical(e[[1]], as.name('<-')) &&
          as.character(e[[2]]) %in% c('qvals','q.residual','solve.q')) eval(e)
    }
    answer <- solve.q(1,D)` : 'answer <- uniroot(f,c(.1,y),tol=1e-13)$root'}
    cat(sprintf('%.17g',answer))
  `;
  const scratch = join(root, '.codex-scratch');
  mkdirSync(scratch, { recursive: true });
  const dir = mkdtempSync(join(scratch, 'hybrid-root-'));
  const script = join(dir, 'reference.R');
  writeFileSync(script, code, 'utf8');
  let run;
  try { run = spawnSync(rscript, ['--vanilla', script], { cwd: root, encoding: 'utf8' }); }
  finally { rmSync(dir, { recursive: true, force: true }); }
  assert.equal(run.status, 0, run.stderr);
  const value = Number(run.stdout.trim());
  assert.ok(Number.isFinite(value), run.stdout);
  return value;
}

for (const original of [3.5, 35]) {
  test(`hybrid root preserves small tails for original ${original}`, () => {
    const expected = reference(original);
    if (original === 3.5) assert.ok(Math.abs(expected - 1.508326111970405) < 1e-12);
    // Mirroring, rescaling, reordering and duplicate pairs exercise the general sum solver.
    for (const side of ['right', 'left']) for (const scale of [0.001, 1, 1000]) {
      const sign = side === 'left' ? -1 : 1;
      for (const copies of [1, 2]) for (const reverse of [false, true]) {
        const yi = Array(copies).fill([original, .1]).flat().map(y => sign * scale * y);
        const vi = Array(copies).fill([.04, .02]).flat().map(v => scale * scale * v);
        const conv = Array(copies).fill([1, 0]).flat();
        if (reverse) { yi.reverse(); vi.reverse(); conv.reverse(); }
        const h = P.hybrid(yi, vi, conv, { side });
        assert.ok(Math.abs(sign * h.hybrid.est / scale - expected) < 1e-10,
          `${side}, scale=${scale}, copies=${copies}, reverse=${reverse}: ${h.hybrid.est} vs ${sign * scale * expected}`);
        assert.equal(h.hybrid0.est, h.hybrid.est);
        assert.equal(h.hybridR.est, h.hybrid.est);
        assert.ok(h.hybrid.lower < h.hybrid.est && h.hybrid.est < h.hybrid.upper);
      }
    }
  });
  test(`R reference avoids rounded roots for original ${original}`, () => {
    const expected = reference(original), actual = reference(original, true);
    assert.ok(Math.abs(actual - expected) < 1e-10, `${actual} vs independent R ${expected}`);
  });
}
