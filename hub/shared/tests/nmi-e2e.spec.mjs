// nmi-e2e.spec.mjs -- the nmi PAGE end to end, as a user drives it, against R.
//
// The engine (shared/nmi.js) is checked against R in unit/nmi-r-validation.test.mjs. This file checks what the page
// DISPLAYS after the table and the controls are filled in by hand: the per-study interpolation table, the network
// table (NMI and naive), tau2 and Q. Reference numbers: nmi-e2e-r-reference.json, written by nmi-e2e-r-reference.R
// (metafor 4.8-0, netmeta 3.4-0, and the min-norm formula of the authors' NMI_interpolation).
// The second half pins the page faults found on 17 Dec 2026 (each failed on the page before its fix).
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';

const FX = JSON.parse(readFileSync(new URL('./nmi-e2e-r-reference.json', import.meta.url), 'utf8'));
const URL_ = '/nmi/index.html';
const num = (t) => Number(String(t).replace(/\u2212/g, '-').replace(/^\+/, ''));

// A displayed number agrees with R when it is R rounded as the page rounds.
//  - effects, SEs and interval limits (the units of the data): a fixed number of decimals set by the smallest SE in
//    the table, 3 for SEs from 0.1 to 1000, more for smaller units, fewer for larger (decimalsFor below is the rule
//    the page states); pass that number as `dec`;
//  - slope, tau2, Q (other units): 3 decimals, or 4 significant figures where that would show 0.000 (dec omitted).
// So 0.000 for an R value of 8e-5 does NOT agree.
function decimalsFor(rows) {
  const e = Math.floor(Math.log10(Math.min(...rows.flatMap((r) => [r.sa, r.sb]))));
  return e < -1 ? 2 - e : e >= 3 ? Math.max(0, 5 - e) : 3;
}
function agrees(shown, r, dec) {
  const d = Math.abs(shown - r), a = Math.abs(r);
  if (dec != null) return d <= 0.501 * 10 ** -dec;
  if (a >= 0.01 && a < 1e5) return d <= 0.000501;
  return d <= 5.1e-4 * a;
}
function expectAgrees(shownText, r, what, dec) {
  const shown = num(shownText);
  expect(Number.isFinite(shown), `${what}: "${shownText}" is not a number`).toBe(true);
  expect(agrees(shown, r, dec), `${what}: page shows ${shownText}, R gives ${r}`).toBe(true);
  if (dec != null && dec > 0) expect(String(shownText).replace(/^[+-]/, ''), `${what}: ${dec} decimals`).toMatch(new RegExp(`^\\d+\\.\\d{${dec}}$`));
}

async function open(page) {
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => { if (m.type() === 'error' && !/frame-ancestors/.test(m.text())) errors.push(m.text()); });
  await page.goto(URL_);
  await expect(page.locator('#net tr').first()).toBeVisible();
  return errors;
}

// Fill the studies table as a user would: add or remove rows to the right count, then type every cell.
async function typeRows(page, rows) {
  let n = await page.locator('#rows tr').count();
  for (; n < rows.length; n++) await page.locator('#add').click();
  for (; n > rows.length; n--) await page.locator('#rows tr').last().locator('.rm').click();
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i], cells = page.locator('#rows tr').nth(i).locator('input');
    const vals = [r.s, r.t1, r.t2, r.xa, r.ea, r.sa, r.xb, r.eb, r.sb];
    for (let j = 0; j < 9; j++) await cells.nth(j).fill(String(vals[j]));
  }
}
async function setControls(page, o) {
  if (o.xstar != null) await page.locator('#xstar').fill(String(o.xstar));
  if (o.ref != null) await page.locator('#ref').fill(o.ref);
  if (o.model) await page.locator('#model').selectOption(o.model);
  if (o.cov) await page.locator('#cov').selectOption(o.cov);
  if (o.alpha != null) await page.locator('#alpha').selectOption(String(o.alpha));
  await page.locator('#run').click();
}
const DEMO = FX.cases[0].rows;

