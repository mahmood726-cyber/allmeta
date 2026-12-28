# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: pairwise-h005-h007.spec.mjs >> TruthCert-PairwisePro-v1.0-fast.html, 390px: H005-H007 exact inputs and visible refusal
- Location: hub\shared\tests\pairwise-h005-h007.spec.mjs:10:3

# Error details

```
Test timeout of 90000ms exceeded.
```

```
Error: locator.click: Test timeout of 90000ms exceeded.
Call log:
  - waiting for locator('[data-tab="data"]')
    - locator resolved to <button data-tab="data" class="tab-btn tab-btn--active">…</button>
  - attempting click action
    2 × waiting for element to be visible, enabled and stable
      - element is visible, enabled and stable
      - scrolling into view if needed
      - done scrolling
      - <div id="appLoader">…</div> intercepts pointer events
    - retrying click action
    - waiting 20ms
    - waiting for element to be visible, enabled and stable
    - element is visible, enabled and stable
    - scrolling into view if needed
    - done scrolling
    - <div id="appLoader">…</div> intercepts pointer events
  2 × retrying click action
      - waiting 100ms
      - waiting for element to be visible, enabled and stable
      - element is visible, enabled and stable
      - scrolling into view if needed
      - done scrolling
      - <header role="banner" class="app-header">…</header> intercepts pointer events
  - retrying click action
    - waiting 500ms
    - waiting for element to be visible, enabled and stable
    - element is visible, enabled and stable
    - scrolling into view if needed
    - done scrolling
    - performing click action
    40 × <div class="quick-start-content">…</div> from <div id="quickStartModal" class="quick-start-modal active">…</div> subtree intercepts pointer events
     - retrying click action
       - waiting 500ms
       - waiting for element to be visible, enabled and stable
       - element is visible, enabled and stable
       - scrolling into view if needed
       - done scrolling
       - <div class="quick-start-content">…</div> from <div id="quickStartModal" class="quick-start-modal active">…</div> subtree intercepts pointer events
     - retrying click action
       - waiting 500ms
       - waiting for element to be visible, enabled and stable
       - element is visible, enabled and stable
       - scrolling into view if needed
       - done scrolling
       - <div id="quickStartModal" class="quick-start-modal active">…</div> intercepts pointer events
     - retrying click action
       - waiting 500ms
       - waiting for element to be visible, enabled and stable
       - element is visible, enabled and stable
       - scrolling into view if needed
       - done scrolling
       - <div id="quickStartModal" class="quick-start-modal active">…</div> intercepts pointer events
     - retrying click action
       - waiting 500ms
       - waiting for element to be visible, enabled and stable
       - element is visible, enabled and stable
       - scrolling into view if needed
       - done scrolling
    - <div class="quick-start-content">…</div> from <div id="quickStartModal" class="quick-start-modal active">…</div> subtree intercepts pointer events
  - retrying click action
    - waiting 500ms
    - waiting for element to be visible, enabled and stable
    - element is visible, enabled and stable
    - scrolling into view if needed
    - done scrolling
    - <div class="quick-start-content">…</div> from <div id="quickStartModal" class="quick-start-modal active">…</div> subtree intercepts pointer events
  - retrying click action
    - waiting 500ms

```

# Page snapshot

