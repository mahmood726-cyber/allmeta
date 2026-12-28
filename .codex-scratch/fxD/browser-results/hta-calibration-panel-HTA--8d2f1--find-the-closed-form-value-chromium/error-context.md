# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: hta-calibration-panel.spec.mjs >> HTA calibration: simplex and grid search find the closed-form value
- Location: hub\shared\tests\hta-calibration-panel.spec.mjs:38:1

# Error details

```
Error: expect(locator).toHaveCount(expected) failed

Locator:  locator('#toast-container .toast')
Expected: 1
Received: 0
Timeout:  5000ms

Call log:
  - Expect "toHaveCount" with timeout 5000ms
  - waiting for locator('#toast-container .toast')
    8 × locator resolved to 0 elements
      - unexpected value "0"

```

# Page snapshot

```yaml
- generic [ref=e1]:
  - navigation "Back to Ahmadmeta hub" [ref=e2]:
    - link "Back to Ahmadmeta hub" [ref=e3] [cursor=pointer]:
      - /url: ../
      - text: ← Ahmadmeta
  - link "Skip to main content" [ref=e4] [cursor=pointer]:
    - /url: "#main-content"
  - generic [ref=e5]:
    - banner [ref=e6]:
      - generic [ref=e7]:
        - generic [ref=e8]: HTA
        - generic [ref=e9]:
          - heading "HTA Artifact Standard" [level=1] [ref=e10]
          - text: Version 0.5 - Frontier Edition
      - generic [ref=e11]:
        - button "🧪 Run Tests" [ref=e12] [cursor=pointer]
        - button "📖 Tutorial" [ref=e13] [cursor=pointer]
        - button "Load demo model" [ref=e14] [cursor=pointer]: Load Demo
        - button "Open HTA zip file" [ref=e15] [cursor=pointer]: Open .hta.zip
        - button "Toggle dark mode" [ref=e16] [cursor=pointer]:
          - generic [ref=e17]: 🌙
    - main [ref=e18]:
      - navigation [ref=e19]:
        - generic "Sidebar navigation tools" [ref=e20]:
          - generic [ref=e21]: Find Section
          - searchbox "Find Section" [ref=e22]
          - generic [ref=e23]:
            - generic [ref=e24]:
              - generic [ref=e25]: Recent
              - button "Clear" [ref=e26] [cursor=pointer]
            - generic [ref=e27]:
              - button "🎯 Calibration" [ref=e28] [cursor=pointer]
              - button "📊 Summary" [ref=e29] [cursor=pointer]
        - generic [ref=e30]:
          - heading "Overview" [level=3] [ref=e31]
          - link "📊 Summary" [ref=e32] [cursor=pointer]:
            - /url: "#"
            - generic [ref=e33]: 📊
            - text: Summary
          - link "✓ Validation ✓" [ref=e34] [cursor=pointer]:
            - /url: "#"
            - generic [ref=e35]: ✓
            - text: Validation
            - generic [ref=e36]: ✓
        - generic [ref=e37]:
          - heading "Model" [level=3] [ref=e38]
          - link "⚙️ Parameters 9" [ref=e39] [cursor=pointer]:
            - /url: "#"
            - generic [ref=e40]: ⚙️
            - text: Parameters
            - generic [ref=e41]: "9"
          - link "◯ States 3" [ref=e42] [cursor=pointer]:
            - /url: "#"
            - generic [ref=e43]: ◯
            - text: States
            - generic [ref=e44]: "3"
          - link "→ Transitions 6" [ref=e45] [cursor=pointer]:
            - /url: "#"
            - generic [ref=e46]: →
            - text: Transitions
            - generic [ref=e47]: "6"
        - generic [ref=e48]:
          - heading "Results" [level=3] [ref=e49]
          - link "📈 Base Case" [ref=e50] [cursor=pointer]:
            - /url: "#"
            - generic [ref=e51]: 📈
            - text: Base Case
          - link "🎲 PSA Results" [ref=e52] [cursor=pointer]:
            - /url: "#"
            - generic [ref=e53]: 🎲
            - text: PSA Results
          - link "📉 Visualizations" [ref=e54] [cursor=pointer]:
            - /url: "#"
            - generic [ref=e55]: 📉
            - text: Visualizations
        - generic [ref=e56]:
          - heading "Tools" [level=3] [ref=e57]
          - link "▶️ Run Engine" [ref=e58] [cursor=pointer]:
            - /url: "#"
            - generic [ref=e59]: ▶️
            - text: Run Engine
          - link "💾 Export" [ref=e60] [cursor=pointer]:
            - /url: "#"
            - generic [ref=e61]: 💾
            - text: Export
        - generic [ref=e62]:
          - heading "Advanced (v0.2)" [level=3] [ref=e63]
          - link "👤 Microsimulation" [ref=e64] [cursor=pointer]:
            - /url: "#"
            - generic [ref=e65]: 👤
            - text: Microsimulation
          - link "⏱️ DES" [ref=e66] [cursor=pointer]:
            - /url: "#"
            - generic [ref=e67]: ⏱️
            - text: DES
          - link "📉 Survival Fitting" [ref=e68] [cursor=pointer]:
            - /url: "#"
            - generic [ref=e69]: 📉
            - text: Survival Fitting
          - link "🎯 Calibration" [ref=e70] [cursor=pointer]:
            - /url: "#"
            - generic [ref=e71]: 🎯
            - text: Calibration
          - link "💎 EVPPI" [ref=e72] [cursor=pointer]:
            - /url: "#"
            - generic [ref=e73]: 💎
            - text: EVPPI
        - generic [ref=e74]:
          - heading "Evidence Synthesis (v0.3)" [level=3] [ref=e75]
          - link "🔗 Network MA" [ref=e76] [cursor=pointer]:
            - /url: "#"
            - generic [ref=e77]: 🔗
            - text: Network MA
          - link "📊 Meta-Analysis" [ref=e78] [cursor=pointer]:
            - /url: "#"
            - generic [ref=e79]: 📊
            - text: Meta-Analysis
          - link "📈 Publication Bias" [ref=e80] [cursor=pointer]:
            - /url: "#"
            - generic [ref=e81]: 📈
            - text: Publication Bias
          - link "📋 CHEERS/GRADE" [ref=e82] [cursor=pointer]:
            - /url: "#"
            - generic [ref=e83]: 📋
            - text: CHEERS/GRADE
        - generic [ref=e84]:
          - heading "Advanced Methods (v0.4)" [level=3] [ref=e85]
          - link "📚 Three-Level MA" [ref=e86] [cursor=pointer]:
            - /url: "#"
            - generic [ref=e87]: 📚
            - text: Three-Level MA
          - link "🎯 Multivariate MA" [ref=e88] [cursor=pointer]:
            - /url: "#"
            - generic [ref=e89]: 🎯
            - text: Multivariate MA
          - link "📐 Dose-Response" [ref=e90] [cursor=pointer]:
            - /url: "#"
            - generic [ref=e91]: 📐
            - text: Dose-Response
          - link "🧩 Component NMA" [ref=e92] [cursor=pointer]:
            - /url: "#"
            - generic [ref=e93]: 🧩
            - text: Component NMA
          - link "🔄 Living Review" [ref=e94] [cursor=pointer]:
            - /url: "#"
            - generic [ref=e95]: 🔄
            - text: Living Review
          - link "⚖️ ROB-2/ROBINS-I" [ref=e96] [cursor=pointer]:
            - /url: "#"
            - generic [ref=e97]: ⚖️
            - text: ROB-2/ROBINS-I
          - link "📋 PRISMA 2020" [ref=e98] [cursor=pointer]:
            - /url: "#"
            - generic [ref=e99]: 📋
            - text: PRISMA 2020
        - generic [ref=e100]:
          - heading "Frontier Methods (v0.5)" [level=3] [ref=e101]
          - link "👤 IPD Meta-Analysis" [ref=e102] [cursor=pointer]:
            - /url: "#"
            - generic [ref=e103]: 👤
            - text: IPD Meta-Analysis
          - link "🔬 DTA Meta-Analysis" [ref=e104] [cursor=pointer]:
            - /url: "#"
            - generic [ref=e105]: 🔬
            - text: DTA Meta-Analysis
          - link "🎭 Publication bias" [ref=e106] [cursor=pointer]:
            - /url: "#"
            - generic [ref=e107]: 🎭
            - text: Publication bias
          - link "🔍 GRIM/SPRITE" [ref=e108] [cursor=pointer]:
            - /url: "#"
            - generic [ref=e109]: 🔍
            - text: GRIM/SPRITE
          - link "🤖 ML Screening" [ref=e110] [cursor=pointer]:
            - /url: "#"
            - generic [ref=e111]: 🤖
            - text: ML Screening
          - link "🧬 MR Meta-Analysis" [ref=e112] [cursor=pointer]:
            - /url: "#"
            - generic [ref=e113]: 🧬
            - text: MR Meta-Analysis
          - link "📜 Power Priors" [ref=e114] [cursor=pointer]:
            - /url: "#"
            - generic [ref=e115]: 📜
            - text: Power Priors
          - link "📈 Survival Curves" [ref=e116] [cursor=pointer]:
            - /url: "#"
            - generic [ref=e117]: 📈
            - text: Survival Curves
          - link "🎚️ Threshold Analysis" [ref=e118] [cursor=pointer]:
            - /url: "#"
            - generic [ref=e119]: 🎚️
            - text: Threshold Analysis
          - link "🔒 Federated MA" [ref=e120] [cursor=pointer]:
            - /url: "#"
            - generic [ref=e121]: 🔒
            - text: Federated MA
      - main [ref=e122]:
        - generic [ref=e123]:
          - generic [ref=e124]:
            - heading "Model Calibration" [level=2] [ref=e125]
            - button "Run Calibration" [active] [ref=e126] [cursor=pointer]
          - generic [ref=e127]:
            - generic [ref=e128]:
              - heading "Calibration Settings" [level=4] [ref=e129]
              - generic [ref=e130]:
                - generic [ref=e131]:
                  - generic [ref=e132]: Method
                  - combobox "Calibration optimization method" [ref=e133]:
                    - option "Nelder-Mead (Simplex)" [selected]
                    - option "MCMC (Bayesian)"
                    - option "Grid Search"
                - generic [ref=e134]:
                  - generic [ref=e135]: Max Iterations
                  - spinbutton "Maximum calibration iterations" [ref=e136]: "1000"
                - generic [ref=e137]:
                  - generic [ref=e138]: Tolerance
                  - spinbutton "Convergence tolerance" [ref=e139]: "0.00000001"
            - generic [ref=e140]:
              - heading "Parameters to Calibrate" [level=4] [ref=e141]
              - generic [ref=e143]:
                - textbox "Calibration parameter name 1" [ref=e144]:
                  - /placeholder: Parameter name
                  - text: p_progression_drugA
                - spinbutton "Calibration parameter lower bound 1" [ref=e145]: "0.01"
                - spinbutton "Calibration parameter upper bound 1" [ref=e146]: "0.6"
              - button "+ Add Parameter" [ref=e147] [cursor=pointer]
            - generic [ref=e148]:
              - heading "Calibration Targets" [level=4] [ref=e149]
              - generic [ref=e151]:
                - textbox "Calibration target name 1" [ref=e152]:
                  - /placeholder: Target name
                  - text: stable
                - combobox "Calibration target type 1" [ref=e153]:
                  - option "State Proportion" [selected]
                  - option "Survival"
                  - option "Incidence — unavailable" [disabled]
                - spinbutton "Calibration target time point 1" [ref=e154]: "5"
                - spinbutton "Calibration observed value 1" [ref=e155]: "0.3"
                - spinbutton "Calibration target weight 1" [ref=e156]: "1"
              - button "+ Add Target" [ref=e157] [cursor=pointer]
            - generic [ref=e158]:
              - paragraph [ref=e159]: Targets are compared with the first strategy (Drug A). There is no box for the standard error of a target, so 10% of each observed value is used; the log-likelihood, AIC, BIC and Std. Error rest on it.
              - generic [ref=e160]:
                - generic [ref=e161]:
                  - generic [ref=e162]: Converged
                  - generic [ref=e163]: "Yes"
                - generic [ref=e164]:
                  - generic [ref=e165]: Iterations
                  - generic [ref=e166]: "30"
                - generic [ref=e167]:
                  - generic [ref=e168]: Log-Likelihood
                  - generic [ref=e169]: "2.5876"
                - generic [ref=e170]:
                  - generic [ref=e171]: R²
                  - generic [ref=e172]: "-"
                - generic [ref=e173]:
                  - generic [ref=e174]: RMSE
                  - generic [ref=e175]: "0.0000"
                - generic [ref=e176]:
                  - generic [ref=e177]: AIC
                  - generic [ref=e178]: "-3.18"
                - generic [ref=e179]:
                  - generic [ref=e180]: BIC
                  - generic [ref=e181]: "-5.18"
              - heading "Calibrated Parameters" [level=4] [ref=e182]
              - table [ref=e183]:
                - rowgroup [ref=e184]:
                  - row "Parameter Original Calibrated Std. Error" [ref=e185]:
                    - columnheader "Parameter" [ref=e186]
                    - columnheader "Original" [ref=e187]
                    - columnheader "Calibrated" [ref=e188]
                    - columnheader "Std. Error" [ref=e189]
                - rowgroup [ref=e190]:
                  - row "p_progression_drugA 0.15 0.193996 -" [ref=e191]:
                    - cell "p_progression_drugA" [ref=e192]
                    - cell "0.15" [ref=e193]
                    - cell "0.193996" [ref=e194]:
                      - strong [ref=e195]: "0.193996"
                    - cell "-" [ref=e196]
              - heading "Target Comparison" [level=4] [ref=e197]
              - table [ref=e198]:
                - rowgroup [ref=e199]:
                  - row "Target Observed Predicted Difference (%)" [ref=e200]:
                    - columnheader "Target" [ref=e201]
                    - columnheader "Observed" [ref=e202]
                    - columnheader "Predicted" [ref=e203]
                    - columnheader "Difference (%)" [ref=e204]
                - rowgroup [ref=e205]:
                  - row "stable 0.3000 0.3000 0.0%" [ref=e206]:
                    - cell "stable" [ref=e207]
                    - cell "0.3000" [ref=e208]
                    - cell "0.3000" [ref=e209]
                    - cell "0.0%" [ref=e210]
  - button "?" [ref=e211] [cursor=pointer]
  - generic [ref=e212]:
    - generic [ref=e213]:
      - heading "Help & Documentation" [level=2] [ref=e214]
      - button "Close" [ref=e215] [cursor=pointer]
    - generic [ref=e216]:
      - generic [ref=e217]:
        - heading "Getting Started" [level=3] [ref=e218]
        - generic [ref=e219]:
          - heading "Loading Data" [level=4] [ref=e220]
          - paragraph [ref=e221]: Drop a CSV or JSON file, or click "Try Examples" to load sample datasets.
        - generic [ref=e222]:
          - heading "Data Format" [level=4] [ref=e223]
          - paragraph [ref=e224]: "For pairwise MA: Include 'study', 'effect', and 'se' columns. For NMA: Include 'study', 'treatment', 'n', 'events'."
      - generic [ref=e225]:
        - heading "Statistical Terms" [level=3] [ref=e226]
        - generic [ref=e227]:
          - heading "Effect Size" [level=4] [ref=e228]
          - paragraph [ref=e229]: The magnitude of treatment effect. Can be odds ratio (OR), risk ratio (RR), mean difference (MD), or standardized mean difference (SMD).
        - generic [ref=e230]:
          - heading "Standard Error (SE)" [level=4] [ref=e231]
          - paragraph [ref=e232]: Measures uncertainty in the effect estimate. Smaller SE = more precise estimate.
        - generic [ref=e233]:
          - heading "Heterogeneity (I²)" [level=4] [ref=e234]
          - paragraph [ref=e235]: Percentage of variation due to true differences between studies. <25% low, 25-50% moderate, 50-75% substantial, >75% considerable.
        - generic [ref=e236]:
          - heading "Tau² (τ²)" [level=4] [ref=e237]
          - paragraph [ref=e238]: Between-study variance in random effects models. Larger values = more heterogeneity.
        - generic [ref=e239]:
          - heading "Fixed vs Random Effects" [level=4] [ref=e240]
          - paragraph [ref=e241]:
            - strong [ref=e242]: "Fixed:"
            - text: Assumes one true effect size. Use when studies are functionally identical.
            - strong [ref=e243]: "Random:"
            - text: Assumes effects vary. Use when studies differ in populations, interventions, or settings.
      - generic [ref=e244]:
        - heading "Publication Bias" [level=3] [ref=e245]
        - generic [ref=e246]:
          - heading "Egger's Test" [level=4] [ref=e247]
          - paragraph [ref=e248]: Tests for funnel plot asymmetry using regression. p < 0.10 suggests potential bias.
        - generic [ref=e249]:
          - heading "Begg's Test" [level=4] [ref=e250]
          - paragraph [ref=e251]: Rank correlation test for bias. Less sensitive than Egger's but useful for confirmation.
        - generic [ref=e252]:
          - heading "Trim-and-Fill" [level=4] [ref=e253]
          - paragraph [ref=e254]: Imputes "missing" studies to make funnel plot symmetric. Provides adjusted estimate.
      - generic [ref=e255]:
        - heading "Network Meta-Analysis" [level=3] [ref=e256]
        - generic [ref=e257]:
          - heading "What is NMA?" [level=4] [ref=e258]
          - paragraph [ref=e259]: Compares multiple treatments simultaneously using direct and indirect evidence. Creates a "network" of treatment comparisons.
        - generic [ref=e260]:
          - heading "SUCRA/P-scores" [level=4] [ref=e261]
          - paragraph [ref=e262]: Rankings of treatments. SUCRA 100% = best treatment, 0% = worst. P-scores are similar (frequentist version).
        - generic [ref=e263]:
          - heading "Consistency" [level=4] [ref=e264]
          - paragraph [ref=e265]: Tests if direct evidence agrees with indirect evidence. Inconsistency suggests the network may be unreliable.
      - generic [ref=e266]:
        - heading "Keyboard Shortcuts" [level=3] [ref=e267]
        - generic [ref=e268]:
          - heading "Navigation" [level=4] [ref=e269]
          - paragraph [ref=e270]:
            - text: "? Toggle help panel"
            - text: Esc Close modals
            - text: Ctrl+O Open file
  - generic [ref=e273]: Loading...
```