// What is on screen, as text.
async function shown(page) {
  return page.evaluate(() => ({
    err: document.getElementById('err').textContent,
    warn: document.getElementById('nmi-warn').textContent,
    pill: document.getElementById('atpill').textContent,
    het: document.getElementById('het').textContent,
    net: [...document.querySelectorAll('#net tr')].map((tr) => [...tr.children].map((td) => td.textContent)),
    interp: [...document.querySelectorAll('#interprows tr')].map((tr) => [...tr.children].map((td) => td.textContent)),
  }));
}
const parseCI = (t) => { const m = /^(\S+) \[(\S+), (\S+)\]$/.exec(t); return m && m.slice(1); };

for (const c of FX.cases) {
  test(`R: ${c.id} (${c.rows.length} studies, x* = ${c.xstar}, ${100 * (1 - c.alpha)}% CI): every displayed number equals R`, async ({ page }) => {
    test.setTimeout(120_000);
    const errors = await open(page);
    await typeRows(page, c.rows);
    const dec = decimalsFor(c.rows);
    let checked = 0;
    for (const cov of ['independent', 'minnorm']) for (const model of ['fe', 're']) {
      const R = cov === 'independent' ? c.nmi_ind : c.nmi_mn, tag = `${c.id} ${cov} ${model}`;
      const ref = R.trts[0];
      await setControls(page, { xstar: c.xstar, ref, model, cov, alpha: c.alpha });
      const s = await shown(page);
      expect(s.err, tag).toBe('');
      // per-study interpolation
      expect(s.interp.length).toBe(c.rows.length);
      s.interp.forEach((row, i) => {
        expect(row[0]).toBe(c.rows[i].s);
        expect(row[1]).toBe(`${c.rows[i].t1}→${c.rows[i].t2}`);
        expectAgrees(row[2], c.slope[i], `${tag} ${row[0]} slope`);
        expectAgrees(row[3], c.te[i], `${tag} ${row[0]} effect at x*`, dec);
        expectAgrees(row[4], cov === 'independent' ? c.se_ind[i] : c.se_mn[i], `${tag} ${row[0]} SE at x*`, dec);
        if (cov === 'independent' && c.metafor_pred[i] != null) {
          expectAgrees(row[3], c.metafor_pred[i], `${tag} ${row[0]} effect vs metafor predict`, dec);
          expectAgrees(row[4], c.metafor_se[i], `${tag} ${row[0]} SE vs metafor predict`, dec);
        }
        checked += 3;
      });
      // network: every pair once; "a→b" is the effect of b versus a = R's TE[b, a]
      const k = R.trts.length, sfx = model === 'fe' ? 'common' : 'random';
      expect(s.net.length).toBe(k * (k - 1) / 2);
      // the reference's contrasts come first, reference on the left
      for (let i = 0; i < k - 1; i++) expect(s.net[i][0].startsWith(ref + '→'), `${tag}: row ${i + 1} is ${s.net[i][0]}`).toBe(true);
      for (const row of s.net) {
        const [a, b] = row[0].split('→'), ia = R.trts.indexOf(a), ib = R.trts.indexOf(b);
        expect(ia >= 0 && ib >= 0 && ia !== ib, row[0]).toBe(true);
        const nmi = parseCI(row[1]), nv = parseCI(row[2]);
        expect(nmi && nv, `${tag} ${row[0]}: "${row[1]}" / "${row[2]}"`).toBeTruthy();
        expectAgrees(nmi[0], R['TE_' + sfx][ib][ia], `${tag} ${row[0]} NMI estimate`, dec);
        expectAgrees(nmi[1], R['lo_' + sfx][ib][ia], `${tag} ${row[0]} NMI lower`, dec);
        expectAgrees(nmi[2], R['hi_' + sfx][ib][ia], `${tag} ${row[0]} NMI upper`, dec);
        expectAgrees(nv[0], c.naive['TE_' + sfx][ib][ia], `${tag} ${row[0]} naive estimate`, dec);
        expectAgrees(nv[1], c.naive['lo_' + sfx][ib][ia], `${tag} ${row[0]} naive lower`, dec);
        expectAgrees(nv[2], c.naive['hi_' + sfx][ib][ia], `${tag} ${row[0]} naive upper`, dec);
        // the difference column is the difference of the two unrounded estimates
        const dR = R['TE_' + sfx][ib][ia] - c.naive['TE_' + sfx][ib][ia];
        if (Math.abs(dR) > 1e-9 * Math.abs(R['TE_' + sfx][ib][ia])) expectAgrees(row[3], dR, `${tag} ${row[0]} difference`, dec);
        checked += 7;
      }
      // heterogeneity line
      const q = [...s.het.matchAll(/Q = (\S+) on (\d+) df/g)];
      expect(q.length, `${tag}: "${s.het}"`).toBe(2);
      if (R.df > 0) { expectAgrees(q[0][1], R.Q, `${tag} NMI Q`, 3); expect(Number(q[0][2])).toBe(R.df); }
      if (c.naive.df > 0) { expectAgrees(q[1][1], c.naive.Q, `${tag} naive Q`, 3); expect(Number(q[1][2])).toBe(c.naive.df); }
      if (model === 're') {
        const t = [...s.het.matchAll(/τ² = (\S+)/g)];
        expect(t.length, s.het).toBe(2);
        // a tau2 that is zero up to rounding error in R (1e-8 of the scale) is shown as 0
        const z = (v, sc) => (Math.abs(v) < 1e-6 * sc * sc ? 0 : v), sc = Math.max(...c.se_ind);
        expectAgrees(t[0][1], z(R.tau2, sc), `${tag} NMI tau2`);
        expectAgrees(t[1][1], z(c.naive.tau2, sc), `${tag} naive tau2`);
        checked += 2;
      }
      expect(s.pill).toContain(`${100 * (1 - c.alpha)}% CI`);
      expect(s.pill).toContain(model === 're' ? 'random' : 'fixed');
    }
    expect(checked).toBeGreaterThan(100);
    expect(errors).toEqual([]);
  });
}