```yaml
- generic [active] [ref=e1]:
  - link "Skip to main content" [ref=e2] [cursor=pointer]:
    - /url: "#main-content"
  - banner [ref=e4]:
    - generic [ref=e6]:
      - generic [ref=e8]: TC
      - button "ℹ️ Cite" [ref=e9] [cursor=pointer]
      - generic [ref=e10]:
        - combobox "Data Type Select" [ref=e12] [cursor=pointer]:
          - option "Binary (2-arm)" [selected]
          - option "Continuous (2-arm)"
          - option "Time-to-Event (HR)"
          - option "Proportion (1-arm)"
          - option "Generic (yi, vi)"
          - option "Correlation (r, n)"
        - combobox "Effect Measure Select" [ref=e14] [cursor=pointer]:
          - option "Odds Ratio" [selected]
          - option "Risk Ratio"
          - option "Risk Difference"
        - combobox "Tau2Method Select" [ref=e16] [cursor=pointer]:
          - option "REML (Recommended)"
          - option "DerSimonian-Laird" [selected]
          - option "Paule-Mandel"
          - option "Paule-Mandel Median-Unbiased"
          - option "Maximum Likelihood"
          - option "Hunter-Schmidt"
          - option "Hunter-Schmidt (k-corrected)"
          - option "Sidik-Jonkman"
          - option "Hedges"
          - option "Empirical Bayes"
          - option "Generalized Q"
          - option "Generalized Q Modified"
          - option "Profile Likelihood"
          - option "Two-Step DL"
          - option "Cochran ANOVA"
          - option "Binomial-Normal Marginal"
          - option "Q-Generalized Robust"
        - button "▶ Run Analysis" [ref=e17] [cursor=pointer]:
          - generic [ref=e18]: ▶
          - generic [ref=e19]: Run Analysis
        - button "🔬 Full" [ref=e20] [cursor=pointer]
        - generic "Load project file" [ref=e21] [cursor=pointer]: Load
        - button "Toggle theme" [ref=e22] [cursor=pointer]:
          - generic [ref=e23]: 🌙
    - button "Quick Start" [ref=e24] [cursor=pointer]
    - button "? Help" [ref=e25] [cursor=pointer]:
      - generic [ref=e26]: "?"
      - text: Help
  - main [ref=e27]:
    - generic [ref=e28]:
      - navigation [ref=e29]:
        - button [ref=e30] [cursor=pointer]
        - button "Analysis" [ref=e31] [cursor=pointer]
        - button "Decision-Driven Meta-Analysis" [ref=e32] [cursor=pointer]
        - button "Heterogeneity" [ref=e34] [cursor=pointer]
        - button "Publication Bias" [ref=e35] [cursor=pointer]
        - button "Clinical Utility" [ref=e36] [cursor=pointer]
        - button "Multi-Outcome Analysis" [ref=e37] [cursor=pointer]
        - button "Demo Datasets" [ref=e38] [cursor=pointer]
        - button "Validation" [ref=e39] [cursor=pointer]
        - button "Cross-Disciplinary Methods" [ref=e40] [cursor=pointer]
        - button "Code Export" [ref=e42] [cursor=pointer]
        - button "TruthCert Verdict" [ref=e43] [cursor=pointer]
        - button "S14-HTA+ Economic Analysis" [ref=e44] [cursor=pointer]
        - button "Advanced Methods" [ref=e45] [cursor=pointer]
        - button "Report" [ref=e46] [cursor=pointer]
        - text: →
      - generic [ref=e49]:
        - generic [ref=e50]:
          - generic [ref=e51]:
            - heading "📊 Study Data Entry" [level=2] [ref=e52]:
              - generic [ref=e53]: 📊
              - text: Study Data Entry
            - generic [ref=e54]:
              - button "+ Add Study" [ref=e55] [cursor=pointer]
              - button "Load Demo" [ref=e56] [cursor=pointer]
              - button "Import CSV" [ref=e57] [cursor=pointer]
              - button "📊 KM Import" [ref=e58] [cursor=pointer]
              - button "Export CSV" [ref=e59] [cursor=pointer]
              - button "📊 Export to R" [ref=e60] [cursor=pointer]
              - button "Clear All" [ref=e61] [cursor=pointer]
          - group [ref=e62]:
            - generic "CSV File Format Instructions (click to expand)" [ref=e63] [cursor=pointer]
          - table [ref=e66]:
            - rowgroup [ref=e67]:
              - row "# Study Name Events (T) N (T) Events (C) N (C) Subgroup" [ref=e68]:
                - columnheader "#" [ref=e69]
                - columnheader "Study Name" [ref=e70]
                - columnheader "Events (T)" [ref=e71]
                - columnheader "N (T)" [ref=e72]
                - columnheader "Events (C)" [ref=e73]
                - columnheader "N (C)" [ref=e74]
                - columnheader "Subgroup" [ref=e75]
                - columnheader [ref=e76]
            - rowgroup [ref=e77]:
              - row "1 Remove study" [ref=e78]:
                - cell "1" [ref=e79]
                - cell [ref=e80]:
                  - textbox "Author Year" [ref=e81]
                - cell [ref=e82]:
                  - spinbutton [ref=e83]
                - cell [ref=e84]:
                  - spinbutton [ref=e85]
                - cell [ref=e86]:
                  - spinbutton [ref=e87]
                - cell [ref=e88]:
                  - spinbutton [ref=e89]
                - cell [ref=e90]:
                  - textbox [ref=e91]
                - cell "Remove study" [ref=e92]:
                  - button "Remove study" [ref=e93] [cursor=pointer]: ×
              - row "2 Remove study" [ref=e94]:
                - cell "2" [ref=e95]
                - cell [ref=e96]:
                  - textbox "Author Year" [ref=e97]
                - cell [ref=e98]:
                  - spinbutton [ref=e99]
                - cell [ref=e100]:
                  - spinbutton [ref=e101]
                - cell [ref=e102]:
                  - spinbutton [ref=e103]
                - cell [ref=e104]:
                  - spinbutton [ref=e105]
                - cell [ref=e106]:
                  - textbox [ref=e107]
                - cell "Remove study" [ref=e108]:
                  - button "Remove study" [ref=e109] [cursor=pointer]: ×
              - row "3 Remove study" [ref=e110]:
                - cell "3" [ref=e111]
                - cell [ref=e112]:
                  - textbox "Author Year" [ref=e113]
                - cell [ref=e114]:
                  - spinbutton [ref=e115]
                - cell [ref=e116]:
                  - spinbutton [ref=e117]
                - cell [ref=e118]:
                  - spinbutton [ref=e119]
                - cell [ref=e120]:
                  - spinbutton [ref=e121]
                - cell [ref=e122]:
                  - textbox [ref=e123]
                - cell "Remove study" [ref=e124]:
                  - button "Remove study" [ref=e125] [cursor=pointer]: ×
              - row "4 Remove study" [ref=e126]:
                - cell "4" [ref=e127]
                - cell [ref=e128]:
                  - textbox "Author Year" [ref=e129]
                - cell [ref=e130]:
                  - spinbutton [ref=e131]
                - cell [ref=e132]:
                  - spinbutton [ref=e133]
                - cell [ref=e134]:
                  - spinbutton [ref=e135]
                - cell [ref=e136]:
                  - spinbutton [ref=e137]
                - cell [ref=e138]:
                  - textbox [ref=e139]
                - cell "Remove study" [ref=e140]:
                  - button "Remove study" [ref=e141] [cursor=pointer]: ×
              - row "5 Remove study" [ref=e142]:
                - cell "5" [ref=e143]
                - cell [ref=e144]:
                  - textbox "Author Year" [ref=e145]
                - cell [ref=e146]:
                  - spinbutton [ref=e147]
                - cell [ref=e148]:
                  - spinbutton [ref=e149]
                - cell [ref=e150]:
                  - spinbutton [ref=e151]
                - cell [ref=e152]:
                  - spinbutton [ref=e153]
                - cell [ref=e154]:
                  - textbox [ref=e155]
                - cell "Remove study" [ref=e156]:
                  - button "Remove study" [ref=e157] [cursor=pointer]: ×
        - generic [ref=e158]:
          - generic [ref=e159]:
            - heading "Model Settings" [level=3] [ref=e161]
            - generic [ref=e162]:
              - generic [ref=e163]:
                - generic [ref=e164]:
                  - text: τ² Estimator
                  - generic [ref=e165]: "?"
                - combobox "Model Settings" [ref=e167] [cursor=pointer]:
                  - option "REML (Recommended)"
                  - option "DerSimonian-Laird" [selected]
                  - option "Paule-Mandel"
                  - option "Paule-Mandel Median-Unbiased"
                  - option "Maximum Likelihood"
                  - option "Hunter-Schmidt"
                  - option "Hunter-Schmidt (k-corrected)"
                  - option "Sidik-Jonkman"
                  - option "Hedges"
                  - option "Empirical Bayes"
                  - option "Generalized Q"
                  - option "Generalized Q Modified"
                  - option "Profile Likelihood"
                  - option "Two-Step DL"
                  - option "Cochran ANOVA"
                  - option "Binomial-Normal Marginal"
                  - option "Q-Generalized Robust"
              - generic [ref=e168]:
                - checkbox "HKSJ Adjustment ?" [checked] [ref=e169]
                - generic [ref=e170]:
                  - text: HKSJ Adjustment
                  - generic [ref=e171]: "?"
                - generic [ref=e172]: ⓘ
              - generic [ref=e173]:
                - checkbox "Bayesian Analysis ?" [ref=e174]
                - generic [ref=e175]:
                  - strong [ref=e176]: "Bayesian Methods:"
                  - text: Full MCMC with Gibbs sampling (4 chains, convergence diagnostics). Bayes Factors use Savage-Dickey approximation. Results validated against brms/metaBMA.
                - generic [ref=e177]:
                  - text: Bayesian Analysis
                  - generic [ref=e178]: "?"
                - generic [ref=e179]: ⓘ
              - generic [ref=e180]:
                - generic [ref=e181]:
                  - text: Direction
                  - generic [ref=e182]: "?"
                - generic [ref=e183]:
                  - generic [ref=e184]:
                    - radio "Direction" [checked] [ref=e185]
                    - text: Lower is better
                  - generic [ref=e186]:
                    - radio "Direction" [ref=e187]
                    - text: Higher is better
              - generic [ref=e188]:
                - generic [ref=e189]:
                  - text: Continuity Correction
                  - generic [ref=e190]: "?"
                - combobox "Cc Method Select" [ref=e192] [cursor=pointer]:
                  - option "Constant (0.5)" [selected]
                  - option "Treatment-arm"
                  - option "Empirical"
                  - option "None (exclude zeros)"
                - paragraph [ref=e193]: Applied when cells have zero events
          - generic [ref=e194]:
            - heading "Data Summary" [level=3] [ref=e196]
            - generic [ref=e197]:
              - generic [ref=e198]:
                - generic [ref=e199]:
                  - generic [ref=e200]: "0"
                  - generic [ref=e201]: Studies
                - generic [ref=e202]:
                  - generic [ref=e203]: "0"
                  - generic [ref=e204]: Total N
              - generic [ref=e205]: "Analysis blocked: incomplete or invalid data in row(s) 1, 2, 3, 4, 5. Correct or remove these rows."
    - text: →
  - generic [ref=e207]:
    - generic [ref=e213]:
      - heading "Welcome to TruthCert-PairwisePro" [level=2] [ref=e214]
      - paragraph [ref=e215]: This wizard will help you get started with your first meta-analysis in 4 easy steps.
      - generic [ref=e216]:
        - heading "What you will learn:" [level=4] [ref=e217]
        - list [ref=e218]:
          - listitem [ref=e219]: How to enter or load study data
          - listitem [ref=e220]: How to run a meta-analysis
          - listitem [ref=e221]: How to interpret the TruthCert verdict
          - listitem [ref=e222]: How to use advanced features
    - generic [ref=e223]:
      - button "Back" [ref=e224] [cursor=pointer]
      - button "Skip Tutorial" [ref=e225] [cursor=pointer]
      - button "Next" [ref=e226] [cursor=pointer]
```

