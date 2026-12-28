import { test, expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';
test.describe.configure({
  mode: 'parallel'
});
const APP_URL = '/IPD-Meta-Pro/ipd-meta-pro.html';
async function ink(page, id) {
  const canvas = page.locator('#' + id);
  await expect(canvas).toBeVisible();
  await expect.poll(() => canvas.evaluate(c => {
    if (!c.width || !c.height) return 0;
    const a = c.getContext('2d').getImageData(0, 0, c.width, c.height).data,
      values = new Set();
    const step = Math.max(4, Math.floor(a.length / 8000 / 4) * 4);
    for (let i = 0; i < a.length; i += step) values.add(a.slice(i, i + 4).join(','));
    return values.size;
  })).toBeGreaterThan(5);
}
async function open(page) {
  page.on('dialog', d => d.dismiss());
  await page.goto(APP_URL, {
    waitUntil: 'load'
  });
}
async function network(page) {
  await page.evaluate(() => loadExampleData('network_antidepressants'));
  await page.waitForTimeout(300);
  await page.evaluate(() => {
    const study = document.getElementById('varStudy').value;
    const treatment = document.getElementById('varTreatment').value;
    const outcome = document.getElementById('varEvent').value;
    document.getElementById('outcomeType').value = 'continuous';
    Object.assign(APP.config, {
      outcomeType: 'continuous',
      studyVar: study,
      treatmentVar: treatment,
      eventVar: outcome,
      outcomeVar: outcome
    });
    APP.data = [];
    const pairs = [['A', 'B', .4], ['A', 'C', .8], ['A', 'D', 1.2], ['B', 'C', .3], ['B', 'D', .9], ['C', 'D', .4]];
    for (let j = 0; j < pairs.length; j++) for (let repeat = 0; repeat < 2; repeat++) for (let arm = 0; arm < 2; arm++) for (let i = 0; i < 20; i++) {
      const trt = pairs[j][arm];
      APP.data.push({
        [study]: 'Synthetic_' + j + '_' + repeat,
        [treatment]: trt,
        treatment_name: trt,
        [outcome]: (arm ? pairs[j][2] : 0) + repeat * .1 + (i - 9.5) * .5
      });
    }
    window.__rankingCalls = 0;
    const fn = BeyondR40.rankProbabilityData;
    BeyondR40.rankProbabilityData = function (...args) {
      window.__rankingCalls++;
      const result = fn.apply(this, args);
      window.__computedRanks = JSON.parse(JSON.stringify(result));
      return result;
    };
    window.__networkFit = runNetworkMetaAnalysis();
  });
  await page.locator('.nav-tab[data-panel="ranking"]').click();
}
for (const width of [1280, 390]) {
  test.describe(`Secondary plot fidelity at ${width}px`, () => {
    test.use({
      viewport: {
        width,
        height: 900
      }
    });
    test('IPD ranking table and both plots use computed probabilities, not a SUCRA-shaped illustration', async ({
      page
    }, info) => {
      test.setTimeout(65000);
      const errors = [];
      page.on('pageerror', e => errors.push(e.message));
      await open(page);
      await network(page);
      const computed = await page.evaluate(() => __computedRanks);
      const rows = await page.locator('#rankingTableBody tr').allTextContents();
      // This assertion fails on the old real UI, whose best/worst percentages
      // were invented from the treatment's position in the sorted list.
      for (const r of computed.rankings) {
        const row = rows.find(text => text.trim().startsWith(r.treatment));
        expect(row).toContain((100 * r.probBest).toFixed(1) + '%');
        expect(row).toContain((100 * r.probWorst).toFixed(1) + '%');
      }
      await ink(page, 'rankogramPlot');
      await ink(page, 'cumulativeRankPlot');
      const drawn = await page.evaluate(() => IPDSecondaryPlots.getRankingView());
      for (const row of drawn.rows) {
        const expected = computed.rankings.find(r => r.treatment === row.treatment);
        expect(row.probabilities).toEqual(expected.rankProbabilities);
        let cumulative = 0;
        row.probabilities.forEach((p, i) => {
          cumulative += p;
          expect(row.cumulative[i]).toBeCloseTo(cumulative, 12);
        });
        expect(row.meanRank).toBeCloseTo(expected.meanRank, 12);
        expect(row.sucra).toBeCloseTo(expected.sucra, 12);
      }
      for (const [id, key] of [['rankogramPlot', 'probabilities'], ['cumulativeRankPlot', 'cumulative']]) {
        const geometry = await page.locator('#' + id).evaluate(c => c.__ipdRankGeometry);
        expect(geometry.length).toBe(drawn.rows.length ** 2);
        for (const mark of geometry) {
          const row = drawn.rows.find(r => r.treatment === mark.treatment);
          expect(mark.probability).toBeCloseTo(row[key][mark.rank - 1], 12);
          expect(Number.isFinite(mark.x) && Number.isFinite(mark.y)).toBe(true);
        }
        await info.attach(id + '-visible', {
          body: await page.locator('#' + id).screenshot(),
          contentType: 'image/png'
        });
      }
      const before = await page.evaluate(() => JSON.stringify({
        fit: __networkFit,
        computed: __computedRanks,
        data: APP.data,
        config: APP.config
      }));
      const count = await page.evaluate(() => __rankingCalls);
      await page.locator('.nav-tab[data-panel="data"]').click();
      await page.locator('.nav-tab[data-panel="ranking"]').click();
      await page.setViewportSize({
        width: width + 80,
        height: 920
      });
      await page.waitForTimeout(250);
      await ink(page, 'rankogramPlot');
      await ink(page, 'cumulativeRankPlot');
      expect(await page.evaluate(() => __rankingCalls)).toBe(count);
      expect(await page.evaluate(() => JSON.stringify({
        fit: __networkFit,
        computed: __computedRanks,
        data: APP.data,
        config: APP.config
      }))).toBe(before);
      expect(errors).toEqual([]);
      await info.attach('computed-ranking', {
        body: await page.screenshot({
          fullPage: true
        }),
        contentType: 'image/png'
      });
    });
    test('IPD equal SUCRAs do not collapse distinct rank distributions into identical plots', async ({
      page
    }) => {
      await open(page);
      await page.locator('.nav-tab[data-panel="ranking"]').click();
      const snapshots = await page.evaluate(() => {
        const make = matrix => ({
          probabilityMatrix: {
            treatments: ['A', 'B', 'C'],
            matrix
          },
          nSimulations: 100
        });
        const one = make([[.5, 0, .5], [0, 1, 0], [.5, 0, .5]]);
        const two = make([[.25, .5, .25], [.5, 0, .5], [.25, .5, .25]]);
        IPDSecondaryPlots.setRanking(one);
        IPDSecondaryPlots.renderRanking();
        const a = {
          view: IPDSecondaryPlots.getRankingView(),
          plot: document.getElementById('rankogramPlot').toDataURL()
        };
        IPDSecondaryPlots.setRanking(two);
        IPDSecondaryPlots.renderRanking();
        return {
          a,
          b: {
            view: IPDSecondaryPlots.getRankingView(),
            plot: document.getElementById('rankogramPlot').toDataURL()
          }
        };
      });
      expect(snapshots.a.view.rows.map(r => r.sucra)).toEqual(snapshots.b.view.rows.map(r => r.sucra));
      expect(snapshots.a.plot).not.toBe(snapshots.b.plot);
      await ink(page, 'cumulativeRankPlot');
    });
    test('IPD rank direction reverses actual distributions without refitting; invalid input cannot retain old curves', async ({
      page
    }) => {
      await open(page);
      await network(page);
      const old = await page.evaluate(() => IPDSecondaryPlots.getRankingView());
      const count = await page.evaluate(() => __rankingCalls);
      await page.locator('#ipdRankDirection').selectOption('lower');
      const reversed = await page.evaluate(() => IPDSecondaryPlots.getRankingView());
      for (const row of reversed.rows) {
        const original = old.rows.find(r => r.treatment === row.treatment);
        expect(row.probabilities).toEqual(original.probabilities.slice().reverse());
        expect(row.sucra).toBeCloseTo(1 - original.sucra, 12);
      }
      expect(await page.evaluate(() => __rankingCalls)).toBe(count);
      await page.evaluate(() => IPDSecondaryPlots.setRanking({
        probabilityMatrix: {
          treatments: ['A', 'B'],
          matrix: [[.9, .9], [.1, .1]]
        }
      }));
      await expect(page.locator('#rankogramPlot')).toBeHidden();
      await expect(page.locator('#cumulativeRankPlot')).toBeHidden();
      await expect(page.locator('#ipdRankingStatus')).toContainText('valid rank-probability matrix');
      await expect(page.locator('#rankingTableBody tr')).toHaveCount(0);
    });
    test('IPD survival zoom displays the same computed curves and exports a real PNG', async ({
      page
    }, info) => {
      test.setTimeout(65000);
      const errors = [];
      page.on('pageerror', e => errors.push(e.message));
      await open(page);
      await page.evaluate(() => {
        window.__survivalCalls = [];
        const draw = Plots.drawSurvival;
        Plots.drawSurvival = function (canvas, curves, options) {
          window.__survivalCalls.push({
            id: canvas.id,
            curves: JSON.parse(JSON.stringify(curves))
          });
          return draw.call(this, canvas, curves, options);
        };
        // Unseeded Math.random can leave a study with a non-estimable effect (lane ci515);
        // this test is about a VALID analysis, so draw a fixed dataset with the page's SeededRNG.
        SeededRNG.withDeterminism(7, () => loadExampleData('survival'));
      });
      await page.waitForTimeout(300);
      await page.evaluate(() => runAnalysis());
      await page.waitForFunction(() => !!APP.results?.pooled);
      expect(await page.evaluate(() => Number.isFinite(APP.results.pooled.pooled) && APP.results.studies.every(s => Number.isFinite(s.effect) && Number.isFinite(s.variance) && s.variance > 0)), 'precondition: the seeded example gives every study an estimable effect').toBe(true);
      await page.locator('.nav-tab[data-panel="results"]').click();
      await ink(page, 'survivalPlot');
      const before = await page.evaluate(() => JSON.stringify({
        data: APP.data,
        results: APP.results,
        config: APP.config
      }));
      // Exercise the shipped zoom entry point as well as its automatic binding.
      await page.evaluate(() => addSurvivalPlotInteractivity());
      await page.locator('#survivalPlot').click();
      await expect(page.locator('#survivalPlotLarge')).toHaveCount(1);
      await ink(page, 'survivalPlotLarge');
      const calls = await page.evaluate(() => __survivalCalls);
      expect(calls.filter(x => x.id === 'survivalPlotLarge').at(-1).curves).toEqual(calls.filter(x => x.id === 'survivalPlot').at(-1).curves);
      const png = await page.locator('#survivalPlotLarge').evaluate(c => c.toDataURL('image/png').split(',')[1]);
      const download = page.waitForEvent('download');
      await page.locator('#ipdSurvivalZoom button').filter({
        hasText: 'Download PNG'
      }).click();
      const file = await download;
      expect(file.suggestedFilename()).toMatch(/survival.*\.png$/);
      expect(await readFile(await file.path())).toEqual(Buffer.from(png, 'base64'));
      await page.setViewportSize({
        width: width + 60,
        height: 960
      });
      await ink(page, 'survivalPlotLarge');
      expect(await page.evaluate(() => JSON.stringify({
        data: APP.data,
        results: APP.results,
        config: APP.config
      }))).toBe(before);
      expect(errors).toEqual([]);
      await info.attach('survival-zoom', {
        body: await page.screenshot(),
        contentType: 'image/png'
      });
    });
    test('IPD Bayesian trace and density repaint from existing samples, without rerunning MCMC', async ({
      page
    }) => {
      test.setTimeout(65000);
      await open(page);
      await page.evaluate(() => loadExampleData('continuous'));
      await page.waitForTimeout(300);
      await page.evaluate(() => runAnalysis());
      await page.waitForFunction(() => !!APP.results?.pooled);
      await page.locator('.nav-tab[data-panel="bayesian"]').click();
      await page.locator('#mcmcIter').fill('500');
      await page.locator('#mcmcBurnin').fill('100');
      await page.locator('#mcmcChains').selectOption('2');
      await page.evaluate(() => runBayesian());
      await page.waitForFunction(() => !!APP.bayesianResults?.chains);
      await ink(page, 'tracePlot');
      await ink(page, 'posteriorPlot');
      const before = await page.evaluate(() => JSON.stringify({
        results: APP.results,
        bayes: APP.bayesianResults,
        config: APP.config
      }));
      await page.evaluate(() => {
        window.__mcmcRefits = 0;
        const run = BayesianMCMC.runMCMC;
        BayesianMCMC.runMCMC = function (...args) {
          window.__mcmcRefits++;
          return run.apply(this, args);
        };
        for (const id of ['tracePlot', 'posteriorPlot']) {
          const c = document.getElementById(id),
            ctx = c.getContext('2d');
          ctx.save();
          ctx.setTransform(1, 0, 0, 1, 0, 0);
          ctx.clearRect(0, 0, c.width, c.height);
          ctx.restore();
        }
      });
      await page.locator('.nav-tab[data-panel="data"]').click();
      await page.locator('.nav-tab[data-panel="bayesian"]').click();
      await page.setViewportSize({
        width: width + 50,
        height: 930
      });
      await ink(page, 'tracePlot');
      await ink(page, 'posteriorPlot');
      expect(await page.evaluate(() => __mcmcRefits)).toBe(0);
      expect(await page.evaluate(() => JSON.stringify({
        results: APP.results,
        bayes: APP.bayesianResults,
        config: APP.config
      }))).toBe(before);
      await page.evaluate(() => {
        APP.data[0].__changedInput = 1;
        IPDSecondaryPlots.schedule();
      });
      await expect(page.locator('#tracePlot')).toBeHidden();
      await expect(page.locator('#posteriorPlot')).toBeHidden();
      await expect(page.locator('#ipdBayesianPlotStatus')).toContainText('changed');
      expect(await page.evaluate(() => __mcmcRefits)).toBe(0);
    });
    test('IPD ranking clears on changed input rather than retaining the previous data', async ({
      page
    }) => {
      await open(page);
      await network(page);
      await page.evaluate(() => {
        APP.data[0].__changedInput = 1;
        IPDSecondaryPlots.schedule();
      });
      await expect(page.locator('#rankogramPlot')).toBeHidden();
      await expect(page.locator('#cumulativeRankPlot')).toBeHidden();
      await expect(page.locator('#rankingTableBody tr')).toHaveCount(0);
      await expect(page.locator('#ipdRankingStatus')).toContainText('Input data changed');
    });
    test('IPD unsupported networks never receive substitute ranking curves', async ({
      page
    }) => {
      await open(page);
      await page.locator('.nav-tab[data-panel="ranking"]').click();
      const reasons = await page.evaluate(() => {
        const cases = [[[{
          study: 'S1',
          treatment1: 'A',
          treatment2: 'B'
        }, {
          study: 'S2',
          treatment1: 'C',
          treatment2: 'D'
        }], ['A', 'B', 'C', 'D'], 'continuous'], [[{
          study: 'Multi',
          treatment1: 'A',
          treatment2: 'B'
        }, {
          study: 'Multi',
          treatment1: 'A',
          treatment2: 'C'
        }], ['A', 'B', 'C'], 'binary'], [[{
          study: 'S1',
          treatment1: 'A',
          treatment2: 'B'
        }], ['A', 'B'], 'survival']];
        return cases.map(c => IPDSecondaryPlots.rankingPrerequisite(...c));
      });
      expect(reasons[0]).toContain('disconnected');
      expect(reasons[1]).toContain('multi-arm');
      expect(reasons[2]).toContain('survival');
      for (const reason of reasons) {
        await page.evaluate(reason => IPDSecondaryPlots.setRanking(null, reason), reason);
        await expect(page.locator('#rankogramPlot')).toBeHidden();
        await expect(page.locator('#cumulativeRankPlot')).toBeHidden();
        await expect(page.locator('#ipdRankingStatus')).toHaveText(reason);
      }
    });
  });
}
//# sourceMappingURL=data:application/json;charset=utf-8;base64,eyJ2ZXJzaW9uIjozLCJuYW1lcyI6WyJ0ZXN0IiwiZXhwZWN0IiwicmVhZEZpbGUiLCJkZXNjcmliZSIsImNvbmZpZ3VyZSIsIm1vZGUiLCJBUFBfVVJMIiwiaW5rIiwicGFnZSIsImlkIiwiY2FudmFzIiwibG9jYXRvciIsInRvQmVWaXNpYmxlIiwicG9sbCIsImV2YWx1YXRlIiwiYyIsIndpZHRoIiwiaGVpZ2h0IiwiYSIsImdldENvbnRleHQiLCJnZXRJbWFnZURhdGEiLCJkYXRhIiwidmFsdWVzIiwiU2V0Iiwic3RlcCIsIk1hdGgiLCJtYXgiLCJmbG9vciIsImxlbmd0aCIsImkiLCJhZGQiLCJzbGljZSIsImpvaW4iLCJzaXplIiwidG9CZUdyZWF0ZXJUaGFuIiwib3BlbiIsIm9uIiwiZCIsImRpc21pc3MiLCJnb3RvIiwid2FpdFVudGlsIiwibmV0d29yayIsImxvYWRFeGFtcGxlRGF0YSIsIndhaXRGb3JUaW1lb3V0Iiwic3R1ZHkiLCJkb2N1bWVudCIsImdldEVsZW1lbnRCeUlkIiwidmFsdWUiLCJ0cmVhdG1lbnQiLCJvdXRjb21lIiwiT2JqZWN0IiwiYXNzaWduIiwiQVBQIiwiY29uZmlnIiwib3V0Y29tZVR5cGUiLCJzdHVkeVZhciIsInRyZWF0bWVudFZhciIsImV2ZW50VmFyIiwib3V0Y29tZVZhciIsInBhaXJzIiwiaiIsInJlcGVhdCIsImFybSIsInRydCIsInB1c2giLCJ0cmVhdG1lbnRfbmFtZSIsIndpbmRvdyIsIl9fcmFua2luZ0NhbGxzIiwiZm4iLCJCZXlvbmRSNDAiLCJyYW5rUHJvYmFiaWxpdHlEYXRhIiwiYXJncyIsInJlc3VsdCIsImFwcGx5IiwiX19jb21wdXRlZFJhbmtzIiwiSlNPTiIsInBhcnNlIiwic3RyaW5naWZ5IiwiX19uZXR3b3JrRml0IiwicnVuTmV0d29ya01ldGFBbmFseXNpcyIsImNsaWNrIiwidXNlIiwidmlld3BvcnQiLCJpbmZvIiwic2V0VGltZW91dCIsImVycm9ycyIsImUiLCJtZXNzYWdlIiwiY29tcHV0ZWQiLCJyb3dzIiwiYWxsVGV4dENvbnRlbnRzIiwiciIsInJhbmtpbmdzIiwicm93IiwiZmluZCIsInRleHQiLCJ0cmltIiwic3RhcnRzV2l0aCIsInRvQ29udGFpbiIsInByb2JCZXN0IiwidG9GaXhlZCIsInByb2JXb3JzdCIsImRyYXduIiwiSVBEU2Vjb25kYXJ5UGxvdHMiLCJnZXRSYW5raW5nVmlldyIsImV4cGVjdGVkIiwicHJvYmFiaWxpdGllcyIsInRvRXF1YWwiLCJyYW5rUHJvYmFiaWxpdGllcyIsImN1bXVsYXRpdmUiLCJmb3JFYWNoIiwicCIsInRvQmVDbG9zZVRvIiwibWVhblJhbmsiLCJzdWNyYSIsImtleSIsImdlb21ldHJ5IiwiX19pcGRSYW5rR2VvbWV0cnkiLCJ0b0JlIiwibWFyayIsInByb2JhYmlsaXR5IiwicmFuayIsIk51bWJlciIsImlzRmluaXRlIiwieCIsInkiLCJhdHRhY2giLCJib2R5Iiwic2NyZWVuc2hvdCIsImNvbnRlbnRUeXBlIiwiYmVmb3JlIiwiZml0IiwiY291bnQiLCJzZXRWaWV3cG9ydFNpemUiLCJmdWxsUGFnZSIsInNuYXBzaG90cyIsIm1ha2UiLCJtYXRyaXgiLCJwcm9iYWJpbGl0eU1hdHJpeCIsInRyZWF0bWVudHMiLCJuU2ltdWxhdGlvbnMiLCJvbmUiLCJ0d28iLCJzZXRSYW5raW5nIiwicmVuZGVyUmFua2luZyIsInZpZXciLCJwbG90IiwidG9EYXRhVVJMIiwiYiIsIm1hcCIsIm5vdCIsIm9sZCIsInNlbGVjdE9wdGlvbiIsInJldmVyc2VkIiwib3JpZ2luYWwiLCJyZXZlcnNlIiwidG9CZUhpZGRlbiIsInRvQ29udGFpblRleHQiLCJ0b0hhdmVDb3VudCIsIl9fc3Vydml2YWxDYWxscyIsImRyYXciLCJQbG90cyIsImRyYXdTdXJ2aXZhbCIsImN1cnZlcyIsIm9wdGlvbnMiLCJjYWxsIiwiU2VlZGVkUk5HIiwid2l0aERldGVybWluaXNtIiwicnVuQW5hbHlzaXMiLCJ3YWl0Rm9yRnVuY3Rpb24iLCJyZXN1bHRzIiwicG9vbGVkIiwic3R1ZGllcyIsImV2ZXJ5IiwicyIsImVmZmVjdCIsInZhcmlhbmNlIiwiYWRkU3Vydml2YWxQbG90SW50ZXJhY3Rpdml0eSIsImNhbGxzIiwiZmlsdGVyIiwiYXQiLCJwbmciLCJzcGxpdCIsImRvd25sb2FkIiwid2FpdEZvckV2ZW50IiwiaGFzVGV4dCIsImZpbGUiLCJzdWdnZXN0ZWRGaWxlbmFtZSIsInRvTWF0Y2giLCJwYXRoIiwiQnVmZmVyIiwiZnJvbSIsImZpbGwiLCJydW5CYXllc2lhbiIsImJheWVzaWFuUmVzdWx0cyIsImNoYWlucyIsImJheWVzIiwiX19tY21jUmVmaXRzIiwicnVuIiwiQmF5ZXNpYW5NQ01DIiwicnVuTUNNQyIsImN0eCIsInNhdmUiLCJzZXRUcmFuc2Zvcm0iLCJjbGVhclJlY3QiLCJyZXN0b3JlIiwiX19jaGFuZ2VkSW5wdXQiLCJzY2hlZHVsZSIsInJlYXNvbnMiLCJjYXNlcyIsInRyZWF0bWVudDEiLCJ0cmVhdG1lbnQyIiwicmFua2luZ1ByZXJlcXVpc2l0ZSIsInJlYXNvbiIsInRvSGF2ZVRleHQiXSwic291cmNlcyI6WyJzZWNvbmRhcnktcGxvdC1maWRlbGl0eS5zcGVjLm1qcyJdLCJzb3VyY2VzQ29udGVudCI6WyJpbXBvcnQgeyB0ZXN0LCBleHBlY3QgfSBmcm9tICdAcGxheXdyaWdodC90ZXN0JztcclxuaW1wb3J0IHsgcmVhZEZpbGUgfSBmcm9tICdub2RlOmZzL3Byb21pc2VzJztcclxuXHJcbnRlc3QuZGVzY3JpYmUuY29uZmlndXJlKHsgbW9kZTogJ3BhcmFsbGVsJyB9KTtcclxuY29uc3QgQVBQX1VSTCA9ICcvSVBELU1ldGEtUHJvL2lwZC1tZXRhLXByby5odG1sJztcclxuYXN5bmMgZnVuY3Rpb24gaW5rKHBhZ2UsIGlkKSB7XHJcbiAgY29uc3QgY2FudmFzID0gcGFnZS5sb2NhdG9yKCcjJyArIGlkKTtcclxuICBhd2FpdCBleHBlY3QoY2FudmFzKS50b0JlVmlzaWJsZSgpO1xyXG4gIGF3YWl0IGV4cGVjdC5wb2xsKCgpID0+IGNhbnZhcy5ldmFsdWF0ZShjID0+IHtcclxuICAgIGlmICghYy53aWR0aCB8fCAhYy5oZWlnaHQpIHJldHVybiAwO1xyXG4gICAgY29uc3QgYSA9IGMuZ2V0Q29udGV4dCgnMmQnKS5nZXRJbWFnZURhdGEoMCwwLGMud2lkdGgsYy5oZWlnaHQpLmRhdGEsIHZhbHVlcyA9IG5ldyBTZXQoKTtcclxuICAgIGNvbnN0IHN0ZXAgPSBNYXRoLm1heCg0LCBNYXRoLmZsb29yKGEubGVuZ3RoIC8gODAwMCAvIDQpICogNCk7XHJcbiAgICBmb3IobGV0IGk9MDtpPGEubGVuZ3RoO2krPXN0ZXApIHZhbHVlcy5hZGQoYS5zbGljZShpLGkrNCkuam9pbignLCcpKTtcclxuICAgIHJldHVybiB2YWx1ZXMuc2l6ZTtcclxuICB9KSkudG9CZUdyZWF0ZXJUaGFuKDUpO1xyXG59XHJcbmFzeW5jIGZ1bmN0aW9uIG9wZW4ocGFnZSkge1xyXG4gIHBhZ2Uub24oJ2RpYWxvZycsZD0+ZC5kaXNtaXNzKCkpO1xyXG4gIGF3YWl0IHBhZ2UuZ290byhBUFBfVVJMLHt3YWl0VW50aWw6J2xvYWQnfSk7XHJcbn1cclxuYXN5bmMgZnVuY3Rpb24gbmV0d29yayhwYWdlKSB7XHJcbiAgYXdhaXQgcGFnZS5ldmFsdWF0ZSgoKSA9PiBsb2FkRXhhbXBsZURhdGEoJ25ldHdvcmtfYW50aWRlcHJlc3NhbnRzJykpO1xyXG4gIGF3YWl0IHBhZ2Uud2FpdEZvclRpbWVvdXQoMzAwKTtcclxuICBhd2FpdCBwYWdlLmV2YWx1YXRlKCgpID0+IHtcclxuICAgIGNvbnN0IHN0dWR5ID0gZG9jdW1lbnQuZ2V0RWxlbWVudEJ5SWQoJ3ZhclN0dWR5JykudmFsdWU7XHJcbiAgICBjb25zdCB0cmVhdG1lbnQgPSBkb2N1bWVudC5nZXRFbGVtZW50QnlJZCgndmFyVHJlYXRtZW50JykudmFsdWU7XHJcbiAgICBjb25zdCBvdXRjb21lID0gZG9jdW1lbnQuZ2V0RWxlbWVudEJ5SWQoJ3ZhckV2ZW50JykudmFsdWU7XHJcbiAgICBkb2N1bWVudC5nZXRFbGVtZW50QnlJZCgnb3V0Y29tZVR5cGUnKS52YWx1ZSA9ICdjb250aW51b3VzJztcclxuICAgIE9iamVjdC5hc3NpZ24oQVBQLmNvbmZpZywge291dGNvbWVUeXBlOidjb250aW51b3VzJyxzdHVkeVZhcjpzdHVkeSx0cmVhdG1lbnRWYXI6dHJlYXRtZW50LGV2ZW50VmFyOm91dGNvbWUsb3V0Y29tZVZhcjpvdXRjb21lfSk7XHJcbiAgICBBUFAuZGF0YSA9IFtdO1xyXG4gICAgY29uc3QgcGFpcnMgPSBbWydBJywnQicsLjRdLFsnQScsJ0MnLC44XSxbJ0EnLCdEJywxLjJdLFsnQicsJ0MnLC4zXSxbJ0InLCdEJywuOV0sWydDJywnRCcsLjRdXTtcclxuICAgIGZvcihsZXQgaj0wO2o8cGFpcnMubGVuZ3RoO2orKykgZm9yKGxldCByZXBlYXQ9MDtyZXBlYXQ8MjtyZXBlYXQrKykgZm9yKGxldCBhcm09MDthcm08Mjthcm0rKykgZm9yKGxldCBpPTA7aTwyMDtpKyspIHtcclxuICAgICAgY29uc3QgdHJ0PXBhaXJzW2pdW2FybV07XHJcbiAgICAgIEFQUC5kYXRhLnB1c2goe1tzdHVkeV06J1N5bnRoZXRpY18nK2orJ18nK3JlcGVhdCxbdHJlYXRtZW50XTp0cnQsdHJlYXRtZW50X25hbWU6dHJ0LFxyXG4gICAgICAgIFtvdXRjb21lXTooYXJtID8gcGFpcnNbal1bMl0gOiAwKStyZXBlYXQqLjErKGktOS41KSouNX0pO1xyXG4gICAgfVxyXG4gICAgd2luZG93Ll9fcmFua2luZ0NhbGxzPTA7XHJcbiAgICBjb25zdCBmbj1CZXlvbmRSNDAucmFua1Byb2JhYmlsaXR5RGF0YTtcclxuICAgIEJleW9uZFI0MC5yYW5rUHJvYmFiaWxpdHlEYXRhPWZ1bmN0aW9uKC4uLmFyZ3MpIHtcclxuICAgICAgd2luZG93Ll9fcmFua2luZ0NhbGxzKys7XHJcbiAgICAgIGNvbnN0IHJlc3VsdD1mbi5hcHBseSh0aGlzLGFyZ3MpO1xyXG4gICAgICB3aW5kb3cuX19jb21wdXRlZFJhbmtzPUpTT04ucGFyc2UoSlNPTi5zdHJpbmdpZnkocmVzdWx0KSk7XHJcbiAgICAgIHJldHVybiByZXN1bHQ7XHJcbiAgICB9O1xyXG4gICAgd2luZG93Ll9fbmV0d29ya0ZpdD1ydW5OZXR3b3JrTWV0YUFuYWx5c2lzKCk7XHJcbiAgfSk7XHJcbiAgYXdhaXQgcGFnZS5sb2NhdG9yKCcubmF2LXRhYltkYXRhLXBhbmVsPVwicmFua2luZ1wiXScpLmNsaWNrKCk7XHJcbn1cclxuZm9yKGNvbnN0IHdpZHRoIG9mIFsxMjgwLDM5MF0pIHtcclxuICB0ZXN0LmRlc2NyaWJlKGBTZWNvbmRhcnkgcGxvdCBmaWRlbGl0eSBhdCAke3dpZHRofXB4YCwoKT0+e1xyXG4gICAgdGVzdC51c2Uoe3ZpZXdwb3J0Ont3aWR0aCxoZWlnaHQ6OTAwfX0pO1xyXG4gICAgdGVzdCgnSVBEIHJhbmtpbmcgdGFibGUgYW5kIGJvdGggcGxvdHMgdXNlIGNvbXB1dGVkIHByb2JhYmlsaXRpZXMsIG5vdCBhIFNVQ1JBLXNoYXBlZCBpbGx1c3RyYXRpb24nLGFzeW5jKHtwYWdlfSxpbmZvKT0+e1xyXG4gICAgICB0ZXN0LnNldFRpbWVvdXQoNjUwMDApO1xyXG4gICAgICBjb25zdCBlcnJvcnM9W107cGFnZS5vbigncGFnZWVycm9yJyxlPT5lcnJvcnMucHVzaChlLm1lc3NhZ2UpKTtcclxuICAgICAgYXdhaXQgb3BlbihwYWdlKTthd2FpdCBuZXR3b3JrKHBhZ2UpO1xyXG4gICAgICBjb25zdCBjb21wdXRlZD1hd2FpdCBwYWdlLmV2YWx1YXRlKCgpPT5fX2NvbXB1dGVkUmFua3MpO1xyXG4gICAgICBjb25zdCByb3dzPWF3YWl0IHBhZ2UubG9jYXRvcignI3JhbmtpbmdUYWJsZUJvZHkgdHInKS5hbGxUZXh0Q29udGVudHMoKTtcclxuICAgICAgLy8gVGhpcyBhc3NlcnRpb24gZmFpbHMgb24gdGhlIG9sZCByZWFsIFVJLCB3aG9zZSBiZXN0L3dvcnN0IHBlcmNlbnRhZ2VzXHJcbiAgICAgIC8vIHdlcmUgaW52ZW50ZWQgZnJvbSB0aGUgdHJlYXRtZW50J3MgcG9zaXRpb24gaW4gdGhlIHNvcnRlZCBsaXN0LlxyXG4gICAgICBmb3IoY29uc3QgciBvZiBjb21wdXRlZC5yYW5raW5ncykge1xyXG4gICAgICAgIGNvbnN0IHJvdz1yb3dzLmZpbmQodGV4dD0+dGV4dC50cmltKCkuc3RhcnRzV2l0aChyLnRyZWF0bWVudCkpO1xyXG4gICAgICAgIGV4cGVjdChyb3cpLnRvQ29udGFpbigoMTAwKnIucHJvYkJlc3QpLnRvRml4ZWQoMSkrJyUnKTtcclxuICAgICAgICBleHBlY3Qocm93KS50b0NvbnRhaW4oKDEwMCpyLnByb2JXb3JzdCkudG9GaXhlZCgxKSsnJScpO1xyXG4gICAgICB9XHJcbiAgICAgIGF3YWl0IGluayhwYWdlLCdyYW5rb2dyYW1QbG90Jyk7YXdhaXQgaW5rKHBhZ2UsJ2N1bXVsYXRpdmVSYW5rUGxvdCcpO1xyXG4gICAgICBjb25zdCBkcmF3bj1hd2FpdCBwYWdlLmV2YWx1YXRlKCgpPT5JUERTZWNvbmRhcnlQbG90cy5nZXRSYW5raW5nVmlldygpKTtcclxuICAgICAgZm9yKGNvbnN0IHJvdyBvZiBkcmF3bi5yb3dzKSB7XHJcbiAgICAgICAgY29uc3QgZXhwZWN0ZWQ9Y29tcHV0ZWQucmFua2luZ3MuZmluZChyPT5yLnRyZWF0bWVudD09PXJvdy50cmVhdG1lbnQpO1xyXG4gICAgICAgIGV4cGVjdChyb3cucHJvYmFiaWxpdGllcykudG9FcXVhbChleHBlY3RlZC5yYW5rUHJvYmFiaWxpdGllcyk7XHJcbiAgICAgICAgbGV0IGN1bXVsYXRpdmU9MDtcclxuICAgICAgICByb3cucHJvYmFiaWxpdGllcy5mb3JFYWNoKChwLGkpPT57Y3VtdWxhdGl2ZSs9cDtleHBlY3Qocm93LmN1bXVsYXRpdmVbaV0pLnRvQmVDbG9zZVRvKGN1bXVsYXRpdmUsMTIpO30pO1xyXG4gICAgICAgIGV4cGVjdChyb3cubWVhblJhbmspLnRvQmVDbG9zZVRvKGV4cGVjdGVkLm1lYW5SYW5rLDEyKTtcclxuICAgICAgICBleHBlY3Qocm93LnN1Y3JhKS50b0JlQ2xvc2VUbyhleHBlY3RlZC5zdWNyYSwxMik7XHJcbiAgICAgIH1cclxuICAgICAgZm9yIChjb25zdCBbaWQsIGtleV0gb2YgW1sncmFua29ncmFtUGxvdCcsJ3Byb2JhYmlsaXRpZXMnXSxbJ2N1bXVsYXRpdmVSYW5rUGxvdCcsJ2N1bXVsYXRpdmUnXV0pIHtcclxuICAgICAgICBjb25zdCBnZW9tZXRyeSA9IGF3YWl0IHBhZ2UubG9jYXRvcignIycraWQpLmV2YWx1YXRlKGM9PmMuX19pcGRSYW5rR2VvbWV0cnkpO1xyXG4gICAgICAgIGV4cGVjdChnZW9tZXRyeS5sZW5ndGgpLnRvQmUoZHJhd24ucm93cy5sZW5ndGggKiogMik7XHJcbiAgICAgICAgZm9yIChjb25zdCBtYXJrIG9mIGdlb21ldHJ5KSB7XHJcbiAgICAgICAgICBjb25zdCByb3c9ZHJhd24ucm93cy5maW5kKHI9PnIudHJlYXRtZW50PT09bWFyay50cmVhdG1lbnQpO1xyXG4gICAgICAgICAgZXhwZWN0KG1hcmsucHJvYmFiaWxpdHkpLnRvQmVDbG9zZVRvKHJvd1trZXldW21hcmsucmFuay0xXSwxMik7XHJcbiAgICAgICAgICBleHBlY3QoTnVtYmVyLmlzRmluaXRlKG1hcmsueCkgJiYgTnVtYmVyLmlzRmluaXRlKG1hcmsueSkpLnRvQmUodHJ1ZSk7XHJcbiAgICAgICAgfVxyXG4gICAgICAgIGF3YWl0IGluZm8uYXR0YWNoKGlkKyctdmlzaWJsZScsIHtib2R5OmF3YWl0IHBhZ2UubG9jYXRvcignIycraWQpLnNjcmVlbnNob3QoKSxjb250ZW50VHlwZTonaW1hZ2UvcG5nJ30pO1xyXG4gICAgICB9XHJcbiAgICAgIGNvbnN0IGJlZm9yZT1hd2FpdCBwYWdlLmV2YWx1YXRlKCgpPT5KU09OLnN0cmluZ2lmeSh7Zml0Ol9fbmV0d29ya0ZpdCxjb21wdXRlZDpfX2NvbXB1dGVkUmFua3MsZGF0YTpBUFAuZGF0YSxjb25maWc6QVBQLmNvbmZpZ30pKTtcclxuICAgICAgY29uc3QgY291bnQ9YXdhaXQgcGFnZS5ldmFsdWF0ZSgoKT0+X19yYW5raW5nQ2FsbHMpO1xyXG4gICAgICBhd2FpdCBwYWdlLmxvY2F0b3IoJy5uYXYtdGFiW2RhdGEtcGFuZWw9XCJkYXRhXCJdJykuY2xpY2soKTtcclxuICAgICAgYXdhaXQgcGFnZS5sb2NhdG9yKCcubmF2LXRhYltkYXRhLXBhbmVsPVwicmFua2luZ1wiXScpLmNsaWNrKCk7XHJcbiAgICAgIGF3YWl0IHBhZ2Uuc2V0Vmlld3BvcnRTaXplKHt3aWR0aDp3aWR0aCs4MCxoZWlnaHQ6OTIwfSk7XHJcbiAgICAgIGF3YWl0IHBhZ2Uud2FpdEZvclRpbWVvdXQoMjUwKTtcclxuICAgICAgYXdhaXQgaW5rKHBhZ2UsJ3JhbmtvZ3JhbVBsb3QnKTthd2FpdCBpbmsocGFnZSwnY3VtdWxhdGl2ZVJhbmtQbG90Jyk7XHJcbiAgICAgIGV4cGVjdChhd2FpdCBwYWdlLmV2YWx1YXRlKCgpPT5fX3JhbmtpbmdDYWxscykpLnRvQmUoY291bnQpO1xyXG4gICAgICBleHBlY3QoYXdhaXQgcGFnZS5ldmFsdWF0ZSgoKT0+SlNPTi5zdHJpbmdpZnkoe2ZpdDpfX25ldHdvcmtGaXQsY29tcHV0ZWQ6X19jb21wdXRlZFJhbmtzLGRhdGE6QVBQLmRhdGEsY29uZmlnOkFQUC5jb25maWd9KSkpLnRvQmUoYmVmb3JlKTtcclxuICAgICAgZXhwZWN0KGVycm9ycykudG9FcXVhbChbXSk7XHJcbiAgICAgIGF3YWl0IGluZm8uYXR0YWNoKCdjb21wdXRlZC1yYW5raW5nJyx7Ym9keTphd2FpdCBwYWdlLnNjcmVlbnNob3Qoe2Z1bGxQYWdlOnRydWV9KSxjb250ZW50VHlwZTonaW1hZ2UvcG5nJ30pO1xyXG4gICAgfSk7XHJcbiAgICB0ZXN0KCdJUEQgZXF1YWwgU1VDUkFzIGRvIG5vdCBjb2xsYXBzZSBkaXN0aW5jdCByYW5rIGRpc3RyaWJ1dGlvbnMgaW50byBpZGVudGljYWwgcGxvdHMnLGFzeW5jKHtwYWdlfSk9PntcclxuICAgICAgYXdhaXQgb3BlbihwYWdlKTtcclxuICAgICAgYXdhaXQgcGFnZS5sb2NhdG9yKCcubmF2LXRhYltkYXRhLXBhbmVsPVwicmFua2luZ1wiXScpLmNsaWNrKCk7XHJcbiAgICAgIGNvbnN0IHNuYXBzaG90cz1hd2FpdCBwYWdlLmV2YWx1YXRlKCgpPT57XHJcbiAgICAgICAgY29uc3QgbWFrZT1tYXRyaXg9Pih7cHJvYmFiaWxpdHlNYXRyaXg6e3RyZWF0bWVudHM6WydBJywnQicsJ0MnXSxtYXRyaXh9LG5TaW11bGF0aW9uczoxMDB9KTtcclxuICAgICAgICBjb25zdCBvbmU9bWFrZShbWy41LDAsLjVdLFswLDEsMF0sWy41LDAsLjVdXSk7XHJcbiAgICAgICAgY29uc3QgdHdvPW1ha2UoW1suMjUsLjUsLjI1XSxbLjUsMCwuNV0sWy4yNSwuNSwuMjVdXSk7XHJcbiAgICAgICAgSVBEU2Vjb25kYXJ5UGxvdHMuc2V0UmFua2luZyhvbmUpO0lQRFNlY29uZGFyeVBsb3RzLnJlbmRlclJhbmtpbmcoKTtcclxuICAgICAgICBjb25zdCBhPXt2aWV3OklQRFNlY29uZGFyeVBsb3RzLmdldFJhbmtpbmdWaWV3KCkscGxvdDpkb2N1bWVudC5nZXRFbGVtZW50QnlJZCgncmFua29ncmFtUGxvdCcpLnRvRGF0YVVSTCgpfTtcclxuICAgICAgICBJUERTZWNvbmRhcnlQbG90cy5zZXRSYW5raW5nKHR3byk7SVBEU2Vjb25kYXJ5UGxvdHMucmVuZGVyUmFua2luZygpO1xyXG4gICAgICAgIHJldHVybiB7YSxiOnt2aWV3OklQRFNlY29uZGFyeVBsb3RzLmdldFJhbmtpbmdWaWV3KCkscGxvdDpkb2N1bWVudC5nZXRFbGVtZW50QnlJZCgncmFua29ncmFtUGxvdCcpLnRvRGF0YVVSTCgpfX07XHJcbiAgICAgIH0pO1xyXG4gICAgICBleHBlY3Qoc25hcHNob3RzLmEudmlldy5yb3dzLm1hcChyPT5yLnN1Y3JhKSkudG9FcXVhbChzbmFwc2hvdHMuYi52aWV3LnJvd3MubWFwKHI9PnIuc3VjcmEpKTtcclxuICAgICAgZXhwZWN0KHNuYXBzaG90cy5hLnBsb3QpLm5vdC50b0JlKHNuYXBzaG90cy5iLnBsb3QpO1xyXG4gICAgICBhd2FpdCBpbmsocGFnZSwnY3VtdWxhdGl2ZVJhbmtQbG90Jyk7XHJcbiAgICB9KTtcclxuICAgIHRlc3QoJ0lQRCByYW5rIGRpcmVjdGlvbiByZXZlcnNlcyBhY3R1YWwgZGlzdHJpYnV0aW9ucyB3aXRob3V0IHJlZml0dGluZzsgaW52YWxpZCBpbnB1dCBjYW5ub3QgcmV0YWluIG9sZCBjdXJ2ZXMnLGFzeW5jKHtwYWdlfSk9PntcclxuICAgICAgYXdhaXQgb3BlbihwYWdlKTthd2FpdCBuZXR3b3JrKHBhZ2UpO1xyXG4gICAgICBjb25zdCBvbGQ9YXdhaXQgcGFnZS5ldmFsdWF0ZSgoKT0+SVBEU2Vjb25kYXJ5UGxvdHMuZ2V0UmFua2luZ1ZpZXcoKSk7XHJcbiAgICAgIGNvbnN0IGNvdW50PWF3YWl0IHBhZ2UuZXZhbHVhdGUoKCk9Pl9fcmFua2luZ0NhbGxzKTtcclxuICAgICAgYXdhaXQgcGFnZS5sb2NhdG9yKCcjaXBkUmFua0RpcmVjdGlvbicpLnNlbGVjdE9wdGlvbignbG93ZXInKTtcclxuICAgICAgY29uc3QgcmV2ZXJzZWQ9YXdhaXQgcGFnZS5ldmFsdWF0ZSgoKT0+SVBEU2Vjb25kYXJ5UGxvdHMuZ2V0UmFua2luZ1ZpZXcoKSk7XHJcbiAgICAgIGZvcihjb25zdCByb3cgb2YgcmV2ZXJzZWQucm93cykge1xyXG4gICAgICAgIGNvbnN0IG9yaWdpbmFsPW9sZC5yb3dzLmZpbmQocj0+ci50cmVhdG1lbnQ9PT1yb3cudHJlYXRtZW50KTtcclxuICAgICAgICBleHBlY3Qocm93LnByb2JhYmlsaXRpZXMpLnRvRXF1YWwob3JpZ2luYWwucHJvYmFiaWxpdGllcy5zbGljZSgpLnJldmVyc2UoKSk7XHJcbiAgICAgICAgZXhwZWN0KHJvdy5zdWNyYSkudG9CZUNsb3NlVG8oMS1vcmlnaW5hbC5zdWNyYSwxMik7XHJcbiAgICAgIH1cclxuICAgICAgZXhwZWN0KGF3YWl0IHBhZ2UuZXZhbHVhdGUoKCk9Pl9fcmFua2luZ0NhbGxzKSkudG9CZShjb3VudCk7XHJcbiAgICAgIGF3YWl0IHBhZ2UuZXZhbHVhdGUoKCk9PklQRFNlY29uZGFyeVBsb3RzLnNldFJhbmtpbmcoe3Byb2JhYmlsaXR5TWF0cml4Ont0cmVhdG1lbnRzOlsnQScsJ0InXSxtYXRyaXg6W1suOSwuOV0sWy4xLC4xXV19fSkpO1xyXG4gICAgICBhd2FpdCBleHBlY3QocGFnZS5sb2NhdG9yKCcjcmFua29ncmFtUGxvdCcpKS50b0JlSGlkZGVuKCk7XHJcbiAgICAgIGF3YWl0IGV4cGVjdChwYWdlLmxvY2F0b3IoJyNjdW11bGF0aXZlUmFua1Bsb3QnKSkudG9CZUhpZGRlbigpO1xyXG4gICAgICBhd2FpdCBleHBlY3QocGFnZS5sb2NhdG9yKCcjaXBkUmFua2luZ1N0YXR1cycpKS50b0NvbnRhaW5UZXh0KCd2YWxpZCByYW5rLXByb2JhYmlsaXR5IG1hdHJpeCcpO1xyXG4gICAgICBhd2FpdCBleHBlY3QocGFnZS5sb2NhdG9yKCcjcmFua2luZ1RhYmxlQm9keSB0cicpKS50b0hhdmVDb3VudCgwKTtcclxuICAgIH0pO1xyXG4gICAgdGVzdCgnSVBEIHN1cnZpdmFsIHpvb20gZGlzcGxheXMgdGhlIHNhbWUgY29tcHV0ZWQgY3VydmVzIGFuZCBleHBvcnRzIGEgcmVhbCBQTkcnLGFzeW5jKHtwYWdlfSxpbmZvKT0+e1xyXG4gICAgICB0ZXN0LnNldFRpbWVvdXQoNjUwMDApO1xyXG4gICAgICBjb25zdCBlcnJvcnM9W107cGFnZS5vbigncGFnZWVycm9yJyxlPT5lcnJvcnMucHVzaChlLm1lc3NhZ2UpKTtcclxuICAgICAgYXdhaXQgb3BlbihwYWdlKTtcclxuICAgICAgYXdhaXQgcGFnZS5ldmFsdWF0ZSgoKT0+e1xyXG4gICAgICAgIHdpbmRvdy5fX3N1cnZpdmFsQ2FsbHM9W107XHJcbiAgICAgICAgY29uc3QgZHJhdz1QbG90cy5kcmF3U3Vydml2YWw7XHJcbiAgICAgICAgUGxvdHMuZHJhd1N1cnZpdmFsPWZ1bmN0aW9uKGNhbnZhcyxjdXJ2ZXMsb3B0aW9ucyl7XHJcbiAgICAgICAgICB3aW5kb3cuX19zdXJ2aXZhbENhbGxzLnB1c2goe2lkOmNhbnZhcy5pZCxjdXJ2ZXM6SlNPTi5wYXJzZShKU09OLnN0cmluZ2lmeShjdXJ2ZXMpKX0pO1xyXG4gICAgICAgICAgcmV0dXJuIGRyYXcuY2FsbCh0aGlzLGNhbnZhcyxjdXJ2ZXMsb3B0aW9ucyk7XHJcbiAgICAgICAgfTtcclxuICAgICAgICAvLyBVbnNlZWRlZCBNYXRoLnJhbmRvbSBjYW4gbGVhdmUgYSBzdHVkeSB3aXRoIGEgbm9uLWVzdGltYWJsZSBlZmZlY3QgKGxhbmUgY2k1MTUpO1xyXG4gICAgICAgIC8vIHRoaXMgdGVzdCBpcyBhYm91dCBhIFZBTElEIGFuYWx5c2lzLCBzbyBkcmF3IGEgZml4ZWQgZGF0YXNldCB3aXRoIHRoZSBwYWdlJ3MgU2VlZGVkUk5HLlxyXG4gICAgICAgIFNlZWRlZFJORy53aXRoRGV0ZXJtaW5pc20oNywoKT0+bG9hZEV4YW1wbGVEYXRhKCdzdXJ2aXZhbCcpKTtcclxuICAgICAgfSk7XHJcbiAgICAgIGF3YWl0IHBhZ2Uud2FpdEZvclRpbWVvdXQoMzAwKTthd2FpdCBwYWdlLmV2YWx1YXRlKCgpPT5ydW5BbmFseXNpcygpKTtcclxuICAgICAgYXdhaXQgcGFnZS53YWl0Rm9yRnVuY3Rpb24oKCk9PiEhQVBQLnJlc3VsdHM/LnBvb2xlZCk7XHJcbiAgICAgIGV4cGVjdChhd2FpdCBwYWdlLmV2YWx1YXRlKCgpPT5OdW1iZXIuaXNGaW5pdGUoQVBQLnJlc3VsdHMucG9vbGVkLnBvb2xlZCkmJkFQUC5yZXN1bHRzLnN0dWRpZXMuZXZlcnkocz0+XHJcbiAgICAgICAgTnVtYmVyLmlzRmluaXRlKHMuZWZmZWN0KSYmTnVtYmVyLmlzRmluaXRlKHMudmFyaWFuY2UpJiZzLnZhcmlhbmNlPjApKSxcclxuICAgICAgICAncHJlY29uZGl0aW9uOiB0aGUgc2VlZGVkIGV4YW1wbGUgZ2l2ZXMgZXZlcnkgc3R1ZHkgYW4gZXN0aW1hYmxlIGVmZmVjdCcpLnRvQmUodHJ1ZSk7XHJcbiAgICAgIGF3YWl0IHBhZ2UubG9jYXRvcignLm5hdi10YWJbZGF0YS1wYW5lbD1cInJlc3VsdHNcIl0nKS5jbGljaygpO1xyXG4gICAgICBhd2FpdCBpbmsocGFnZSwnc3Vydml2YWxQbG90Jyk7XHJcbiAgICAgIGNvbnN0IGJlZm9yZT1hd2FpdCBwYWdlLmV2YWx1YXRlKCgpPT5KU09OLnN0cmluZ2lmeSh7ZGF0YTpBUFAuZGF0YSxyZXN1bHRzOkFQUC5yZXN1bHRzLGNvbmZpZzpBUFAuY29uZmlnfSkpO1xyXG4gICAgICAvLyBFeGVyY2lzZSB0aGUgc2hpcHBlZCB6b29tIGVudHJ5IHBvaW50IGFzIHdlbGwgYXMgaXRzIGF1dG9tYXRpYyBiaW5kaW5nLlxyXG4gICAgICBhd2FpdCBwYWdlLmV2YWx1YXRlKCgpPT5hZGRTdXJ2aXZhbFBsb3RJbnRlcmFjdGl2aXR5KCkpO1xyXG4gICAgICBhd2FpdCBwYWdlLmxvY2F0b3IoJyNzdXJ2aXZhbFBsb3QnKS5jbGljaygpO1xyXG4gICAgICBhd2FpdCBleHBlY3QocGFnZS5sb2NhdG9yKCcjc3Vydml2YWxQbG90TGFyZ2UnKSkudG9IYXZlQ291bnQoMSk7XHJcbiAgICAgIGF3YWl0IGluayhwYWdlLCdzdXJ2aXZhbFBsb3RMYXJnZScpO1xyXG4gICAgICBjb25zdCBjYWxscz1hd2FpdCBwYWdlLmV2YWx1YXRlKCgpPT5fX3N1cnZpdmFsQ2FsbHMpO1xyXG4gICAgICBleHBlY3QoY2FsbHMuZmlsdGVyKHg9PnguaWQ9PT0nc3Vydml2YWxQbG90TGFyZ2UnKS5hdCgtMSkuY3VydmVzKS50b0VxdWFsKGNhbGxzLmZpbHRlcih4PT54LmlkPT09J3N1cnZpdmFsUGxvdCcpLmF0KC0xKS5jdXJ2ZXMpO1xyXG4gICAgICBjb25zdCBwbmc9YXdhaXQgcGFnZS5sb2NhdG9yKCcjc3Vydml2YWxQbG90TGFyZ2UnKS5ldmFsdWF0ZShjPT5jLnRvRGF0YVVSTCgnaW1hZ2UvcG5nJykuc3BsaXQoJywnKVsxXSk7XHJcbiAgICAgIGNvbnN0IGRvd25sb2FkPXBhZ2Uud2FpdEZvckV2ZW50KCdkb3dubG9hZCcpO1xyXG4gICAgICBhd2FpdCBwYWdlLmxvY2F0b3IoJyNpcGRTdXJ2aXZhbFpvb20gYnV0dG9uJykuZmlsdGVyKHtoYXNUZXh0OidEb3dubG9hZCBQTkcnfSkuY2xpY2soKTtcclxuICAgICAgY29uc3QgZmlsZT1hd2FpdCBkb3dubG9hZDtcclxuICAgICAgZXhwZWN0KGZpbGUuc3VnZ2VzdGVkRmlsZW5hbWUoKSkudG9NYXRjaCgvc3Vydml2YWwuKlxcLnBuZyQvKTtcclxuICAgICAgZXhwZWN0KGF3YWl0IHJlYWRGaWxlKGF3YWl0IGZpbGUucGF0aCgpKSkudG9FcXVhbChCdWZmZXIuZnJvbShwbmcsJ2Jhc2U2NCcpKTtcclxuICAgICAgYXdhaXQgcGFnZS5zZXRWaWV3cG9ydFNpemUoe3dpZHRoOndpZHRoKzYwLGhlaWdodDo5NjB9KTthd2FpdCBpbmsocGFnZSwnc3Vydml2YWxQbG90TGFyZ2UnKTtcclxuICAgICAgZXhwZWN0KGF3YWl0IHBhZ2UuZXZhbHVhdGUoKCk9PkpTT04uc3RyaW5naWZ5KHtkYXRhOkFQUC5kYXRhLHJlc3VsdHM6QVBQLnJlc3VsdHMsY29uZmlnOkFQUC5jb25maWd9KSkpLnRvQmUoYmVmb3JlKTtcclxuICAgICAgZXhwZWN0KGVycm9ycykudG9FcXVhbChbXSk7XHJcbiAgICAgIGF3YWl0IGluZm8uYXR0YWNoKCdzdXJ2aXZhbC16b29tJyx7Ym9keTphd2FpdCBwYWdlLnNjcmVlbnNob3QoKSxjb250ZW50VHlwZTonaW1hZ2UvcG5nJ30pO1xyXG4gICAgfSk7XHJcbiAgICB0ZXN0KCdJUEQgQmF5ZXNpYW4gdHJhY2UgYW5kIGRlbnNpdHkgcmVwYWludCBmcm9tIGV4aXN0aW5nIHNhbXBsZXMsIHdpdGhvdXQgcmVydW5uaW5nIE1DTUMnLGFzeW5jKHtwYWdlfSk9PntcclxuICAgICAgdGVzdC5zZXRUaW1lb3V0KDY1MDAwKTtcclxuICAgICAgYXdhaXQgb3BlbihwYWdlKTthd2FpdCBwYWdlLmV2YWx1YXRlKCgpPT5sb2FkRXhhbXBsZURhdGEoJ2NvbnRpbnVvdXMnKSk7XHJcbiAgICAgIGF3YWl0IHBhZ2Uud2FpdEZvclRpbWVvdXQoMzAwKTthd2FpdCBwYWdlLmV2YWx1YXRlKCgpPT5ydW5BbmFseXNpcygpKTtcclxuICAgICAgYXdhaXQgcGFnZS53YWl0Rm9yRnVuY3Rpb24oKCk9PiEhQVBQLnJlc3VsdHM/LnBvb2xlZCk7XHJcbiAgICAgIGF3YWl0IHBhZ2UubG9jYXRvcignLm5hdi10YWJbZGF0YS1wYW5lbD1cImJheWVzaWFuXCJdJykuY2xpY2soKTtcclxuICAgICAgYXdhaXQgcGFnZS5sb2NhdG9yKCcjbWNtY0l0ZXInKS5maWxsKCc1MDAnKTthd2FpdCBwYWdlLmxvY2F0b3IoJyNtY21jQnVybmluJykuZmlsbCgnMTAwJyk7XHJcbiAgICAgIGF3YWl0IHBhZ2UubG9jYXRvcignI21jbWNDaGFpbnMnKS5zZWxlY3RPcHRpb24oJzInKTtcclxuICAgICAgYXdhaXQgcGFnZS5ldmFsdWF0ZSgoKT0+cnVuQmF5ZXNpYW4oKSk7XHJcbiAgICAgIGF3YWl0IHBhZ2Uud2FpdEZvckZ1bmN0aW9uKCgpPT4hIUFQUC5iYXllc2lhblJlc3VsdHM/LmNoYWlucyk7XHJcbiAgICAgIGF3YWl0IGluayhwYWdlLCd0cmFjZVBsb3QnKTthd2FpdCBpbmsocGFnZSwncG9zdGVyaW9yUGxvdCcpO1xyXG4gICAgICBjb25zdCBiZWZvcmU9YXdhaXQgcGFnZS5ldmFsdWF0ZSgoKT0+SlNPTi5zdHJpbmdpZnkoe3Jlc3VsdHM6QVBQLnJlc3VsdHMsYmF5ZXM6QVBQLmJheWVzaWFuUmVzdWx0cyxjb25maWc6QVBQLmNvbmZpZ30pKTtcclxuICAgICAgYXdhaXQgcGFnZS5ldmFsdWF0ZSgoKT0+e1xyXG4gICAgICAgIHdpbmRvdy5fX21jbWNSZWZpdHM9MDtcclxuICAgICAgICBjb25zdCBydW49QmF5ZXNpYW5NQ01DLnJ1bk1DTUM7XHJcbiAgICAgICAgQmF5ZXNpYW5NQ01DLnJ1bk1DTUM9ZnVuY3Rpb24oLi4uYXJncyl7d2luZG93Ll9fbWNtY1JlZml0cysrO3JldHVybiBydW4uYXBwbHkodGhpcyxhcmdzKTt9O1xyXG4gICAgICAgIGZvcihjb25zdCBpZCBvZiBbJ3RyYWNlUGxvdCcsJ3Bvc3RlcmlvclBsb3QnXSkge1xyXG4gICAgICAgICAgY29uc3QgYz1kb2N1bWVudC5nZXRFbGVtZW50QnlJZChpZCksY3R4PWMuZ2V0Q29udGV4dCgnMmQnKTtjdHguc2F2ZSgpO2N0eC5zZXRUcmFuc2Zvcm0oMSwwLDAsMSwwLDApO2N0eC5jbGVhclJlY3QoMCwwLGMud2lkdGgsYy5oZWlnaHQpO2N0eC5yZXN0b3JlKCk7XHJcbiAgICAgICAgfVxyXG4gICAgICB9KTtcclxuICAgICAgYXdhaXQgcGFnZS5sb2NhdG9yKCcubmF2LXRhYltkYXRhLXBhbmVsPVwiZGF0YVwiXScpLmNsaWNrKCk7YXdhaXQgcGFnZS5sb2NhdG9yKCcubmF2LXRhYltkYXRhLXBhbmVsPVwiYmF5ZXNpYW5cIl0nKS5jbGljaygpO1xyXG4gICAgICBhd2FpdCBwYWdlLnNldFZpZXdwb3J0U2l6ZSh7d2lkdGg6d2lkdGgrNTAsaGVpZ2h0OjkzMH0pO1xyXG4gICAgICBhd2FpdCBpbmsocGFnZSwndHJhY2VQbG90Jyk7YXdhaXQgaW5rKHBhZ2UsJ3Bvc3RlcmlvclBsb3QnKTtcclxuICAgICAgZXhwZWN0KGF3YWl0IHBhZ2UuZXZhbHVhdGUoKCk9Pl9fbWNtY1JlZml0cykpLnRvQmUoMCk7XHJcbiAgICAgIGV4cGVjdChhd2FpdCBwYWdlLmV2YWx1YXRlKCgpPT5KU09OLnN0cmluZ2lmeSh7cmVzdWx0czpBUFAucmVzdWx0cyxiYXllczpBUFAuYmF5ZXNpYW5SZXN1bHRzLGNvbmZpZzpBUFAuY29uZmlnfSkpKS50b0JlKGJlZm9yZSk7XHJcbiAgICAgIGF3YWl0IHBhZ2UuZXZhbHVhdGUoKCk9PntBUFAuZGF0YVswXS5fX2NoYW5nZWRJbnB1dD0xO0lQRFNlY29uZGFyeVBsb3RzLnNjaGVkdWxlKCk7fSk7XHJcbiAgICAgIGF3YWl0IGV4cGVjdChwYWdlLmxvY2F0b3IoJyN0cmFjZVBsb3QnKSkudG9CZUhpZGRlbigpO1xyXG4gICAgICBhd2FpdCBleHBlY3QocGFnZS5sb2NhdG9yKCcjcG9zdGVyaW9yUGxvdCcpKS50b0JlSGlkZGVuKCk7XHJcbiAgICAgIGF3YWl0IGV4cGVjdChwYWdlLmxvY2F0b3IoJyNpcGRCYXllc2lhblBsb3RTdGF0dXMnKSkudG9Db250YWluVGV4dCgnY2hhbmdlZCcpO1xyXG4gICAgICBleHBlY3QoYXdhaXQgcGFnZS5ldmFsdWF0ZSgoKT0+X19tY21jUmVmaXRzKSkudG9CZSgwKTtcclxuICAgIH0pO1xyXG4gICAgdGVzdCgnSVBEIHJhbmtpbmcgY2xlYXJzIG9uIGNoYW5nZWQgaW5wdXQgcmF0aGVyIHRoYW4gcmV0YWluaW5nIHRoZSBwcmV2aW91cyBkYXRhJyxhc3luYyh7cGFnZX0pPT57XHJcbiAgICAgIGF3YWl0IG9wZW4ocGFnZSk7YXdhaXQgbmV0d29yayhwYWdlKTtcclxuICAgICAgYXdhaXQgcGFnZS5ldmFsdWF0ZSgoKT0+e0FQUC5kYXRhWzBdLl9fY2hhbmdlZElucHV0PTE7SVBEU2Vjb25kYXJ5UGxvdHMuc2NoZWR1bGUoKTt9KTtcclxuICAgICAgYXdhaXQgZXhwZWN0KHBhZ2UubG9jYXRvcignI3JhbmtvZ3JhbVBsb3QnKSkudG9CZUhpZGRlbigpO1xyXG4gICAgICBhd2FpdCBleHBlY3QocGFnZS5sb2NhdG9yKCcjY3VtdWxhdGl2ZVJhbmtQbG90JykpLnRvQmVIaWRkZW4oKTtcclxuICAgICAgYXdhaXQgZXhwZWN0KHBhZ2UubG9jYXRvcignI3JhbmtpbmdUYWJsZUJvZHkgdHInKSkudG9IYXZlQ291bnQoMCk7XHJcbiAgICAgIGF3YWl0IGV4cGVjdChwYWdlLmxvY2F0b3IoJyNpcGRSYW5raW5nU3RhdHVzJykpLnRvQ29udGFpblRleHQoJ0lucHV0IGRhdGEgY2hhbmdlZCcpO1xyXG4gICAgfSk7XHJcbiAgICB0ZXN0KCdJUEQgdW5zdXBwb3J0ZWQgbmV0d29ya3MgbmV2ZXIgcmVjZWl2ZSBzdWJzdGl0dXRlIHJhbmtpbmcgY3VydmVzJyxhc3luYyh7cGFnZX0pPT57XHJcbiAgICAgIGF3YWl0IG9wZW4ocGFnZSk7YXdhaXQgcGFnZS5sb2NhdG9yKCcubmF2LXRhYltkYXRhLXBhbmVsPVwicmFua2luZ1wiXScpLmNsaWNrKCk7XHJcbiAgICAgIGNvbnN0IHJlYXNvbnM9YXdhaXQgcGFnZS5ldmFsdWF0ZSgoKT0+e1xyXG4gICAgICAgIGNvbnN0IGNhc2VzPVtcclxuICAgICAgICAgIFtbe3N0dWR5OidTMScsdHJlYXRtZW50MTonQScsdHJlYXRtZW50MjonQid9LHtzdHVkeTonUzInLHRyZWF0bWVudDE6J0MnLHRyZWF0bWVudDI6J0QnfV0sWydBJywnQicsJ0MnLCdEJ10sJ2NvbnRpbnVvdXMnXSxcclxuICAgICAgICAgIFtbe3N0dWR5OidNdWx0aScsdHJlYXRtZW50MTonQScsdHJlYXRtZW50MjonQid9LHtzdHVkeTonTXVsdGknLHRyZWF0bWVudDE6J0EnLHRyZWF0bWVudDI6J0MnfV0sWydBJywnQicsJ0MnXSwnYmluYXJ5J10sXHJcbiAgICAgICAgICBbW3tzdHVkeTonUzEnLHRyZWF0bWVudDE6J0EnLHRyZWF0bWVudDI6J0InfV0sWydBJywnQiddLCdzdXJ2aXZhbCddXHJcbiAgICAgICAgXTtcclxuICAgICAgICByZXR1cm4gY2FzZXMubWFwKGM9PklQRFNlY29uZGFyeVBsb3RzLnJhbmtpbmdQcmVyZXF1aXNpdGUoLi4uYykpO1xyXG4gICAgICB9KTtcclxuICAgICAgZXhwZWN0KHJlYXNvbnNbMF0pLnRvQ29udGFpbignZGlzY29ubmVjdGVkJyk7ZXhwZWN0KHJlYXNvbnNbMV0pLnRvQ29udGFpbignbXVsdGktYXJtJyk7ZXhwZWN0KHJlYXNvbnNbMl0pLnRvQ29udGFpbignc3Vydml2YWwnKTtcclxuICAgICAgZm9yKGNvbnN0IHJlYXNvbiBvZiByZWFzb25zKSB7XHJcbiAgICAgICAgYXdhaXQgcGFnZS5ldmFsdWF0ZShyZWFzb249PklQRFNlY29uZGFyeVBsb3RzLnNldFJhbmtpbmcobnVsbCxyZWFzb24pLHJlYXNvbik7XHJcbiAgICAgICAgYXdhaXQgZXhwZWN0KHBhZ2UubG9jYXRvcignI3JhbmtvZ3JhbVBsb3QnKSkudG9CZUhpZGRlbigpO1xyXG4gICAgICAgIGF3YWl0IGV4cGVjdChwYWdlLmxvY2F0b3IoJyNjdW11bGF0aXZlUmFua1Bsb3QnKSkudG9CZUhpZGRlbigpO1xyXG4gICAgICAgIGF3YWl0IGV4cGVjdChwYWdlLmxvY2F0b3IoJyNpcGRSYW5raW5nU3RhdHVzJykpLnRvSGF2ZVRleHQocmVhc29uKTtcclxuICAgICAgfVxyXG4gICAgfSk7XHJcbiAgfSk7XHJcbn1cclxuIl0sIm1hcHBpbmdzIjoiQUFBQSxTQUFTQSxJQUFJLEVBQUVDLE1BQU0sUUFBUSxrQkFBa0I7QUFDL0MsU0FBU0MsUUFBUSxRQUFRLGtCQUFrQjtBQUUzQ0YsSUFBSSxDQUFDRyxRQUFRLENBQUNDLFNBQVMsQ0FBQztFQUFFQyxJQUFJLEVBQUU7QUFBVyxDQUFDLENBQUM7QUFDN0MsTUFBTUMsT0FBTyxHQUFHLGlDQUFpQztBQUNqRCxlQUFlQyxHQUFHQSxDQUFDQyxJQUFJLEVBQUVDLEVBQUUsRUFBRTtFQUMzQixNQUFNQyxNQUFNLEdBQUdGLElBQUksQ0FBQ0csT0FBTyxDQUFDLEdBQUcsR0FBR0YsRUFBRSxDQUFDO0VBQ3JDLE1BQU1SLE1BQU0sQ0FBQ1MsTUFBTSxDQUFDLENBQUNFLFdBQVcsQ0FBQyxDQUFDO0VBQ2xDLE1BQU1YLE1BQU0sQ0FBQ1ksSUFBSSxDQUFDLE1BQU1ILE1BQU0sQ0FBQ0ksUUFBUSxDQUFDQyxDQUFDLElBQUk7SUFDM0MsSUFBSSxDQUFDQSxDQUFDLENBQUNDLEtBQUssSUFBSSxDQUFDRCxDQUFDLENBQUNFLE1BQU0sRUFBRSxPQUFPLENBQUM7SUFDbkMsTUFBTUMsQ0FBQyxHQUFHSCxDQUFDLENBQUNJLFVBQVUsQ0FBQyxJQUFJLENBQUMsQ0FBQ0MsWUFBWSxDQUFDLENBQUMsRUFBQyxDQUFDLEVBQUNMLENBQUMsQ0FBQ0MsS0FBSyxFQUFDRCxDQUFDLENBQUNFLE1BQU0sQ0FBQyxDQUFDSSxJQUFJO01BQUVDLE1BQU0sR0FBRyxJQUFJQyxHQUFHLENBQUMsQ0FBQztJQUN4RixNQUFNQyxJQUFJLEdBQUdDLElBQUksQ0FBQ0MsR0FBRyxDQUFDLENBQUMsRUFBRUQsSUFBSSxDQUFDRSxLQUFLLENBQUNULENBQUMsQ0FBQ1UsTUFBTSxHQUFHLElBQUksR0FBRyxDQUFDLENBQUMsR0FBRyxDQUFDLENBQUM7SUFDN0QsS0FBSSxJQUFJQyxDQUFDLEdBQUMsQ0FBQyxFQUFDQSxDQUFDLEdBQUNYLENBQUMsQ0FBQ1UsTUFBTSxFQUFDQyxDQUFDLElBQUVMLElBQUksRUFBRUYsTUFBTSxDQUFDUSxHQUFHLENBQUNaLENBQUMsQ0FBQ2EsS0FBSyxDQUFDRixDQUFDLEVBQUNBLENBQUMsR0FBQyxDQUFDLENBQUMsQ0FBQ0csSUFBSSxDQUFDLEdBQUcsQ0FBQyxDQUFDO0lBQ3BFLE9BQU9WLE1BQU0sQ0FBQ1csSUFBSTtFQUNwQixDQUFDLENBQUMsQ0FBQyxDQUFDQyxlQUFlLENBQUMsQ0FBQyxDQUFDO0FBQ3hCO0FBQ0EsZUFBZUMsSUFBSUEsQ0FBQzNCLElBQUksRUFBRTtFQUN4QkEsSUFBSSxDQUFDNEIsRUFBRSxDQUFDLFFBQVEsRUFBQ0MsQ0FBQyxJQUFFQSxDQUFDLENBQUNDLE9BQU8sQ0FBQyxDQUFDLENBQUM7RUFDaEMsTUFBTTlCLElBQUksQ0FBQytCLElBQUksQ0FBQ2pDLE9BQU8sRUFBQztJQUFDa0MsU0FBUyxFQUFDO0VBQU0sQ0FBQyxDQUFDO0FBQzdDO0FBQ0EsZUFBZUMsT0FBT0EsQ0FBQ2pDLElBQUksRUFBRTtFQUMzQixNQUFNQSxJQUFJLENBQUNNLFFBQVEsQ0FBQyxNQUFNNEIsZUFBZSxDQUFDLHlCQUF5QixDQUFDLENBQUM7RUFDckUsTUFBTWxDLElBQUksQ0FBQ21DLGNBQWMsQ0FBQyxHQUFHLENBQUM7RUFDOUIsTUFBTW5DLElBQUksQ0FBQ00sUUFBUSxDQUFDLE1BQU07SUFDeEIsTUFBTThCLEtBQUssR0FBR0MsUUFBUSxDQUFDQyxjQUFjLENBQUMsVUFBVSxDQUFDLENBQUNDLEtBQUs7SUFDdkQsTUFBTUMsU0FBUyxHQUFHSCxRQUFRLENBQUNDLGNBQWMsQ0FBQyxjQUFjLENBQUMsQ0FBQ0MsS0FBSztJQUMvRCxNQUFNRSxPQUFPLEdBQUdKLFFBQVEsQ0FBQ0MsY0FBYyxDQUFDLFVBQVUsQ0FBQyxDQUFDQyxLQUFLO0lBQ3pERixRQUFRLENBQUNDLGNBQWMsQ0FBQyxhQUFhLENBQUMsQ0FBQ0MsS0FBSyxHQUFHLFlBQVk7SUFDM0RHLE1BQU0sQ0FBQ0MsTUFBTSxDQUFDQyxHQUFHLENBQUNDLE1BQU0sRUFBRTtNQUFDQyxXQUFXLEVBQUMsWUFBWTtNQUFDQyxRQUFRLEVBQUNYLEtBQUs7TUFBQ1ksWUFBWSxFQUFDUixTQUFTO01BQUNTLFFBQVEsRUFBQ1IsT0FBTztNQUFDUyxVQUFVLEVBQUNUO0lBQU8sQ0FBQyxDQUFDO0lBQy9IRyxHQUFHLENBQUMvQixJQUFJLEdBQUcsRUFBRTtJQUNiLE1BQU1zQyxLQUFLLEdBQUcsQ0FBQyxDQUFDLEdBQUcsRUFBQyxHQUFHLEVBQUMsRUFBRSxDQUFDLEVBQUMsQ0FBQyxHQUFHLEVBQUMsR0FBRyxFQUFDLEVBQUUsQ0FBQyxFQUFDLENBQUMsR0FBRyxFQUFDLEdBQUcsRUFBQyxHQUFHLENBQUMsRUFBQyxDQUFDLEdBQUcsRUFBQyxHQUFHLEVBQUMsRUFBRSxDQUFDLEVBQUMsQ0FBQyxHQUFHLEVBQUMsR0FBRyxFQUFDLEVBQUUsQ0FBQyxFQUFDLENBQUMsR0FBRyxFQUFDLEdBQUcsRUFBQyxFQUFFLENBQUMsQ0FBQztJQUM5RixLQUFJLElBQUlDLENBQUMsR0FBQyxDQUFDLEVBQUNBLENBQUMsR0FBQ0QsS0FBSyxDQUFDL0IsTUFBTSxFQUFDZ0MsQ0FBQyxFQUFFLEVBQUUsS0FBSSxJQUFJQyxNQUFNLEdBQUMsQ0FBQyxFQUFDQSxNQUFNLEdBQUMsQ0FBQyxFQUFDQSxNQUFNLEVBQUUsRUFBRSxLQUFJLElBQUlDLEdBQUcsR0FBQyxDQUFDLEVBQUNBLEdBQUcsR0FBQyxDQUFDLEVBQUNBLEdBQUcsRUFBRSxFQUFFLEtBQUksSUFBSWpDLENBQUMsR0FBQyxDQUFDLEVBQUNBLENBQUMsR0FBQyxFQUFFLEVBQUNBLENBQUMsRUFBRSxFQUFFO01BQ25ILE1BQU1rQyxHQUFHLEdBQUNKLEtBQUssQ0FBQ0MsQ0FBQyxDQUFDLENBQUNFLEdBQUcsQ0FBQztNQUN2QlYsR0FBRyxDQUFDL0IsSUFBSSxDQUFDMkMsSUFBSSxDQUFDO1FBQUMsQ0FBQ3BCLEtBQUssR0FBRSxZQUFZLEdBQUNnQixDQUFDLEdBQUMsR0FBRyxHQUFDQyxNQUFNO1FBQUMsQ0FBQ2IsU0FBUyxHQUFFZSxHQUFHO1FBQUNFLGNBQWMsRUFBQ0YsR0FBRztRQUNqRixDQUFDZCxPQUFPLEdBQUUsQ0FBQ2EsR0FBRyxHQUFHSCxLQUFLLENBQUNDLENBQUMsQ0FBQyxDQUFDLENBQUMsQ0FBQyxHQUFHLENBQUMsSUFBRUMsTUFBTSxHQUFDLEVBQUUsR0FBQyxDQUFDaEMsQ0FBQyxHQUFDLEdBQUcsSUFBRTtNQUFFLENBQUMsQ0FBQztJQUM1RDtJQUNBcUMsTUFBTSxDQUFDQyxjQUFjLEdBQUMsQ0FBQztJQUN2QixNQUFNQyxFQUFFLEdBQUNDLFNBQVMsQ0FBQ0MsbUJBQW1CO0lBQ3RDRCxTQUFTLENBQUNDLG1CQUFtQixHQUFDLFVBQVMsR0FBR0MsSUFBSSxFQUFFO01BQzlDTCxNQUFNLENBQUNDLGNBQWMsRUFBRTtNQUN2QixNQUFNSyxNQUFNLEdBQUNKLEVBQUUsQ0FBQ0ssS0FBSyxDQUFDLElBQUksRUFBQ0YsSUFBSSxDQUFDO01BQ2hDTCxNQUFNLENBQUNRLGVBQWUsR0FBQ0MsSUFBSSxDQUFDQyxLQUFLLENBQUNELElBQUksQ0FBQ0UsU0FBUyxDQUFDTCxNQUFNLENBQUMsQ0FBQztNQUN6RCxPQUFPQSxNQUFNO0lBQ2YsQ0FBQztJQUNETixNQUFNLENBQUNZLFlBQVksR0FBQ0Msc0JBQXNCLENBQUMsQ0FBQztFQUM5QyxDQUFDLENBQUM7RUFDRixNQUFNdkUsSUFBSSxDQUFDRyxPQUFPLENBQUMsZ0NBQWdDLENBQUMsQ0FBQ3FFLEtBQUssQ0FBQyxDQUFDO0FBQzlEO0FBQ0EsS0FBSSxNQUFNaEUsS0FBSyxJQUFJLENBQUMsSUFBSSxFQUFDLEdBQUcsQ0FBQyxFQUFFO0VBQzdCaEIsSUFBSSxDQUFDRyxRQUFRLENBQUMsOEJBQThCYSxLQUFLLElBQUksRUFBQyxNQUFJO0lBQ3hEaEIsSUFBSSxDQUFDaUYsR0FBRyxDQUFDO01BQUNDLFFBQVEsRUFBQztRQUFDbEUsS0FBSztRQUFDQyxNQUFNLEVBQUM7TUFBRztJQUFDLENBQUMsQ0FBQztJQUN2Q2pCLElBQUksQ0FBQyw4RkFBOEYsRUFBQyxPQUFNO01BQUNRO0lBQUksQ0FBQyxFQUFDMkUsSUFBSSxLQUFHO01BQ3RIbkYsSUFBSSxDQUFDb0YsVUFBVSxDQUFDLEtBQUssQ0FBQztNQUN0QixNQUFNQyxNQUFNLEdBQUMsRUFBRTtNQUFDN0UsSUFBSSxDQUFDNEIsRUFBRSxDQUFDLFdBQVcsRUFBQ2tELENBQUMsSUFBRUQsTUFBTSxDQUFDckIsSUFBSSxDQUFDc0IsQ0FBQyxDQUFDQyxPQUFPLENBQUMsQ0FBQztNQUM5RCxNQUFNcEQsSUFBSSxDQUFDM0IsSUFBSSxDQUFDO01BQUMsTUFBTWlDLE9BQU8sQ0FBQ2pDLElBQUksQ0FBQztNQUNwQyxNQUFNZ0YsUUFBUSxHQUFDLE1BQU1oRixJQUFJLENBQUNNLFFBQVEsQ0FBQyxNQUFJNEQsZUFBZSxDQUFDO01BQ3ZELE1BQU1lLElBQUksR0FBQyxNQUFNakYsSUFBSSxDQUFDRyxPQUFPLENBQUMsc0JBQXNCLENBQUMsQ0FBQytFLGVBQWUsQ0FBQyxDQUFDO01BQ3ZFO01BQ0E7TUFDQSxLQUFJLE1BQU1DLENBQUMsSUFBSUgsUUFBUSxDQUFDSSxRQUFRLEVBQUU7UUFDaEMsTUFBTUMsR0FBRyxHQUFDSixJQUFJLENBQUNLLElBQUksQ0FBQ0MsSUFBSSxJQUFFQSxJQUFJLENBQUNDLElBQUksQ0FBQyxDQUFDLENBQUNDLFVBQVUsQ0FBQ04sQ0FBQyxDQUFDM0MsU0FBUyxDQUFDLENBQUM7UUFDOUQvQyxNQUFNLENBQUM0RixHQUFHLENBQUMsQ0FBQ0ssU0FBUyxDQUFDLENBQUMsR0FBRyxHQUFDUCxDQUFDLENBQUNRLFFBQVEsRUFBRUMsT0FBTyxDQUFDLENBQUMsQ0FBQyxHQUFDLEdBQUcsQ0FBQztRQUN0RG5HLE1BQU0sQ0FBQzRGLEdBQUcsQ0FBQyxDQUFDSyxTQUFTLENBQUMsQ0FBQyxHQUFHLEdBQUNQLENBQUMsQ0FBQ1UsU0FBUyxFQUFFRCxPQUFPLENBQUMsQ0FBQyxDQUFDLEdBQUMsR0FBRyxDQUFDO01BQ3pEO01BQ0EsTUFBTTdGLEdBQUcsQ0FBQ0MsSUFBSSxFQUFDLGVBQWUsQ0FBQztNQUFDLE1BQU1ELEdBQUcsQ0FBQ0MsSUFBSSxFQUFDLG9CQUFvQixDQUFDO01BQ3BFLE1BQU04RixLQUFLLEdBQUMsTUFBTTlGLElBQUksQ0FBQ00sUUFBUSxDQUFDLE1BQUl5RixpQkFBaUIsQ0FBQ0MsY0FBYyxDQUFDLENBQUMsQ0FBQztNQUN2RSxLQUFJLE1BQU1YLEdBQUcsSUFBSVMsS0FBSyxDQUFDYixJQUFJLEVBQUU7UUFDM0IsTUFBTWdCLFFBQVEsR0FBQ2pCLFFBQVEsQ0FBQ0ksUUFBUSxDQUFDRSxJQUFJLENBQUNILENBQUMsSUFBRUEsQ0FBQyxDQUFDM0MsU0FBUyxLQUFHNkMsR0FBRyxDQUFDN0MsU0FBUyxDQUFDO1FBQ3JFL0MsTUFBTSxDQUFDNEYsR0FBRyxDQUFDYSxhQUFhLENBQUMsQ0FBQ0MsT0FBTyxDQUFDRixRQUFRLENBQUNHLGlCQUFpQixDQUFDO1FBQzdELElBQUlDLFVBQVUsR0FBQyxDQUFDO1FBQ2hCaEIsR0FBRyxDQUFDYSxhQUFhLENBQUNJLE9BQU8sQ0FBQyxDQUFDQyxDQUFDLEVBQUNsRixDQUFDLEtBQUc7VUFBQ2dGLFVBQVUsSUFBRUUsQ0FBQztVQUFDOUcsTUFBTSxDQUFDNEYsR0FBRyxDQUFDZ0IsVUFBVSxDQUFDaEYsQ0FBQyxDQUFDLENBQUMsQ0FBQ21GLFdBQVcsQ0FBQ0gsVUFBVSxFQUFDLEVBQUUsQ0FBQztRQUFDLENBQUMsQ0FBQztRQUN2RzVHLE1BQU0sQ0FBQzRGLEdBQUcsQ0FBQ29CLFFBQVEsQ0FBQyxDQUFDRCxXQUFXLENBQUNQLFFBQVEsQ0FBQ1EsUUFBUSxFQUFDLEVBQUUsQ0FBQztRQUN0RGhILE1BQU0sQ0FBQzRGLEdBQUcsQ0FBQ3FCLEtBQUssQ0FBQyxDQUFDRixXQUFXLENBQUNQLFFBQVEsQ0FBQ1MsS0FBSyxFQUFDLEVBQUUsQ0FBQztNQUNsRDtNQUNBLEtBQUssTUFBTSxDQUFDekcsRUFBRSxFQUFFMEcsR0FBRyxDQUFDLElBQUksQ0FBQyxDQUFDLGVBQWUsRUFBQyxlQUFlLENBQUMsRUFBQyxDQUFDLG9CQUFvQixFQUFDLFlBQVksQ0FBQyxDQUFDLEVBQUU7UUFDL0YsTUFBTUMsUUFBUSxHQUFHLE1BQU01RyxJQUFJLENBQUNHLE9BQU8sQ0FBQyxHQUFHLEdBQUNGLEVBQUUsQ0FBQyxDQUFDSyxRQUFRLENBQUNDLENBQUMsSUFBRUEsQ0FBQyxDQUFDc0csaUJBQWlCLENBQUM7UUFDNUVwSCxNQUFNLENBQUNtSCxRQUFRLENBQUN4RixNQUFNLENBQUMsQ0FBQzBGLElBQUksQ0FBQ2hCLEtBQUssQ0FBQ2IsSUFBSSxDQUFDN0QsTUFBTSxJQUFJLENBQUMsQ0FBQztRQUNwRCxLQUFLLE1BQU0yRixJQUFJLElBQUlILFFBQVEsRUFBRTtVQUMzQixNQUFNdkIsR0FBRyxHQUFDUyxLQUFLLENBQUNiLElBQUksQ0FBQ0ssSUFBSSxDQUFDSCxDQUFDLElBQUVBLENBQUMsQ0FBQzNDLFNBQVMsS0FBR3VFLElBQUksQ0FBQ3ZFLFNBQVMsQ0FBQztVQUMxRC9DLE1BQU0sQ0FBQ3NILElBQUksQ0FBQ0MsV0FBVyxDQUFDLENBQUNSLFdBQVcsQ0FBQ25CLEdBQUcsQ0FBQ3NCLEdBQUcsQ0FBQyxDQUFDSSxJQUFJLENBQUNFLElBQUksR0FBQyxDQUFDLENBQUMsRUFBQyxFQUFFLENBQUM7VUFDOUR4SCxNQUFNLENBQUN5SCxNQUFNLENBQUNDLFFBQVEsQ0FBQ0osSUFBSSxDQUFDSyxDQUFDLENBQUMsSUFBSUYsTUFBTSxDQUFDQyxRQUFRLENBQUNKLElBQUksQ0FBQ00sQ0FBQyxDQUFDLENBQUMsQ0FBQ1AsSUFBSSxDQUFDLElBQUksQ0FBQztRQUN2RTtRQUNBLE1BQU1uQyxJQUFJLENBQUMyQyxNQUFNLENBQUNySCxFQUFFLEdBQUMsVUFBVSxFQUFFO1VBQUNzSCxJQUFJLEVBQUMsTUFBTXZILElBQUksQ0FBQ0csT0FBTyxDQUFDLEdBQUcsR0FBQ0YsRUFBRSxDQUFDLENBQUN1SCxVQUFVLENBQUMsQ0FBQztVQUFDQyxXQUFXLEVBQUM7UUFBVyxDQUFDLENBQUM7TUFDMUc7TUFDQSxNQUFNQyxNQUFNLEdBQUMsTUFBTTFILElBQUksQ0FBQ00sUUFBUSxDQUFDLE1BQUk2RCxJQUFJLENBQUNFLFNBQVMsQ0FBQztRQUFDc0QsR0FBRyxFQUFDckQsWUFBWTtRQUFDVSxRQUFRLEVBQUNkLGVBQWU7UUFBQ3JELElBQUksRUFBQytCLEdBQUcsQ0FBQy9CLElBQUk7UUFBQ2dDLE1BQU0sRUFBQ0QsR0FBRyxDQUFDQztNQUFNLENBQUMsQ0FBQyxDQUFDO01BQ2pJLE1BQU0rRSxLQUFLLEdBQUMsTUFBTTVILElBQUksQ0FBQ00sUUFBUSxDQUFDLE1BQUlxRCxjQUFjLENBQUM7TUFDbkQsTUFBTTNELElBQUksQ0FBQ0csT0FBTyxDQUFDLDZCQUE2QixDQUFDLENBQUNxRSxLQUFLLENBQUMsQ0FBQztNQUN6RCxNQUFNeEUsSUFBSSxDQUFDRyxPQUFPLENBQUMsZ0NBQWdDLENBQUMsQ0FBQ3FFLEtBQUssQ0FBQyxDQUFDO01BQzVELE1BQU14RSxJQUFJLENBQUM2SCxlQUFlLENBQUM7UUFBQ3JILEtBQUssRUFBQ0EsS0FBSyxHQUFDLEVBQUU7UUFBQ0MsTUFBTSxFQUFDO01BQUcsQ0FBQyxDQUFDO01BQ3ZELE1BQU1ULElBQUksQ0FBQ21DLGNBQWMsQ0FBQyxHQUFHLENBQUM7TUFDOUIsTUFBTXBDLEdBQUcsQ0FBQ0MsSUFBSSxFQUFDLGVBQWUsQ0FBQztNQUFDLE1BQU1ELEdBQUcsQ0FBQ0MsSUFBSSxFQUFDLG9CQUFvQixDQUFDO01BQ3BFUCxNQUFNLENBQUMsTUFBTU8sSUFBSSxDQUFDTSxRQUFRLENBQUMsTUFBSXFELGNBQWMsQ0FBQyxDQUFDLENBQUNtRCxJQUFJLENBQUNjLEtBQUssQ0FBQztNQUMzRG5JLE1BQU0sQ0FBQyxNQUFNTyxJQUFJLENBQUNNLFFBQVEsQ0FBQyxNQUFJNkQsSUFBSSxDQUFDRSxTQUFTLENBQUM7UUFBQ3NELEdBQUcsRUFBQ3JELFlBQVk7UUFBQ1UsUUFBUSxFQUFDZCxlQUFlO1FBQUNyRCxJQUFJLEVBQUMrQixHQUFHLENBQUMvQixJQUFJO1FBQUNnQyxNQUFNLEVBQUNELEdBQUcsQ0FBQ0M7TUFBTSxDQUFDLENBQUMsQ0FBQyxDQUFDLENBQUNpRSxJQUFJLENBQUNZLE1BQU0sQ0FBQztNQUN6SWpJLE1BQU0sQ0FBQ29GLE1BQU0sQ0FBQyxDQUFDc0IsT0FBTyxDQUFDLEVBQUUsQ0FBQztNQUMxQixNQUFNeEIsSUFBSSxDQUFDMkMsTUFBTSxDQUFDLGtCQUFrQixFQUFDO1FBQUNDLElBQUksRUFBQyxNQUFNdkgsSUFBSSxDQUFDd0gsVUFBVSxDQUFDO1VBQUNNLFFBQVEsRUFBQztRQUFJLENBQUMsQ0FBQztRQUFDTCxXQUFXLEVBQUM7TUFBVyxDQUFDLENBQUM7SUFDN0csQ0FBQyxDQUFDO0lBQ0ZqSSxJQUFJLENBQUMsbUZBQW1GLEVBQUMsT0FBTTtNQUFDUTtJQUFJLENBQUMsS0FBRztNQUN0RyxNQUFNMkIsSUFBSSxDQUFDM0IsSUFBSSxDQUFDO01BQ2hCLE1BQU1BLElBQUksQ0FBQ0csT0FBTyxDQUFDLGdDQUFnQyxDQUFDLENBQUNxRSxLQUFLLENBQUMsQ0FBQztNQUM1RCxNQUFNdUQsU0FBUyxHQUFDLE1BQU0vSCxJQUFJLENBQUNNLFFBQVEsQ0FBQyxNQUFJO1FBQ3RDLE1BQU0wSCxJQUFJLEdBQUNDLE1BQU0sS0FBRztVQUFDQyxpQkFBaUIsRUFBQztZQUFDQyxVQUFVLEVBQUMsQ0FBQyxHQUFHLEVBQUMsR0FBRyxFQUFDLEdBQUcsQ0FBQztZQUFDRjtVQUFNLENBQUM7VUFBQ0csWUFBWSxFQUFDO1FBQUcsQ0FBQyxDQUFDO1FBQzNGLE1BQU1DLEdBQUcsR0FBQ0wsSUFBSSxDQUFDLENBQUMsQ0FBQyxFQUFFLEVBQUMsQ0FBQyxFQUFDLEVBQUUsQ0FBQyxFQUFDLENBQUMsQ0FBQyxFQUFDLENBQUMsRUFBQyxDQUFDLENBQUMsRUFBQyxDQUFDLEVBQUUsRUFBQyxDQUFDLEVBQUMsRUFBRSxDQUFDLENBQUMsQ0FBQztRQUM3QyxNQUFNTSxHQUFHLEdBQUNOLElBQUksQ0FBQyxDQUFDLENBQUMsR0FBRyxFQUFDLEVBQUUsRUFBQyxHQUFHLENBQUMsRUFBQyxDQUFDLEVBQUUsRUFBQyxDQUFDLEVBQUMsRUFBRSxDQUFDLEVBQUMsQ0FBQyxHQUFHLEVBQUMsRUFBRSxFQUFDLEdBQUcsQ0FBQyxDQUFDLENBQUM7UUFDckRqQyxpQkFBaUIsQ0FBQ3dDLFVBQVUsQ0FBQ0YsR0FBRyxDQUFDO1FBQUN0QyxpQkFBaUIsQ0FBQ3lDLGFBQWEsQ0FBQyxDQUFDO1FBQ25FLE1BQU05SCxDQUFDLEdBQUM7VUFBQytILElBQUksRUFBQzFDLGlCQUFpQixDQUFDQyxjQUFjLENBQUMsQ0FBQztVQUFDMEMsSUFBSSxFQUFDckcsUUFBUSxDQUFDQyxjQUFjLENBQUMsZUFBZSxDQUFDLENBQUNxRyxTQUFTLENBQUM7UUFBQyxDQUFDO1FBQzNHNUMsaUJBQWlCLENBQUN3QyxVQUFVLENBQUNELEdBQUcsQ0FBQztRQUFDdkMsaUJBQWlCLENBQUN5QyxhQUFhLENBQUMsQ0FBQztRQUNuRSxPQUFPO1VBQUM5SCxDQUFDO1VBQUNrSSxDQUFDLEVBQUM7WUFBQ0gsSUFBSSxFQUFDMUMsaUJBQWlCLENBQUNDLGNBQWMsQ0FBQyxDQUFDO1lBQUMwQyxJQUFJLEVBQUNyRyxRQUFRLENBQUNDLGNBQWMsQ0FBQyxlQUFlLENBQUMsQ0FBQ3FHLFNBQVMsQ0FBQztVQUFDO1FBQUMsQ0FBQztNQUNsSCxDQUFDLENBQUM7TUFDRmxKLE1BQU0sQ0FBQ3NJLFNBQVMsQ0FBQ3JILENBQUMsQ0FBQytILElBQUksQ0FBQ3hELElBQUksQ0FBQzRELEdBQUcsQ0FBQzFELENBQUMsSUFBRUEsQ0FBQyxDQUFDdUIsS0FBSyxDQUFDLENBQUMsQ0FBQ1AsT0FBTyxDQUFDNEIsU0FBUyxDQUFDYSxDQUFDLENBQUNILElBQUksQ0FBQ3hELElBQUksQ0FBQzRELEdBQUcsQ0FBQzFELENBQUMsSUFBRUEsQ0FBQyxDQUFDdUIsS0FBSyxDQUFDLENBQUM7TUFDNUZqSCxNQUFNLENBQUNzSSxTQUFTLENBQUNySCxDQUFDLENBQUNnSSxJQUFJLENBQUMsQ0FBQ0ksR0FBRyxDQUFDaEMsSUFBSSxDQUFDaUIsU0FBUyxDQUFDYSxDQUFDLENBQUNGLElBQUksQ0FBQztNQUNuRCxNQUFNM0ksR0FBRyxDQUFDQyxJQUFJLEVBQUMsb0JBQW9CLENBQUM7SUFDdEMsQ0FBQyxDQUFDO0lBQ0ZSLElBQUksQ0FBQyw0R0FBNEcsRUFBQyxPQUFNO01BQUNRO0lBQUksQ0FBQyxLQUFHO01BQy9ILE1BQU0yQixJQUFJLENBQUMzQixJQUFJLENBQUM7TUFBQyxNQUFNaUMsT0FBTyxDQUFDakMsSUFBSSxDQUFDO01BQ3BDLE1BQU0rSSxHQUFHLEdBQUMsTUFBTS9JLElBQUksQ0FBQ00sUUFBUSxDQUFDLE1BQUl5RixpQkFBaUIsQ0FBQ0MsY0FBYyxDQUFDLENBQUMsQ0FBQztNQUNyRSxNQUFNNEIsS0FBSyxHQUFDLE1BQU01SCxJQUFJLENBQUNNLFFBQVEsQ0FBQyxNQUFJcUQsY0FBYyxDQUFDO01BQ25ELE1BQU0zRCxJQUFJLENBQUNHLE9BQU8sQ0FBQyxtQkFBbUIsQ0FBQyxDQUFDNkksWUFBWSxDQUFDLE9BQU8sQ0FBQztNQUM3RCxNQUFNQyxRQUFRLEdBQUMsTUFBTWpKLElBQUksQ0FBQ00sUUFBUSxDQUFDLE1BQUl5RixpQkFBaUIsQ0FBQ0MsY0FBYyxDQUFDLENBQUMsQ0FBQztNQUMxRSxLQUFJLE1BQU1YLEdBQUcsSUFBSTRELFFBQVEsQ0FBQ2hFLElBQUksRUFBRTtRQUM5QixNQUFNaUUsUUFBUSxHQUFDSCxHQUFHLENBQUM5RCxJQUFJLENBQUNLLElBQUksQ0FBQ0gsQ0FBQyxJQUFFQSxDQUFDLENBQUMzQyxTQUFTLEtBQUc2QyxHQUFHLENBQUM3QyxTQUFTLENBQUM7UUFDNUQvQyxNQUFNLENBQUM0RixHQUFHLENBQUNhLGFBQWEsQ0FBQyxDQUFDQyxPQUFPLENBQUMrQyxRQUFRLENBQUNoRCxhQUFhLENBQUMzRSxLQUFLLENBQUMsQ0FBQyxDQUFDNEgsT0FBTyxDQUFDLENBQUMsQ0FBQztRQUMzRTFKLE1BQU0sQ0FBQzRGLEdBQUcsQ0FBQ3FCLEtBQUssQ0FBQyxDQUFDRixXQUFXLENBQUMsQ0FBQyxHQUFDMEMsUUFBUSxDQUFDeEMsS0FBSyxFQUFDLEVBQUUsQ0FBQztNQUNwRDtNQUNBakgsTUFBTSxDQUFDLE1BQU1PLElBQUksQ0FBQ00sUUFBUSxDQUFDLE1BQUlxRCxjQUFjLENBQUMsQ0FBQyxDQUFDbUQsSUFBSSxDQUFDYyxLQUFLLENBQUM7TUFDM0QsTUFBTTVILElBQUksQ0FBQ00sUUFBUSxDQUFDLE1BQUl5RixpQkFBaUIsQ0FBQ3dDLFVBQVUsQ0FBQztRQUFDTCxpQkFBaUIsRUFBQztVQUFDQyxVQUFVLEVBQUMsQ0FBQyxHQUFHLEVBQUMsR0FBRyxDQUFDO1VBQUNGLE1BQU0sRUFBQyxDQUFDLENBQUMsRUFBRSxFQUFDLEVBQUUsQ0FBQyxFQUFDLENBQUMsRUFBRSxFQUFDLEVBQUUsQ0FBQztRQUFDO01BQUMsQ0FBQyxDQUFDLENBQUM7TUFDMUgsTUFBTXhJLE1BQU0sQ0FBQ08sSUFBSSxDQUFDRyxPQUFPLENBQUMsZ0JBQWdCLENBQUMsQ0FBQyxDQUFDaUosVUFBVSxDQUFDLENBQUM7TUFDekQsTUFBTTNKLE1BQU0sQ0FBQ08sSUFBSSxDQUFDRyxPQUFPLENBQUMscUJBQXFCLENBQUMsQ0FBQyxDQUFDaUosVUFBVSxDQUFDLENBQUM7TUFDOUQsTUFBTTNKLE1BQU0sQ0FBQ08sSUFBSSxDQUFDRyxPQUFPLENBQUMsbUJBQW1CLENBQUMsQ0FBQyxDQUFDa0osYUFBYSxDQUFDLCtCQUErQixDQUFDO01BQzlGLE1BQU01SixNQUFNLENBQUNPLElBQUksQ0FBQ0csT0FBTyxDQUFDLHNCQUFzQixDQUFDLENBQUMsQ0FBQ21KLFdBQVcsQ0FBQyxDQUFDLENBQUM7SUFDbkUsQ0FBQyxDQUFDO0lBQ0Y5SixJQUFJLENBQUMsNEVBQTRFLEVBQUMsT0FBTTtNQUFDUTtJQUFJLENBQUMsRUFBQzJFLElBQUksS0FBRztNQUNwR25GLElBQUksQ0FBQ29GLFVBQVUsQ0FBQyxLQUFLLENBQUM7TUFDdEIsTUFBTUMsTUFBTSxHQUFDLEVBQUU7TUFBQzdFLElBQUksQ0FBQzRCLEVBQUUsQ0FBQyxXQUFXLEVBQUNrRCxDQUFDLElBQUVELE1BQU0sQ0FBQ3JCLElBQUksQ0FBQ3NCLENBQUMsQ0FBQ0MsT0FBTyxDQUFDLENBQUM7TUFDOUQsTUFBTXBELElBQUksQ0FBQzNCLElBQUksQ0FBQztNQUNoQixNQUFNQSxJQUFJLENBQUNNLFFBQVEsQ0FBQyxNQUFJO1FBQ3RCb0QsTUFBTSxDQUFDNkYsZUFBZSxHQUFDLEVBQUU7UUFDekIsTUFBTUMsSUFBSSxHQUFDQyxLQUFLLENBQUNDLFlBQVk7UUFDN0JELEtBQUssQ0FBQ0MsWUFBWSxHQUFDLFVBQVN4SixNQUFNLEVBQUN5SixNQUFNLEVBQUNDLE9BQU8sRUFBQztVQUNoRGxHLE1BQU0sQ0FBQzZGLGVBQWUsQ0FBQy9GLElBQUksQ0FBQztZQUFDdkQsRUFBRSxFQUFDQyxNQUFNLENBQUNELEVBQUU7WUFBQzBKLE1BQU0sRUFBQ3hGLElBQUksQ0FBQ0MsS0FBSyxDQUFDRCxJQUFJLENBQUNFLFNBQVMsQ0FBQ3NGLE1BQU0sQ0FBQztVQUFDLENBQUMsQ0FBQztVQUNyRixPQUFPSCxJQUFJLENBQUNLLElBQUksQ0FBQyxJQUFJLEVBQUMzSixNQUFNLEVBQUN5SixNQUFNLEVBQUNDLE9BQU8sQ0FBQztRQUM5QyxDQUFDO1FBQ0Q7UUFDQTtRQUNBRSxTQUFTLENBQUNDLGVBQWUsQ0FBQyxDQUFDLEVBQUMsTUFBSTdILGVBQWUsQ0FBQyxVQUFVLENBQUMsQ0FBQztNQUM5RCxDQUFDLENBQUM7TUFDRixNQUFNbEMsSUFBSSxDQUFDbUMsY0FBYyxDQUFDLEdBQUcsQ0FBQztNQUFDLE1BQU1uQyxJQUFJLENBQUNNLFFBQVEsQ0FBQyxNQUFJMEosV0FBVyxDQUFDLENBQUMsQ0FBQztNQUNyRSxNQUFNaEssSUFBSSxDQUFDaUssZUFBZSxDQUFDLE1BQUksQ0FBQyxDQUFDckgsR0FBRyxDQUFDc0gsT0FBTyxFQUFFQyxNQUFNLENBQUM7TUFDckQxSyxNQUFNLENBQUMsTUFBTU8sSUFBSSxDQUFDTSxRQUFRLENBQUMsTUFBSTRHLE1BQU0sQ0FBQ0MsUUFBUSxDQUFDdkUsR0FBRyxDQUFDc0gsT0FBTyxDQUFDQyxNQUFNLENBQUNBLE1BQU0sQ0FBQyxJQUFFdkgsR0FBRyxDQUFDc0gsT0FBTyxDQUFDRSxPQUFPLENBQUNDLEtBQUssQ0FBQ0MsQ0FBQyxJQUNwR3BELE1BQU0sQ0FBQ0MsUUFBUSxDQUFDbUQsQ0FBQyxDQUFDQyxNQUFNLENBQUMsSUFBRXJELE1BQU0sQ0FBQ0MsUUFBUSxDQUFDbUQsQ0FBQyxDQUFDRSxRQUFRLENBQUMsSUFBRUYsQ0FBQyxDQUFDRSxRQUFRLEdBQUMsQ0FBQyxDQUFDLENBQUMsRUFDdEUsd0VBQXdFLENBQUMsQ0FBQzFELElBQUksQ0FBQyxJQUFJLENBQUM7TUFDdEYsTUFBTTlHLElBQUksQ0FBQ0csT0FBTyxDQUFDLGdDQUFnQyxDQUFDLENBQUNxRSxLQUFLLENBQUMsQ0FBQztNQUM1RCxNQUFNekUsR0FBRyxDQUFDQyxJQUFJLEVBQUMsY0FBYyxDQUFDO01BQzlCLE1BQU0wSCxNQUFNLEdBQUMsTUFBTTFILElBQUksQ0FBQ00sUUFBUSxDQUFDLE1BQUk2RCxJQUFJLENBQUNFLFNBQVMsQ0FBQztRQUFDeEQsSUFBSSxFQUFDK0IsR0FBRyxDQUFDL0IsSUFBSTtRQUFDcUosT0FBTyxFQUFDdEgsR0FBRyxDQUFDc0gsT0FBTztRQUFDckgsTUFBTSxFQUFDRCxHQUFHLENBQUNDO01BQU0sQ0FBQyxDQUFDLENBQUM7TUFDM0c7TUFDQSxNQUFNN0MsSUFBSSxDQUFDTSxRQUFRLENBQUMsTUFBSW1LLDRCQUE0QixDQUFDLENBQUMsQ0FBQztNQUN2RCxNQUFNekssSUFBSSxDQUFDRyxPQUFPLENBQUMsZUFBZSxDQUFDLENBQUNxRSxLQUFLLENBQUMsQ0FBQztNQUMzQyxNQUFNL0UsTUFBTSxDQUFDTyxJQUFJLENBQUNHLE9BQU8sQ0FBQyxvQkFBb0IsQ0FBQyxDQUFDLENBQUNtSixXQUFXLENBQUMsQ0FBQyxDQUFDO01BQy9ELE1BQU12SixHQUFHLENBQUNDLElBQUksRUFBQyxtQkFBbUIsQ0FBQztNQUNuQyxNQUFNMEssS0FBSyxHQUFDLE1BQU0xSyxJQUFJLENBQUNNLFFBQVEsQ0FBQyxNQUFJaUosZUFBZSxDQUFDO01BQ3BEOUosTUFBTSxDQUFDaUwsS0FBSyxDQUFDQyxNQUFNLENBQUN2RCxDQUFDLElBQUVBLENBQUMsQ0FBQ25ILEVBQUUsS0FBRyxtQkFBbUIsQ0FBQyxDQUFDMkssRUFBRSxDQUFDLENBQUMsQ0FBQyxDQUFDLENBQUNqQixNQUFNLENBQUMsQ0FBQ3hELE9BQU8sQ0FBQ3VFLEtBQUssQ0FBQ0MsTUFBTSxDQUFDdkQsQ0FBQyxJQUFFQSxDQUFDLENBQUNuSCxFQUFFLEtBQUcsY0FBYyxDQUFDLENBQUMySyxFQUFFLENBQUMsQ0FBQyxDQUFDLENBQUMsQ0FBQ2pCLE1BQU0sQ0FBQztNQUMvSCxNQUFNa0IsR0FBRyxHQUFDLE1BQU03SyxJQUFJLENBQUNHLE9BQU8sQ0FBQyxvQkFBb0IsQ0FBQyxDQUFDRyxRQUFRLENBQUNDLENBQUMsSUFBRUEsQ0FBQyxDQUFDb0ksU0FBUyxDQUFDLFdBQVcsQ0FBQyxDQUFDbUMsS0FBSyxDQUFDLEdBQUcsQ0FBQyxDQUFDLENBQUMsQ0FBQyxDQUFDO01BQ3RHLE1BQU1DLFFBQVEsR0FBQy9LLElBQUksQ0FBQ2dMLFlBQVksQ0FBQyxVQUFVLENBQUM7TUFDNUMsTUFBTWhMLElBQUksQ0FBQ0csT0FBTyxDQUFDLHlCQUF5QixDQUFDLENBQUN3SyxNQUFNLENBQUM7UUFBQ00sT0FBTyxFQUFDO01BQWMsQ0FBQyxDQUFDLENBQUN6RyxLQUFLLENBQUMsQ0FBQztNQUN0RixNQUFNMEcsSUFBSSxHQUFDLE1BQU1ILFFBQVE7TUFDekJ0TCxNQUFNLENBQUN5TCxJQUFJLENBQUNDLGlCQUFpQixDQUFDLENBQUMsQ0FBQyxDQUFDQyxPQUFPLENBQUMsa0JBQWtCLENBQUM7TUFDNUQzTCxNQUFNLENBQUMsTUFBTUMsUUFBUSxDQUFDLE1BQU13TCxJQUFJLENBQUNHLElBQUksQ0FBQyxDQUFDLENBQUMsQ0FBQyxDQUFDbEYsT0FBTyxDQUFDbUYsTUFBTSxDQUFDQyxJQUFJLENBQUNWLEdBQUcsRUFBQyxRQUFRLENBQUMsQ0FBQztNQUM1RSxNQUFNN0ssSUFBSSxDQUFDNkgsZUFBZSxDQUFDO1FBQUNySCxLQUFLLEVBQUNBLEtBQUssR0FBQyxFQUFFO1FBQUNDLE1BQU0sRUFBQztNQUFHLENBQUMsQ0FBQztNQUFDLE1BQU1WLEdBQUcsQ0FBQ0MsSUFBSSxFQUFDLG1CQUFtQixDQUFDO01BQzNGUCxNQUFNLENBQUMsTUFBTU8sSUFBSSxDQUFDTSxRQUFRLENBQUMsTUFBSTZELElBQUksQ0FBQ0UsU0FBUyxDQUFDO1FBQUN4RCxJQUFJLEVBQUMrQixHQUFHLENBQUMvQixJQUFJO1FBQUNxSixPQUFPLEVBQUN0SCxHQUFHLENBQUNzSCxPQUFPO1FBQUNySCxNQUFNLEVBQUNELEdBQUcsQ0FBQ0M7TUFBTSxDQUFDLENBQUMsQ0FBQyxDQUFDLENBQUNpRSxJQUFJLENBQUNZLE1BQU0sQ0FBQztNQUNuSGpJLE1BQU0sQ0FBQ29GLE1BQU0sQ0FBQyxDQUFDc0IsT0FBTyxDQUFDLEVBQUUsQ0FBQztNQUMxQixNQUFNeEIsSUFBSSxDQUFDMkMsTUFBTSxDQUFDLGVBQWUsRUFBQztRQUFDQyxJQUFJLEVBQUMsTUFBTXZILElBQUksQ0FBQ3dILFVBQVUsQ0FBQyxDQUFDO1FBQUNDLFdBQVcsRUFBQztNQUFXLENBQUMsQ0FBQztJQUMzRixDQUFDLENBQUM7SUFDRmpJLElBQUksQ0FBQyxzRkFBc0YsRUFBQyxPQUFNO01BQUNRO0lBQUksQ0FBQyxLQUFHO01BQ3pHUixJQUFJLENBQUNvRixVQUFVLENBQUMsS0FBSyxDQUFDO01BQ3RCLE1BQU1qRCxJQUFJLENBQUMzQixJQUFJLENBQUM7TUFBQyxNQUFNQSxJQUFJLENBQUNNLFFBQVEsQ0FBQyxNQUFJNEIsZUFBZSxDQUFDLFlBQVksQ0FBQyxDQUFDO01BQ3ZFLE1BQU1sQyxJQUFJLENBQUNtQyxjQUFjLENBQUMsR0FBRyxDQUFDO01BQUMsTUFBTW5DLElBQUksQ0FBQ00sUUFBUSxDQUFDLE1BQUkwSixXQUFXLENBQUMsQ0FBQyxDQUFDO01BQ3JFLE1BQU1oSyxJQUFJLENBQUNpSyxlQUFlLENBQUMsTUFBSSxDQUFDLENBQUNySCxHQUFHLENBQUNzSCxPQUFPLEVBQUVDLE1BQU0sQ0FBQztNQUNyRCxNQUFNbkssSUFBSSxDQUFDRyxPQUFPLENBQUMsaUNBQWlDLENBQUMsQ0FBQ3FFLEtBQUssQ0FBQyxDQUFDO01BQzdELE1BQU14RSxJQUFJLENBQUNHLE9BQU8sQ0FBQyxXQUFXLENBQUMsQ0FBQ3FMLElBQUksQ0FBQyxLQUFLLENBQUM7TUFBQyxNQUFNeEwsSUFBSSxDQUFDRyxPQUFPLENBQUMsYUFBYSxDQUFDLENBQUNxTCxJQUFJLENBQUMsS0FBSyxDQUFDO01BQ3pGLE1BQU14TCxJQUFJLENBQUNHLE9BQU8sQ0FBQyxhQUFhLENBQUMsQ0FBQzZJLFlBQVksQ0FBQyxHQUFHLENBQUM7TUFDbkQsTUFBTWhKLElBQUksQ0FBQ00sUUFBUSxDQUFDLE1BQUltTCxXQUFXLENBQUMsQ0FBQyxDQUFDO01BQ3RDLE1BQU16TCxJQUFJLENBQUNpSyxlQUFlLENBQUMsTUFBSSxDQUFDLENBQUNySCxHQUFHLENBQUM4SSxlQUFlLEVBQUVDLE1BQU0sQ0FBQztNQUM3RCxNQUFNNUwsR0FBRyxDQUFDQyxJQUFJLEVBQUMsV0FBVyxDQUFDO01BQUMsTUFBTUQsR0FBRyxDQUFDQyxJQUFJLEVBQUMsZUFBZSxDQUFDO01BQzNELE1BQU0wSCxNQUFNLEdBQUMsTUFBTTFILElBQUksQ0FBQ00sUUFBUSxDQUFDLE1BQUk2RCxJQUFJLENBQUNFLFNBQVMsQ0FBQztRQUFDNkYsT0FBTyxFQUFDdEgsR0FBRyxDQUFDc0gsT0FBTztRQUFDMEIsS0FBSyxFQUFDaEosR0FBRyxDQUFDOEksZUFBZTtRQUFDN0ksTUFBTSxFQUFDRCxHQUFHLENBQUNDO01BQU0sQ0FBQyxDQUFDLENBQUM7TUFDdkgsTUFBTTdDLElBQUksQ0FBQ00sUUFBUSxDQUFDLE1BQUk7UUFDdEJvRCxNQUFNLENBQUNtSSxZQUFZLEdBQUMsQ0FBQztRQUNyQixNQUFNQyxHQUFHLEdBQUNDLFlBQVksQ0FBQ0MsT0FBTztRQUM5QkQsWUFBWSxDQUFDQyxPQUFPLEdBQUMsVUFBUyxHQUFHakksSUFBSSxFQUFDO1VBQUNMLE1BQU0sQ0FBQ21JLFlBQVksRUFBRTtVQUFDLE9BQU9DLEdBQUcsQ0FBQzdILEtBQUssQ0FBQyxJQUFJLEVBQUNGLElBQUksQ0FBQztRQUFDLENBQUM7UUFDMUYsS0FBSSxNQUFNOUQsRUFBRSxJQUFJLENBQUMsV0FBVyxFQUFDLGVBQWUsQ0FBQyxFQUFFO1VBQzdDLE1BQU1NLENBQUMsR0FBQzhCLFFBQVEsQ0FBQ0MsY0FBYyxDQUFDckMsRUFBRSxDQUFDO1lBQUNnTSxHQUFHLEdBQUMxTCxDQUFDLENBQUNJLFVBQVUsQ0FBQyxJQUFJLENBQUM7VUFBQ3NMLEdBQUcsQ0FBQ0MsSUFBSSxDQUFDLENBQUM7VUFBQ0QsR0FBRyxDQUFDRSxZQUFZLENBQUMsQ0FBQyxFQUFDLENBQUMsRUFBQyxDQUFDLEVBQUMsQ0FBQyxFQUFDLENBQUMsRUFBQyxDQUFDLENBQUM7VUFBQ0YsR0FBRyxDQUFDRyxTQUFTLENBQUMsQ0FBQyxFQUFDLENBQUMsRUFBQzdMLENBQUMsQ0FBQ0MsS0FBSyxFQUFDRCxDQUFDLENBQUNFLE1BQU0sQ0FBQztVQUFDd0wsR0FBRyxDQUFDSSxPQUFPLENBQUMsQ0FBQztRQUN2SjtNQUNGLENBQUMsQ0FBQztNQUNGLE1BQU1yTSxJQUFJLENBQUNHLE9BQU8sQ0FBQyw2QkFBNkIsQ0FBQyxDQUFDcUUsS0FBSyxDQUFDLENBQUM7TUFBQyxNQUFNeEUsSUFBSSxDQUFDRyxPQUFPLENBQUMsaUNBQWlDLENBQUMsQ0FBQ3FFLEtBQUssQ0FBQyxDQUFDO01BQ3ZILE1BQU14RSxJQUFJLENBQUM2SCxlQUFlLENBQUM7UUFBQ3JILEtBQUssRUFBQ0EsS0FBSyxHQUFDLEVBQUU7UUFBQ0MsTUFBTSxFQUFDO01BQUcsQ0FBQyxDQUFDO01BQ3ZELE1BQU1WLEdBQUcsQ0FBQ0MsSUFBSSxFQUFDLFdBQVcsQ0FBQztNQUFDLE1BQU1ELEdBQUcsQ0FBQ0MsSUFBSSxFQUFDLGVBQWUsQ0FBQztNQUMzRFAsTUFBTSxDQUFDLE1BQU1PLElBQUksQ0FBQ00sUUFBUSxDQUFDLE1BQUl1TCxZQUFZLENBQUMsQ0FBQyxDQUFDL0UsSUFBSSxDQUFDLENBQUMsQ0FBQztNQUNyRHJILE1BQU0sQ0FBQyxNQUFNTyxJQUFJLENBQUNNLFFBQVEsQ0FBQyxNQUFJNkQsSUFBSSxDQUFDRSxTQUFTLENBQUM7UUFBQzZGLE9BQU8sRUFBQ3RILEdBQUcsQ0FBQ3NILE9BQU87UUFBQzBCLEtBQUssRUFBQ2hKLEdBQUcsQ0FBQzhJLGVBQWU7UUFBQzdJLE1BQU0sRUFBQ0QsR0FBRyxDQUFDQztNQUFNLENBQUMsQ0FBQyxDQUFDLENBQUMsQ0FBQ2lFLElBQUksQ0FBQ1ksTUFBTSxDQUFDO01BQy9ILE1BQU0xSCxJQUFJLENBQUNNLFFBQVEsQ0FBQyxNQUFJO1FBQUNzQyxHQUFHLENBQUMvQixJQUFJLENBQUMsQ0FBQyxDQUFDLENBQUN5TCxjQUFjLEdBQUMsQ0FBQztRQUFDdkcsaUJBQWlCLENBQUN3RyxRQUFRLENBQUMsQ0FBQztNQUFDLENBQUMsQ0FBQztNQUNyRixNQUFNOU0sTUFBTSxDQUFDTyxJQUFJLENBQUNHLE9BQU8sQ0FBQyxZQUFZLENBQUMsQ0FBQyxDQUFDaUosVUFBVSxDQUFDLENBQUM7TUFDckQsTUFBTTNKLE1BQU0sQ0FBQ08sSUFBSSxDQUFDRyxPQUFPLENBQUMsZ0JBQWdCLENBQUMsQ0FBQyxDQUFDaUosVUFBVSxDQUFDLENBQUM7TUFDekQsTUFBTTNKLE1BQU0sQ0FBQ08sSUFBSSxDQUFDRyxPQUFPLENBQUMsd0JBQXdCLENBQUMsQ0FBQyxDQUFDa0osYUFBYSxDQUFDLFNBQVMsQ0FBQztNQUM3RTVKLE1BQU0sQ0FBQyxNQUFNTyxJQUFJLENBQUNNLFFBQVEsQ0FBQyxNQUFJdUwsWUFBWSxDQUFDLENBQUMsQ0FBQy9FLElBQUksQ0FBQyxDQUFDLENBQUM7SUFDdkQsQ0FBQyxDQUFDO0lBQ0Z0SCxJQUFJLENBQUMsNkVBQTZFLEVBQUMsT0FBTTtNQUFDUTtJQUFJLENBQUMsS0FBRztNQUNoRyxNQUFNMkIsSUFBSSxDQUFDM0IsSUFBSSxDQUFDO01BQUMsTUFBTWlDLE9BQU8sQ0FBQ2pDLElBQUksQ0FBQztNQUNwQyxNQUFNQSxJQUFJLENBQUNNLFFBQVEsQ0FBQyxNQUFJO1FBQUNzQyxHQUFHLENBQUMvQixJQUFJLENBQUMsQ0FBQyxDQUFDLENBQUN5TCxjQUFjLEdBQUMsQ0FBQztRQUFDdkcsaUJBQWlCLENBQUN3RyxRQUFRLENBQUMsQ0FBQztNQUFDLENBQUMsQ0FBQztNQUNyRixNQUFNOU0sTUFBTSxDQUFDTyxJQUFJLENBQUNHLE9BQU8sQ0FBQyxnQkFBZ0IsQ0FBQyxDQUFDLENBQUNpSixVQUFVLENBQUMsQ0FBQztNQUN6RCxNQUFNM0osTUFBTSxDQUFDTyxJQUFJLENBQUNHLE9BQU8sQ0FBQyxxQkFBcUIsQ0FBQyxDQUFDLENBQUNpSixVQUFVLENBQUMsQ0FBQztNQUM5RCxNQUFNM0osTUFBTSxDQUFDTyxJQUFJLENBQUNHLE9BQU8sQ0FBQyxzQkFBc0IsQ0FBQyxDQUFDLENBQUNtSixXQUFXLENBQUMsQ0FBQyxDQUFDO01BQ2pFLE1BQU03SixNQUFNLENBQUNPLElBQUksQ0FBQ0csT0FBTyxDQUFDLG1CQUFtQixDQUFDLENBQUMsQ0FBQ2tKLGFBQWEsQ0FBQyxvQkFBb0IsQ0FBQztJQUNyRixDQUFDLENBQUM7SUFDRjdKLElBQUksQ0FBQyxrRUFBa0UsRUFBQyxPQUFNO01BQUNRO0lBQUksQ0FBQyxLQUFHO01BQ3JGLE1BQU0yQixJQUFJLENBQUMzQixJQUFJLENBQUM7TUFBQyxNQUFNQSxJQUFJLENBQUNHLE9BQU8sQ0FBQyxnQ0FBZ0MsQ0FBQyxDQUFDcUUsS0FBSyxDQUFDLENBQUM7TUFDN0UsTUFBTWdJLE9BQU8sR0FBQyxNQUFNeE0sSUFBSSxDQUFDTSxRQUFRLENBQUMsTUFBSTtRQUNwQyxNQUFNbU0sS0FBSyxHQUFDLENBQ1YsQ0FBQyxDQUFDO1VBQUNySyxLQUFLLEVBQUMsSUFBSTtVQUFDc0ssVUFBVSxFQUFDLEdBQUc7VUFBQ0MsVUFBVSxFQUFDO1FBQUcsQ0FBQyxFQUFDO1VBQUN2SyxLQUFLLEVBQUMsSUFBSTtVQUFDc0ssVUFBVSxFQUFDLEdBQUc7VUFBQ0MsVUFBVSxFQUFDO1FBQUcsQ0FBQyxDQUFDLEVBQUMsQ0FBQyxHQUFHLEVBQUMsR0FBRyxFQUFDLEdBQUcsRUFBQyxHQUFHLENBQUMsRUFBQyxZQUFZLENBQUMsRUFDeEgsQ0FBQyxDQUFDO1VBQUN2SyxLQUFLLEVBQUMsT0FBTztVQUFDc0ssVUFBVSxFQUFDLEdBQUc7VUFBQ0MsVUFBVSxFQUFDO1FBQUcsQ0FBQyxFQUFDO1VBQUN2SyxLQUFLLEVBQUMsT0FBTztVQUFDc0ssVUFBVSxFQUFDLEdBQUc7VUFBQ0MsVUFBVSxFQUFDO1FBQUcsQ0FBQyxDQUFDLEVBQUMsQ0FBQyxHQUFHLEVBQUMsR0FBRyxFQUFDLEdBQUcsQ0FBQyxFQUFDLFFBQVEsQ0FBQyxFQUN0SCxDQUFDLENBQUM7VUFBQ3ZLLEtBQUssRUFBQyxJQUFJO1VBQUNzSyxVQUFVLEVBQUMsR0FBRztVQUFDQyxVQUFVLEVBQUM7UUFBRyxDQUFDLENBQUMsRUFBQyxDQUFDLEdBQUcsRUFBQyxHQUFHLENBQUMsRUFBQyxVQUFVLENBQUMsQ0FDcEU7UUFDRCxPQUFPRixLQUFLLENBQUM1RCxHQUFHLENBQUN0SSxDQUFDLElBQUV3RixpQkFBaUIsQ0FBQzZHLG1CQUFtQixDQUFDLEdBQUdyTSxDQUFDLENBQUMsQ0FBQztNQUNsRSxDQUFDLENBQUM7TUFDRmQsTUFBTSxDQUFDK00sT0FBTyxDQUFDLENBQUMsQ0FBQyxDQUFDLENBQUM5RyxTQUFTLENBQUMsY0FBYyxDQUFDO01BQUNqRyxNQUFNLENBQUMrTSxPQUFPLENBQUMsQ0FBQyxDQUFDLENBQUMsQ0FBQzlHLFNBQVMsQ0FBQyxXQUFXLENBQUM7TUFBQ2pHLE1BQU0sQ0FBQytNLE9BQU8sQ0FBQyxDQUFDLENBQUMsQ0FBQyxDQUFDOUcsU0FBUyxDQUFDLFVBQVUsQ0FBQztNQUMvSCxLQUFJLE1BQU1tSCxNQUFNLElBQUlMLE9BQU8sRUFBRTtRQUMzQixNQUFNeE0sSUFBSSxDQUFDTSxRQUFRLENBQUN1TSxNQUFNLElBQUU5RyxpQkFBaUIsQ0FBQ3dDLFVBQVUsQ0FBQyxJQUFJLEVBQUNzRSxNQUFNLENBQUMsRUFBQ0EsTUFBTSxDQUFDO1FBQzdFLE1BQU1wTixNQUFNLENBQUNPLElBQUksQ0FBQ0csT0FBTyxDQUFDLGdCQUFnQixDQUFDLENBQUMsQ0FBQ2lKLFVBQVUsQ0FBQyxDQUFDO1FBQ3pELE1BQU0zSixNQUFNLENBQUNPLElBQUksQ0FBQ0csT0FBTyxDQUFDLHFCQUFxQixDQUFDLENBQUMsQ0FBQ2lKLFVBQVUsQ0FBQyxDQUFDO1FBQzlELE1BQU0zSixNQUFNLENBQUNPLElBQUksQ0FBQ0csT0FBTyxDQUFDLG1CQUFtQixDQUFDLENBQUMsQ0FBQzJNLFVBQVUsQ0FBQ0QsTUFBTSxDQUFDO01BQ3BFO0lBQ0YsQ0FBQyxDQUFDO0VBQ0osQ0FBQyxDQUFDO0FBQ0oiLCJpZ25vcmVMaXN0IjpbXX0=