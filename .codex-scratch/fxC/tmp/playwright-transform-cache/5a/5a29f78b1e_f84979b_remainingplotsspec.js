import { test, expect } from '@playwright/test';
test.describe.configure({
  mode: 'parallel'
});
const IPD = '/IPD-Meta-Pro/ipd-meta-pro.html';
async function ink(page, id) {
  const c = page.locator('#' + id);
  await expect(c).toBeVisible();
  await expect.poll(() => c.evaluate(e => {
    if (!e.width || !e.height || !e.clientWidth || !e.clientHeight) return 0;
    const a = e.getContext('2d').getImageData(0, 0, e.width, e.height).data;
    const values = new Set();
    const step = Math.max(4, Math.floor(a.length / 8000 / 4) * 4);
    for (let i = 0; i < a.length; i += step) values.add(a[i] + ',' + a[i + 1] + ',' + a[i + 2] + ',' + a[i + 3]);
    return values.size;
  })).toBeGreaterThan(5);
}
async function ipd(page) {
  page.on('dialog', d => d.dismiss());
  await page.goto(IPD, {
    waitUntil: 'load'
  });
  await page.waitForFunction(() => !!window.IPDPlotCompletion);
}
for (const width of [1280, 390]) {
  test.describe(`Remaining plots at ${width}px`, () => {
    test.use({
      viewport: {
        width,
        height: 900
      }
    });
    test('IPD Baujat and LOO render actual results, retain settings and repaint without refitting', async ({
      page
    }, info) => {
      test.setTimeout(65000);
      const errors = [];
      page.on('pageerror', e => errors.push(e.message));
      await ipd(page);
      // The example generator draws patients with Math.random. Unseeded, some runs (2 of 60
      // in a local probe) give a study a non-estimable effect; the diagnostics then
      // (correctly) refuse to plot and this test failed as "canvas hidden" (PR #515 CI run
      // 43227741098). This test is about rendering a VALID analysis, so draw a fixed
      // dataset with the page's own SeededRNG; the invalid-input path has its own test below.
      await page.evaluate(() => SeededRNG.withDeterminism(7, () => loadExampleData('survival')));
      await page.waitForTimeout(400);
      await page.evaluate(() => runAnalysis());
      await page.waitForFunction(() => !!APP.results?.pooled);
      expect(await page.evaluate(() => Number.isFinite(APP.results.pooled.pooled) && APP.results.studies.every(s => Number.isFinite(s.effect) && Number.isFinite(s.variance) && s.variance > 0)), 'precondition: the seeded example gives every study an estimable effect').toBe(true);
      const before = await page.evaluate(() => JSON.stringify({
        results: APP.results,
        config: APP.config,
        settings: APP.analysisSettings
      }));
      await page.locator('.nav-tab[data-panel="heterogeneity"]').click();
      await ink(page, 'baujatPlot');
      await ink(page, 'looPlot');
      const d = await page.evaluate(() => IPDPlotCompletion.getDiagnostics());
      expect(d.rows.length).toBeGreaterThan(2);
      expect(d.method).toBe(await page.evaluate(() => APP.analysisSettings.reMethod));
      for (const row of d.rows) {
        expect(row.influence).toBeCloseTo(row.change ** 2 / row.omitted.variance, 10);
        expect(Number.isFinite(row.pearsonSquared)).toBe(true);
        expect(row.omitted.lower).toBeLessThan(row.omitted.upper);
      }
      await expect(page.locator('#influenceTableBody tr')).toHaveCount(d.rows.length);
      await page.evaluate(() => {
        window.__diagnosticRefits = 0;
        for (const key of ['fixedEffect', 'randomEffectsDL', 'randomEffectsREML', 'randomEffectsPM', 'randomEffectsSJ', 'randomEffectsHE', 'randomEffectsML']) {
          const original = MetaAnalysis[key];
          MetaAnalysis[key] = (...args) => {
            window.__diagnosticRefits++;
            return original(...args);
          };
        }
      });
      await page.locator('.nav-tab[data-panel="data"]').click();
      await page.locator('.nav-tab[data-panel="heterogeneity"]').click();
      await page.setViewportSize({
        width: width + 30,
        height: 920
      });
      await ink(page, 'baujatPlot');
      await ink(page, 'looPlot');
      expect(await page.evaluate(() => window.__diagnosticRefits)).toBe(0);
      expect(await page.evaluate(() => JSON.stringify({
        results: APP.results,
        config: APP.config,
        settings: APP.analysisSettings
      }))).toBe(before);
      expect(errors).toEqual([]);
      await info.attach('ipd-secondary-plots', {
        body: await page.screenshot({
          fullPage: true
        }),
        contentType: 'image/png'
      });
    });
    test('IPD fixed-effect Baujat coordinates and omission intervals match independent arithmetic', async ({
      page
    }) => {
      await ipd(page);
      const result = await page.evaluate(() => {
        const studies = [0.2, 0.7, -0.1, 0.4].map((effect, i) => ({
          study: 'S' + (i + 1),
          effect,
          variance: [.04, .01, .09, .03][i]
        }));
        const pooled = MetaAnalysis.fixedEffect(studies.map(s => s.effect), studies.map(s => s.variance));
        return IPDPlotCompletion.computeDiagnostics({
          studies,
          pooled
        }, {
          reMethod: 'FE',
          useHKSJ: false,
          confLevel: .95,
          outcomeType: 'continuous',
          effectMeasure: 'MD'
        });
      });
      const expected = [[0.5692307692307692, 0.4061519082079567, 0.7323096302535816, 2.4767535608707343, 0.42866888553531834], [0.248, 0.012804321855193534, 0.48319567814480646, 3.431604407417358, 4.941510346681002], [0.5578947368421053, 0.4021325938697794, 0.7136568798144313, 4.199140016124698, 0.29467649235962834], [0.5428571428571428, 0.37486022989656675, 0.7108540558177189, 0.43895010301890186, 0.10749798441279165]];
      result.rows.forEach((r, i) => [r.omitted.estimate, r.omitted.lower, r.omitted.upper, r.pearsonSquared, r.influence].forEach((v, j) => expect(v).toBeCloseTo(expected[i][j], 6)));
      expect(result.full.estimate).toBeCloseTo(0.5147540983606558, 10);
    });
    test('IPD all seven estimators and HKSJ use the selected method in every omitted fit', async ({
      page
    }) => {
      await ipd(page);
      const checks = await page.evaluate(() => {
        const methods = {
          FE: 'fixedEffect',
          DL: 'randomEffectsDL',
          REML: 'randomEffectsREML',
          PM: 'randomEffectsPM',
          SJ: 'randomEffectsSJ',
          HE: 'randomEffectsHE',
          ML: 'randomEffectsML'
        };
        const studies = [.2, .7, -.1, .4, .6].map((effect, i) => ({
          study: 'S' + i,
          effect,
          variance: [.04, .01, .09, .03, .07][i]
        }));
        const before = JSON.stringify(APP.config),
          checks = [];
        for (const [method, fn] of Object.entries(methods)) for (const hk of [false, true]) {
          const y = studies.map(s => s.effect),
            v = studies.map(s => s.variance);
          let pooled = MetaAnalysis[fn](y, v);
          if (hk) pooled = MetaAnalysis.applyHKSJ(pooled, y, v);
          const d = IPDPlotCompletion.computeDiagnostics({
            studies,
            pooled
          }, {
            ...APP.config,
            reMethod: method,
            useHKSJ: hk,
            confLevel: .90
          });
          for (let i = 0; i < studies.length; i++) {
            const yy = y.filter((_, j) => j !== i),
              vv = v.filter((_, j) => j !== i);
            let expected = MetaAnalysis[fn](yy, vv);
            if (hk) expected = MetaAnalysis.applyHKSJ(expected, yy, vv);
            const se = hk ? expected.seHKSJ : expected.se;
            const crit = hk ? Stats.tQuantile(.95, yy.length - 1) : Stats.normalQuantile(.95);
            checks.push({
              method,
              hk,
              delta: d.rows[i].omitted.estimate - expected.pooled,
              seDelta: d.rows[i].omitted.se - se,
              lowerDelta: d.rows[i].omitted.lower - (expected.pooled - crit * se)
            });
          }
        }
        return {
          checks,
          unchanged: JSON.stringify(APP.config) === before
        };
      });
      expect(checks.unchanged).toBe(true);
      expect(checks.checks).toHaveLength(70);
      for (const x of checks.checks) for (const key of ['delta', 'seDelta', 'lowerDelta']) expect(Math.abs(x[key])).toBeLessThan(1e-10);
    });
    test('IPD missing data gives an actionable prerequisite instead of a blank chart', async ({
      page
    }) => {
      await ipd(page);
      await page.locator('.nav-tab[data-panel="heterogeneity"]').click();
      await expect(page.locator('#baujatPlotStatus')).toContainText('Run a two-stage analysis');
      await expect(page.locator('#baujatPlot')).toBeHidden();
      await page.locator('.nav-tab[data-panel="consistency"]').click();
      await expect(page.locator('#netHeatPlotStatus')).toContainText('Load network data');
      await expect(page.locator('#netHeatPlot')).toBeHidden();
    });
    test('IPD Net Heat uses actual netmeta output and keeps fitted data unchanged', async ({
      page
    }, info) => {
      test.setTimeout(240000);
      await ipd(page);
      await page.evaluate(() => loadExampleData('network_antidepressants'));
      await page.waitForTimeout(400);
      await page.locator('.nav-tab[data-panel="consistency"]').click();
      await expect(page.locator('#netHeatPlotStatus')).toContainText('disconnected components');
      const component = await page.locator('#ipdNetHeatComponent').evaluate(el => [...el.options].find(o => o.text.includes('Placebo')).value);
      await page.locator('#ipdNetHeatComponent').selectOption(component);
      const input = await page.evaluate(() => IPDPlotCompletion.networkInput());
      expect(input.componentNote).toContain('excluded by your selection');
      expect(input.rows.length).toBeGreaterThan(2);
      // The built-in example does not supply enough informative designs.
      await page.locator('#ipdNetHeatRun').click();
      await expect(page.locator('#ipdNetHeatRun')).toBeEnabled({
        timeout: 200000
      });
      await expect(page.locator('#netHeatPlotStatus')).toContainText('Insufficient number of designs');
      await expect(page.locator('#netHeatPlot')).toBeHidden();
      // Separate synthetic continuous-outcome fixture: six two-arm designs,
      // each replicated. No published/example trial is altered or relabelled.
      await page.evaluate(() => {
        const studyKey = document.getElementById('varStudy').value;
        const treatmentKey = document.getElementById('varTreatment').value;
        const outcomeKey = document.getElementById('varEvent').value;
        document.getElementById('outcomeType').value = 'continuous';
        const pairs = [['A', 'B', 1], ['A', 'C', 2], ['A', 'D', 3], ['B', 'C', -1], ['B', 'D', 4], ['C', 'D', .5]];
        APP.data = [];
        for (let j = 0; j < pairs.length; j++) for (let repeat = 0; repeat < 2; repeat++) for (let arm = 0; arm < 2; arm++) for (let i = 0; i < 20; i++) {
          const treatment = pairs[j][arm];
          const row = {
            [studyKey]: 'Synthetic_' + j + '_' + repeat,
            [treatmentKey]: treatment,
            treatment_name: treatment,
            [outcomeKey]: (arm ? pairs[j][2] : 0) + repeat * .1 + (i - 9.5) * .2
          };
          APP.data.push(row);
        }
        IPDPlotCompletion.schedule();
      });
      await expect(page.locator('#netHeatPlotStatus')).toContainText('Complete connected network');
      const before = await page.evaluate(() => JSON.stringify({
        data: APP.data,
        results: APP.results,
        config: APP.config
      }));
      await page.locator('#ipdNetHeatRun').click();
      await expect(page.locator('#ipdNetHeatRun')).toBeEnabled({
        timeout: 200000
      });
      expect(await page.locator('#netHeatPlot').getAttribute('data-plot-state'), await page.locator('#netHeatPlotStatus').innerText()).toBe('ready');
      await ink(page, 'netHeatPlot');
      expect(await page.locator('#netHeatPlot').evaluate(c => Array.from(c.getContext('2d').getImageData(0, 0, 1, 1).data))).toEqual([255, 255, 255, 255]);
      await expect(page.locator('#netHeatPlotStatus')).toContainText('netmeta');
      await expect(page.locator('#netHeatPlotStatus')).toContainText('common-effect Net Heat');
      await page.setViewportSize({
        width: width + 30,
        height: 920
      });
      await ink(page, 'netHeatPlot');
      expect(await page.evaluate(() => JSON.stringify({
        data: APP.data,
        results: APP.results,
        config: APP.config
      }))).toBe(before);
      await info.attach('real-netheat', {
        body: await page.screenshot({
          fullPage: true
        }),
        contentType: 'image/png'
      });
    });
    test('WebR Studio captures every plot page, including commands outside the old regexp', async ({
      page
    }, info) => {
      test.setTimeout(240000);
      await page.goto('/webr-studio/index.html', {
        waitUntil: 'load'
      });
      await expect(page.locator('#btn-run')).toBeEnabled({
        timeout: 100000
      });
      await page.locator('#r-code').fill('boxplot(1:10, main="Actual boxplot"); barplot(c(2,5,3), main="Actual barplot")');
      await page.locator('#btn-run').click();
      await expect(page.locator('#plot-host')).toHaveAttribute('data-plot-count', '2', {
        timeout: 150000
      });
      await expect(page.locator('#plot-host canvas')).toHaveCount(2);
      for (const c of await page.locator('#plot-host canvas').all()) await expect(c).toBeVisible();
      await page.locator('#r-code').fill('plot(1:4, main="Replacement plot")');
      await page.locator('#btn-run').click();
      await expect(page.locator('#plot-host')).toHaveAttribute('data-plot-count', '1', {
        timeout: 60000
      });
      await expect(page.locator('#plot-host canvas')).toHaveCount(1);
      await info.attach('webr-captured-plot', {
        body: await page.screenshot({
          fullPage: true
        }),
        contentType: 'image/png'
      });
      await page.locator('#r-code').fill('stop("deliberate-error-check")');
      await page.locator('#btn-run').click();
      await expect(page.locator('#r-output')).toContainText('deliberate-error-check', {
        timeout: 60000
      });
      await expect(page.locator('#plot-host canvas')).toHaveCount(0);
      await expect(page.locator('#btn-run')).toBeEnabled();
    });
  });
}
//# sourceMappingURL=data:application/json;charset=utf-8;base64,eyJ2ZXJzaW9uIjozLCJuYW1lcyI6WyJ0ZXN0IiwiZXhwZWN0IiwiZGVzY3JpYmUiLCJjb25maWd1cmUiLCJtb2RlIiwiSVBEIiwiaW5rIiwicGFnZSIsImlkIiwiYyIsImxvY2F0b3IiLCJ0b0JlVmlzaWJsZSIsInBvbGwiLCJldmFsdWF0ZSIsImUiLCJ3aWR0aCIsImhlaWdodCIsImNsaWVudFdpZHRoIiwiY2xpZW50SGVpZ2h0IiwiYSIsImdldENvbnRleHQiLCJnZXRJbWFnZURhdGEiLCJkYXRhIiwidmFsdWVzIiwiU2V0Iiwic3RlcCIsIk1hdGgiLCJtYXgiLCJmbG9vciIsImxlbmd0aCIsImkiLCJhZGQiLCJzaXplIiwidG9CZUdyZWF0ZXJUaGFuIiwiaXBkIiwib24iLCJkIiwiZGlzbWlzcyIsImdvdG8iLCJ3YWl0VW50aWwiLCJ3YWl0Rm9yRnVuY3Rpb24iLCJ3aW5kb3ciLCJJUERQbG90Q29tcGxldGlvbiIsInVzZSIsInZpZXdwb3J0IiwiaW5mbyIsInNldFRpbWVvdXQiLCJlcnJvcnMiLCJwdXNoIiwibWVzc2FnZSIsIlNlZWRlZFJORyIsIndpdGhEZXRlcm1pbmlzbSIsImxvYWRFeGFtcGxlRGF0YSIsIndhaXRGb3JUaW1lb3V0IiwicnVuQW5hbHlzaXMiLCJBUFAiLCJyZXN1bHRzIiwicG9vbGVkIiwiTnVtYmVyIiwiaXNGaW5pdGUiLCJzdHVkaWVzIiwiZXZlcnkiLCJzIiwiZWZmZWN0IiwidmFyaWFuY2UiLCJ0b0JlIiwiYmVmb3JlIiwiSlNPTiIsInN0cmluZ2lmeSIsImNvbmZpZyIsInNldHRpbmdzIiwiYW5hbHlzaXNTZXR0aW5ncyIsImNsaWNrIiwiZ2V0RGlhZ25vc3RpY3MiLCJyb3dzIiwibWV0aG9kIiwicmVNZXRob2QiLCJyb3ciLCJpbmZsdWVuY2UiLCJ0b0JlQ2xvc2VUbyIsImNoYW5nZSIsIm9taXR0ZWQiLCJwZWFyc29uU3F1YXJlZCIsImxvd2VyIiwidG9CZUxlc3NUaGFuIiwidXBwZXIiLCJ0b0hhdmVDb3VudCIsIl9fZGlhZ25vc3RpY1JlZml0cyIsImtleSIsIm9yaWdpbmFsIiwiTWV0YUFuYWx5c2lzIiwiYXJncyIsInNldFZpZXdwb3J0U2l6ZSIsInRvRXF1YWwiLCJhdHRhY2giLCJib2R5Iiwic2NyZWVuc2hvdCIsImZ1bGxQYWdlIiwiY29udGVudFR5cGUiLCJyZXN1bHQiLCJtYXAiLCJzdHVkeSIsImZpeGVkRWZmZWN0IiwiY29tcHV0ZURpYWdub3N0aWNzIiwidXNlSEtTSiIsImNvbmZMZXZlbCIsIm91dGNvbWVUeXBlIiwiZWZmZWN0TWVhc3VyZSIsImV4cGVjdGVkIiwiZm9yRWFjaCIsInIiLCJlc3RpbWF0ZSIsInYiLCJqIiwiZnVsbCIsImNoZWNrcyIsIm1ldGhvZHMiLCJGRSIsIkRMIiwiUkVNTCIsIlBNIiwiU0oiLCJIRSIsIk1MIiwiZm4iLCJPYmplY3QiLCJlbnRyaWVzIiwiaGsiLCJ5IiwiYXBwbHlIS1NKIiwieXkiLCJmaWx0ZXIiLCJfIiwidnYiLCJzZSIsInNlSEtTSiIsImNyaXQiLCJTdGF0cyIsInRRdWFudGlsZSIsIm5vcm1hbFF1YW50aWxlIiwiZGVsdGEiLCJzZURlbHRhIiwibG93ZXJEZWx0YSIsInVuY2hhbmdlZCIsInRvSGF2ZUxlbmd0aCIsIngiLCJhYnMiLCJ0b0NvbnRhaW5UZXh0IiwidG9CZUhpZGRlbiIsImNvbXBvbmVudCIsImVsIiwib3B0aW9ucyIsImZpbmQiLCJvIiwidGV4dCIsImluY2x1ZGVzIiwidmFsdWUiLCJzZWxlY3RPcHRpb24iLCJpbnB1dCIsIm5ldHdvcmtJbnB1dCIsImNvbXBvbmVudE5vdGUiLCJ0b0NvbnRhaW4iLCJ0b0JlRW5hYmxlZCIsInRpbWVvdXQiLCJzdHVkeUtleSIsImRvY3VtZW50IiwiZ2V0RWxlbWVudEJ5SWQiLCJ0cmVhdG1lbnRLZXkiLCJvdXRjb21lS2V5IiwicGFpcnMiLCJyZXBlYXQiLCJhcm0iLCJ0cmVhdG1lbnQiLCJ0cmVhdG1lbnRfbmFtZSIsInNjaGVkdWxlIiwiZ2V0QXR0cmlidXRlIiwiaW5uZXJUZXh0IiwiQXJyYXkiLCJmcm9tIiwiZmlsbCIsInRvSGF2ZUF0dHJpYnV0ZSIsImFsbCJdLCJzb3VyY2VzIjpbInJlbWFpbmluZy1wbG90cy5zcGVjLm1qcyJdLCJzb3VyY2VzQ29udGVudCI6WyJpbXBvcnQgeyB0ZXN0LCBleHBlY3QgfSBmcm9tICdAcGxheXdyaWdodC90ZXN0JztcclxuXHJcbnRlc3QuZGVzY3JpYmUuY29uZmlndXJlKHsgbW9kZTogJ3BhcmFsbGVsJyB9KTtcclxuY29uc3QgSVBEID0gJy9JUEQtTWV0YS1Qcm8vaXBkLW1ldGEtcHJvLmh0bWwnO1xyXG5hc3luYyBmdW5jdGlvbiBpbmsocGFnZSwgaWQpIHtcclxuICBjb25zdCBjID0gcGFnZS5sb2NhdG9yKCcjJyArIGlkKTtcclxuICBhd2FpdCBleHBlY3QoYykudG9CZVZpc2libGUoKTtcclxuICBhd2FpdCBleHBlY3QucG9sbCgoKSA9PiBjLmV2YWx1YXRlKGUgPT4ge1xyXG4gICAgaWYgKCFlLndpZHRoIHx8ICFlLmhlaWdodCB8fCAhZS5jbGllbnRXaWR0aCB8fCAhZS5jbGllbnRIZWlnaHQpIHJldHVybiAwO1xyXG4gICAgY29uc3QgYSA9IGUuZ2V0Q29udGV4dCgnMmQnKS5nZXRJbWFnZURhdGEoMCwgMCwgZS53aWR0aCwgZS5oZWlnaHQpLmRhdGE7XHJcbiAgICBjb25zdCB2YWx1ZXMgPSBuZXcgU2V0KCk7XHJcbiAgICBjb25zdCBzdGVwID0gTWF0aC5tYXgoNCwgTWF0aC5mbG9vcihhLmxlbmd0aCAvIDgwMDAgLyA0KSAqIDQpO1xyXG4gICAgZm9yIChsZXQgaSA9IDA7IGkgPCBhLmxlbmd0aDsgaSArPSBzdGVwKSB2YWx1ZXMuYWRkKGFbaV0gKyAnLCcgKyBhW2krMV0gKyAnLCcgKyBhW2krMl0gKyAnLCcgKyBhW2krM10pO1xyXG4gICAgcmV0dXJuIHZhbHVlcy5zaXplO1xyXG4gIH0pKS50b0JlR3JlYXRlclRoYW4oNSk7XHJcbn1cclxuYXN5bmMgZnVuY3Rpb24gaXBkKHBhZ2UpIHtcclxuICBwYWdlLm9uKCdkaWFsb2cnLCBkID0+IGQuZGlzbWlzcygpKTtcclxuICBhd2FpdCBwYWdlLmdvdG8oSVBELCB7IHdhaXRVbnRpbDogJ2xvYWQnIH0pO1xyXG4gIGF3YWl0IHBhZ2Uud2FpdEZvckZ1bmN0aW9uKCgpID0+ICEhd2luZG93LklQRFBsb3RDb21wbGV0aW9uKTtcclxufVxyXG5mb3IgKGNvbnN0IHdpZHRoIG9mIFsxMjgwLCAzOTBdKSB7XHJcbiAgdGVzdC5kZXNjcmliZShgUmVtYWluaW5nIHBsb3RzIGF0ICR7d2lkdGh9cHhgLCAoKSA9PiB7XHJcbiAgICB0ZXN0LnVzZSh7IHZpZXdwb3J0OiB7IHdpZHRoLCBoZWlnaHQ6IDkwMCB9IH0pO1xyXG4gICAgdGVzdCgnSVBEIEJhdWphdCBhbmQgTE9PIHJlbmRlciBhY3R1YWwgcmVzdWx0cywgcmV0YWluIHNldHRpbmdzIGFuZCByZXBhaW50IHdpdGhvdXQgcmVmaXR0aW5nJywgYXN5bmMgKHsgcGFnZSB9LCBpbmZvKSA9PiB7XHJcbiAgICAgIHRlc3Quc2V0VGltZW91dCg2NTAwMCk7XHJcbiAgICAgIGNvbnN0IGVycm9ycyA9IFtdO1xyXG4gICAgICBwYWdlLm9uKCdwYWdlZXJyb3InLCBlID0+IGVycm9ycy5wdXNoKGUubWVzc2FnZSkpO1xyXG4gICAgICBhd2FpdCBpcGQocGFnZSk7XHJcbiAgICAgIC8vIFRoZSBleGFtcGxlIGdlbmVyYXRvciBkcmF3cyBwYXRpZW50cyB3aXRoIE1hdGgucmFuZG9tLiBVbnNlZWRlZCwgc29tZSBydW5zICgyIG9mIDYwXHJcbiAgICAgIC8vIGluIGEgbG9jYWwgcHJvYmUpIGdpdmUgYSBzdHVkeSBhIG5vbi1lc3RpbWFibGUgZWZmZWN0OyB0aGUgZGlhZ25vc3RpY3MgdGhlblxyXG4gICAgICAvLyAoY29ycmVjdGx5KSByZWZ1c2UgdG8gcGxvdCBhbmQgdGhpcyB0ZXN0IGZhaWxlZCBhcyBcImNhbnZhcyBoaWRkZW5cIiAoUFIgIzUxNSBDSSBydW5cclxuICAgICAgLy8gNDMyMjc3NDEwOTgpLiBUaGlzIHRlc3QgaXMgYWJvdXQgcmVuZGVyaW5nIGEgVkFMSUQgYW5hbHlzaXMsIHNvIGRyYXcgYSBmaXhlZFxyXG4gICAgICAvLyBkYXRhc2V0IHdpdGggdGhlIHBhZ2UncyBvd24gU2VlZGVkUk5HOyB0aGUgaW52YWxpZC1pbnB1dCBwYXRoIGhhcyBpdHMgb3duIHRlc3QgYmVsb3cuXHJcbiAgICAgIGF3YWl0IHBhZ2UuZXZhbHVhdGUoKCkgPT4gU2VlZGVkUk5HLndpdGhEZXRlcm1pbmlzbSg3LCAoKSA9PiBsb2FkRXhhbXBsZURhdGEoJ3N1cnZpdmFsJykpKTtcclxuICAgICAgYXdhaXQgcGFnZS53YWl0Rm9yVGltZW91dCg0MDApO1xyXG4gICAgICBhd2FpdCBwYWdlLmV2YWx1YXRlKCgpID0+IHJ1bkFuYWx5c2lzKCkpO1xyXG4gICAgICBhd2FpdCBwYWdlLndhaXRGb3JGdW5jdGlvbigoKSA9PiAhIUFQUC5yZXN1bHRzPy5wb29sZWQpO1xyXG4gICAgICBleHBlY3QoYXdhaXQgcGFnZS5ldmFsdWF0ZSgoKSA9PiBOdW1iZXIuaXNGaW5pdGUoQVBQLnJlc3VsdHMucG9vbGVkLnBvb2xlZCkgJiYgQVBQLnJlc3VsdHMuc3R1ZGllcy5ldmVyeShzID0+XHJcbiAgICAgICAgTnVtYmVyLmlzRmluaXRlKHMuZWZmZWN0KSAmJiBOdW1iZXIuaXNGaW5pdGUocy52YXJpYW5jZSkgJiYgcy52YXJpYW5jZSA+IDApKSxcclxuICAgICAgICAncHJlY29uZGl0aW9uOiB0aGUgc2VlZGVkIGV4YW1wbGUgZ2l2ZXMgZXZlcnkgc3R1ZHkgYW4gZXN0aW1hYmxlIGVmZmVjdCcpLnRvQmUodHJ1ZSk7XHJcbiAgICAgIGNvbnN0IGJlZm9yZSA9IGF3YWl0IHBhZ2UuZXZhbHVhdGUoKCkgPT4gSlNPTi5zdHJpbmdpZnkoeyByZXN1bHRzOiBBUFAucmVzdWx0cywgY29uZmlnOiBBUFAuY29uZmlnLCBzZXR0aW5nczogQVBQLmFuYWx5c2lzU2V0dGluZ3MgfSkpO1xyXG4gICAgICBhd2FpdCBwYWdlLmxvY2F0b3IoJy5uYXYtdGFiW2RhdGEtcGFuZWw9XCJoZXRlcm9nZW5laXR5XCJdJykuY2xpY2soKTtcclxuICAgICAgYXdhaXQgaW5rKHBhZ2UsICdiYXVqYXRQbG90Jyk7IGF3YWl0IGluayhwYWdlLCAnbG9vUGxvdCcpO1xyXG4gICAgICBjb25zdCBkID0gYXdhaXQgcGFnZS5ldmFsdWF0ZSgoKSA9PiBJUERQbG90Q29tcGxldGlvbi5nZXREaWFnbm9zdGljcygpKTtcclxuICAgICAgZXhwZWN0KGQucm93cy5sZW5ndGgpLnRvQmVHcmVhdGVyVGhhbigyKTtcclxuICAgICAgZXhwZWN0KGQubWV0aG9kKS50b0JlKGF3YWl0IHBhZ2UuZXZhbHVhdGUoKCkgPT4gQVBQLmFuYWx5c2lzU2V0dGluZ3MucmVNZXRob2QpKTtcclxuICAgICAgZm9yIChjb25zdCByb3cgb2YgZC5yb3dzKSB7XHJcbiAgICAgICAgZXhwZWN0KHJvdy5pbmZsdWVuY2UpLnRvQmVDbG9zZVRvKHJvdy5jaGFuZ2UgKiogMiAvIHJvdy5vbWl0dGVkLnZhcmlhbmNlLCAxMCk7XHJcbiAgICAgICAgZXhwZWN0KE51bWJlci5pc0Zpbml0ZShyb3cucGVhcnNvblNxdWFyZWQpKS50b0JlKHRydWUpO1xyXG4gICAgICAgIGV4cGVjdChyb3cub21pdHRlZC5sb3dlcikudG9CZUxlc3NUaGFuKHJvdy5vbWl0dGVkLnVwcGVyKTtcclxuICAgICAgfVxyXG4gICAgICBhd2FpdCBleHBlY3QocGFnZS5sb2NhdG9yKCcjaW5mbHVlbmNlVGFibGVCb2R5IHRyJykpLnRvSGF2ZUNvdW50KGQucm93cy5sZW5ndGgpO1xyXG4gICAgICBhd2FpdCBwYWdlLmV2YWx1YXRlKCgpID0+IHtcclxuICAgICAgICB3aW5kb3cuX19kaWFnbm9zdGljUmVmaXRzID0gMDtcclxuICAgICAgICBmb3IgKGNvbnN0IGtleSBvZiBbJ2ZpeGVkRWZmZWN0JywgJ3JhbmRvbUVmZmVjdHNETCcsICdyYW5kb21FZmZlY3RzUkVNTCcsICdyYW5kb21FZmZlY3RzUE0nLCAncmFuZG9tRWZmZWN0c1NKJywgJ3JhbmRvbUVmZmVjdHNIRScsICdyYW5kb21FZmZlY3RzTUwnXSkge1xyXG4gICAgICAgICAgY29uc3Qgb3JpZ2luYWwgPSBNZXRhQW5hbHlzaXNba2V5XTtcclxuICAgICAgICAgIE1ldGFBbmFseXNpc1trZXldID0gKC4uLmFyZ3MpID0+IHsgd2luZG93Ll9fZGlhZ25vc3RpY1JlZml0cysrOyByZXR1cm4gb3JpZ2luYWwoLi4uYXJncyk7IH07XHJcbiAgICAgICAgfVxyXG4gICAgICB9KTtcclxuICAgICAgYXdhaXQgcGFnZS5sb2NhdG9yKCcubmF2LXRhYltkYXRhLXBhbmVsPVwiZGF0YVwiXScpLmNsaWNrKCk7XHJcbiAgICAgIGF3YWl0IHBhZ2UubG9jYXRvcignLm5hdi10YWJbZGF0YS1wYW5lbD1cImhldGVyb2dlbmVpdHlcIl0nKS5jbGljaygpO1xyXG4gICAgICBhd2FpdCBwYWdlLnNldFZpZXdwb3J0U2l6ZSh7IHdpZHRoOiB3aWR0aCArIDMwLCBoZWlnaHQ6IDkyMCB9KTtcclxuICAgICAgYXdhaXQgaW5rKHBhZ2UsICdiYXVqYXRQbG90Jyk7IGF3YWl0IGluayhwYWdlLCAnbG9vUGxvdCcpO1xyXG4gICAgICBleHBlY3QoYXdhaXQgcGFnZS5ldmFsdWF0ZSgoKSA9PiB3aW5kb3cuX19kaWFnbm9zdGljUmVmaXRzKSkudG9CZSgwKTtcclxuICAgICAgZXhwZWN0KGF3YWl0IHBhZ2UuZXZhbHVhdGUoKCkgPT4gSlNPTi5zdHJpbmdpZnkoeyByZXN1bHRzOiBBUFAucmVzdWx0cywgY29uZmlnOiBBUFAuY29uZmlnLCBzZXR0aW5nczogQVBQLmFuYWx5c2lzU2V0dGluZ3MgfSkpKS50b0JlKGJlZm9yZSk7XHJcbiAgICAgIGV4cGVjdChlcnJvcnMpLnRvRXF1YWwoW10pO1xyXG4gICAgICBhd2FpdCBpbmZvLmF0dGFjaCgnaXBkLXNlY29uZGFyeS1wbG90cycsIHsgYm9keTogYXdhaXQgcGFnZS5zY3JlZW5zaG90KHsgZnVsbFBhZ2U6IHRydWUgfSksIGNvbnRlbnRUeXBlOiAnaW1hZ2UvcG5nJyB9KTtcclxuICAgIH0pO1xyXG4gICAgdGVzdCgnSVBEIGZpeGVkLWVmZmVjdCBCYXVqYXQgY29vcmRpbmF0ZXMgYW5kIG9taXNzaW9uIGludGVydmFscyBtYXRjaCBpbmRlcGVuZGVudCBhcml0aG1ldGljJywgYXN5bmMgKHsgcGFnZSB9KSA9PiB7XHJcbiAgICAgIGF3YWl0IGlwZChwYWdlKTtcclxuICAgICAgY29uc3QgcmVzdWx0ID0gYXdhaXQgcGFnZS5ldmFsdWF0ZSgoKSA9PiB7XHJcbiAgICAgICAgY29uc3Qgc3R1ZGllcyA9IFswLjIsMC43LC0wLjEsMC40XS5tYXAoKGVmZmVjdCxpKSA9PiAoe3N0dWR5OidTJysoaSsxKSxlZmZlY3QsdmFyaWFuY2U6Wy4wNCwuMDEsLjA5LC4wM11baV19KSk7XHJcbiAgICAgICAgY29uc3QgcG9vbGVkID0gTWV0YUFuYWx5c2lzLmZpeGVkRWZmZWN0KHN0dWRpZXMubWFwKHM9PnMuZWZmZWN0KSxzdHVkaWVzLm1hcChzPT5zLnZhcmlhbmNlKSk7XHJcbiAgICAgICAgcmV0dXJuIElQRFBsb3RDb21wbGV0aW9uLmNvbXB1dGVEaWFnbm9zdGljcyh7c3R1ZGllcyxwb29sZWR9LHtyZU1ldGhvZDonRkUnLHVzZUhLU0o6ZmFsc2UsY29uZkxldmVsOi45NSxvdXRjb21lVHlwZTonY29udGludW91cycsZWZmZWN0TWVhc3VyZTonTUQnfSk7XHJcbiAgICAgIH0pO1xyXG4gICAgICBjb25zdCBleHBlY3RlZCA9IFtcclxuICAgICAgICBbMC41NjkyMzA3NjkyMzA3NjkyLDAuNDA2MTUxOTA4MjA3OTU2NywwLjczMjMwOTYzMDI1MzU4MTYsMi40NzY3NTM1NjA4NzA3MzQzLDAuNDI4NjY4ODg1NTM1MzE4MzRdLFxyXG4gICAgICAgIFswLjI0OCwwLjAxMjgwNDMyMTg1NTE5MzUzNCwwLjQ4MzE5NTY3ODE0NDgwNjQ2LDMuNDMxNjA0NDA3NDE3MzU4LDQuOTQxNTEwMzQ2NjgxMDAyXSxcclxuICAgICAgICBbMC41NTc4OTQ3MzY4NDIxMDUzLDAuNDAyMTMyNTkzODY5Nzc5NCwwLjcxMzY1Njg3OTgxNDQzMTMsNC4xOTkxNDAwMTYxMjQ2OTgsMC4yOTQ2NzY0OTIzNTk2MjgzNF0sXHJcbiAgICAgICAgWzAuNTQyODU3MTQyODU3MTQyOCwwLjM3NDg2MDIyOTg5NjU2Njc1LDAuNzEwODU0MDU1ODE3NzE4OSwwLjQzODk1MDEwMzAxODkwMTg2LDAuMTA3NDk3OTg0NDEyNzkxNjVdXHJcbiAgICAgIF07XHJcbiAgICAgIHJlc3VsdC5yb3dzLmZvckVhY2goKHIsaSkgPT4gW3Iub21pdHRlZC5lc3RpbWF0ZSxyLm9taXR0ZWQubG93ZXIsci5vbWl0dGVkLnVwcGVyLHIucGVhcnNvblNxdWFyZWQsci5pbmZsdWVuY2VdLmZvckVhY2goKHYsaikgPT4gZXhwZWN0KHYpLnRvQmVDbG9zZVRvKGV4cGVjdGVkW2ldW2pdLDYpKSk7XHJcbiAgICAgIGV4cGVjdChyZXN1bHQuZnVsbC5lc3RpbWF0ZSkudG9CZUNsb3NlVG8oMC41MTQ3NTQwOTgzNjA2NTU4LDEwKTtcclxuICAgIH0pO1xyXG4gICAgdGVzdCgnSVBEIGFsbCBzZXZlbiBlc3RpbWF0b3JzIGFuZCBIS1NKIHVzZSB0aGUgc2VsZWN0ZWQgbWV0aG9kIGluIGV2ZXJ5IG9taXR0ZWQgZml0JywgYXN5bmMgKHsgcGFnZSB9KSA9PiB7XHJcbiAgICAgIGF3YWl0IGlwZChwYWdlKTtcclxuICAgICAgY29uc3QgY2hlY2tzID0gYXdhaXQgcGFnZS5ldmFsdWF0ZSgoKSA9PiB7XHJcbiAgICAgICAgY29uc3QgbWV0aG9kcyA9IHtGRTonZml4ZWRFZmZlY3QnLERMOidyYW5kb21FZmZlY3RzREwnLFJFTUw6J3JhbmRvbUVmZmVjdHNSRU1MJyxQTToncmFuZG9tRWZmZWN0c1BNJyxTSjoncmFuZG9tRWZmZWN0c1NKJyxIRToncmFuZG9tRWZmZWN0c0hFJyxNTDoncmFuZG9tRWZmZWN0c01MJ307XHJcbiAgICAgICAgY29uc3Qgc3R1ZGllcyA9IFsuMiwuNywtLjEsLjQsLjZdLm1hcCgoZWZmZWN0LGkpID0+ICh7c3R1ZHk6J1MnK2ksZWZmZWN0LHZhcmlhbmNlOlsuMDQsLjAxLC4wOSwuMDMsLjA3XVtpXX0pKTtcclxuICAgICAgICBjb25zdCBiZWZvcmU9SlNPTi5zdHJpbmdpZnkoQVBQLmNvbmZpZyksY2hlY2tzPVtdO1xyXG4gICAgICAgIGZvcihjb25zdCBbbWV0aG9kLGZuXSBvZiBPYmplY3QuZW50cmllcyhtZXRob2RzKSkgZm9yKGNvbnN0IGhrIG9mIFtmYWxzZSx0cnVlXSkge1xyXG4gICAgICAgICAgY29uc3QgeT1zdHVkaWVzLm1hcChzPT5zLmVmZmVjdCksdj1zdHVkaWVzLm1hcChzPT5zLnZhcmlhbmNlKTtcclxuICAgICAgICAgIGxldCBwb29sZWQ9TWV0YUFuYWx5c2lzW2ZuXSh5LHYpOyBpZihoaylwb29sZWQ9TWV0YUFuYWx5c2lzLmFwcGx5SEtTSihwb29sZWQseSx2KTtcclxuICAgICAgICAgIGNvbnN0IGQ9SVBEUGxvdENvbXBsZXRpb24uY29tcHV0ZURpYWdub3N0aWNzKHtzdHVkaWVzLHBvb2xlZH0sey4uLkFQUC5jb25maWcscmVNZXRob2Q6bWV0aG9kLHVzZUhLU0o6aGssY29uZkxldmVsOi45MH0pO1xyXG4gICAgICAgICAgZm9yKGxldCBpPTA7aTxzdHVkaWVzLmxlbmd0aDtpKyspIHtcclxuICAgICAgICAgICAgY29uc3QgeXk9eS5maWx0ZXIoKF8saik9PmohPT1pKSx2dj12LmZpbHRlcigoXyxqKT0+aiE9PWkpO1xyXG4gICAgICAgICAgICBsZXQgZXhwZWN0ZWQ9TWV0YUFuYWx5c2lzW2ZuXSh5eSx2dik7IGlmKGhrKWV4cGVjdGVkPU1ldGFBbmFseXNpcy5hcHBseUhLU0ooZXhwZWN0ZWQseXksdnYpO1xyXG4gICAgICAgICAgICBjb25zdCBzZT1oaz9leHBlY3RlZC5zZUhLU0o6ZXhwZWN0ZWQuc2U7XHJcbiAgICAgICAgICAgIGNvbnN0IGNyaXQ9aGs/U3RhdHMudFF1YW50aWxlKC45NSx5eS5sZW5ndGgtMSk6U3RhdHMubm9ybWFsUXVhbnRpbGUoLjk1KTtcclxuICAgICAgICAgICAgY2hlY2tzLnB1c2goe21ldGhvZCxoayxkZWx0YTpkLnJvd3NbaV0ub21pdHRlZC5lc3RpbWF0ZS1leHBlY3RlZC5wb29sZWQsc2VEZWx0YTpkLnJvd3NbaV0ub21pdHRlZC5zZS1zZSxsb3dlckRlbHRhOmQucm93c1tpXS5vbWl0dGVkLmxvd2VyLShleHBlY3RlZC5wb29sZWQtY3JpdCpzZSl9KTtcclxuICAgICAgICAgIH1cclxuICAgICAgICB9XHJcbiAgICAgICAgcmV0dXJuIHtjaGVja3MsdW5jaGFuZ2VkOkpTT04uc3RyaW5naWZ5KEFQUC5jb25maWcpPT09YmVmb3JlfTtcclxuICAgICAgfSk7XHJcbiAgICAgIGV4cGVjdChjaGVja3MudW5jaGFuZ2VkKS50b0JlKHRydWUpO1xyXG4gICAgICBleHBlY3QoY2hlY2tzLmNoZWNrcykudG9IYXZlTGVuZ3RoKDcwKTtcclxuICAgICAgZm9yKGNvbnN0IHggb2YgY2hlY2tzLmNoZWNrcylmb3IoY29uc3Qga2V5IG9mIFsnZGVsdGEnLCdzZURlbHRhJywnbG93ZXJEZWx0YSddKWV4cGVjdChNYXRoLmFicyh4W2tleV0pKS50b0JlTGVzc1RoYW4oMWUtMTApO1xyXG4gICAgfSk7XHJcbiAgICB0ZXN0KCdJUEQgbWlzc2luZyBkYXRhIGdpdmVzIGFuIGFjdGlvbmFibGUgcHJlcmVxdWlzaXRlIGluc3RlYWQgb2YgYSBibGFuayBjaGFydCcsIGFzeW5jICh7IHBhZ2UgfSkgPT4ge1xyXG4gICAgICBhd2FpdCBpcGQocGFnZSk7XHJcbiAgICAgIGF3YWl0IHBhZ2UubG9jYXRvcignLm5hdi10YWJbZGF0YS1wYW5lbD1cImhldGVyb2dlbmVpdHlcIl0nKS5jbGljaygpO1xyXG4gICAgICBhd2FpdCBleHBlY3QocGFnZS5sb2NhdG9yKCcjYmF1amF0UGxvdFN0YXR1cycpKS50b0NvbnRhaW5UZXh0KCdSdW4gYSB0d28tc3RhZ2UgYW5hbHlzaXMnKTtcclxuICAgICAgYXdhaXQgZXhwZWN0KHBhZ2UubG9jYXRvcignI2JhdWphdFBsb3QnKSkudG9CZUhpZGRlbigpO1xyXG4gICAgICBhd2FpdCBwYWdlLmxvY2F0b3IoJy5uYXYtdGFiW2RhdGEtcGFuZWw9XCJjb25zaXN0ZW5jeVwiXScpLmNsaWNrKCk7XHJcbiAgICAgIGF3YWl0IGV4cGVjdChwYWdlLmxvY2F0b3IoJyNuZXRIZWF0UGxvdFN0YXR1cycpKS50b0NvbnRhaW5UZXh0KCdMb2FkIG5ldHdvcmsgZGF0YScpO1xyXG4gICAgICBhd2FpdCBleHBlY3QocGFnZS5sb2NhdG9yKCcjbmV0SGVhdFBsb3QnKSkudG9CZUhpZGRlbigpO1xyXG4gICAgfSk7XHJcbiAgICB0ZXN0KCdJUEQgTmV0IEhlYXQgdXNlcyBhY3R1YWwgbmV0bWV0YSBvdXRwdXQgYW5kIGtlZXBzIGZpdHRlZCBkYXRhIHVuY2hhbmdlZCcsIGFzeW5jICh7IHBhZ2UgfSwgaW5mbykgPT4ge1xyXG4gICAgICB0ZXN0LnNldFRpbWVvdXQoMjQwMDAwKTtcclxuICAgICAgYXdhaXQgaXBkKHBhZ2UpO1xyXG4gICAgICBhd2FpdCBwYWdlLmV2YWx1YXRlKCgpID0+IGxvYWRFeGFtcGxlRGF0YSgnbmV0d29ya19hbnRpZGVwcmVzc2FudHMnKSk7XHJcbiAgICAgIGF3YWl0IHBhZ2Uud2FpdEZvclRpbWVvdXQoNDAwKTtcclxuICAgICAgYXdhaXQgcGFnZS5sb2NhdG9yKCcubmF2LXRhYltkYXRhLXBhbmVsPVwiY29uc2lzdGVuY3lcIl0nKS5jbGljaygpO1xyXG4gICAgICBhd2FpdCBleHBlY3QocGFnZS5sb2NhdG9yKCcjbmV0SGVhdFBsb3RTdGF0dXMnKSkudG9Db250YWluVGV4dCgnZGlzY29ubmVjdGVkIGNvbXBvbmVudHMnKTtcclxuICAgICAgY29uc3QgY29tcG9uZW50PWF3YWl0IHBhZ2UubG9jYXRvcignI2lwZE5ldEhlYXRDb21wb25lbnQnKS5ldmFsdWF0ZShlbD0+Wy4uLmVsLm9wdGlvbnNdLmZpbmQobz0+by50ZXh0LmluY2x1ZGVzKCdQbGFjZWJvJykpLnZhbHVlKTtcclxuICAgICAgYXdhaXQgcGFnZS5sb2NhdG9yKCcjaXBkTmV0SGVhdENvbXBvbmVudCcpLnNlbGVjdE9wdGlvbihjb21wb25lbnQpO1xyXG4gICAgICBjb25zdCBpbnB1dCA9IGF3YWl0IHBhZ2UuZXZhbHVhdGUoKCkgPT4gSVBEUGxvdENvbXBsZXRpb24ubmV0d29ya0lucHV0KCkpO1xyXG4gICAgICBleHBlY3QoaW5wdXQuY29tcG9uZW50Tm90ZSkudG9Db250YWluKCdleGNsdWRlZCBieSB5b3VyIHNlbGVjdGlvbicpO1xyXG4gICAgICBleHBlY3QoaW5wdXQucm93cy5sZW5ndGgpLnRvQmVHcmVhdGVyVGhhbigyKTtcclxuICAgICAgLy8gVGhlIGJ1aWx0LWluIGV4YW1wbGUgZG9lcyBub3Qgc3VwcGx5IGVub3VnaCBpbmZvcm1hdGl2ZSBkZXNpZ25zLlxyXG4gICAgICBhd2FpdCBwYWdlLmxvY2F0b3IoJyNpcGROZXRIZWF0UnVuJykuY2xpY2soKTtcclxuICAgICAgYXdhaXQgZXhwZWN0KHBhZ2UubG9jYXRvcignI2lwZE5ldEhlYXRSdW4nKSkudG9CZUVuYWJsZWQoe3RpbWVvdXQ6MjAwMDAwfSk7XHJcbiAgICAgIGF3YWl0IGV4cGVjdChwYWdlLmxvY2F0b3IoJyNuZXRIZWF0UGxvdFN0YXR1cycpKS50b0NvbnRhaW5UZXh0KCdJbnN1ZmZpY2llbnQgbnVtYmVyIG9mIGRlc2lnbnMnKTtcclxuICAgICAgYXdhaXQgZXhwZWN0KHBhZ2UubG9jYXRvcignI25ldEhlYXRQbG90JykpLnRvQmVIaWRkZW4oKTtcclxuICAgICAgLy8gU2VwYXJhdGUgc3ludGhldGljIGNvbnRpbnVvdXMtb3V0Y29tZSBmaXh0dXJlOiBzaXggdHdvLWFybSBkZXNpZ25zLFxyXG4gICAgICAvLyBlYWNoIHJlcGxpY2F0ZWQuIE5vIHB1Ymxpc2hlZC9leGFtcGxlIHRyaWFsIGlzIGFsdGVyZWQgb3IgcmVsYWJlbGxlZC5cclxuICAgICAgYXdhaXQgcGFnZS5ldmFsdWF0ZSgoKSA9PiB7XHJcbiAgICAgICAgY29uc3Qgc3R1ZHlLZXk9ZG9jdW1lbnQuZ2V0RWxlbWVudEJ5SWQoJ3ZhclN0dWR5JykudmFsdWU7XHJcbiAgICAgICAgY29uc3QgdHJlYXRtZW50S2V5PWRvY3VtZW50LmdldEVsZW1lbnRCeUlkKCd2YXJUcmVhdG1lbnQnKS52YWx1ZTtcclxuICAgICAgICBjb25zdCBvdXRjb21lS2V5PWRvY3VtZW50LmdldEVsZW1lbnRCeUlkKCd2YXJFdmVudCcpLnZhbHVlO1xyXG4gICAgICAgIGRvY3VtZW50LmdldEVsZW1lbnRCeUlkKCdvdXRjb21lVHlwZScpLnZhbHVlPSdjb250aW51b3VzJztcclxuICAgICAgICBjb25zdCBwYWlycz1bWydBJywnQicsMV0sWydBJywnQycsMl0sWydBJywnRCcsM10sWydCJywnQycsLTFdLFsnQicsJ0QnLDRdLFsnQycsJ0QnLC41XV07XHJcbiAgICAgICAgQVBQLmRhdGE9W107XHJcbiAgICAgICAgZm9yKGxldCBqPTA7ajxwYWlycy5sZW5ndGg7aisrKWZvcihsZXQgcmVwZWF0PTA7cmVwZWF0PDI7cmVwZWF0KyspZm9yKGxldCBhcm09MDthcm08Mjthcm0rKylmb3IobGV0IGk9MDtpPDIwO2krKyl7XHJcbiAgICAgICAgICBjb25zdCB0cmVhdG1lbnQ9cGFpcnNbal1bYXJtXTtcclxuICAgICAgICAgIGNvbnN0IHJvdz17W3N0dWR5S2V5XTonU3ludGhldGljXycraisnXycrcmVwZWF0LFt0cmVhdG1lbnRLZXldOnRyZWF0bWVudCx0cmVhdG1lbnRfbmFtZTp0cmVhdG1lbnQsXHJcbiAgICAgICAgICAgIFtvdXRjb21lS2V5XTooYXJtP3BhaXJzW2pdWzJdOjApK3JlcGVhdCouMSsoaS05LjUpKi4yfTtcclxuICAgICAgICAgIEFQUC5kYXRhLnB1c2gocm93KTtcclxuICAgICAgICB9XHJcbiAgICAgICAgSVBEUGxvdENvbXBsZXRpb24uc2NoZWR1bGUoKTtcclxuICAgICAgfSk7XHJcbiAgICAgIGF3YWl0IGV4cGVjdChwYWdlLmxvY2F0b3IoJyNuZXRIZWF0UGxvdFN0YXR1cycpKS50b0NvbnRhaW5UZXh0KCdDb21wbGV0ZSBjb25uZWN0ZWQgbmV0d29yaycpO1xyXG4gICAgICBjb25zdCBiZWZvcmUgPSBhd2FpdCBwYWdlLmV2YWx1YXRlKCgpID0+IEpTT04uc3RyaW5naWZ5KHtkYXRhOkFQUC5kYXRhLHJlc3VsdHM6QVBQLnJlc3VsdHMsY29uZmlnOkFQUC5jb25maWd9KSk7XHJcbiAgICAgIGF3YWl0IHBhZ2UubG9jYXRvcignI2lwZE5ldEhlYXRSdW4nKS5jbGljaygpO1xyXG4gICAgICBhd2FpdCBleHBlY3QocGFnZS5sb2NhdG9yKCcjaXBkTmV0SGVhdFJ1bicpKS50b0JlRW5hYmxlZCh7dGltZW91dDoyMDAwMDB9KTtcclxuICAgICAgZXhwZWN0KGF3YWl0IHBhZ2UubG9jYXRvcignI25ldEhlYXRQbG90JykuZ2V0QXR0cmlidXRlKCdkYXRhLXBsb3Qtc3RhdGUnKSwgYXdhaXQgcGFnZS5sb2NhdG9yKCcjbmV0SGVhdFBsb3RTdGF0dXMnKS5pbm5lclRleHQoKSkudG9CZSgncmVhZHknKTtcclxuICAgICAgYXdhaXQgaW5rKHBhZ2UsJ25ldEhlYXRQbG90Jyk7XHJcbiAgICAgIGV4cGVjdChhd2FpdCBwYWdlLmxvY2F0b3IoJyNuZXRIZWF0UGxvdCcpLmV2YWx1YXRlKGM9PkFycmF5LmZyb20oYy5nZXRDb250ZXh0KCcyZCcpLmdldEltYWdlRGF0YSgwLDAsMSwxKS5kYXRhKSkpLnRvRXF1YWwoWzI1NSwyNTUsMjU1LDI1NV0pO1xyXG4gICAgICBhd2FpdCBleHBlY3QocGFnZS5sb2NhdG9yKCcjbmV0SGVhdFBsb3RTdGF0dXMnKSkudG9Db250YWluVGV4dCgnbmV0bWV0YScpO1xyXG4gICAgICBhd2FpdCBleHBlY3QocGFnZS5sb2NhdG9yKCcjbmV0SGVhdFBsb3RTdGF0dXMnKSkudG9Db250YWluVGV4dCgnY29tbW9uLWVmZmVjdCBOZXQgSGVhdCcpO1xyXG4gICAgICBhd2FpdCBwYWdlLnNldFZpZXdwb3J0U2l6ZSh7d2lkdGg6d2lkdGgrMzAsaGVpZ2h0OjkyMH0pO1xyXG4gICAgICBhd2FpdCBpbmsocGFnZSwnbmV0SGVhdFBsb3QnKTtcclxuICAgICAgZXhwZWN0KGF3YWl0IHBhZ2UuZXZhbHVhdGUoKCkgPT4gSlNPTi5zdHJpbmdpZnkoe2RhdGE6QVBQLmRhdGEscmVzdWx0czpBUFAucmVzdWx0cyxjb25maWc6QVBQLmNvbmZpZ30pKSkudG9CZShiZWZvcmUpO1xyXG4gICAgICBhd2FpdCBpbmZvLmF0dGFjaCgncmVhbC1uZXRoZWF0Jywge2JvZHk6YXdhaXQgcGFnZS5zY3JlZW5zaG90KHtmdWxsUGFnZTp0cnVlfSksY29udGVudFR5cGU6J2ltYWdlL3BuZyd9KTtcclxuICAgIH0pO1xyXG4gICAgdGVzdCgnV2ViUiBTdHVkaW8gY2FwdHVyZXMgZXZlcnkgcGxvdCBwYWdlLCBpbmNsdWRpbmcgY29tbWFuZHMgb3V0c2lkZSB0aGUgb2xkIHJlZ2V4cCcsIGFzeW5jICh7IHBhZ2UgfSwgaW5mbykgPT4ge1xyXG4gICAgICB0ZXN0LnNldFRpbWVvdXQoMjQwMDAwKTtcclxuICAgICAgYXdhaXQgcGFnZS5nb3RvKCcvd2Vici1zdHVkaW8vaW5kZXguaHRtbCcse3dhaXRVbnRpbDonbG9hZCd9KTtcclxuICAgICAgYXdhaXQgZXhwZWN0KHBhZ2UubG9jYXRvcignI2J0bi1ydW4nKSkudG9CZUVuYWJsZWQoe3RpbWVvdXQ6MTAwMDAwfSk7XHJcbiAgICAgIGF3YWl0IHBhZ2UubG9jYXRvcignI3ItY29kZScpLmZpbGwoJ2JveHBsb3QoMToxMCwgbWFpbj1cIkFjdHVhbCBib3hwbG90XCIpOyBiYXJwbG90KGMoMiw1LDMpLCBtYWluPVwiQWN0dWFsIGJhcnBsb3RcIiknKTtcclxuICAgICAgYXdhaXQgcGFnZS5sb2NhdG9yKCcjYnRuLXJ1bicpLmNsaWNrKCk7XHJcbiAgICAgIGF3YWl0IGV4cGVjdChwYWdlLmxvY2F0b3IoJyNwbG90LWhvc3QnKSkudG9IYXZlQXR0cmlidXRlKCdkYXRhLXBsb3QtY291bnQnLCcyJyx7dGltZW91dDoxNTAwMDB9KTtcclxuICAgICAgYXdhaXQgZXhwZWN0KHBhZ2UubG9jYXRvcignI3Bsb3QtaG9zdCBjYW52YXMnKSkudG9IYXZlQ291bnQoMik7XHJcbiAgICAgIGZvcihjb25zdCBjIG9mIGF3YWl0IHBhZ2UubG9jYXRvcignI3Bsb3QtaG9zdCBjYW52YXMnKS5hbGwoKSlhd2FpdCBleHBlY3QoYykudG9CZVZpc2libGUoKTtcclxuICAgICAgYXdhaXQgcGFnZS5sb2NhdG9yKCcjci1jb2RlJykuZmlsbCgncGxvdCgxOjQsIG1haW49XCJSZXBsYWNlbWVudCBwbG90XCIpJyk7XHJcbiAgICAgIGF3YWl0IHBhZ2UubG9jYXRvcignI2J0bi1ydW4nKS5jbGljaygpO1xyXG4gICAgICBhd2FpdCBleHBlY3QocGFnZS5sb2NhdG9yKCcjcGxvdC1ob3N0JykpLnRvSGF2ZUF0dHJpYnV0ZSgnZGF0YS1wbG90LWNvdW50JywnMScse3RpbWVvdXQ6NjAwMDB9KTtcclxuICAgICAgYXdhaXQgZXhwZWN0KHBhZ2UubG9jYXRvcignI3Bsb3QtaG9zdCBjYW52YXMnKSkudG9IYXZlQ291bnQoMSk7XHJcbiAgICAgIGF3YWl0IGluZm8uYXR0YWNoKCd3ZWJyLWNhcHR1cmVkLXBsb3QnLHtib2R5OmF3YWl0IHBhZ2Uuc2NyZWVuc2hvdCh7ZnVsbFBhZ2U6dHJ1ZX0pLGNvbnRlbnRUeXBlOidpbWFnZS9wbmcnfSk7XHJcbiAgICAgIGF3YWl0IHBhZ2UubG9jYXRvcignI3ItY29kZScpLmZpbGwoJ3N0b3AoXCJkZWxpYmVyYXRlLWVycm9yLWNoZWNrXCIpJyk7XHJcbiAgICAgIGF3YWl0IHBhZ2UubG9jYXRvcignI2J0bi1ydW4nKS5jbGljaygpO1xyXG4gICAgICBhd2FpdCBleHBlY3QocGFnZS5sb2NhdG9yKCcjci1vdXRwdXQnKSkudG9Db250YWluVGV4dCgnZGVsaWJlcmF0ZS1lcnJvci1jaGVjaycse3RpbWVvdXQ6NjAwMDB9KTtcclxuICAgICAgYXdhaXQgZXhwZWN0KHBhZ2UubG9jYXRvcignI3Bsb3QtaG9zdCBjYW52YXMnKSkudG9IYXZlQ291bnQoMCk7XHJcbiAgICAgIGF3YWl0IGV4cGVjdChwYWdlLmxvY2F0b3IoJyNidG4tcnVuJykpLnRvQmVFbmFibGVkKCk7XHJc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