# Test source

```ts
  1  | import {test,expect} from '@playwright/test';
  2  | import fs from 'node:fs';
  3  | const R=JSON.parse(fs.readFileSync(new URL('./unit/pairwise-h005-h007-reference.json',import.meta.url),'utf8'));
  4  | const cases={
  5  |   EB:{dataType:'generic',effectMeasure:'MD',tau2Method:'EB',rows:[-100,0,100].map((yi,i)=>({name:'s'+i,yi,vi:1}))},
  6  |   DL:{dataType:'generic',effectMeasure:'MD',tau2Method:'DL',rows:[{name:'precise',yi:0,vi:1e-20},{name:'other',yi:10,vi:1}]},
  7  |   missing:{dataType:'binary',effectMeasure:'OR',tau2Method:'DL',rows:[{name:'missing',events_t:'',n_t:100,events_c:10,n_c:100},{name:'second',events_t:20,n_t:100,events_c:10,n_c:100},{name:'third',events_t:30,n_t:100,events_c:10,n_c:100}]},
  8  | };
  9  | for(const file of ['TruthCert-PairwisePro-v1.0-bundle.html','TruthCert-PairwisePro-v1.0-fast.html']) for(const width of [1280,390]) {
  10 |   test(`${file}, ${width}px: H005-H007 exact inputs and visible refusal`,async({page})=>{
  11 |     await page.setViewportSize({width,height:900});
  12 |     await page.addInitScript(()=>localStorage.setItem('truthcert_visited','true'));
  13 |     const dialogs=[];page.on('dialog',async d=>{dialogs.push(d.message());await d.dismiss()});
  14 |     await page.route('**/*',r=>new URL(r.request().url()).origin===new URL(test.info().project.use.baseURL).origin?r.continue():r.abort());
  15 |     await page.goto('/Pairwiseai/'+file);
> 16 |     for(const name of ['EB','DL','missing']) {
     |                                               ^ Error: locator.click: Test timeout of 90000ms exceeded.
  17 |       await page.locator('[data-tab="data"]').click();
  18 |       await page.evaluate(c=>{
  19 |         Object.assign(AppState.settings,{dataType:c.dataType,effectMeasure:c.effectMeasure,tau2Method:c.tau2Method,hksj:false,bayesian:false});
  20 |         document.getElementById('studyTableBody').innerHTML='';c.rows.forEach(r=>addStudyRow(r,false));
  21 |         _updateDataSummary();runAnalysis();
  22 |       },cases[name]);
  23 |       await page.waitForFunction(()=>!document.getElementById('runAnalysisBtn').classList.contains('btn--loading'));
  24 |       const out=await page.evaluate(()=>({result:AppState.results,status:document.getElementById('dataStatusAlert').innerText}));
  25 |       await test.info().attach(name,{body:JSON.stringify(out,null,2),contentType:'application/json'});
  26 |       if(name==='missing') {
  27 |         expect(out.result).toBeNull();expect(out.status).toMatch(/incomplete|invalid/i);
  28 |         expect(dialogs.at(-1)).toMatch(/incomplete|invalid/i);
  29 |         await expect(page.locator('#dataStatusAlert')).toBeVisible();
  30 |         await expect(page.locator('#panel-analysis')).toContainText(/No results?:/);
  31 |       } else {
  32 |         expect(out.result.tau2Result.converged).toBe(true);
  33 |         const tol=name==='EB'?1e-4:1e-6;
  34 |         expect(Math.abs(out.result.tau2-R[name].tau2)).toBeLessThanOrEqual(tol);
  35 |         for(const k of ['theta','se','ci_lower','ci_upper']) expect(Math.abs(out.result.pooled[k]-R[name][k]),k).toBeLessThanOrEqual(tol);
  36 |         if(name==='DL') expect(Math.abs(out.result.het.I2-R.DL.I2)).toBeLessThanOrEqual(1e-6);
  37 |         expect(out.status).not.toContain('Fell back');
  38 |       }
  39 |     }
  40 |     await page.locator('#dataStatusAlert').scrollIntoViewIfNeeded();
  41 |     await page.screenshot({path:test.info().outputPath('incomplete-input.png')});
  42 |   });
  43 | }
  44 | 
```