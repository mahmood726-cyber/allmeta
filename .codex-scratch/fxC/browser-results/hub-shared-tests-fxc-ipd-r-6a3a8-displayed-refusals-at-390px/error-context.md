# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: hub\shared\tests\fxc-ipd-regressions.spec.mjs >> IPD five numerical regressions and displayed refusals at 390px
- Location: hub\shared\tests\fxc-ipd-regressions.spec.mjs:4:33

# Error details

```
Error: expect(received).toBe(expected) // Object.is equality

Expected: 500000000000
Received: 500000000000.00006
```

# Page snapshot

```yaml
- generic [active] [ref=e1]:
  - link "Back to Ahmadmeta hub" [ref=e2] [cursor=pointer]:
    - /url: ../
    - text: ← Ahmadmeta
  - link "Skip to main content" [ref=e3] [cursor=pointer]:
    - /url: "#main-content"
  - banner [ref=e4]:
    - generic [ref=e5]:
      - generic [ref=e6]: IPD
      - generic [ref=e8]: IPD Meta-Analysis Pro
    - generic [ref=e9]:
      - generic [ref=e10]:
        - button "Undo" [disabled] [ref=e11]: ↶
        - button "Redo" [disabled] [ref=e12]: ↷
      - generic "Session status" [ref=e13]:
        - generic [ref=e14]: ●
        - generic [ref=e15]: Ready
      - button "File ▼" [ref=e17] [cursor=pointer]
      - button "Analysis ▼" [ref=e19] [cursor=pointer]
      - button "Data ▼" [ref=e21] [cursor=pointer]
      - button "Reference ▼" [ref=e23] [cursor=pointer]
      - button "Help ▼" [ref=e25] [cursor=pointer]
      - button "Toggle theme" [ref=e26] [cursor=pointer]:
        - img [ref=e27]
  - navigation [ref=e30]:
    - generic [ref=e31]:
      - generic [ref=e32] [cursor=pointer]:
        - generic [ref=e33]: D
        - generic [ref=e34]: Data
      - generic [ref=e35] [cursor=pointer]:
        - generic [ref=e36]: C
        - generic [ref=e37]: Covariates
      - generic [ref=e38] [cursor=pointer]:
        - generic [ref=e39]: G
        - generic [ref=e40]: Integrity
      - generic [ref=e41] [cursor=pointer]:
        - generic [ref=e42]: "N"
        - generic [ref=e43]: Network
      - generic [ref=e44] [cursor=pointer]:
        - generic [ref=e45]: R
        - generic [ref=e46]: Results
      - generic [ref=e47] [cursor=pointer]:
        - generic [ref=e48]: K
        - generic [ref=e49]: Ranking
      - generic [ref=e50] [cursor=pointer]:
        - generic [ref=e51]: H
        - generic [ref=e52]: Heterogeneity
      - generic [ref=e53] [cursor=pointer]:
        - generic [ref=e54]: C
        - generic [ref=e55]: Consistency
      - generic [ref=e56] [cursor=pointer]:
        - generic [ref=e57]: B
        - generic [ref=e58]: Bayesian
      - generic [ref=e59] [cursor=pointer]:
        - generic [ref=e60]: P
        - generic [ref=e61]: Pub Bias
      - generic [ref=e62] [cursor=pointer]:
        - generic [ref=e63]: M
        - generic [ref=e64]: Meta-Reg
  - main [ref=e65]:
    - generic [ref=e68]:
      - generic [ref=e69]:
        - generic [ref=e70]:
          - generic [ref=e71]: "1"
          - text: Import Individual Patient Data
        - generic [ref=e72]:
          - button "Lung Cancer (IO)" [ref=e73] [cursor=pointer]
          - button "SGLT2 CVD" [ref=e74] [cursor=pointer]
          - button "Depression CBT" [ref=e75] [cursor=pointer]
          - button "Ovarian" [ref=e76] [cursor=pointer]
          - button "Breast (EBCTCG)" [ref=e77] [cursor=pointer]
          - 'button "NMA: Antidep" [ref=e78] [cursor=pointer]'
          - button "Statins (CTT)" [ref=e79] [cursor=pointer]
          - button "HIV ART" [ref=e80] [cursor=pointer]
          - button "COVID-19" [ref=e81] [cursor=pointer]
          - generic [ref=e82]:
            - button "I² CI" [ref=e83] [cursor=pointer]
            - button "Contour Funnel" [ref=e84] [cursor=pointer]
            - button "Limit MA" [ref=e85] [cursor=pointer]
            - button "FT Proportions" [ref=e86] [cursor=pointer]
            - button "Prediction Int" [ref=e87] [cursor=pointer]
          - generic [ref=e88]:
            - button "Galbraith" [ref=e89] [cursor=pointer]
            - button "L'Abbé" [ref=e90] [cursor=pointer]
            - button "Cumulative" [ref=e91] [cursor=pointer]
            - button "Fail-Safe N" [ref=e92] [cursor=pointer]
            - button "Influence" [ref=e93] [cursor=pointer]
            - button "Drapery" [ref=e94] [cursor=pointer]
            - button "⭐ QE/IVhet" [ref=e95] [cursor=pointer]
      - paragraph [ref=e96]: The examples are simulated patients for trying the page. The trial names are real, but the patients, sample sizes and results are not those of the trials.
      - generic [ref=e97] [cursor=pointer]:
        - generic [ref=e98]: +
        - generic [ref=e99]: Drop CSV/Excel file here or click to upload
        - generic [ref=e100]: Supports .csv, .xlsx, .json, .tsv files
  - alert [ref=e101]: "Not computed: Cox regression has no identifiable finite estimate."
```

