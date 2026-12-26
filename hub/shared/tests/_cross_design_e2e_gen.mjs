// Writes _cross_design_e2e_fixture.json: for each dataset below, the R code the cross-design page offers
// ("R code for this analysis") and what R prints when that code is run (metafor).
// The page must be served (ALM_BASE_URL, default http://127.0.0.1:8000) and RSCRIPT must run an R file:
//   RSCRIPT="Rscript" node _cross_design_e2e_gen.mjs
// (2026-12-17 run: R 4.5.1, metafor 4.8-0, through the repo's bundled webR.)
// cross-design-e2e.spec.mjs then checks, in the browser, that the page still writes the same R code for the
// same input and that every number it shows equals R's.
import { chromium } from '@playwright/test';
import { execSync } from 'node:child_process';
import { writeFileSync, mkdtempSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const BASE = (process.env.ALM_BASE_URL || 'http://127.0.0.1:8000').replace(/\/+$/, '');
const RSCRIPT = process.env.RSCRIPT || 'Rscript';
const TMP = process.env.GEN_TMP || mkdtempSync(join(process.cwd(), '.cdgen-'));

const DEFAULT = `RCT 1, -0.35, 0.020, rct
RCT 2, -0.28, 0.025, rct
RCT 3, -0.41, 0.018, rct
RCT 4, -0.32, 0.030, rct
RCT 5, -0.38, 0.022, rct
Obs cohort A, -0.55, 0.014, obs
Obs cohort B, -0.60, 0.010, obs
Obs cohort C, -0.48, 0.012, obs
Obs cohort D, -0.52, 0.011, obs`;
// Synthetic unless named: log hazard ratios with variances, in the shape of a trial + registry review.
const HETERO = `Trial A 2011, -0.22, 0.012, rct
Trial B 2013, -0.05, 0.020, rct
Trial C 2014, -0.41, 0.031, rct
Trial D 2016, 0.08, 0.016, rct
Trial E 2019, -0.30, 0.009, rct
Trial F 2021, -0.12, 0.044, rct
Registry north, -0.52, 0.004, obs
Registry south, -0.18, 0.006, obs
Claims database, -0.71, 0.003, obs
Cohort 2015, -0.35, 0.015, obs
Cohort 2018, -0.02, 0.011, obs`;
const scale = (text, f) => text.split('\n').map(l => { const p = l.split(', '); return [p[0], String(Number((p[1] * f).toPrecision(12))), String(Number((p[2] * f * f).toPrecision(12))), p[3]].join(', '); }).join('\n');
const CASES = [
  { id: 'default', text: DEFAULT, alpha: '0.5' },
  { id: 'bcg-hero', hero: 'bcg', alpha: '0.5' },
  { id: 'ppv23-hero', hero: 'ppv23_ipd', alpha: '0.5' },   // real mixed-design data (jarbes::ppvipd)
  { id: 'heterogeneous', text: HETERO, alpha: '0.5' },
  { id: 'heterogeneous-alpha-0.25', text: HETERO, alpha: '0.25' },
  { id: 'heterogeneous-alpha-0.999', text: HETERO, alpha: '0.999' },
  { id: 'alpha-0', text: HETERO, alpha: '0' },
  { id: 'alpha-1', text: HETERO, alpha: '1' },
  { id: 'alpha-sci', text: HETERO, alpha: '1e-1' },
  { id: 'one-rct', text: 'Only trial, -0.20, 0.010, rct\nObs 1, -0.60, 0.010, obs\nObs 2, 0.10, 0.020, obs\nObs 3, -0.35, 0.015, obs', alpha: '0.5' },
  { id: 'one-rct-one-obs', text: 'Trial, 0.10, 0.010, rct\nCohort, 0.30, 0.020, obs', alpha: '0.5' },
  { id: 'one-obs', text: 'T1, -0.20, 0.010, rct\nT2, 0.15, 0.020, rct\nT3, -0.45, 0.015, rct\nSingle cohort, -0.70, 0.008, obs', alpha: '0.3' },
  { id: 'no-rct', text: 'Cohort A, -0.55, 0.014, obs\nCohort B, -0.10, 0.010, obs\nCohort C, -0.48, 0.012, obs', alpha: '0.5' },
  { id: 'no-rct-alpha-0', text: 'Cohort A, -0.55, 0.014, obs\nCohort B, -0.10, 0.010, obs', alpha: '0' },
  { id: 'no-obs', text: 'T1, -0.20, 0.010, rct\nT2, 0.15, 0.020, rct\nT3, -0.45, 0.015, rct', alpha: '0.5' },
  { id: 'large-units', text: scale(HETERO, 1e6), alpha: '0.5' },
  { id: 'tiny-units', text: scale(HETERO, 1e-6), alpha: '0.5' },
  { id: 'identical-effects', text: 'T1, 0.25, 0.010, rct\nT2, 0.25, 0.020, rct\nO1, 0.25, 0.015, obs\nO2, 0.25, 0.030, obs', alpha: '0.5' },
  { id: 'long-labels', text: 'Smith and Jones 2019 (national registry cohort; adjusted), 0.35, 0.02, obs\nA very long randomised controlled trial name 2021, 0.30, 0.01, rct\nB, 0.90, 0.01, rct\nÅkesson & Müller <2020>, 0.55, 0.03, obs', alpha: '0.5' },
  { id: 'header-and-comment', text: '# log odds ratios\nlabel, yi, vi, design\nT1, -0.20, 0.010, RCT\nT2, 0.15, 0.020, rct\n\nO1, -0.45, 0.015, OBS\nO2, -0.05, 0.012, obs', alpha: '0.5' },
  { id: 'scientific-notation', text: 'T1, -2.0e-1, 1e-2, rct\nT2, 1.5E-1, 2.0e-2, rct\nO1, -.45, .015, obs\nO2, +0.05, 1.2e-2, obs', alpha: '.75' },
  { id: 'positive-effects-away-from-zero', text: 'T1, 2.10, 0.010, rct\nT2, 2.45, 0.020, rct\nT3, 1.95, 0.015, rct\nO1, 2.80, 0.012, obs\nO2, 3.05, 0.020, obs', alpha: '0.5' },
];

const browser = await chromium.launch();
const page = await browser.newPage();
const out = [];
for (const c of CASES) {
  await page.goto(BASE + '/cross-design/');
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await page.waitForFunction(() => typeof window.__almLastCrossDesign === 'function');
  if (c.hero) await page.locator('#alm-hero-mount select').selectOption(c.hero);
  else await page.locator('#src').fill(c.text);
  await page.locator('#f-alpha').fill(c.alpha);
  await page.locator('#btn-run').click();
  const text = await page.locator('#src').inputValue();
  const script = await page.locator('#r-script').textContent();
  if (!script) throw new Error('no R code for ' + c.id);
  out.push({ id: c.id, hero: c.hero || null, text, alpha: c.alpha, script });
}
await browser.close();

// One R file: each page script is run as written and its printed lines are collected.
const rfile = join(TMP, 'run.R');
writeFileSync(rfile, 'suppressMessages(library(metafor))\ncat("VERSIONS", R.version.string, "| metafor", as.character(packageVersion("metafor")), "\\n")\n' +
  out.map(c => `cat("BEGIN ${c.id}\\n"); local({ ${'eval(parse(text = ' + JSON.stringify(c.script) + '))'} }); cat("END ${c.id}\\n")`).join('\n') + '\n');
const printed = execSync(`${RSCRIPT} ${rfile}`, { encoding: 'utf8', maxBuffer: 1 << 26 });
const versions = (printed.match(/^VERSIONS (.*)$/m) || [])[1];
for (const c of out) {
  const block = printed.slice(printed.indexOf('BEGIN ' + c.id + '\n'), printed.indexOf('END ' + c.id + '\n'));
  c.r = {}; c.r_messages = [];
  for (const line of block.split('\n').slice(1)) {
    const m = /^([a-z0-9_]+) = (\S+)$/.exec(line.trim());
    if (m) c.r[m[1]] = Number(m[2]); else if (line.trim()) c.r_messages.push(line.trim());
  }
  if (!('naive_mu' in c.r)) throw new Error('R printed nothing for ' + c.id + ':\n' + printed.slice(0, 2000));
}
writeFileSync(new URL('./_cross_design_e2e_fixture.json', import.meta.url), JSON.stringify({ generated: '2026-12-17', versions: versions.trim(), cases: out }, null, 1) + '\n');
console.log('wrote', out.length, 'cases;', versions);
