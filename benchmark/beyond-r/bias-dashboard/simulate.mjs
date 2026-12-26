// Type I error and power of single asymmetry tests vs combination rules. Usage: node simulate.mjs <baseUrl> [reps]
// Needs Playwright (the page engines are the ones shipped in pubbias-tests/index.html). Seeds are fixed.
import { createRequire } from 'node:module';
import fs from 'node:fs';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const base = process.argv[2] || 'http://localhost:8102', reps = +(process.argv[3] || 2000);
const core = fs.readFileSync(new URL('./sim-core.js', import.meta.url), 'utf8');
const b = await chromium.launch(), page = await b.newPage();
await page.goto(base + '/pubbias-tests/index.html'); await page.addScriptTag({ content: core });
const NAMES = ['Egger', 'Begg', 'Thompson-Sharp', 'Selection model LRT'];
const rules = {
  'any of 4 tests at 0.05': (p) => p.some((x) => x < 0.05),
  'any of 4 tests at 0.0125 (Bonferroni)': (p) => p.some((x) => x < 0.0125),
  'at least 2 of 4 at 0.05': (p) => p.filter((x) => x < 0.05).length >= 2,
  'at least 2 of 3 (Egger, Begg, Thompson-Sharp) at 0.05': (p) => p.slice(0, 3).filter((x) => x < 0.05).length >= 2,
  'trim-and-fill imputes at least 1 study (not a test)': (p, k0) => k0 >= 1,
};
const cells = [];
for (const k of [10, 20, 50]) for (const tau of [0, 0.2]) for (const bias of [false, 'selection', 'small-study']) cells.push({ k, tau, bias, pns: 0.3, theta: 0.3, gamma: 2 });
const results = []; let seed = 20261222;
for (const c of cells) {
  const r = await page.evaluate((s) => window.__simCell(s), { ...c, reps, seed: seed++ });
  const row = { ...c, reps, singles: {}, rules: {}, nonComputable: {} };
  NAMES.forEach((n, i) => { const ok = r.rows.filter((x) => Number.isFinite(x[i])); row.singles[n] = r.rows.filter((x) => x[i] < 0.05).length / reps; row.nonComputable[n] = 1 - ok.length / reps; });
  for (const [name, f] of Object.entries(rules)) row.rules[name] = r.rows.filter((x) => f(x.slice(0, 4), x[4])).length / reps;
  results.push(row); console.error(JSON.stringify({ k: c.k, tau: c.tau, bias: c.bias, ms: r.ms }));
}
await b.close();
fs.writeFileSync(new URL('./results.json', import.meta.url), JSON.stringify({ generated: 'seeded; see simulate.mjs', reps, cells: results }, null, 1));
const f = (x) => (100 * x).toFixed(1).padStart(5);
let md = '| k | tau | bias type | ' + [...NAMES, ...Object.keys(rules)].join(' | ') + ' |\n|' + '---|'.repeat(3 + NAMES.length + Object.keys(rules).length) + '\n';
for (const r of results) md += `| ${r.k} | ${r.tau} | ${r.bias || 'none'} | ${[...NAMES.map((n) => f(r.singles[n])), ...Object.keys(rules).map((n) => f(r.rules[n]))].join(' | ')} |\n`;
fs.writeFileSync(new URL('./results.md', import.meta.url), md); console.log(md);