// ---------------------------------------------------------------------------------------------- page faults

test('reference: the chosen reference anchors the table (reference→treatment first), and the pill names it', async ({ page }) => {
  await open(page);
  await setControls(page, { ref: 'C' });
  const s = await shown(page), R = FX.cases[0].nmi_ind, iA = 0, iB = 1, iC = 2;
  expect(s.net.map((r) => r[0])).toEqual(['C→A', 'C→B', 'A→B']);
  expectAgrees(parseCI(s.net[0][1])[0], R.TE_common[iA][iC], 'C→A', 3);      // effect of A versus C
  expectAgrees(parseCI(s.net[1][1])[0], R.TE_common[iB][iC], 'C→B', 3);
  expectAgrees(parseCI(s.net[1][1])[1], R.lo_common[iB][iC], 'C→B lower', 3);
  expectAgrees(parseCI(s.net[1][1])[2], R.hi_common[iB][iC], 'C→B upper', 3);
  expect(s.pill).toContain('reference C');
});

test('reference: a name that is not in the table is refused, and a blank one is said', async ({ page }) => {
  await open(page);
  await setControls(page, { ref: 'Z' });
  let s = await shown(page);
  expect(s.err).toContain('Reference “Z” is not one of the treatments in the table (A, B, C)');
  expect(s.err).toContain('Nothing was calculated');
  expect(s.net.length).toBe(0);
  expect(s.interp.length).toBe(0);
  await expect(page.locator('#forest')).toBeEmpty();
  await setControls(page, { ref: 'c' });                                   // capitals matter, and the message says so
  expect((await shown(page)).err).toContain('capitals included');
  await setControls(page, { ref: '' });
  s = await shown(page);
  expect(s.err).toBe('');
  expect(s.warn).toContain('No reference was typed: A is used');
  expect(s.net[0][0]).toBe('A→B');
});

test('random effects: tau2 and Q are shown, and a zero tau2 is explained', async ({ page }) => {
  await open(page);
  await setControls(page, { model: 're' });
  let s = await shown(page);
  expect(s.het).toContain('Random effects');
  expect(s.het).toMatch(/NMI network τ² = 0\.000 \(Q = \S+ on 2 df\)/);
  expect(s.het).toContain('equals the fixed-effect one');
  // a network with no spare degrees of freedom: tau2 cannot be estimated
  await typeRows(page, DEMO.slice(1, 3));
  await setControls(page, { model: 're' });
  s = await shown(page);
  expect(s.err).toBe('');
  expect(s.het).toContain('no spare degrees of freedom');
  await setControls(page, { model: 'fe' });
  expect((await shown(page)).het).toContain('Fixed effect');
});

