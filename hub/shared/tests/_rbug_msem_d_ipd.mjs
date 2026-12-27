// Helper for the rbug-msem-d-ipd-* specs (IPD-Meta-Pro "MASEM Mediation" dialog). Not a test.
// Builds individual-participant rows whose SAMPLE correlations are exact, so that the page's stage-1
// pooled correlations are known in advance, and drives the dialog the way a user does:
// load a CSV through the file input, open Analysis > MASEM Mediation, pick X / M / Y / study, press Run.
export function rng(seed) { let s = seed >>> 0; return () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
function chol(A) { const n = A.length, L = A.map((r) => r.map(() => 0)); for (let i = 0; i < n; i++) for (let j = 0; j <= i; j++) { let s = A[i][j]; for (let k = 0; k < j; k++) s -= L[i][k] * L[j][k]; L[i][j] = i === j ? Math.sqrt(s) : s / L[j][j]; } return L; }
// n rows of (X, M, Y) with means 0, SDs 1 and sample correlations exactly r = [r_xm, r_xy, r_my]:
// Gram-Schmidt on three pseudo-random columns, then colouring by the Cholesky factor of R.
export function exactRows(n, r, seed) {
  const R = [[1, r[0], r[1]], [r[0], 1, r[2]], [r[1], r[2], 1]], u = rng(seed), Z = [];
  for (let j = 0; j < 3; j++) {
    let v = Array.from({ length: n }, () => { let t = 0; for (let k = 0; k < 12; k++) t += u(); return t - 6; });
    const m = v.reduce((a, b) => a + b, 0) / n; v = v.map((x) => x - m);
    for (const w of Z) { const d = v.reduce((a, x, i) => a + x * w[i], 0) / w.reduce((a, x) => a + x * x, 0); v = v.map((x, i) => x - d * w[i]); }
    const sd = Math.sqrt(v.reduce((a, x) => a + x * x, 0) / (n - 1)); Z.push(v.map((x) => x / sd));
  }
  const L = chol(R), out = [];
  for (let i = 0; i < n; i++) { const row = []; for (let j = 0; j < 3; j++) { let s = 0; for (let k = 0; k <= j; k++) s += L[j][k] * Z[k][i]; row.push(s); } out.push(row); }
  return out;
}
// studies: [{ id, n, r: [r_xm, r_xy, r_my], scale?: [sx, sm, sy], shift?: [..], mutate?: (row, i) => void }]
export function csv(studies, order = ['study', 'X', 'M', 'Y']) {
  const lines = [order.join(',')];
  studies.forEach((s, si) => {
    const sc = s.scale || [1, 1, 1], sh = s.shift || [0, 0, 0];
    exactRows(s.n, s.r, 1000 + si).forEach((row, ri) => {
      const o = { study: s.id, X: row[0] * sc[0] + sh[0], M: row[1] * sc[1] + sh[1], Y: row[2] * sc[2] + sh[2] };
      if (s.mutate) s.mutate(o, ri);
      lines.push(order.map((k) => o[k]).join(','));
    });
  });
  return lines.join('\n');
}
export async function openPage(page) {
  await page.goto('/IPD-Meta-Pro/ipd-meta-pro.html');
  await page.waitForFunction(() => typeof showMediationAnalysis === 'function' && typeof APP !== 'undefined');
}
// Returns { text: the results panel as shown, cells: {label: [td texts]}, toast: last notification texts }.
export async function runDialog(page, text, sel = { X: 'X', M: 'M', Y: 'Y', study: 'study' }) {
  await page.evaluate(() => { document.querySelectorAll('.modal-overlay').forEach((m) => m.remove()); });
  const nRows = text.trim().split('\n').length - 1;
  await page.setInputFiles('#fileInput', { name: 'rbug-msem-d.csv', mimeType: 'text/csv', buffer: Buffer.from(text) });
  await page.waitForFunction((n) => APP.data && APP.data.length === n, nRows);
  // The page runs a quiet first analysis 0.2 s after a file is loaded; let it finish before the dialog is used.
  await page.waitForFunction(() => !APP.adoptionBoosterTimer);
  await page.evaluate(() => showMediationAnalysis());
  await page.selectOption('#semExposure', sel.X); await page.selectOption('#semMediator', sel.M);
  await page.selectOption('#semOutcome', sel.Y); await page.selectOption('#semStudy', sel.study);
  // Once in Firefox on GitHub (#2182, 26 Dec 2026) the panel was still empty after 10 s, while the engine's own number was right.
  // The page fills the panel inside the click handler, so the click had not arrived. Press again only when no click event
  // arrived: a click that arrives and gives no result still fails.
  const run = page.locator('button[onclick="runMASEMAnalysis()"]');
  await run.evaluate((b) => b.addEventListener('click', () => { window.__masemClicked = true; }, { capture: true }));
  await page.evaluate(() => { window.__masemClicked = false; });
  for (let i = 0; i < 5; i++) {
    await run.click();
    if (await page.waitForFunction(() => window.__masemClicked, null, { timeout: 3_000 }).then(() => true, () => false)) break;
  }
  // Up to 10 s for the results on a slow machine; a refused run leaves the panel empty and is returned as it is.
  await page.waitForFunction(() => document.getElementById('masemResults').innerText.trim() !== '', null, { timeout: 10_000 }).catch(() => {});
  return page.evaluate(() => {
    const host = document.getElementById('masemResults'), cells = {};
    host.querySelectorAll('tr').forEach((tr) => { const td = [...tr.querySelectorAll('td')].map((c) => c.innerText.trim()); if (td.length) cells[td[0]] = td.slice(1); });
    return { text: host.innerText, cells, modal: host.closest('.modal').innerText };
  });
}
export const num = (s) => Number(String(s).replace(/[^0-9eE.+-]/g, ''));
// The same engine call the Run button makes, for full precision (the dialog prints 4 decimals).
export async function engine(page, sel = { X: 'X', M: 'M', Y: 'Y', study: 'study' }) {
  return page.evaluate((s) => JSON.parse(JSON.stringify(MetaAnalyticSEM.runMediationAnalysis(APP.data, { exposure: s.X, mediator: s.M, outcome: s.Y, studyVar: s.study }), (k, v) => (typeof v === 'number' && !isFinite(v) ? String(v) : v))), sel);
}
