// Bug-bench against the metaSEM 2.0 register, lane D, classes M6 / M4 (rows 28, 29, 32, 78, 112): IPD-Meta-Pro >
// Analysis > MASEM Mediation with missing values and unusable studies.
//
// Fault on main: a blank or "NA" value of X, M or Y, a study with fewer than 4 participants, or a study in which a
// variable does not vary, turned the whole table into NaN under a "completed successfully" notice, or (a 2-row
// study) entered the pool with a NEGATIVE weight n - 3 = -1 and moved the pooled correlation from .469 to .433.
// Total N counted participants and studies that contributed nothing.
//
// Rule after the fix (complete cases): a participant with a missing or non-numeric X, M or Y is left out; a study
// with fewer than 4 complete participants, or with a correlation that cannot be computed or is +-1, is left out and
// named; k and N count what was pooled; fewer than 2 usable studies is refused. So every result must equal the
// result for the same file with those rows deleted.
import { test, expect } from '@playwright/test';
import { csv, openPage, runDialog, engine } from './_rbug_msem_d_ipd.mjs';

const base = [{ id: 'S1', n: 80, r: [0.5, 0.3, 0.4] }, { id: 'S2', n: 120, r: [0.4, 0.2, 0.5] }, { id: 'S3', n: 60, r: [0.6, 0.35, 0.3] }, { id: 'S4', n: 150, r: [0.45, 0.25, 0.45] }];
const pick = (e) => [e.nStudies, e.totalN, e.paths.a.estimate, e.paths.b.estimate, e.paths.cPrime.estimate, e.effects.indirect.estimate, e.paths.a.se, e.effects.indirect.se];
async function both(page, text) { const out = await runDialog(page, text); return { out, e: await engine(page) }; }
function sameAs(got, ref, what) { pick(got).forEach((x, i) => expect(Math.abs(Number(x) - Number(pick(ref)[i])), `${what}: value ${i} is ${x}, reference ${pick(ref)[i]}`).toBeLessThan(1e-9)); }

test('missing values of the mediator: same result as the file with those rows deleted, and the rows are reported', async ({ page }) => {
  await openPage(page);
  const full = csv(base).split('\n');
  const deleted = await both(page, [full[0], ...full.slice(1).filter((_, i) => !(i >= 20 && i < 25))].join('\n'));
  expect(deleted.e.totalN).toBe(405);
  // reference for a: studies r_xm = S1 (75 rows left), .4, .6, .45 -> the page's own stage 1 on the reduced file
  for (const blank of ['', 'NA', '.', 'NaN', ' ']) {
    const got = await both(page, csv(base.map((s, i) => (i === 0 ? { ...s, mutate: (o, ri) => { if (ri >= 20 && ri < 25) o.M = blank; } } : s))));
    expect(got.out.text, JSON.stringify(blank)).not.toContain('NaN');
    sameAs(got.e, deleted.e, 'blank ' + JSON.stringify(blank));
    expect(got.out.text).toMatch(/5 (rows|participants) .*(missing|non-numeric)/i);
    expect(got.out.text).toContain('4 studies, N = 405');
  }
});

test('a study without the mediator, with 1 or 2 rows, or with a constant variable is left out and named', async ({ page }) => {
  await openPage(page);
  const ref = await both(page, csv(base));
  const no3 = await both(page, csv(base.filter((_, i) => i !== 2)));
  expect(no3.e.totalN).toBe(350);
  // S3 has no mediator values at all
  let got = await both(page, csv(base.map((s, i) => (i === 2 ? { ...s, mutate: (o) => { o.M = ''; } } : s))));
  expect(got.out.text).not.toContain('NaN'); sameAs(got.e, no3.e, 'S3 without M');
  expect(got.out.text).toContain('3 studies, N = 350'); expect(got.out.text).toMatch(/left out[^]*S3/i);
  // S3 has a constant X
  got = await both(page, csv(base.map((s, i) => (i === 2 ? { ...s, mutate: (o) => { o.X = 1; } } : s))));
  expect(got.out.text).not.toContain('NaN'); sameAs(got.e, no3.e, 'S3 constant X');
  expect(got.out.text).toMatch(/left out[^]*S3/i);
  // an extra study of 2 rows (r = +-1, weight n - 3 = -1 on main) or of 1 row
  for (const extra of ['\nS6,1,2,3\nS6,2,3,5', '\nS7,1,2,3', '\nS8,1,2,3\nS8,2,3,5\nS8,3,1,4']) {
    got = await both(page, csv(base) + extra);
    expect(got.out.text, extra).not.toContain('NaN'); sameAs(got.e, ref.e, 'tiny study' + extra);
    expect(got.out.text).toContain('4 studies, N = 410'); expect(got.out.text).toMatch(/left out[^]*S[678]/i);
  }
});

test('fewer than two usable studies: refused, no table', async ({ page }) => {
  await openPage(page);
  const out = await runDialog(page, csv([base[0], { ...base[1], mutate: (o) => { o.Y = ''; } }]));
  expect(out.text).not.toContain('NaN');
  expect(out.text).not.toContain('Path Coefficients');
  expect(out.text).toMatch(/at least 2 studies/i);
});

test('a mediator whose first rows are blank is still offered in the variable lists', async ({ page }) => {
  // On main the lists were built from the first 10 rows: one blank there and the column silently disappeared.
  await openPage(page);
  const full = csv(base).split('\n');
  const deleted = await both(page, [full[0], ...full.slice(1).filter((_, i) => !(i < 5))].join('\n'));
  const got = await both(page, csv(base.map((s, i) => (i === 0 ? { ...s, mutate: (o, ri) => { if (ri < 5) o.M = ''; } } : s))));
  expect(got.out.text).not.toContain('NaN');
  sameAs(got.e, deleted.e, 'blank M in the first 5 rows');
});
