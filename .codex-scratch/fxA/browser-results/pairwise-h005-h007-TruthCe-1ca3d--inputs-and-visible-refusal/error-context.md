# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: pairwise-h005-h007.spec.mjs >> TruthCert-PairwisePro-v1.0-bundle.html, 1280px: H005-H007 exact inputs and visible refusal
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
    2 × waiting for element to be visible, enabled and stable
      - element is visible, enabled and stable
      - scrolling into view if needed
      - done scrolling
      - <div id="quickStartModal" class="quick-start-modal active">…</div> intercepts pointer events
    - retrying click action
    - waiting 20ms
    2 × waiting for element to be visible, enabled and stable
      - element is visible, enabled and stable
      - scrolling into view if needed
      - done scrolling
      - <div id="quickStartModal" class="quick-start-modal active">…</div> intercepts pointer events
    - retrying click action
      - waiting 100ms
    150 × waiting for element to be visible, enabled and stable
        - element is visible, enabled and stable
        - scrolling into view if needed
        - done scrolling
        - <div id="quickStartModal" class="quick-start-modal active">…</div> intercepts pointer events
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
      - generic [ref=e7]:
        - generic [ref=e8]: TC
        - generic [ref=e9]:
          - generic [ref=e10]: TruthCert-PairwisePro
          - generic [ref=e11]: v1.0.0 — Evidence Synthesis & HTA
      - button "ℹ️ Cite" [ref=e12] [cursor=pointer]
      - generic [ref=e13]:
        - button "Audit Pack" [ref=e14] [cursor=pointer]
        - combobox "Data Type Select" [ref=e16] [cursor=pointer]:
          - option "Binary (2-arm)" [selected]
          - option "Continuous (2-arm)"
          - option "Time-to-Event (HR)"
          - option "Proportion (1-arm)"
          - option "Generic (yi, vi)"
          - option "Correlation (r, n)"
        - combobox "Effect Measure Select" [ref=e18] [cursor=pointer]:
          - option "Odds Ratio" [selected]
          - option "Risk Ratio"
          - option "Risk Difference"
        - combobox "Tau2Method Select" [ref=e20] [cursor=pointer]:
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
        - button "▶ Run Analysis" [ref=e21] [cursor=pointer]:
          - generic [ref=e22]: ▶
          - generic [ref=e23]: Run Analysis
        - button "🔬 Full" [ref=e24] [cursor=pointer]
        - button "Save" [ref=e25] [cursor=pointer]
        - generic "Load project file" [ref=e26] [cursor=pointer]: Load
        - button "Undo" [ref=e27] [cursor=pointer]
        - button "Redo" [disabled] [ref=e28]
        - button "Toggle theme" [ref=e29] [cursor=pointer]:
          - generic [ref=e30]: 🌙
    - button "Quick Start" [ref=e31] [cursor=pointer]
    - button "? Help" [ref=e32] [cursor=pointer]:
      - generic [ref=e33]: "?"
      - text: Help
  - main [ref=e34]:
    - generic [ref=e35]:
      - navigation [ref=e36]:
        - button "📊 Data" [active] [ref=e37] [cursor=pointer]:
          - generic [ref=e38]: 📊
          - generic [ref=e39]: Data
        - button "📈 Analysis" [ref=e40] [cursor=pointer]:
          - generic [ref=e41]: 📈
          - generic [ref=e42]: Analysis
        - button "🎯 DDMA" [ref=e43] [cursor=pointer]:
          - generic [ref=e44]: 🎯
          - generic [ref=e45]: DDMA
        - button "📉 Heterogeneity" [ref=e47] [cursor=pointer]:
          - generic [ref=e48]: 📉
          - generic [ref=e49]: Heterogeneity
        - button "🔍 Bias" [ref=e50] [cursor=pointer]:
          - generic [ref=e51]: 🔍
          - generic [ref=e52]: Bias
        - button "💊 Clinical" [ref=e53] [cursor=pointer]:
          - generic [ref=e54]: 💊
          - generic [ref=e55]: Clinical
        - button "🎯 Multi-Outcome" [ref=e56] [cursor=pointer]:
          - generic [ref=e57]: 🎯
          - generic [ref=e58]: Multi-Outcome
        - button "📚 Demos" [ref=e59] [cursor=pointer]:
          - generic [ref=e60]: 📚
          - generic [ref=e61]: Demos
        - button "✓ Validation" [ref=e62] [cursor=pointer]:
          - generic [ref=e63]: ✓
          - generic [ref=e64]: Validation
        - button "🔬 Cross-Disc" [ref=e65] [cursor=pointer]:
          - generic [ref=e66]: 🔬
          - generic [ref=e67]: Cross-Disc
        - button "💻 Code" [ref=e69] [cursor=pointer]:
          - generic [ref=e70]: 💻
          - generic [ref=e71]: Code
        - button "🏛️ Verdict" [ref=e72] [cursor=pointer]:
          - generic [ref=e73]: 🏛️
          - generic [ref=e74]: Verdict
        - button "💰 HTA" [ref=e75] [cursor=pointer]:
          - generic [ref=e76]: 💰
          - generic [ref=e77]: HTA
        - button "🔬 Advanced" [ref=e78] [cursor=pointer]:
          - generic [ref=e79]: 🔬
          - generic [ref=e80]: Advanced
        - button "📝 Report" [ref=e81] [cursor=pointer]:
          - generic [ref=e82]: 📝
          - generic [ref=e83]: Report
        - text: →
      - generic [ref=e85]:
        - generic [ref=e86]:
          - generic [ref=e87]:
            - heading "📈 Pooled Effect Estimate" [level=2] [ref=e89]
            - generic [ref=e90]:
              - generic [ref=e91]:
                - generic [ref=e92]:
                  - generic [ref=e93]: "4.950"
                  - generic [ref=e94]: MD
                - generic [ref=e95]:
                  - generic [ref=e96]: "-4.849 – 14.749"
                  - generic [ref=e97]: 95% CI (Wald)
                - generic [ref=e98]:
                  - generic [ref=e99]: "0.3221"
                  - generic [ref=e100]: p-value
              - generic [ref=e101]:
                - generic [ref=e102]: ℹ️
                - generic [ref=e104]: Not statistically significant at α = 0.05. See DDMA tab for probability-based interpretation.
          - generic [ref=e105]:
            - heading "📉 Heterogeneity Summary" [level=2] [ref=e107]
            - generic [ref=e108]:
              - generic [ref=e109]:
                - generic [ref=e110]:
                  - generic [ref=e111]: 99.0%
                  - generic [ref=e112]: I² (High (investigate sources))
                - generic [ref=e113]:
                  - generic [ref=e114]: "49.5000"
                  - generic [ref=e115]: τ² (DL)
                - generic [ref=e116]:
                  - generic [ref=e117]: "7.0356"
                  - generic [ref=e118]: τ (SD of effects)
              - generic [ref=e119]:
                - paragraph [ref=e120]:
                  - strong [ref=e121]: Q
                  - text: = 100.00, df = 1, p = <0.001
                - paragraph [ref=e122]:
                  - strong [ref=e123]: "I² 95% CI:"
                  - text: 95.0% – 100.0%
        - generic [ref=e124]:
          - heading "Robustness Verdict" [level=2] [ref=e126]
          - generic [ref=e127]:
            - generic [ref=e128]:
              - generic [ref=e129]:
                - generic [ref=e130]: Fragile
                - generic [ref=e131]: Verdict
              - generic [ref=e132]:
                - generic [ref=e133]: "5"
                - generic [ref=e134]: Instability score
              - generic [ref=e135]:
                - generic [ref=e136]: 99.0%
                - generic [ref=e137]: I2
              - generic [ref=e138]:
                - generic [ref=e139]: "Yes"
                - generic [ref=e140]: PI crosses null
            - paragraph [ref=e141]: "Ensemble PI (Noma2023): -187.903 - 197.803"
            - list [ref=e142]:
              - listitem [ref=e143]: Very small evidence base (k < 5).
              - listitem [ref=e144]: High heterogeneity (I2 >= 75%).
              - listitem [ref=e145]: Prediction interval crosses the null effect.
        - generic [ref=e146]:
          - heading "Pairwise Pooling and Summary Measures" [level=2] [ref=e148]
          - generic [ref=e149]:
            - table [ref=e150]:
              - rowgroup [ref=e151]:
                - row "Model Estimate 95% CI tau2 p Note" [ref=e152]:
                  - columnheader "Model" [ref=e153]
                  - columnheader "Estimate" [ref=e154]
                  - columnheader "95% CI" [ref=e155]
                  - columnheader "tau2" [ref=e156]
                  - columnheader "p" [ref=e157]
                  - columnheader "Note" [ref=e158]
              - rowgroup [ref=e159]:
                - row "Random-effects (DL) 4.950 -4.849 - 14.749 49.5000 0.3221 Primary" [ref=e160]:
                  - cell "Random-effects (DL)" [ref=e161]
                  - cell "4.950" [ref=e162]
                  - cell "-4.849 - 14.749" [ref=e163]
                  - cell "49.5000" [ref=e164]
                  - cell "0.3221" [ref=e165]
                  - cell "Primary" [ref=e166]
                - row "Fixed-effect (tau2=0) 0.000 -0.000 - 0.000 0.0000 1.0000 Sensitivity" [ref=e167]:
                  - cell "Fixed-effect (tau2=0)" [ref=e168]
                  - cell "0.000" [ref=e169]
                  - cell "-0.000 - 0.000" [ref=e170]
                  - cell "0.0000" [ref=e171]
                  - cell "1.0000" [ref=e172]
                  - cell "Sensitivity" [ref=e173]
                - row "RE (REML) 4.950 -4.849 - 14.749 49.5000 0.3221 Tau2 estimator" [ref=e174]:
                  - cell "RE (REML)" [ref=e175]
                  - cell "4.950" [ref=e176]
                  - cell "-4.849 - 14.749" [ref=e177]
                  - cell "49.5000" [ref=e178]
                  - cell "0.3221" [ref=e179]
                  - cell "Tau2 estimator" [ref=e180]
                - row "RE (PM) 4.950 -4.849 - 14.749 49.5000 0.3221 Tau2 estimator" [ref=e181]:
                  - cell "RE (PM)" [ref=e182]
                  - cell "4.950" [ref=e183]
                  - cell "-4.849 - 14.749" [ref=e184]
                  - cell "49.5000" [ref=e185]
                  - cell "0.3221" [ref=e186]
                  - cell "Tau2 estimator" [ref=e187]
                - row "RE (PMM) 4.977 -9.552 - 19.506 109.4055 0.5019 Tau2 estimator" [ref=e188]:
                  - cell "RE (PMM)" [ref=e189]
                  - cell "4.977" [ref=e190]
                  - cell "-9.552 - 19.506" [ref=e191]
                  - cell "109.4055" [ref=e192]
                  - cell "0.5019" [ref=e193]
                  - cell "Tau2 estimator" [ref=e194]
                - row "RE (ML) 4.900 -2.027 - 11.827 24.4900 0.1656 Tau2 estimator" [ref=e195]:
                  - cell "RE (ML)" [ref=e196]
                  - cell "4.900" [ref=e197]
                  - cell "-2.027 - 11.827" [ref=e198]
                  - cell "24.4900" [ref=e199]
                  - cell "0.1656" [ref=e200]
                  - cell "Tau2 estimator" [ref=e201]
                - row "RE (HS) 0.000 -0.000 - 0.000 0.0000 1.0000 Tau2 estimator" [ref=e202]:
                  - cell "RE (HS)" [ref=e203]
                  - cell "0.000" [ref=e204]
                  - cell "-0.000 - 0.000" [ref=e205]
                  - cell "0.0000" [ref=e206]
                  - cell "1.0000" [ref=e207]
                  - cell "Tau2 estimator" [ref=e208]
                - row "RE (HSk) 0.000 -0.000 - 0.000 0.0000 1.0000 Tau2 estimator" [ref=e209]:
                  - cell "RE (HSk)" [ref=e210]
                  - cell "0.000" [ref=e211]
                  - cell "-0.000 - 0.000" [ref=e212]
                  - cell "0.0000" [ref=e213]
                  - cell "1.0000" [ref=e214]
                  - cell "Tau2 estimator" [ref=e215]
                - row "RE (SJ) 4.950 -4.803 - 14.702 49.0196 0.3199 Tau2 estimator" [ref=e216]:
                  - cell "RE (SJ)" [ref=e217]
                  - cell "4.950" [ref=e218]
                  - cell "-4.803 - 14.702" [ref=e219]
                  - cell "49.0196" [ref=e220]
                  - cell "0.3199" [ref=e221]
                  - cell "Tau2 estimator" [ref=e222]
                - row "RE (HE) 4.950 -4.849 - 14.749 49.5000 0.3221 Tau2 estimator" [ref=e223]:
                  - cell "RE (HE)" [ref=e224]
                  - cell "4.950" [ref=e225]
                  - cell "-4.849 - 14.749" [ref=e226]
                  - cell "49.5000" [ref=e227]
                  - cell "0.3221" [ref=e228]
                  - cell "Tau2 estimator" [ref=e229]
                - row "RE (EB) 4.950 -4.849 - 14.749 49.5000 0.3221 Tau2 estimator" [ref=e230]:
                  - cell "RE (EB)" [ref=e231]
                  - cell "4.950" [ref=e232]
                  - cell "-4.849 - 14.749" [ref=e233]
                  - cell "49.5000" [ref=e234]
                  - cell "0.3221" [ref=e235]
                  - cell "Tau2 estimator" [ref=e236]
                - row "RE (GENQ) 0.000 -0.000 - 0.000 0.0000 1.0000 Tau2 estimator" [ref=e237]:
                  - cell "RE (GENQ)" [ref=e238]
                  - cell "0.000" [ref=e239]
                  - cell "-0.000 - 0.000" [ref=e240]
                  - cell "0.0000" [ref=e241]
                  - cell "1.0000" [ref=e242]
                  - cell "Tau2 estimator" [ref=e243]
                - row "RE (GENQM) 4.981 -10.991 - 20.954 132.3242 0.5410 Tau2 estimator" [ref=e244]:
                  - cell "RE (GENQM)" [ref=e245]
                  - cell "4.981" [ref=e246]
                  - cell "-10.991 - 20.954" [ref=e247]
                  - cell "132.3242" [ref=e248]
                  - cell "0.5410" [ref=e249]
                  - cell "Tau2 estimator" [ref=e250]
                - row "RE (PL) 4.950 -4.849 - 14.749 49.5000 0.3221 Tau2 estimator" [ref=e251]:
                  - cell "RE (PL)" [ref=e252]
                  - cell "4.950" [ref=e253]
                  - cell "-4.849 - 14.749" [ref=e254]
                  - cell "49.5000" [ref=e255]
                  - cell "0.3221" [ref=e256]
                  - cell "Tau2 estimator" [ref=e257]
                - row "RE (DL2) 4.950 -4.849 - 14.749 49.5000 0.3221 Tau2 estimator" [ref=e258]:
                  - cell "RE (DL2)" [ref=e259]
                  - cell "4.950" [ref=e260]
                  - cell "-4.849 - 14.749" [ref=e261]
                  - cell "49.5000" [ref=e262]
                  - cell "0.3221" [ref=e263]
                  - cell "Tau2 estimator" [ref=e264]
                - row "RE (CA) 4.950 -4.849 - 14.749 49.5000 0.3221 Tau2 estimator" [ref=e265]:
                  - cell "RE (CA)" [ref=e266]
                  - cell "4.950" [ref=e267]
                  - cell "-4.849 - 14.749" [ref=e268]
                  - cell "49.5000" [ref=e269]
                  - cell "0.3221" [ref=e270]
                  - cell "Tau2 estimator" [ref=e271]
                - row "RE (BMM) 4.900 -2.027 - 11.827 24.4900 0.1656 Tau2 estimator" [ref=e272]:
                  - cell "RE (BMM)" [ref=e273]
                  - cell "4.900" [ref=e274]
                  - cell "-2.027 - 11.827" [ref=e275]
                  - cell "24.4900" [ref=e276]
                  - cell "0.1656" [ref=e277]
                  - cell "Tau2 estimator" [ref=e278]
            - generic [ref=e279]:
              - generic [ref=e280]:
                - generic [ref=e281]:
                  - generic [ref=e282]: N/A
                  - generic [ref=e283]: Relative change
                - generic [ref=e284]:
                  - generic [ref=e285]: N/A
                  - generic [ref=e286]: Absolute change @10% risk
                - generic [ref=e287]:
                  - generic [ref=e288]: N/A
                  - generic [ref=e289]: NNT/NNH @10% risk
                - generic [ref=e290]:
                  - generic [ref=e291]: N/A
                  - generic [ref=e292]: Direction agreement
              - paragraph [ref=e293]: "Estimator tau2 spread: N/A"
        - generic [ref=e294]:
          - heading "🔮 Prediction Intervals" [level=2] [ref=e296]
          - generic [ref=e298]:
            - generic [ref=e299]:
              - heading "Standard (HTS)" [level=4] [ref=e300]
              - paragraph [ref=e301]: "-104.720 – 114.620"
              - paragraph [ref=e302]: df = 1
            - generic [ref=e303]:
              - heading "Noma 2023 (τ²-adjusted)" [level=4] [ref=e304]
              - paragraph [ref=e305]: "-187.903 – 197.803"
              - paragraph [ref=e306]: Accounts for τ² uncertainty
            - generic [ref=e307]:
              - heading "Conformal (Distribution-free)" [level=4] [ref=e308]
              - paragraph [ref=e309]: Not computed in this analysis (the conformal interval is switched off in runAnalysis)
        - generic [ref=e310]:
          - heading "⚖️ Study Contributions" [level=2] [ref=e312]
          - table [ref=e314]:
            - rowgroup [ref=e315]:
              - row "Study Effect (MD) 95% CI SE Weight (%)" [ref=e316]:
                - columnheader "Study" [ref=e317]
                - columnheader "Effect (MD)" [ref=e318]
                - columnheader "95% CI" [ref=e319]
                - columnheader "SE" [ref=e320]
                - columnheader "Weight (%)" [ref=e321]
            - rowgroup [ref=e322]:
              - row "precise 0.000 -0.000 – 0.000 0.0000 50.5%" [ref=e323]:
                - cell "precise" [ref=e324]
                - cell "0.000" [ref=e325]
                - cell "-0.000 – 0.000" [ref=e326]
                - cell "0.0000" [ref=e327]
                - cell "50.5%" [ref=e328]:
                  - generic [ref=e332]: 50.5%
              - row "other 10.000 8.040 – 11.960 1.0000 49.5%" [ref=e333]:
                - cell "other" [ref=e334]
                - cell "10.000" [ref=e335]
                - cell "8.040 – 11.960" [ref=e336]
                - cell "1.0000" [ref=e337]
                - cell "49.5%" [ref=e338]:
                  - generic [ref=e342]: 49.5%
        - generic [ref=e343]:
          - generic [ref=e344]:
            - heading "🌲 Forest Plot" [level=2] [ref=e345]
            - generic [ref=e346]:
              - group "Download forest plot" [ref=e347]:
                - button "Download forest plot as SVG vector image" [ref=e348] [cursor=pointer]: SVG
                - button "Download forest plot as high-resolution PNG" [ref=e349] [cursor=pointer]: PNG
                - button "Download forest plot as JPG" [ref=e350] [cursor=pointer]: JPG
              - button "⚙️ Toggle Settings" [ref=e351] [cursor=pointer]:
                - text: ⚙️
                - generic [ref=e352]: Toggle
                - text: Settings
          - generic [ref=e356]:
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
            - generic [ref=e370]:
              - img [ref=e373] [cursor=pointer]
              - generic [ref=e375]:
                - img [ref=e377] [cursor=pointer]
                - img [ref=e380] [cursor=pointer]
              - generic [ref=e382]:
                - img [ref=e384] [cursor=pointer]
                - img [ref=e387] [cursor=pointer]
                - img [ref=e390] [cursor=pointer]
              - link "plotly-logomark" [ref=e393] [cursor=pointer]:
                - /url: https://plotly.com/
                - img "plotly-logomark" [ref=e394]
            - img
    - text: →
  - button "📝 View Report" [ref=e407] [cursor=pointer]:
    - text: 📝
    - generic [ref=e408]: View Report
  - generic [ref=e409]:
    - generic [ref=e410]: "Jump to:"
    - button "📈 Analysis" [ref=e411] [cursor=pointer]
    - button "📉 Heterogeneity" [ref=e412] [cursor=pointer]
    - button "🔍 Bias" [ref=e413] [cursor=pointer]
    - button "🎯 DDMA" [ref=e414] [cursor=pointer]
    - button "📝 Report" [ref=e415] [cursor=pointer]
  - generic [ref=e417]:
    - generic [ref=e423]:
      - heading "Welcome to TruthCert-PairwisePro" [level=2] [ref=e424]
      - paragraph [ref=e425]: This wizard will help you get started with your first meta-analysis in 4 easy steps.
      - generic [ref=e426]:
        - heading "What you will learn:" [level=4] [ref=e427]
        - list [ref=e428]:
          - listitem [ref=e429]: How to enter or load study data
          - listitem [ref=e430]: How to run a meta-analysis
          - listitem [ref=e431]: How to interpret the TruthCert verdict
          - listitem [ref=e432]: How to use advanced features
    - generic [ref=e433]:
      - button "Back" [ref=e434] [cursor=pointer]
      - button "Skip Tutorial" [ref=e435] [cursor=pointer]
      - button "Next" [ref=e436] [cursor=pointer]
  - img [ref=e437]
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