# Test source

```ts
  1  | // HTA Pro calibration panel, demo model. "stable" after 5 cycles is (1 - p - 0.02)^5, so an observed 0.30 needs
  2  | // p_progression_drugA = 0.98 - 0.3^(1/5) = 0.193996 (closed form).
  3  | import { test, expect } from '@playwright/test';
  4  | 
  5  | const TRUE_P = 0.98 - Math.pow(0.3, 1 / 5);
  6  | const PARAM = ['p_progression_drugA', '0.01', '0.6'];
  7  | const TARGET = ['stable', 'state_proportion', '5', '0.3', '1'];
  8  | 
  9  | test.beforeEach(async ({ page }) => {
  10 |   await page.addInitScript(() => { localStorage.setItem('hta_tutorial_seen', 'true'); localStorage.setItem('hta-tutorial-completed', 'true'); });
  11 |   await page.goto('/HTA/index.html');
  12 |   await page.waitForFunction(() => !!window.advancedUI && !!window.app);
  13 |   await page.evaluate(() => window.app.loadDemoModel());
  14 | });
  15 | 
  16 | async function calibrate(page, params, targets, method = 'nelder-mead') {
  17 |   await page.evaluate(({ params, targets, method }) => {
  18 |     window.app.navigateToSection('calibration');
  19 |     document.getElementById('toast-container').innerHTML = '';
  20 |     const fill = (containerId, add, rows, classes) => {
  21 |       const box = document.getElementById(containerId);
  22 |       box.querySelectorAll('.calibration-param-row, .calibration-target-row').forEach(r => r.remove());
  23 |       for (const row of rows) { add(); classes.forEach((c, i) => { box.lastElementChild.querySelector(c).value = row[i]; }); }
  24 |     };
  25 |     fill('calibration-params-container', window.addCalibrationParam, params, ['.calib-param-name', '.calib-param-lower', '.calib-param-upper']);
  26 |     fill('calibration-targets-container', window.addCalibrationTarget, targets,
  27 |       ['.calib-target-name', '.calib-target-type', '.calib-target-time', '.calib-target-observed', '.calib-target-weight']);
  28 |     document.getElementById('calibration-method').value = method;
  29 |   }, { params, targets, method });
  30 |   await page.locator('#btn-run-calibration').click();
  31 |   const toast = page.locator('#toast-container .toast');
> 32 |   await expect(toast).toHaveCount(1);
     |                       ^ Error: expect(locator).toHaveCount(expected) failed
  33 |   return { toast: await toast.innerText(), shown: await page.locator('#calibration-results').isVisible(),
  34 |     converged: await page.locator('#calib-converged').innerText().catch(() => ''),
  35 |     value: await page.evaluate(() => Number(document.querySelector('#calib-param-results-body tr td:nth-child(3)')?.textContent)) };
  36 | }
  37 | 
  38 | test('HTA calibration: simplex and grid search find the closed-form value', async ({ page }) => {
  39 |   const simplex = await calibrate(page, [PARAM], [TARGET]);
  40 |   expect(simplex.converged).toBe('Yes');
  41 |   expect(Math.abs(simplex.value - TRUE_P)).toBeLessThan(1e-5);
  42 |   await expect(page.locator('#calib-note')).toContainText('Drug A');
  43 |   await expect(page.locator('#calib-note')).toContainText('10% of each observed value');
  44 |   // the grid used five points whatever "Max Iterations" said (0.1575 here) and reported "Converged: Yes"
  45 |   const grid = await calibrate(page, [PARAM], [TARGET], 'grid');
  46 |   expect(Math.abs(grid.value - TRUE_P)).toBeLessThan(0.59 / 999 / 2 + 1e-6);
  47 |   expect(grid.converged).toContain('Not applicable');
  48 | });
  49 | 
  50 | test('HTA calibration: a parameter that moves no target is refused, not returned as calibrated', async ({ page }) => {
  51 |   for (const method of ['nelder-mead', 'mcmc', 'grid']) {
  52 |     const r = await calibrate(page, [['p_progression_soc', '0.01', '0.6']], [TARGET], method);
  53 |     expect(r.toast).toContain('does not change any target');
  54 |     expect(r.shown).toBe(false);
  55 |   }
  56 | });
  57 | 
  58 | test('HTA calibration: unusable rows are reported, and an earlier result does not stay on screen', async ({ page }) => {
  59 |   await calibrate(page, [PARAM], [TARGET]);
  60 |   const cases = [
  61 |     [[PARAM], [TARGET, ['stable', 'state_proportion', '10', '0.9', '0']], 'weight must be above 0'],
  62 |     [[PARAM, ['p_death_stable', '', '0.2']], [TARGET], 'lower and an upper bound'],
  63 |     [[PARAM], [TARGET, ['dead', 'state_proportion', '5', '', '1']], 'observed value'],
  64 |     [[PARAM], [['os', 'survival', '100', '0.3', '1']], 'after the end of the model'],
  65 |     [[PARAM], [['stable', 'state_proportion', '2.5', '0.3', '1']], 'not a whole number of model cycles']
  66 |   ];
  67 |   for (const [params, targets, message] of cases) {
  68 |     const r = await calibrate(page, params, targets);
  69 |     expect(r.toast).toContain(message);
  70 |     expect(r.shown).toBe(false);
  71 |   }
  72 | });
  73 | 
```