# Test source

```ts
  1  | import { test, expect } from '@playwright/test';
  2  | import fs from 'node:fs';
  3  | const ref=JSON.parse(fs.readFileSync(new URL('./unit/fxc-ipd-reference.json',import.meta.url)));
  4  | for (const width of [1280,390]) test(`IPD five numerical regressions and displayed refusals at ${width}px`,async({page})=>{
  5  |   await page.setViewportSize({width,height:900});
  6  |   await page.goto('/IPD-Meta-Pro/ipd-meta-pro.html');
  7  |   const got=await page.evaluate(r=>{
  8  |     const c=r.survival[0];
  9  |     const data=c.time.map((time,i)=>({time,event:c.event[i],treatment:c.x[i]}));
  10 |     const cox=Statistics.coxRegression(data,'time','event','treatment');
  11 |     const ml=MetaAnalysis.randomEffectsML([1e10,2e10,-3e10],[1e19,4e19,9e19]);
  12 |     const h2=MetaAnalysis.randomEffectsDL(r.h2.y,r.h2.v);
  13 |     const b=PublicationBias.beggTest(r.begg[0].y,r.begg[0].v);
  14 |     const e=PublicationBias.eggerTest(r.egger[0].y,r.egger[0].se);
  15 |     const show=(y,v)=>{
  16 |       Object.assign(APP.config,{outcomeType:'continuous',effectMeasure:'MD',reMethod:'DL',useHKSJ:false,confLevel:.95});
  17 |       APP.analysisSettings={...APP.config}; APP.data=[];
  18 |       const pooled=MetaAnalysis.randomEffectsDL(y,v), total=pooled.weights.reduce((a,b)=>a+b,0);
  19 |       const studies=y.map((effect,i)=>({study:'Diagnostic '+i,effect,variance:v[i],se:Math.sqrt(v[i]),
  20 |         ...MetaAnalysis.confidenceInterval(effect,Math.sqrt(v[i]),.95),n:100,events:0,p:.5,weight:pooled.weights[i]/total}));
  21 |       APP.results=normalizeResultsSchema({studies,pooled,pi:MetaAnalysis.predictionInterval(pooled,.95)});
  22 |       updateResults();
  23 |       return Object.fromEntries(['hetH2','beggZ','beggP','eggerZ','eggerP'].map(id=>[id,document.getElementById(id).textContent]));
  24 |     };
  25 |     const shownH2=show(r.h2.y,r.h2.v), shownBegg=show(r.begg[0].y,r.begg[0].v);
  26 |     const shownEgger=show(r.egger[0].y,r.egger[0].se.map(s=>s*s));
  27 |     const undefinedBias=show([1,2,3],[1,1,1]);
  28 |     APP.data=data.map(d=>({...d,event:0})); APP.config.outcomeType='survival';
  29 |     Object.assign(APP.config,{timeVar:'time',eventVar:'event',treatmentVar:'treatment'});
  30 |     const notes=[], original=showNotification;
  31 |     showNotification=(message,...args)=>{notes.push(message);original(message,...args);};
  32 |     try { fitFlexibleParametricModel(); } finally {showNotification=original;}
  33 |     return {cox,ml,h2,b,e,shownH2,shownBegg,shownEgger,undefinedBias,notes};
  34 |   },ref);
  35 |   expect(Math.abs(got.cox.hr-ref.survival[0].hr)).toBeLessThan(1e-4);
  36 |   expect(Math.abs(got.ml.tau2/1e20-ref.pool[0].tau2)).toBeLessThan(1e-4);
> 37 |   expect(got.h2.H2).toBe(ref.h2.H2);
     |                     ^ Error: expect(received).toBe(expected) // Object.is equality
  38 |   expect(got.b.tau).toBe(ref.begg[0].tau);
  39 |   expect(Math.abs(got.e.p-ref.egger[0].p)).toBeLessThan(1e-6);
  40 |   expect(got.shownH2.hetH2).toBe('500000000000.00');
  41 |   expect(got.shownBegg.beggZ).toBe('0.00');
  42 |   expect(got.shownBegg.beggP).toBe('1.000');
  43 |   expect(got.shownEgger.eggerP).toBe('0.179');
  44 |   expect(got.undefinedBias.beggP).toMatch(/Not estimable/i);
  45 |   expect(got.undefinedBias.eggerP).toMatch(/Not estimable/i);
  46 |   expect(got.notes.join(' ')).toMatch(/Not computed: Cox regression/);
  47 | });
  48 | 
```