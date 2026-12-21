import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { resolve, extname } from 'node:path';
import { spawnSync } from 'node:child_process';
import { chromium } from '@playwright/test';

const root = fileURLToPath(new URL('../../../../', import.meta.url));
const require = createRequire(import.meta.url);
const P = require(resolve(root, 'p-curve/puni-star.js'));
const rscript = process.env.RSCRIPT || 'Rscript';
const rEnv = { ...process.env, PUNIFORM_SRC: '' };
const r = (code) => spawnSync(rscript, ['--vanilla', '-e', code.replace(/\n/g, ';')], { env: rEnv, encoding: 'utf8' });

for (const reps of [1, 9, 24]) {
  test(`hybrid smaller tails agree with independent R for ${reps} replications`, () => {
    const result = r(`k <- ${reps + 1}; x <- pnorm(2, lower.tail=FALSE)/0.025 + ${reps}*pnorm(-5, lower.tail=FALSE)
      t <- min(x, k-x); j <- 0:floor(t)
      exact <- 2*sum((-1)^j*choose(k,j)*(t-j)^k)/factorial(k)
      normal <- 2*pnorm(abs((x-k/2)/sqrt(k/12)), lower.tail=FALSE)
      cat(sprintf('%.17g %.17g', exact, normal))`);
    assert.equal(result.status, 0, result.stderr);
    const [exact, normal] = result.stdout.trim().split(/\s+/).map(Number);
    assert.ok(exact > 0 && normal > 0, result.stdout);
    for (const side of ['right', 'left']) {
      const sign = side === 'right' ? 1 : -1;
      const h = P.hybrid([0.4, ...Array(reps).fill(-0.5)].map(y => sign*y),
        [0.04, ...Array(reps).fill(0.01)], [1, ...Array(reps).fill(0)], { side }).hybrid;
      const checks = [[h.pExact, exact], [h.p, reps === 1 ? exact : normal]];
      if (reps === 24) checks.reverse();
      for (const [actual, expected] of checks) assert.ok(Math.abs(actual/expected - 1) < 1e-10, `${actual} vs R ${expected}`);
    }
  });
}

// Run the real page, with all requests fulfilled from this checkout or blocked: no network.
async function withPage(fn) {
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage();
    await page.route('**/*', async route => {
      const url = new URL(route.request().url());
      const path = resolve(root, '.' + decodeURIComponent(url.pathname));
      if (url.origin !== 'http://127.0.0.1:8000' || !path.startsWith(root) || !existsSync(path)) return route.abort();
      const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json' };
      await route.fulfill({ body: readFileSync(path), contentType: types[extname(path)] || 'application/octet-stream' });
    });
    await page.goto('http://127.0.0.1:8000/p-curve/index.html');
    await fn(page);
  } finally { await browser.close(); }
}

// RFC 4180 fields, including quoted commas and escaped quotes.
function fields(line) {
  return Array.from(line.matchAll(/(?:^|,)("(?:[^"]|"")*"|[^,]*)/g), m =>
    m[1].startsWith('"') ? m[1].slice(1, -1).replace(/""/g, '"') : m[1]);
}

test('hybrid page displays and exports the stable root when probabilities round to one', () => withPage(async page => {
  await page.locator('#hyb-scale').selectOption('var');
  await page.locator('#hyb-data').fill('Original,3.5,0.04,c\nReplication,0.1,0.02,r');
  await page.locator('#hyb-run').click();
  const cell = page.locator('#hyb-two-body tr[data-row="hybrid"] td[data-key="estimate"]');
  assert.equal(await cell.textContent(), '1.5083');
  assert.ok(Math.abs(Number(await cell.getAttribute('data-value')) - 1.508326111970405) < 1e-12);
  const csv = await page.evaluate(() => AlmHybridUI.csv());
  const row = csv.split('\n').map(fields).find(row => row[0] === 'hybrid');
  assert.ok(Math.abs(Number(row[2]) - 1.508326111970405) < 1e-12);
}));

test('hybrid page displays and exports the nonzero exact small tail', () => withPage(async page => {
  await page.locator('#hyb-scale').selectOption('var');
  await page.locator('#hyb-data').fill(['original, 0.4, 0.04, c', ...Array(9).fill('replication, -0.5, 0.01, r')].join('\n'));
  await page.locator('#hyb-run').click();
  assert.match(await page.locator('#hyb-two-body tr[data-row="hybrid"] td[data-key="note"]').textContent(), /1\.921e-17/);
  const csv = await page.evaluate(() => AlmHybridUI.csv());
  const row = csv.split('\n').map(fields).find(row => row[0] === 'hybrid');
  const p = Number(row[8].split('exact p ')[1]);
  assert.ok(Math.abs(p / 1.9211525888e-17 - 1) < 1e-10);
}));

test('hybrid CSV keeps both fixed-effect rows aligned with the nine-column header', () => withPage(async page => {
  await page.locator('#hyb-run').click();
  const result = await page.evaluate(() => ({ csv: AlmHybridUI.csv(), two: AlmHybridUI.snapshot()?.two }));
  assert.ok(result.two);
  const rows = result.csv.split('\n').slice(0, 9).map(fields);
  for (const row of rows) assert.equal(row.length, 9, JSON.stringify(row));
  for (const [method, value] of [['fixed effect, all studies', result.two.fixed], ['fixed effect, replications only', result.two.replications]]) {
    const row = rows.find(row => row[0] === method);
    assert.equal(row[1], 'effect');
    for (const [column, key] of [[2, 'est'], [3, 'se'], [4, 'lower'], [5, 'upper'], [6, 'z'], [7, 'p']]) assert.equal(Number(row[column]), value[key]);
  }
}));

for (const panel of ['pst', 'hyb']) {
  for (const sep of [',', ';', '\t']) {
    test(`${panel} refuses empty numeric fields separated by ${JSON.stringify(sep)}`, () => withPage(async page => {
      await page.locator(`#${panel}-scale`).selectOption('var');
      for (const missing of [2, 1]) {
        const first = ['1', '0.5', '0.04']; first[missing] = '';
        const second = ['2', '0.2', '0.03'];
        if (panel === 'hyb') { first.push('c'); second.push('r'); }
        await page.locator(`#${panel}-data`).fill([first.join(sep), second.join(sep)].join('\n'));
        await page.locator(`#${panel}-run`).click();
        assert.match(await page.locator(`#${panel}-status`).textContent(), /^Refused: line 1 .*needs an effect/);
        assert.equal(await page.locator(`#${panel}-csv`).isDisabled(), true);
        assert.equal(await page.locator(`#${panel}-out`).isHidden(), true);
      }
    }));
  }
}

test('hybrid R reference completes with installed puniform and no source override', { timeout: 180000 }, () => {
  const probe = r('library(puniform); library(metafor); library(numDeriv); cat(as.character(packageVersion("puniform")))');
  assert.equal(probe.status, 0, probe.stderr);
  assert.match(probe.stdout, /0\.2\.8/);
  const result = spawnSync(rscript, ['--vanilla', resolve(root, 'p-curve/validate/hybrid-reference.R')], {
    env: { ...rEnv, ALMHY_ONLY: 'pair.clear' }, encoding: 'utf8', timeout: 170000,
  });
  assert.equal(result.status, 0, result.stderr);
  assert.equal((result.stdout.match(/^ALMHYQ /gm) || []).length, 2);
  assert.match(result.stdout, /ALMHYDONE/);
});
