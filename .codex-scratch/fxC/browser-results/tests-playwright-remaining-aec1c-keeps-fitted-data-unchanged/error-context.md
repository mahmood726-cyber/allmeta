# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: tests\playwright\remaining-plots.spec.mjs >> Remaining plots at 1280px >> IPD Net Heat uses actual netmeta output and keeps fitted data unchanged
- Location: tests\playwright\remaining-plots.spec.mjs:119:5

# Error details

```
Error: expect(locator).toContainText(expected) failed

Locator: locator('#netHeatPlotStatus')
Expected substring: "Insufficient number of designs"
Received string:    "Net Heat unavailable: Error in `loadNamespace(x)`: there is no package called ‘netmeta’ You can retry after checking the data or network connection."
Timeout: 5000ms

Call log:
  - Expect "toContainText" with timeout 5000ms
  - waiting for locator('#netHeatPlotStatus')
    8 × locator resolved to <p role="status" id="netHeatPlotStatus">Net Heat unavailable: Error in `loadNamespace(x)`…</p>
      - unexpected value "Net Heat unavailable: Error in `loadNamespace(x)`: there is no package called ‘netmeta’ You can retry after checking the data or network connection."

```

# Page snapshot

```yaml
- generic [active] [ref=e1]:
  - generic [ref=e2]:
    - generic [ref=e3]:
      - strong [ref=e4]: "Privacy Notice:"
      - text: Session auto-save stores data (including any loaded patient data) in your browser's localStorage in
      - emphasis [ref=e5]: unencrypted
      - text: form. For sensitive/identifiable patient data, consider disabling auto-save or clearing your session after use. All processing is client-side — no data is transmitted to any server.
    - button "I Understand" [ref=e6] [cursor=pointer]
  - link "Back to Ahmadmeta hub" [ref=e7] [cursor=pointer]:
    - /url: ../
    - text: ← Ahmadmeta
  - link "Skip to main content" [ref=e8] [cursor=pointer]:
    - /url: "#main-content"
  - banner [ref=e9]:
    - generic [ref=e10]:
      - generic [ref=e11]: IPD
      - generic [ref=e12]:
        - generic [ref=e13]: IPD Meta-Analysis Pro
        - generic [ref=e14]: Individual Patient Data Analysis
    - generic [ref=e15]:
      - generic [ref=e16]:
        - button "Smart Interpret" [ref=e17] [cursor=pointer]
        - button "CART Subgroups" [ref=e18] [cursor=pointer]
        - button "Risk Predict" [ref=e19] [cursor=pointer]
        - button "Living SR" [ref=e20] [cursor=pointer]
        - button "Federated" [ref=e21] [cursor=pointer]
        - button "PRISMA-IPD" [ref=e22] [cursor=pointer]
        - button "Power Monitor" [ref=e23] [cursor=pointer]
      - generic [ref=e24]:
        - button "Undo" [disabled] [ref=e25]: ↶
        - button "Redo" [disabled] [ref=e26]: ↷
      - generic "Session status" [ref=e27]:
        - generic [ref=e28]: ○
        - generic [ref=e29]: Unsaved
      - button "File ▼" [ref=e31] [cursor=pointer]
      - button "Analysis ▼" [ref=e33] [cursor=pointer]
      - button "Data ▼" [ref=e35] [cursor=pointer]
      - button "Reference ▼" [ref=e37] [cursor=pointer]
      - button "Help ▼" [ref=e39] [cursor=pointer]
      - button "Tests" [ref=e40] [cursor=pointer]
      - button "40 Beyond R" [ref=e41] [cursor=pointer]
      - button "TruthCert" [ref=e42] [cursor=pointer]
      - button "IPD 80%" [ref=e43] [cursor=pointer]
      - button "SOP Lock" [ref=e44] [cursor=pointer]
      - button "API Spec" [ref=e45] [cursor=pointer]
      - button "Adoption12" [ref=e46] [cursor=pointer]
      - button "Toggle theme" [ref=e47] [cursor=pointer]:
        - img [ref=e48]
  - navigation [ref=e51]:
    - generic [ref=e52]:
      - generic [ref=e53] [cursor=pointer]:
        - generic [ref=e54]: D
        - generic [ref=e55]: Data
      - generic [ref=e56] [cursor=pointer]:
        - generic [ref=e57]: C
        - generic [ref=e58]: Covariates
      - generic [ref=e59] [cursor=pointer]:
        - generic [ref=e60]: G
        - generic [ref=e61]: Integrity
      - generic [ref=e62] [cursor=pointer]:
        - generic [ref=e63]: "N"
        - generic [ref=e64]: Network
      - generic [ref=e65] [cursor=pointer]:
        - generic [ref=e66]: R
        - generic [ref=e67]: Results
      - generic [ref=e68] [cursor=pointer]:
        - generic [ref=e69]: K
        - generic [ref=e70]: Ranking
      - generic [ref=e71] [cursor=pointer]:
        - generic [ref=e72]: H
        - generic [ref=e73]: Heterogeneity
      - generic [ref=e74] [cursor=pointer]:
        - generic [ref=e75]: C
        - generic [ref=e76]: Consistency
      - generic [ref=e77] [cursor=pointer]:
        - generic [ref=e78]: B
        - generic [ref=e79]: Bayesian
      - generic [ref=e80] [cursor=pointer]:
        - generic [ref=e81]: P
        - generic [ref=e82]: Pub Bias
      - generic [ref=e83] [cursor=pointer]:
        - generic [ref=e84]: M
        - generic [ref=e85]: Meta-Reg
  - main [ref=e86]:
    - generic [ref=e88]:
      - generic [ref=e89]:
        - generic [ref=e91]:
          - generic [ref=e92]: C
          - text: Consistency Assessment (NMA)
        - generic [ref=e93]:
          - generic [ref=e94]:
            - generic [ref=e95]: Not computed
            - generic [ref=e96]: Global Test
          - generic [ref=e97]:
            - generic [ref=e98]: Not computed
            - generic [ref=e99]: Q Inconsistency
          - generic [ref=e100]:
            - generic [ref=e101]: Not computed
            - generic [ref=e102]: P-value
        - generic [ref=e104]: Consistency is not assessed on this tab, and with two treatments there is no indirect evidence to assess. For network data use "Node-Splitting" in "40+ Advanced Features" (Data tab).
      - generic [ref=e105]:
        - generic [ref=e107]: Node-Splitting Analysis
        - table [ref=e109]:
          - rowgroup [ref=e110]:
            - row "Comparison Direct Indirect Network RoR (95% CI) P-value" [ref=e111]:
              - columnheader "Comparison" [ref=e112]
              - columnheader "Direct" [ref=e113]
              - columnheader "Indirect" [ref=e114]
              - columnheader "Network" [ref=e115]
              - columnheader "RoR (95% CI)" [ref=e116]
              - columnheader "P-value" [ref=e117]
          - rowgroup [ref=e118]:
            - row "Not computed" [ref=e119]:
              - cell "Not computed" [ref=e120]
      - generic [ref=e121]:
        - generic [ref=e123]: Net Heat Plot
        - generic [ref=e124]:
          - generic [ref=e125]:
            - text: Connected component for Net Heat
            - combobox "Connected component for Net Heat" [ref=e126] [cursor=pointer]:
              - option "Choose a connected component"
              - option "Duloxetine, Escitalopram, Fluoxetine, Imipramine, Mirtazapine, Paroxetine, Placebo" [selected]
              - option "Bupropion, Sertraline, Venlafaxine"
          - button "Generate Net Heat in R" [ref=e127] [cursor=pointer]
          - status [ref=e128]: "Net Heat unavailable: Error in `loadNamespace(x)`: there is no package called ‘netmeta’ You can retry after checking the data or network connection."
```

