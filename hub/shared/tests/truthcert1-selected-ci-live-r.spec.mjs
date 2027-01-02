import { test, expect } from '@playwright/test';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { readFileSync } from 'node:fs';
import { open, run, views } from './_truthcert1-selected-ci.mjs';

const reference = JSON.parse(readFileSync(new URL('fixtures/truthcert1-selected-ci.json', import.meta.url), 'utf8'));

// Optional native-R replay. CI's numerical/browser assertions live in the sibling
// spec and always run against the committed oracle, including when R is absent.
test('fresh HKSJ matches live metafor adhoc, including exported R', async ({ page }) => {
  test.setTimeout(120000);
  const probe = spawnSync(process.env.RSCRIPT || 'Rscript', ['--version'], { encoding: 'utf8', timeout: 10000 });
  test.skip(probe.error?.code === 'ENOENT', 'Rscript unavailable; set RSCRIPT to replay the exported R');
  expect(probe.error, 'Rscript availability probe failed').toBeUndefined();
  expect(probe.status, probe.stderr).toBe(0);
  await open(page);
  const hk = await run(page, true), shown = await views(page);
  // Execute the exported main fit; its optional Egger example needs more than Demo 1's two rows.
  const script = `
library(metafor)
stopifnot(as.character(packageVersion('metafor')) == '5.2.1')
yi <- c(${hk.yi.join(',')})
vi <- c(${hk.vi.join(',')})
a <- rma(yi, vi, method='REML', test='adhoc')
w <- 1/(vi + a$tau2)
q <- sum(w * (yi - as.numeric(a$b))^2)/(length(yi)-1)
se <- sqrt(max(1,q)/sum(w))
stopifnot(q < 1, abs(a$se-se) < 1e-12)
stopifnot(max(abs(c(a$ci.lb,a$ci.ub) - (as.numeric(a$b)+c(-1,1)*qt(.975,a$k-1)*se))) < 1e-12)
cat('ORACLE', jsonlite::toJSON(list(version=as.character(packageVersion('metafor')), q=q,
 theta=as.numeric(a$b), se=a$se, lower=a$ci.lb, upper=a$ci.ub, p=a$pval), digits=I(17), auto_unbox=TRUE), '\\n')
${shown.code.split('# Forest plot')[0]}
cat('EXPORTED', jsonlite::toJSON(list(lower=res$ci.lb,upper=res$ci.ub,test=res$test), digits=I(17),auto_unbox=TRUE), '\\n')
`;
  const out = spawnSync(process.env.RSCRIPT || 'Rscript', ['--vanilla', '-'], {
    input: script, encoding: 'utf8', timeout: 90000, cwd: tmpdir(),
  });
  expect(out.error, 'Rscript execution failed').toBeUndefined();
  expect(out.status, out.stderr).toBe(0);
  const ref = JSON.parse(out.stdout.match(/^ORACLE (.+)$/m)[1]);
  const exported = JSON.parse(out.stdout.match(/^EXPORTED (.+)$/m)[1]);
  for (const [key, value] of [['se_hksj', ref.se], ['ci_lower', ref.lower], ['ci_upper', ref.upper], ['p_value', ref.p]])
    expect(hk.hksj[key]).toBeCloseTo(value, 6);
  expect(hk.hksj.q_hksj).toBe(1);
  expect(hk.hksj.q_bounded).toBe(true);
  expect(exported.test).toBe('adhoc');
  expect(exported.lower).toBeCloseTo(ref.lower, 6);
  expect(exported.upper).toBeCloseTo(ref.upper, 6);
  expect(ref.version).toBe(reference.metafor);
  expect(ref.q).toBeCloseTo(reference.fits.adhoc.q_raw, 12);
  for (const [key, stored] of [['theta', 'theta'], ['se', 'se'], ['lower', 'ci_lower'], ['upper', 'ci_upper'], ['p', 'p_value']])
    expect(ref[key]).toBeCloseTo(reference.fits.adhoc[stored], 12);
});
