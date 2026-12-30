/* A mean difference or risk difference was drawn in Paper Studio on a ratio axis: each study's value was exponentiated and the null line
 * stood at 1. The Methods draft said DerSimonian-Laird although the tau2 shown is REML. */
import { test, expect } from '@playwright/test';
const BASE = (process.env.ALM_BASE_URL || 'http://localhost:8088').replace(/\/+$/, '');
const STUDIES = [[-3.1, 0.8], [-1.2, 0.6], [-2.4, 1.1], [0.4, 0.9]];

async function forest(page, result, studies = STUDIES) {
  await page.addInitScript(([result, studies]) => {
    localStorage.setItem('ma-pooled-v1', JSON.stringify({ _schema: 'ma-pooled-v1', _savedAt: new Date().toISOString(), results: [{ k: 4, model: 'random', ...result }] }));
    window.__studies = studies;
  }, [result, studies]);
  await page.goto(BASE + '/paper/');
  return page.evaluate(() => {
    window.MaStudies.write(window.__studies.map(([est, se], i) => ({ label: 'Trial ' + (i + 1), est, se })));
    window.RapidMeta.rebuildStateFromBuses();
    const PS = window.PaperStudio;
    PS.loadRapidMetaData();
    let call = null;
    window.Plotly = { react: (el, traces, layout) => { call = { traces, layout }; } };
    const st = window.RapidMeta.state;
    const cont = !!st.results.isContinuous;
    PS.renderForest(document.createElement('div'), { ...st.results, plotData: st.trials.map(t => ({ id: t.title, logOR: t.effect.est, md: cont ? t.effect.est : undefined, se: t.effect.se })) }, {});
    return { x: call.traces[0].x, type: call.layout.xaxis.type, title: call.layout.xaxis.title.text, nullX: call.layout.shapes[0].x0, label: PS.state.analysis.effectMeasure, tau2: PS.state.analysis.tau2, text: document.body.innerText };
  });
}

test('a mean difference is drawn as it is, with the null line at 0', async ({ page }) => {
  const f = await forest(page, { pointEstimate: -1.6, ciLo: -3.0, ciHi: -0.2, scale: 'linear', measure: 'MD' });
  expect(f.x).toEqual([-3.1, -1.2, -2.4, 0.4]); // was 0.045, 0.30, 0.09, 1.49
  expect(f.type).toBe('linear');
  expect(f.nullX).toBe(0);
  expect(f.title).toContain('mean difference');
  expect(f.label).toBe('mean difference');
});

test('a risk difference and a standardised mean difference keep their own names', async ({ page }) => {
  const f = await forest(page, { pointEstimate: -0.03, ciLo: -0.06, ciHi: 0, scale: 'linear', measure: 'RD' }, [[-0.05, 0.02], [-0.01, 0.02], [-0.04, 0.03], [0, 0.02]]);
  expect([f.type, f.nullX, f.label]).toEqual(['linear', 0, 'risk difference']);
  expect(f.title).toContain('risk difference');
  const g = await page.context().browser().newContext(), p = await g.newPage();
  expect((await forest(p, { pointEstimate: -0.3, ciLo: -0.6, ciHi: 0, scale: 'linear', measure: 'SMD' })).label).toBe('standardised mean difference');
  await g.close();
});

test('a ratio is still exponentiated, with the null line at 1', async ({ page }) => {
  const f = await forest(page, { pointEstimate: 0.8, ciLo: 0.65, ciHi: 0.98, scale: 'ratio', measure: 'RR' }, [[Math.log(0.7), 0.2], [Math.log(0.9), 0.2], [Math.log(0.8), 0.2], [Math.log(0.75), 0.2]]);
  expect(f.x[0]).toBeCloseTo(0.7, 10);
  expect([f.type, f.nullX]).toEqual(['log', 1]);
});