# Test source

```ts
  34  |       // dataset with the page's own SeededRNG; the invalid-input path has its own test below.
  35  |       await page.evaluate(() => SeededRNG.withDeterminism(7, () => loadExampleData('survival')));
  36  |       await page.waitForTimeout(400);
  37  |       await page.evaluate(() => runAnalysis());
  38  |       await page.waitForFunction(() => !!APP.results?.pooled);
  39  |       expect(await page.evaluate(() => Number.isFinite(APP.results.pooled.pooled) && APP.results.studies.every(s =>
  40  |         Number.isFinite(s.effect) && Number.isFinite(s.variance) && s.variance > 0)),
  41  |         'precondition: the seeded example gives every study an estimable effect').toBe(true);
  42  |       const before = await page.evaluate(() => JSON.stringify({ results: APP.results, config: APP.config, settings: APP.analysisSettings }));
  43  |       await page.locator('.nav-tab[data-panel="heterogeneity"]').click();
  44  |       await ink(page, 'baujatPlot'); await ink(page, 'looPlot');
  45  |       const d = await page.evaluate(() => IPDPlotCompletion.getDiagnostics());
  46  |       expect(d.rows.length).toBeGreaterThan(2);
  47  |       expect(d.method).toBe(await page.evaluate(() => APP.analysisSettings.reMethod));
  48  |       for (const row of d.rows) {
  49  |         expect(row.influence).toBeCloseTo(row.change ** 2 / row.omitted.variance, 10);
  50  |         expect(Number.isFinite(row.pearsonSquared)).toBe(true);
  51  |         expect(row.omitted.lower).toBeLessThan(row.omitted.upper);
  52  |       }
  53  |       await expect(page.locator('#influenceTableBody tr')).toHaveCount(d.rows.length);
  54  |       await page.evaluate(() => {
  55  |         window.__diagnosticRefits = 0;
  56  |         for (const key of ['fixedEffect', 'randomEffectsDL', 'randomEffectsREML', 'randomEffectsPM', 'randomEffectsSJ', 'randomEffectsHE', 'randomEffectsML']) {
  57  |           const original = MetaAnalysis[key];
  58  |           MetaAnalysis[key] = (...args) => { window.__diagnosticRefits++; return original(...args); };
  59  |         }
  60  |       });
  61  |       await page.locator('.nav-tab[data-panel="data"]').click();
  62  |       await page.locator('.nav-tab[data-panel="heterogeneity"]').click();
  63  |       await page.setViewportSize({ width: width + 30, height: 920 });
  64  |       await ink(page, 'baujatPlot'); await ink(page, 'looPlot');
  65  |       expect(await page.evaluate(() => window.__diagnosticRefits)).toBe(0);
  66  |       expect(await page.evaluate(() => JSON.stringify({ results: APP.results, config: APP.config, settings: APP.analysisSettings }))).toBe(before);
  67  |       expect(errors).toEqual([]);
  68  |       await info.attach('ipd-secondary-plots', { body: await page.screenshot({ fullPage: true }), contentType: 'image/png' });
  69  |     });
  70  |     test('IPD fixed-effect Baujat coordinates and omission intervals match independent arithmetic', async ({ page }) => {
  71  |       await ipd(page);
  72  |       const result = await page.evaluate(() => {
  73  |         const studies = [0.2,0.7,-0.1,0.4].map((effect,i) => ({study:'S'+(i+1),effect,variance:[.04,.01,.09,.03][i]}));
  74  |         const pooled = MetaAnalysis.fixedEffect(studies.map(s=>s.effect),studies.map(s=>s.variance));
  75  |         return IPDPlotCompletion.computeDiagnostics({studies,pooled},{reMethod:'FE',useHKSJ:false,confLevel:.95,outcomeType:'continuous',effectMeasure:'MD'});
  76  |       });
  77  |       const expected = [
  78  |         [0.5692307692307692,0.4061519082079567,0.7323096302535816,2.4767535608707343,0.42866888553531834],
  79  |         [0.248,0.012804321855193534,0.48319567814480646,3.431604407417358,4.941510346681002],
  80  |         [0.5578947368421053,0.4021325938697794,0.7136568798144313,4.199140016124698,0.29467649235962834],
  81  |         [0.5428571428571428,0.37486022989656675,0.7108540558177189,0.43895010301890186,0.10749798441279165]
  82  |       ];
  83  |       result.rows.forEach((r,i) => [r.omitted.estimate,r.omitted.lower,r.omitted.upper,r.pearsonSquared,r.influence].forEach((v,j) => expect(v).toBeCloseTo(expected[i][j],6)));
  84  |       expect(result.full.estimate).toBeCloseTo(0.5147540983606558,10);
  85  |     });
  86  |     test('IPD all seven estimators and HKSJ use the selected method in every omitted fit', async ({ page }) => {
  87  |       await ipd(page);
  88  |       const checks = await page.evaluate(() => {
  89  |         const methods = {FE:'fixedEffect',DL:'randomEffectsDL',REML:'randomEffectsREML',PM:'randomEffectsPM',SJ:'randomEffectsSJ',HE:'randomEffectsHE',ML:'randomEffectsML'};
  90  |         const studies = [.2,.7,-.1,.4,.6].map((effect,i) => ({study:'S'+i,effect,variance:[.04,.01,.09,.03,.07][i]}));
  91  |         const before=JSON.stringify(APP.config),checks=[];
  92  |         for(const [method,fn] of Object.entries(methods)) for(const hk of [false,true]) {
  93  |           const y=studies.map(s=>s.effect),v=studies.map(s=>s.variance);
  94  |           let pooled=MetaAnalysis[fn](y,v); if(hk)pooled=MetaAnalysis.applyHKSJ(pooled,y,v);
  95  |           const d=IPDPlotCompletion.computeDiagnostics({studies,pooled},{...APP.config,reMethod:method,useHKSJ:hk,confLevel:.90});
  96  |           for(let i=0;i<studies.length;i++) {
  97  |             const yy=y.filter((_,j)=>j!==i),vv=v.filter((_,j)=>j!==i);
  98  |             let expected=MetaAnalysis[fn](yy,vv); if(hk)expected=MetaAnalysis.applyHKSJ(expected,yy,vv);
  99  |             const se=hk?expected.seHKSJ:expected.se;
  100 |             const crit=hk?Stats.tQuantile(.95,yy.length-1):Stats.normalQuantile(.95);
  101 |             checks.push({method,hk,delta:d.rows[i].omitted.estimate-expected.pooled,seDelta:d.rows[i].omitted.se-se,lowerDelta:d.rows[i].omitted.lower-(expected.pooled-crit*se)});
  102 |           }
  103 |         }
  104 |         return {checks,unchanged:JSON.stringify(APP.config)===before};
  105 |       });
  106 |       expect(checks.unchanged).toBe(true);
  107 |       expect(checks.checks).toHaveLength(70);
  108 |       for(const x of checks.checks)for(const key of ['delta','seDelta','lowerDelta'])expect(Math.abs(x[key])).toBeLessThan(1e-10);
  109 |     });
  110 |     test('IPD missing data gives an actionable prerequisite instead of a blank chart', async ({ page }) => {
  111 |       await ipd(page);
  112 |       await page.locator('.nav-tab[data-panel="heterogeneity"]').click();
  113 |       await expect(page.locator('#baujatPlotStatus')).toContainText('Run a two-stage analysis');
  114 |       await expect(page.locator('#baujatPlot')).toBeHidden();
  115 |       await page.locator('.nav-tab[data-panel="consistency"]').click();
  116 |       await expect(page.locator('#netHeatPlotStatus')).toContainText('Load network data');
  117 |       await expect(page.locator('#netHeatPlot')).toBeHidden();
  118 |     });
  119 |     test('IPD Net Heat uses actual netmeta output and keeps fitted data unchanged', async ({ page }, info) => {
  120 |       test.setTimeout(240000);
  121 |       await ipd(page);
  122 |       await page.evaluate(() => loadExampleData('network_antidepressants'));
  123 |       await page.waitForTimeout(400);
  124 |       await page.locator('.nav-tab[data-panel="consistency"]').click();
  125 |       await expect(page.locator('#netHeatPlotStatus')).toContainText('disconnected components');
  126 |       const component=await page.locator('#ipdNetHeatComponent').evaluate(el=>[...el.options].find(o=>o.text.includes('Placebo')).value);
  127 |       await page.locator('#ipdNetHeatComponent').selectOption(component);
  128 |       const input = await page.evaluate(() => IPDPlotCompletion.networkInput());
  129 |       expect(input.componentNote).toContain('excluded by your selection');
  130 |       expect(input.rows.length).toBeGreaterThan(2);
  131 |       // The built-in example does not supply enough informative designs.
  132 |       await page.locator('#ipdNetHeatRun').click();
  133 |       await expect(page.locator('#ipdNetHeatRun')).toBeEnabled({timeout:200000});
> 134 |       await expect(page.locator('#netHeatPlotStatus')).toContainText('Insufficient number of designs');
      |                                                        ^ Error: expect(locator).toContainText(expected) failed
  135 |       await expect(page.locator('#netHeatPlot')).toBeHidden();
  136 |       // Separate synthetic continuous-outcome fixture: six two-arm designs,
  137 |       // each replicated. No published/example trial is altered or relabelled.
  138 |       await page.evaluate(() => {
  139 |         const studyKey=document.getElementById('varStudy').value;
  140 |         const treatmentKey=document.getElementById('varTreatment').value;
  141 |         const outcomeKey=document.getElementById('varEvent').value;
  142 |         document.getElementById('outcomeType').value='continuous';
  143 |         const pairs=[['A','B',1],['A','C',2],['A','D',3],['B','C',-1],['B','D',4],['C','D',.5]];
  144 |         APP.data=[];
  145 |         for(let j=0;j<pairs.length;j++)for(let repeat=0;repeat<2;repeat++)for(let arm=0;arm<2;arm++)for(let i=0;i<20;i++){
  146 |           const treatment=pairs[j][arm];
  147 |           const row={[studyKey]:'Synthetic_'+j+'_'+repeat,[treatmentKey]:treatment,treatment_name:treatment,
  148 |             [outcomeKey]:(arm?pairs[j][2]:0)+repeat*.1+(i-9.5)*.2};
  149 |           APP.data.push(row);
  150 |         }
  151 |         IPDPlotCompletion.schedule();
  152 |       });
  153 |       await expect(page.locator('#netHeatPlotStatus')).toContainText('Complete connected network');
  154 |       const before = await page.evaluate(() => JSON.stringify({data:APP.data,results:APP.results,config:APP.config}));
  155 |       await page.locator('#ipdNetHeatRun').click();
  156 |       await expect(page.locator('#ipdNetHeatRun')).toBeEnabled({timeout:200000});
  157 |       expect(await page.locator('#netHeatPlot').getAttribute('data-plot-state'), await page.locator('#netHeatPlotStatus').innerText()).toBe('ready');
  158 |       await ink(page,'netHeatPlot');
  159 |       expect(await page.locator('#netHeatPlot').evaluate(c=>Array.from(c.getContext('2d').getImageData(0,0,1,1).data))).toEqual([255,255,255,255]);
  160 |       await expect(page.locator('#netHeatPlotStatus')).toContainText('netmeta');
  161 |       await expect(page.locator('#netHeatPlotStatus')).toContainText('common-effect Net Heat');
  162 |       await page.setViewportSize({width:width+30,height:920});
  163 |       await ink(page,'netHeatPlot');
  164 |       expect(await page.evaluate(() => JSON.stringify({data:APP.data,results:APP.results,config:APP.config}))).toBe(before);
  165 |       await info.attach('real-netheat', {body:await page.screenshot({fullPage:true}),contentType:'image/png'});
  166 |     });
  167 |     test('WebR Studio captures every plot page, including commands outside the old regexp', async ({ page }, info) => {
  168 |       test.setTimeout(240000);
  169 |       await page.goto('/webr-studio/index.html',{waitUntil:'load'});
  170 |       await expect(page.locator('#btn-run')).toBeEnabled({timeout:100000});
  171 |       await page.locator('#r-code').fill('boxplot(1:10, main="Actual boxplot"); barplot(c(2,5,3), main="Actual barplot")');
  172 |       await page.locator('#btn-run').click();
  173 |       await expect(page.locator('#plot-host')).toHaveAttribute('data-plot-count','2',{timeout:150000});
  174 |       await expect(page.locator('#plot-host canvas')).toHaveCount(2);
  175 |       for(const c of await page.locator('#plot-host canvas').all())await expect(c).toBeVisible();
  176 |       await page.locator('#r-code').fill('plot(1:4, main="Replacement plot")');
  177 |       await page.locator('#btn-run').click();
  178 |       await expect(page.locator('#plot-host')).toHaveAttribute('data-plot-count','1',{timeout:60000});
  179 |       await expect(page.locator('#plot-host canvas')).toHaveCount(1);
  180 |       await info.attach('webr-captured-plot',{body:await page.screenshot({fullPage:true}),contentType:'image/png'});
  181 |       await page.locator('#r-code').fill('stop("deliberate-error-check")');
  182 |       await page.locator('#btn-run').click();
  183 |       await expect(page.locator('#r-output')).toContainText('deliberate-error-check',{timeout:60000});
  184 |       await expect(page.locator('#plot-host canvas')).toHaveCount(0);
  185 |       await expect(page.locator('#btn-run')).toBeEnabled();
  186 |     });
  187 |   });
  188 | }
  189 | 
```