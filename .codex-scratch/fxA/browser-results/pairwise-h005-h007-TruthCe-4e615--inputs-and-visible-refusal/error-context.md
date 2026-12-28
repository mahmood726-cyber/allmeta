# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: pairwise-h005-h007.spec.mjs >> TruthCert-PairwisePro-v1.0-bundle.html, 390px: H005-H007 exact inputs and visible refusal
- Location: hub\shared\tests\pairwise-h005-h007.spec.mjs:10:3

# Error details

```
Test timeout of 90000ms exceeded.
```

```
Error: locator.click: Test timeout of 90000ms exceeded.
Call log:
  - waiting for locator('[data-tab="data"]')
    - locator resolved to <button class="tab-btn" data-tab="data">…</button>
  - attempting click action
    - waiting for element to be visible, enabled and stable
    - element is visible, enabled and stable
    - scrolling into view if needed
    - done scrolling
    - performing click action
    - <div class="quick-start-content">…</div> from <div id="quickStartModal" class="quick-start-modal active">…</div> subtree intercepts pointer events
  - retrying click action
    - waiting for element to be visible, enabled and stable
    - element is visible, enabled and stable
    - scrolling into view if needed
    - done scrolling
    - <div class="quick-start-content">…</div> from <div id="quickStartModal" class="quick-start-modal active">…</div> subtree intercepts pointer events
  - retrying click action
    - waiting 20ms
    - waiting for element to be visible, enabled and stable
    - element is visible, enabled and stable
    - scrolling into view if needed
    - done scrolling
    - <div class="quick-start-content">…</div> from <div id="quickStartModal" class="quick-start-modal active">…</div> subtree intercepts pointer events
  2 × retrying click action
      - waiting 100ms
      - waiting for element to be visible, enabled and stable
      - element is visible, enabled and stable
      - scrolling into view if needed
      - done scrolling
      - <div id="quickStartModal" class="quick-start-modal active">…</div> intercepts pointer events
  39 × retrying click action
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
  2 × retrying click action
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
- generic [ref=e1]:
  - link "Skip to main content" [ref=e2] [cursor=pointer]:
    - /url: "#main-content"
  - banner [ref=e4]:
    - generic [ref=e6]:
      - generic [ref=e8]: TC
      - button "ℹ️ Cite" [ref=e9] [cursor=pointer]
      - generic [ref=e10]:
        - button "Audit Pack" [ref=e11] [cursor=pointer]
        - combobox "Data Type Select" [ref=e13] [cursor=pointer]:
          - option "Binary (2-arm)" [selected]
          - option "Continuous (2-arm)"
          - option "Time-to-Event (HR)"
          - option "Proportion (1-arm)"
          - option "Generic (yi, vi)"
          - option "Correlation (r, n)"
        - combobox "Effect Measure Select" [ref=e15] [cursor=pointer]:
          - option "Odds Ratio" [selected]
          - option "Risk Ratio"
          - option "Risk Difference"
        - combobox "Tau2Method Select" [ref=e17] [cursor=pointer]:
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
        - button "▶ Run Analysis" [ref=e18] [cursor=pointer]:
          - generic [ref=e19]: ▶
          - generic [ref=e20]: Run Analysis
        - button "🔬 Full" [ref=e21] [cursor=pointer]
        - generic "Load project file" [ref=e22] [cursor=pointer]: Load
        - button "Toggle theme" [ref=e23] [cursor=pointer]:
          - generic [ref=e24]: 🌙
    - button "Quick Start" [ref=e25] [cursor=pointer]
    - button "? Help" [ref=e26] [cursor=pointer]:
      - generic [ref=e27]: "?"
      - text: Help
  - main [ref=e28]:
    - generic [ref=e29]:
      - navigation [ref=e30]:
        - button [active] [ref=e31] [cursor=pointer]
        - button "Analysis" [ref=e32] [cursor=pointer]
        - button "Decision-Driven Meta-Analysis" [ref=e33] [cursor=pointer]
        - button "Heterogeneity" [ref=e35] [cursor=pointer]
        - button "Publication Bias" [ref=e36] [cursor=pointer]
        - button "Clinical Utility" [ref=e37] [cursor=pointer]
        - button "Multi-Outcome Analysis" [ref=e38] [cursor=pointer]
        - button "Demo Datasets" [ref=e39] [cursor=pointer]
        - button "Validation" [ref=e40] [cursor=pointer]
        - button "Cross-Disciplinary Methods" [ref=e41] [cursor=pointer]
        - button "Code Export" [ref=e43] [cursor=pointer]
        - button "TruthCert Verdict" [ref=e44] [cursor=pointer]
        - button "S14-HTA+ Economic Analysis" [ref=e45] [cursor=pointer]
        - button "Advanced Methods" [ref=e46] [cursor=pointer]
        - button "Report" [ref=e47] [cursor=pointer]
        - text: →
      - generic [ref=e49]:
        - generic [ref=e50]:
          - generic [ref=e51]:
            - heading "📈 Pooled Effect Estimate" [level=2] [ref=e53]
            - generic [ref=e54]:
              - generic [ref=e55]:
                - generic [ref=e56]:
                  - generic [ref=e57]: "4.950"
                  - generic [ref=e58]: MD
                - generic [ref=e59]:
                  - generic [ref=e60]: "-4.849 – 14.749"
                  - generic [ref=e61]: 95% CI (Wald)
                - generic [ref=e62]:
                  - generic [ref=e63]: "0.3221"
                  - generic [ref=e64]: p-value
              - generic [ref=e65]:
                - generic [ref=e66]: ℹ️
                - generic [ref=e68]: Not statistically significant at α = 0.05. See DDMA tab for probability-based interpretation.
          - generic [ref=e69]:
            - heading "📉 Heterogeneity Summary" [level=2] [ref=e71]
            - generic [ref=e72]:
              - generic [ref=e73]:
                - generic [ref=e74]:
                  - generic [ref=e75]: 99.0%
                  - generic [ref=e76]: I² (High (investigate sources))
                - generic [ref=e77]:
                  - generic [ref=e78]: "49.5000"
                  - generic [ref=e79]: τ² (DL)
                - generic [ref=e80]:
                  - generic [ref=e81]: "7.0356"
                  - generic [ref=e82]: τ (SD of effects)
              - generic [ref=e83]:
                - paragraph [ref=e84]:
                  - strong [ref=e85]: Q
                  - text: = 100.00, df = 1, p = <0.001
                - paragraph [ref=e86]:
                  - strong [ref=e87]: "I² 95% CI:"
                  - text: 95.0% – 100.0%
        - generic [ref=e88]:
          - heading "Robustness Verdict" [level=2] [ref=e90]
          - generic [ref=e91]:
            - generic [ref=e92]:
              - generic [ref=e93]:
                - generic [ref=e94]: Fragile
                - generic [ref=e95]: Verdict
              - generic [ref=e96]:
                - generic [ref=e97]: "5"
                - generic [ref=e98]: Instability score
              - generic [ref=e99]:
                - generic [ref=e100]: 99.0%
                - generic [ref=e101]: I2
              - generic [ref=e102]:
                - generic [ref=e103]: "Yes"
                - generic [ref=e104]: PI crosses null
            - paragraph [ref=e105]: "Ensemble PI (Noma2023): -187.903 - 197.803"
            - list [ref=e106]:
              - listitem [ref=e107]: Very small evidence base (k < 5).
              - listitem [ref=e108]: High heterogeneity (I2 >= 75%).
              - listitem [ref=e109]: Prediction interval crosses the null effect.
        - generic [ref=e110]:
          - heading "Pairwise Pooling and Summary Measures" [level=2] [ref=e112]
          - generic [ref=e113]:
            - table [ref=e114]:
              - rowgroup [ref=e115]:
                - row "Model Estimate 95% CI tau2 p Note" [ref=e116]:
                  - columnheader "Model" [ref=e117]
                  - columnheader "Estimate" [ref=e118]
                  - columnheader "95% CI" [ref=e119]
                  - columnheader "tau2" [ref=e120]
                  - columnheader "p" [ref=e121]
                  - columnheader "Note" [ref=e122]
              - rowgroup [ref=e123]:
                - row "Random-effects (DL) 4.950 -4.849 - 14.749 49.5000 0.3221 Primary" [ref=e124]:
                  - cell "Random-effects (DL)" [ref=e125]
                  - cell "4.950" [ref=e126]
                  - cell "-4.849 - 14.749" [ref=e127]
                  - cell "49.5000" [ref=e128]
                  - cell "0.3221" [ref=e129]
                  - cell "Primary" [ref=e130]
                - row "Fixed-effect (tau2=0) 0.000 -0.000 - 0.000 0.0000 1.0000 Sensitivity" [ref=e131]:
                  - cell "Fixed-effect (tau2=0)" [ref=e132]
                  - cell "0.000" [ref=e133]
                  - cell "-0.000 - 0.000" [ref=e134]
                  - cell "0.0000" [ref=e135]
                  - cell "1.0000" [ref=e136]
                  - cell "Sensitivity" [ref=e137]
                - row "RE (REML) 4.950 -4.849 - 14.749 49.5000 0.3221 Tau2 estimator" [ref=e138]:
                  - cell "RE (REML)" [ref=e139]
                  - cell "4.950" [ref=e140]
                  - cell "-4.849 - 14.749" [ref=e141]
                  - cell "49.5000" [ref=e142]
                  - cell "0.3221" [ref=e143]
                  - cell "Tau2 estimator" [ref=e144]
                - row "RE (PM) 4.950 -4.849 - 14.749 49.5000 0.3221 Tau2 estimator" [ref=e145]:
                  - cell "RE (PM)" [ref=e146]
                  - cell "4.950" [ref=e147]
                  - cell "-4.849 - 14.749" [ref=e148]
                  - cell "49.5000" [ref=e149]
                  - cell "0.3221" [ref=e150]
                  - cell "Tau2 estimator" [ref=e151]
                - row "RE (PMM) 4.977 -9.552 - 19.506 109.4055 0.5019 Tau2 estimator" [ref=e152]:
                  - cell "RE (PMM)" [ref=e153]
                  - cell "4.977" [ref=e154]
                  - cell "-9.552 - 19.506" [ref=e155]
                  - cell "109.4055" [ref=e156]
                  - cell "0.5019" [ref=e157]
                  - cell "Tau2 estimator" [ref=e158]
                - row "RE (ML) 4.900 -2.027 - 11.827 24.4900 0.1656 Tau2 estimator" [ref=e159]:
                  - cell "RE (ML)" [ref=e160]
                  - cell "4.900" [ref=e161]
                  - cell "-2.027 - 11.827" [ref=e162]
                  - cell "24.4900" [ref=e163]
                  - cell "0.1656" [ref=e164]
                  - cell "Tau2 estimator" [ref=e165]
                - row "RE (HS) 0.000 -0.000 - 0.000 0.0000 1.0000 Tau2 estimator" [ref=e166]:
                  - cell "RE (HS)" [ref=e167]
                  - cell "0.000" [ref=e168]
                  - cell "-0.000 - 0.000" [ref=e169]
                  - cell "0.0000" [ref=e170]
                  - cell "1.0000" [ref=e171]
                  - cell "Tau2 estimator" [ref=e172]
                - row "RE (HSk) 0.000 -0.000 - 0.000 0.0000 1.0000 Tau2 estimator" [ref=e173]:
                  - cell "RE (HSk)" [ref=e174]
                  - cell "0.000" [ref=e175]
                  - cell "-0.000 - 0.000" [ref=e176]
                  - cell "0.0000" [ref=e177]
                  - cell "1.0000" [ref=e178]
                  - cell "Tau2 estimator" [ref=e179]
                - row "RE (SJ) 4.950 -4.803 - 14.702 49.0196 0.3199 Tau2 estimator" [ref=e180]:
                  - cell "RE (SJ)" [ref=e181]
                  - cell "4.950" [ref=e182]
                  - cell "-4.803 - 14.702" [ref=e183]
                  - cell "49.0196" [ref=e184]
                  - cell "0.3199" [ref=e185]
                  - cell "Tau2 estimator" [ref=e186]
                - row "RE (HE) 4.950 -4.849 - 14.749 49.5000 0.3221 Tau2 estimator" [ref=e187]:
                  - cell "RE (HE)" [ref=e188]
                  - cell "4.950" [ref=e189]
                  - cell "-4.849 - 14.749" [ref=e190]
                  - cell "49.5000" [ref=e191]
                  - cell "0.3221" [ref=e192]
                  - cell "Tau2 estimator" [ref=e193]
                - row "RE (EB) 4.950 -4.849 - 14.749 49.5000 0.3221 Tau2 estimator" [ref=e194]:
                  - cell "RE (EB)" [ref=e195]
                  - cell "4.950" [ref=e196]
                  - cell "-4.849 - 14.749" [ref=e197]
                  - cell "49.5000" [ref=e198]
                  - cell "0.3221" [ref=e199]
                  - cell "Tau2 estimator" [ref=e200]
                - row "RE (GENQ) 0.000 -0.000 - 0.000 0.0000 1.0000 Tau2 estimator" [ref=e201]:
                  - cell "RE (GENQ)" [ref=e202]
                  - cell "0.000" [ref=e203]
                  - cell "-0.000 - 0.000" [ref=e204]
                  - cell "0.0000" [ref=e205]
                  - cell "1.0000" [ref=e206]
                  - cell "Tau2 estimator" [ref=e207]
                - row "RE (GENQM) 4.981 -10.991 - 20.954 132.3242 0.5410 Tau2 estimator" [ref=e208]:
                  - cell "RE (GENQM)" [ref=e209]
                  - cell "4.981" [ref=e210]
                  - cell "-10.991 - 20.954" [ref=e211]
                  - cell "132.3242" [ref=e212]
                  - cell "0.5410" [ref=e213]
                  - cell "Tau2 estimator" [ref=e214]
                - row "RE (PL) 4.950 -4.849 - 14.749 49.5000 0.3221 Tau2 estimator" [ref=e215]:
                  - cell "RE (PL)" [ref=e216]
                  - cell "4.950" [ref=e217]
                  - cell "-4.849 - 14.749" [ref=e218]
                  - cell "49.5000" [ref=e219]
                  - cell "0.3221" [ref=e220]
                  - cell "Tau2 estimator" [ref=e221]
                - row "RE (DL2) 4.950 -4.849 - 14.749 49.5000 0.3221 Tau2 estimator" [ref=e222]:
                  - cell "RE (DL2)" [ref=e223]
                  - cell "4.950" [ref=e224]
                  - cell "-4.849 - 14.749" [ref=e225]
                  - cell "49.5000" [ref=e226]
                  - cell "0.3221" [ref=e227]
                  - cell "Tau2 estimator" [ref=e228]
                - row "RE (CA) 4.950 -4.849 - 14.749 49.5000 0.3221 Tau2 estimator" [ref=e229]:
                  - cell "RE (CA)" [ref=e230]
                  - cell "4.950" [ref=e231]
                  - cell "-4.849 - 14.749" [ref=e232]
                  - cell "49.5000" [ref=e233]
                  - cell "0.3221" [ref=e234]
                  - cell "Tau2 estimator" [ref=e235]
                - row "RE (BMM) 4.900 -2.027 - 11.827 24.4900 0.1656 Tau2 estimator" [ref=e236]:
                  - cell "RE (BMM)" [ref=e237]
                  - cell "4.900" [ref=e238]
                  - cell "-2.027 - 11.827" [ref=e239]
                  - cell "24.4900" [ref=e240]
                  - cell "0.1656" [ref=e241]
                  - cell "Tau2 estimator" [ref=e242]
            - generic [ref=e243]:
              - generic [ref=e244]:
                - generic [ref=e245]:
                  - generic [ref=e246]: N/A
                  - generic [ref=e247]: Relative change
                - generic [ref=e248]:
                  - generic [ref=e249]: N/A
                  - generic [ref=e250]: Absolute change @10% risk
                - generic [ref=e251]:
                  - generic [ref=e252]: N/A
                  - generic [ref=e253]: NNT/NNH @10% risk
                - generic [ref=e254]:
                  - generic [ref=e255]: N/A
                  - generic [ref=e256]: Direction agreement
              - paragraph [ref=e257]: "Estimator tau2 spread: N/A"
        - generic [ref=e258]:
          - heading "🔮 Prediction Intervals" [level=2] [ref=e260]
          - generic [ref=e262]:
            - generic [ref=e263]:
              - heading "Standard (HTS)" [level=4] [ref=e264]
              - paragraph [ref=e265]: "-104.720 – 114.620"
              - paragraph [ref=e266]: df = 1
            - generic [ref=e267]:
              - heading "Noma 2023 (τ²-adjusted)" [level=4] [ref=e268]
              - paragraph [ref=e269]: "-187.903 – 197.803"
              - paragraph [ref=e270]: Accounts for τ² uncertainty
            - generic [ref=e271]:
              - heading "Conformal (Distribution-free)" [level=4] [ref=e272]
              - paragraph [ref=e273]: Not computed in this analysis (the conformal interval is switched off in runAnalysis)
        - generic [ref=e274]:
          - heading "⚖️ Study Contributions" [level=2] [ref=e276]
          - table [ref=e278]:
            - rowgroup [ref=e279]:
              - row "Study Effect (MD) 95% CI SE Weight (%)" [ref=e280]:
                - columnheader "Study" [ref=e281]
                - columnheader "Effect (MD)" [ref=e282]
                - columnheader "95% CI" [ref=e283]
                - columnheader "SE" [ref=e284]
                - columnheader "Weight (%)" [ref=e285]
            - rowgroup [ref=e286]:
              - row "precise 0.000 -0.000 – 0.000 0.0000 50.5%" [ref=e287]:
                - cell "precise" [ref=e288]
                - cell "0.000" [ref=e289]
                - cell "-0.000 – 0.000" [ref=e290]
                - cell "0.0000" [ref=e291]
                - cell "50.5%" [ref=e292]:
                  - generic [ref=e296]: 50.5%
              - row "other 10.000 8.040 – 11.960 1.0000 49.5%" [ref=e297]:
                - cell "other" [ref=e298]
                - cell "10.000" [ref=e299]
                - cell "8.040 – 11.960" [ref=e300]
                - cell "1.0000" [ref=e301]
                - cell "49.5%" [ref=e302]:
                  - generic [ref=e306]: 49.5%
        - generic [ref=e307]:
          - generic [ref=e308]:
            - heading "🌲 Forest Plot" [level=2] [ref=e309]
            - generic [ref=e310]:
              - group "Download forest plot" [ref=e311]:
                - button "Download forest plot as SVG vector image" [ref=e312] [cursor=pointer]: SVG
                - button "Download forest plot as high-resolution PNG" [ref=e313] [cursor=pointer]: PNG
                - button "Download forest plot as JPG" [ref=e314] [cursor=pointer]: JPG
              - button "⚙️ Toggle Settings" [ref=e315] [cursor=pointer]:
                - text: ⚙️
                - generic [ref=e316]: Toggle
                - text: Settings
          - generic [ref=e320]:
            - img:
              - generic:
                - generic:
                  - generic:
                    - generic:
                      - generic: −5
                    - generic:
                      - generic: "0"
                    - generic:
                      - generic: "5"
                    - generic:
                      - generic: "10"
                    - generic:
                      - generic: "15"
                  - generic:
                    - generic:
                      - generic: precise
                    - generic:
                      - generic: other
                    - generic:
                      - generic: Pooled
            - img:
              - generic:
                - generic:
                  - generic: MD
                - generic:
                  - generic:
                    - generic:
                      - generic: 0.00 [-0.00, 0.00]
                - generic:
                  - generic:
                    - generic:
                      - generic: 10.00 [8.04, 11.96]
                - generic:
                  - generic:
                    - generic:
                      - generic: 4.95 [-4.85, 14.75]
            - generic [ref=e334]:
              - img [ref=e337] [cursor=pointer]
              - generic [ref=e339]:
                - img [ref=e341] [cursor=pointer]
                - img [ref=e344] [cursor=pointer]
              - generic [ref=e346]:
                - img [ref=e348] [cursor=pointer]
                - img [ref=e351] [cursor=pointer]
                - img [ref=e354] [cursor=pointer]
              - link "plotly-logomark" [ref=e357] [cursor=pointer]:
                - /url: https://plotly.com/
                - img "plotly-logomark" [ref=e358]
            - img
    - text: →
  - button "📝 View Report" [ref=e371] [cursor=pointer]:
    - text: 📝
    - generic [ref=e372]: View Report
  - generic [ref=e373]:
    - generic [ref=e374]: "Jump to:"
    - button "📈 Analysis" [ref=e375] [cursor=pointer]
    - button "📉 Heterogeneity" [ref=e376] [cursor=pointer]
    - button "🔍 Bias" [ref=e377] [cursor=pointer]
    - button "🎯 DDMA" [ref=e378] [cursor=pointer]
    - button "📝 Report" [ref=e379] [cursor=pointer]
  - generic [ref=e381]:
    - generic [ref=e387]:
      - heading "Welcome to TruthCert-PairwisePro" [level=2] [ref=e388]
      - paragraph [ref=e389]: This wizard will help you get started with your first meta-analysis in 4 easy steps.
      - generic [ref=e390]:
        - heading "What you will learn:" [level=4] [ref=e391]
        - list [ref=e392]:
          - listitem [ref=e393]: How to enter or load study data
          - listitem [ref=e394]: How to run a meta-analysis
          - listitem [ref=e395]: How to interpret the TruthCert verdict
          - listitem [ref=e396]: How to use advanced features
    - generic [ref=e397]:
      - button "Back" [ref=e398] [cursor=pointer]
      - button "Skip Tutorial" [ref=e399] [cursor=pointer]
      - button "Next" [ref=e400] [cursor=pointer]
  - img [ref=e401]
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
  12 |     const dialogs=[];page.on('dialog',async d=>{dialogs.push(d.message());await d.dismiss()});
  13 |     await page.route('**/*',r=>new URL(r.request().url()).origin===new URL(test.info().project.use.baseURL).origin?r.continue():r.abort());
  14 |     await page.goto('/Pairwiseai/'+file);
  15 |     for(const name of ['EB','DL','missing']) {
> 16 |       await page.locator('[data-tab="data"]').click();
     |                                               ^ Error: locator.click: Test timeout of 90000ms exceeded.
  17 |       await page.evaluate(c=>{
  18 |         Object.assign(AppState.settings,{dataType:c.dataType,effectMeasure:c.effectMeasure,tau2Method:c.tau2Method,hksj:false,bayesian:false});
  19 |         document.getElementById('studyTableBody').innerHTML='';c.rows.forEach(r=>addStudyRow(r,false));
  20 |         _updateDataSummary();runAnalysis();
  21 |       },cases[name]);
  22 |       await page.waitForFunction(()=>!document.getElementById('runAnalysisBtn').classList.contains('btn--loading'));
  23 |       const out=await page.evaluate(()=>({result:AppState.results,status:document.getElementById('dataStatusAlert').innerText}));
  24 |       await test.info().attach(name,{body:JSON.stringify(out,null,2),contentType:'application/json'});
  25 |       if(name==='missing') {
  26 |         expect(out.result).toBeNull();expect(out.status).toMatch(/incomplete|invalid/i);
  27 |         expect(dialogs.at(-1)).toMatch(/incomplete|invalid/i);
  28 |         await expect(page.locator('#dataStatusAlert')).toBeVisible();
  29 |         await expect(page.locator('#panel-analysis')).toContainText(/No results?:/);
  30 |       } else {
  31 |         expect(out.result.tau2Result.converged).toBe(true);
  32 |         const tol=name==='EB'?1e-4:1e-6;
  33 |         expect(Math.abs(out.result.tau2-R[name].tau2)).toBeLessThanOrEqual(tol);
  34 |         for(const k of ['theta','se','ci_lower','ci_upper']) expect(Math.abs(out.result.pooled[k]-R[name][k]),k).toBeLessThanOrEqual(tol);
  35 |         if(name==='DL') expect(Math.abs(out.result.het.I2-R.DL.I2)).toBeLessThanOrEqual(1e-6);
  36 |         expect(out.status).not.toContain('Fell back');
  37 |       }
  38 |     }
  39 |     await page.screenshot({path:test.info().outputPath('incomplete-input.png'),fullPage:true});
  40 |   });
  41 | }
  42 | 
```