test('the Methods draft names REML for the tau2 worked out here, and does not guess otherwise', async ({ page, browser }) => {
  const pooled = JSON.stringify({ _schema: 'ma-pooled-v1', _savedAt: new Date().toISOString(), results: [{ pointEstimate: -1.6, ciLo: -3.0, ciHi: -0.2, scale: 'linear', measure: 'MD', k: 4 }] });
  await page.addInitScript(p => localStorage.setItem('ma-pooled-v1', p), pooled);
  await page.goto(BASE + '/paper/');
  await expect(page.locator('#paperCanvas')).toContainText('the estimator chosen on the analysis page'); // no studies were sent: not known
  await expect(page.locator('#paperCanvas')).not.toContainText('DerSimonian');
  const [sent, studies] = await page.evaluate(s => { // the pooled result of these studies, and the studies
    window.MaStudies.write(s.map(([est, se], i) => ({ label: 'T' + i, est, se })));
    const mu = window.AlmMaCore.pool(s.map(r => r[0]), s.map(r => r[1] ** 2), { method: 'REML' }).mu, bus = JSON.parse(localStorage.getItem('ma-pooled-v1'));
    Object.assign(bus.results[0], { pointEstimate: mu, ciLo: mu - 1.4, ciHi: mu + 1.4 });
    return [JSON.stringify(bus), localStorage.getItem('ma-studies-v1')];
  }, STUDIES);
  const other = await (await browser.newContext()).newPage(); // a new reader: the draft is written once
  await other.addInitScript(([p, s]) => { localStorage.setItem('ma-pooled-v1', p); localStorage.setItem('ma-studies-v1', s); }, [sent, studies]);
  await other.goto(BASE + '/paper/');
  await expect(other.locator('#paperCanvas')).toContainText('estimated by restricted maximum likelihood (REML)');
  await other.context().close();
});

test('an added outcome measured as SMD is drawn on a linear axis with the null line at 0', async ({ page }) => {
  await page.goto(BASE + '/paper/');
  const axis = async m => {
    await page.evaluate(m => {
      window.__calls = {};
      window.Plotly = { react: (el, traces, layout) => { window.__calls[el.id] = { type: layout.xaxis.type, nullX: layout.shapes[0].x0 }; } };
      document.getElementById('ocf-label').value = 'Outcome ' + m;
      document.getElementById('ocf-measure').value = m;
      for (const [id, v] of [['est', m === 'RR' ? '0.70' : '-0.30'], ['lci', m === 'RR' ? '0.50' : '-0.50'], ['uci', m === 'RR' ? '0.90' : '-0.10'], ['k', '4']]) document.getElementById('ocf-' + id).value = v;
      window.PaperStudio.addOutcome();
    }, m);
    const drawn = () => page.evaluate(() => { const o = window.PaperStudio.state.outcomes; return window.__calls['outcomeForestSlot_' + o[o.length - 1].id + '-box'] || null; });
    await expect.poll(drawn).not.toBeNull();
    return drawn();
  };
  expect(await axis('SMD')).toEqual({ type: 'linear', nullX: 0 }); // was log, 1
  expect(await axis('mean difference')).toEqual({ type: 'linear', nullX: 0 });
  expect(await axis('RR')).toEqual({ type: 'log', nullX: 1 });
});

test('the drafted Methods follow the estimator, and leave the writer\'s own sensitivity analysis alone', async ({ page }) => {
  await forest(page, { pointEstimate: -1.6, ciLo: -3.0, ciHi: -0.2, scale: 'linear', measure: 'MD' });
  const r = await page.evaluate(() => {
    const PS = window.PaperStudio, t = PS.state.studentText;
    const dl = 'Between-study variance (τ²) was estimated by the DerSimonian-Laird method.';
    const reml = 'Between-study variance (τ²) was estimated by restricted maximum likelihood (REML).';
    PS.state.analysis.tau2Method = 'REML';
    t.methodsAutoPara2 = 'Lead. ' + reml + ' Our REML repeat: ' + reml;
    t.methodsEligibility = 'Own sensitivity analysis. ' + reml;
    window.MaPooled.write({ pointEstimate: -1.6, ciLo: -3.0, ciHi: -0.2, scale: 'linear', measure: 'MD', k: 4, model: 'random', tau2: 1.426, tau2Method: 'DL' });
    window.RapidMeta.rebuildStateFromBuses();
    PS.loadRapidMetaData();
    return { p2: t.methodsAutoPara2, own: t.methodsEligibility, dl, reml };
  });
  expect(r.p2).toBe('Lead. ' + r.dl + ' Our REML repeat: ' + r.reml);
  expect(r.own).toBe('Own sensitivity analysis. ' + r.reml);
});