test('extrapolation: x* outside the reported modifier levels is said; inside it is not', async ({ page }) => {
  await open(page);
  expect((await shown(page)).warn).toBe('');
  await setControls(page, { xstar: 5 });
  let s = await shown(page);
  expect(s.warn).toContain('x* = 5 lies outside the modifier levels reported by every study');
  expect(s.warn).toContain('extrapolation');
  expect(s.net.length).toBe(3);                                            // still calculated: a warning, not a refusal
  await page.locator('#rows tr').nth(2).locator('input').nth(6).fill('6'); // TRIAL-3 now reports x up to 6
  await page.locator('#run').click();
  s = await shown(page);
  expect(s.warn).toContain('study TRIAL-1, TRIAL-2, TRIAL-4');
  expect(s.warn).not.toContain('TRIAL-3');
  await setControls(page, { xstar: 1 });                                   // an end point is not an extrapolation
  expect((await shown(page)).warn).toBe('');
});

test('small and large units: numbers are not shown as 0.000 or with ten digits, and never as -0.000', async ({ page }) => {
  await open(page);
  const sc = (f) => DEMO.map((r) => ({ ...r, ea: +(r.ea * f).toPrecision(6), eb: +(r.eb * f).toPrecision(6), sa: +(r.sa * f).toPrecision(6), sb: +(r.sb * f).toPrecision(6) }));
  const R = FX.cases[0];
  for (const f of [1e-5, 1e6]) {
    await typeRows(page, sc(f));
    const dec = decimalsFor(sc(f));
    await setControls(page, {});
    const s = await shown(page);
    expect(s.err).toBe('');
    s.interp.forEach((row, i) => {
      expectAgrees(row[3], R.te[i] * f, `x${f} effect`, dec);
      expectAgrees(row[4], R.se_ind[i] * f, `x${f} SE`, dec);
    });
    const ab = parseCI(s.net[0][1]);
    expectAgrees(ab[0], R.nmi_ind.TE_common[1][0] * f, `x${f} A→B`, dec);
    expectAgrees(ab[1], R.nmi_ind.lo_common[1][0] * f, `x${f} A→B lower`, dec);
    const all = JSON.stringify(s);
    expect(all).not.toMatch(/-0\.0+[\],\s"]/);
    expect(all).not.toMatch(/\d{7,}\.\d{3}/);
    expect(s.net[0][1]).toBe(f === 1e-5 ? '0.00000814 [0.00000464, 0.00001164]' : '814202 [464363, 1164041]');
  }
  // an estimate that is exactly zero: no sign
  await typeRows(page, DEMO.map((r) => ({ ...r, ea: 0, eb: 0 })));
  await setControls(page, {});
  const z = await shown(page);
  expect(z.net[0][1]).toMatch(/^0\.000 \[-/);
  expect(z.net[0][3]).toBe('0.000');
});

test('row checks: T1 = T2, repeated study labels, a blank label, and names differing only in capitals', async ({ page }) => {
  await open(page);
  const edit = async (row, col, v) => { await page.locator('#rows tr').nth(row).locator('input').nth(col).fill(v); await page.locator('#run').click(); };
  await edit(0, 2, 'A');
  let s = await shown(page);
  expect(s.err).toContain('Row 1: T1 and T2 are the same treatment');
  expect(s.err).toContain('Nothing was calculated');
  expect(s.net.length).toBe(0);
  await edit(0, 2, 'B');
  await edit(1, 0, 'TRIAL-1');
  s = await shown(page);
  expect(s.err).toContain('Rows with the same study label are read as arms of one multi-arm study');
  expect(s.err).toContain('Nothing was calculated');
  await edit(1, 0, '');
  s = await shown(page);
  expect(s.err).toBe('');
  expect(s.interp[1][0]).toBe('Study in row 2');
  await edit(1, 1, 'a');
  s = await shown(page);
  expect(s.warn).toContain('Treatments A and a differ only in capital letters');
  expect(s.net.length).toBe(6);
});

test('a disconnected network is refused and nothing is left on screen', async ({ page }) => {
  await open(page);
  await typeRows(page, DEMO.map((r, i) => (i > 1 ? { ...r, t1: 'D', t2: 'E' } : r)));
  await setControls(page, {});
  const s = await shown(page);
  expect(s.err).toMatch(/disconnected/);
  expect(s.err).toContain('Nothing was calculated');
  expect(s.net.length + s.interp.length).toBe(0);
  expect(s.pill + s.het).toBe('');
});

test('a result is marked as out of date as soon as the table or a setting changes, until the next run', async ({ page }) => {
  await open(page);
  const stale = page.locator('#stale');
  await expect(stale).toBeHidden();
  await page.locator('#rows tr').first().locator('input').nth(4).fill('0.9');
  await expect(stale).toBeVisible();
  await page.locator('#run').click();
  await expect(stale).toBeHidden();
  await page.locator('#model').selectOption('re');
  await expect(stale).toBeVisible();
  await page.locator('#run').click();
  await page.locator('#add').click();
  await expect(stale).toBeVisible();
  await page.locator('#run').click();
  await page.locator('#rows tr').last().locator('.rm').click();
  await expect(stale).toBeVisible();
  await page.locator('#demo').click();
  await expect(stale).toBeHidden();
});

test('forest: long treatment names do not run over the bars', async ({ page }) => {
  await open(page);
  const P = 'Placebo plus standard care';
  await typeRows(page, DEMO.map((r, i) => ({ ...r, t1: P, t2: i < 2 ? 'Pembrolizumab 200mg q3w' : 'Nivolumab 3mg/kg q2w' })));
  await setControls(page, { ref: P });
  expect((await shown(page)).err).toBe('');
  const hits = await page.evaluate(() => {
    const svg = document.getElementById('forest'), out = [];
    const marks = [...svg.querySelectorAll('line[stroke-width="2"], circle')].map((e) => e.getBoundingClientRect());
    const sv = svg.getBoundingClientRect();
    svg.querySelectorAll('text.fl').forEach((t) => {
      const r = t.getBoundingClientRect();
      if (r.right > sv.right + 0.5 || r.left < sv.left - 0.5) out.push('label outside the plot: ' + t.textContent);
      marks.forEach((m) => { if (r.left < m.right && m.left < r.right && r.top < m.bottom && m.top < r.bottom) out.push('label over a bar: ' + t.textContent); });
    });
    return [...new Set(out)];
  });
  expect(hits).toEqual([]);
  await expect(page.locator('#forest text.fl')).toHaveCount(3);
});

test('phone width (390 px): the page does not scroll sideways; the studies table scrolls inside its own box', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await open(page);
  const m = await page.evaluate(() => {
    const wrap = document.querySelector('.studies-wrap');
    const boxes = [...document.querySelectorAll('.panel')].map((e) => e.getBoundingClientRect().right);
    const ctl = ['xstar', 'ref', 'model', 'cov', 'alpha', 'run'].map((id) => document.getElementById(id).getBoundingClientRect().width);
    return { page: document.documentElement.scrollWidth, view: document.documentElement.clientWidth,
      panelRight: Math.max(...boxes), wrapScrolls: wrap.scrollWidth > wrap.clientWidth, minControl: Math.min(...ctl) };
  });
  expect(m.page).toBeLessThanOrEqual(m.view);
  expect(m.panelRight).toBeLessThanOrEqual(m.view);
  expect(m.wrapScrolls).toBe(true);
  expect(m.minControl).toBeGreaterThan(200);          // controls stacked one per line, not three squeezed in a row
});

test('keyboard: Run NMI is reachable and works from the keyboard; every table input has a name', async ({ page }) => {
  await open(page);
  await page.locator('#xstar').fill('0.2');
  await page.locator('#run').focus();
  await page.keyboard.press('Enter');
  expect((await shown(page)).pill).toContain('x∗ = 0.2');
  const unnamed = await page.evaluate(() => [...document.querySelectorAll('#rows input, #rows button')].filter((e) => !e.getAttribute('aria-label')).length);
  expect(unnamed).toBe(0);
});
