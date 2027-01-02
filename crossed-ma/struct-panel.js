/* crossed-ma/struct-panel.js — the "Covariance structure between levels" panel of the crossed-ma
 * page. It mounts itself below the page's own analysis, has its own data box and never changes
 * the page's inputs or results. Engine: struct.js (AlmStructMa). Helpers: page-kit.js.
 */
(function () {
  "use strict";
  var K = window.AlmPageKit, G = window.AlmStructMa;
  if (!K || !G || document.getElementById("alm-struct")) return;

  var STRUCT_TEXT = {
    UN: "unstructured: a variance for every level and a correlation for every pair (UN)",
    CS: "compound symmetry: one variance, one correlation (CS)",
    HCS: "heteroscedastic compound symmetry: a variance for every level, one correlation (HCS)",
    ID: "independent levels with one variance (ID)",
    DIAG: "independent levels, a variance for every level (DIAG)",
    AR: "autoregressive over ordered time points: one variance (AR)",
    HAR: "autoregressive, a variance for every time point (HAR)",
    CAR: "autoregressive in continuous time: uses the distances between time values (CAR)",
    SPEXP: "spatial, exponential: correlation exp(−d/ρ) between rows at distance d (SPEXP)",
    SPGAU: "spatial, Gaussian: correlation exp(−d²/ρ²) (SPGAU)",
    SPLIN: "spatial, linear: correlation 1 − d/ρ up to d = ρ, then 0 (SPLIN)",
    SPRAT: "spatial, rational quadratic: correlation 1 / (1 + d²/ρ²) (SPRAT)",
    SPSPH: "spatial, spherical: correlation 1 − 3d/2ρ + d³/2ρ³ up to d = ρ, then 0 (SPSPH)"
  };
  var ORDER = ["UN", "CS", "HCS", "ID", "DIAG", "AR", "HAR", "CAR"], SPATIAL = ["SPEXP", "SPGAU", "SPLIN", "SPRAT", "SPSPH"], isSP = function (st) { return SPATIAL.indexOf(st) >= 0; };
  var EXS = /*SPATIAL-EXAMPLES*/{"spatial":{"text":"region,lon,lat,yi,vi\nr1,0.7965259894262999,0.1853588114026934,0.3651,0.0835\nr1,1.1163716989103705,0.6179237246979028,0.7659,0.0286\nr1,1.7185600900556892,0.5296702575869858,0.864,0.0779\nr1,2.7246233699843287,2.0610685399733484,0.3762,0.0529\nr1,0.6050457931123674,1.152311154641211,-0.6661,0.0857\nr1,2.69516905490309,2.309524259995669,0.1236,0.0718\nr1,2.8340258058160543,1.4930977262556553,0.2615,0.0826\nr1,1.9823933774605393,2.1528555247932673,0.2027,0.0642\nr1,1.8873421316966414,2.9757182844914496,0.5658,0.0624\nr2,0.9971840225625783,1.0400504674762487,0.9819,0.0684\nr2,1.9526114012114704,1.001324792392552,0.7847,0.0724\nr2,0.7740503421518952,1.4290537352208048,0.13,0.0483\nr2,1.4356357448268682,2.67659500753507,-0.5312,0.0416\nr2,2.2989320119377226,2.593018411891535,-0.3149,0.0994\nr2,0.25274074310436845,1.169968630420044,-0.3224,0.0707\nr2,2.625963990110904,2.331962096504867,0.5998,0.0371\nr2,1.0172188135329634,2.88185399165377,0.1213,0.0303\nr2,2.518321050563827,1.3039784543216228,0.2873,0.0582\nr3,1.5335093513131142,1.7942772670648992,0.8698,0.0557\nr3,0.6226353398524225,1.6827022440265864,-0.0276,0.0824\nr3,0.685974428197369,1.578083171742037,0.2253,0.0904\nr3,1.7871359889395535,2.955285671632737,0.7102,0.053\nr3,1.724616594845429,1.522925466997549,0.5785,0.0251\nr3,0.23119314084760845,2.0483642360195518,-0.0212,0.0468\nr3,0.1066217387560755,1.8046236529480666,0.1385,0.0779\nr3,1.9283864765893668,0.7166060332674533,-0.1809,0.047\nr3,2.785845598904416,0.7744977800175548,0.1045,0.0704","inner":"","outer":"region","struct":"SPEXP","coords":"lon, lat"}}/*END-SPATIAL-EXAMPLES*/;

  var EX = /*EXAMPLES*/{"berkey":{"text":"trial,outcome,yi,vi\n1,PD,0.47,0.0075\n1,AL,-0.32,0.0077\n2,PD,0.2,0.0057\n2,AL,-0.6,0.0008\n3,PD,0.4,0.0021\n3,AL,-0.12,0.0014\n4,PD,0.26,0.0029\n4,AL,-0.31,0.0015\n5,PD,0.56,0.0148\n5,AL,-0.39,0.0304","inner":"outcome","outer":"trial","struct":"UN"},"ishak":{"text":"study,time,yi,vi\nAlegret (2001),1,-33.4,14.3\nBarichella (2003),1,-20,7.3\nBerney (2002),1,-21.1,7.3\nBurchiel (1999),1,-20,8\nDBS for PD Study Grp. (2001),1,-25.6,4.2\nDujardin (2001),1,-30.3,88.2\nJust (2002),1,-26,22.4\nKrause (2001),1,-27.5,3.8\nLimousin (1998),1,-31,2.6\nLopiano (2001),1,-33.9,20.1\nMoro (1999),1,-23,38.1\nOstergaard (2002),1,-31.2,12.7\nPahwa (2003),1,-16.2,5.9\nPinter (1999) - Long FU,1,-32.2,26.5\nPinter (1999) - Short FU,1,-31.7,19.1\nRodriguez-Oroz (2000),1,-29.3,22.9\nRomito (2003),1,-30.1,9.4\nRousseaux (2004),1,-17.6,28.4\nSimuni (2002),1,-19.4,1.6\nStraits-Troster (2000),1,-9.3,85.2\nTroster (2003),1,-16.7,9.8\nVesper (2002),1,-27,5.5\nVingerhoets (2002),1,-19.7,18.5\nWeselburger (2002),1,-22.1,40.8\nBurchiel (1999),2,-20,8\nChen (2003),2,-32.9,125\nDBS for PD Study Grp. (2001),2,-28.3,4.6\nEsselink (2004),2,-25,17\nHerzog (2003),2,-22.5,6.8\nIansek (2002),2,-8.6,41\nJust (2002),2,-30,20.6\nKrause (2001),2,-23.5,3.8\nKumar (1998),2,-36.3,27.3\nLimousin (1998),2,-34,2\nMartinez-Martin (2002),2,-34.9,18\nMolinuevo (2000),2,-32.7,16.3\nMoro (1999),2,-24.1,32.9\nPerozzo (2001),2,-31.7,12.4\nRodriguez-Oroz (2000),2,-32,20\nRomito (2003),2,-30.5,8.7\nSimuni (2002),2,-18,1.7\nThobois (2002),2,-24.7,15.5\nValldeoriola (2002),2,-31.2,196\nVesper (2002),2,-30,3.5\nVingerhoets (2002),2,-22.1,18.1\nVolkman (2001),2,-37.8,20.9\nBarichella (2003),3,-30,5.7\nBurchiel (1999),3,-18,5\nDujardin (2001),3,-24.5,170.7\nFunkiewiez (2003),3,-36,5\nHerzog (2003),3,-25.2,11\nKleiner-Fisman (1999),3,-25.5,8.2\nKrack (2003),3,-36.7,5.8\nKrause (2001),3,-29,3.8\nKrause (2004),3,-25,13\nLagrange (2002),3,-29.4,10.7\nLimousin (1998),3,-32.5,2\nLinazasoro (2003),3,-20.6,25.3\nMacia (2004),3,-35.4,21.2\nMoro (1999),3,-27.8,31\nOstergaard (2002),3,-33,9.5\nPahwa (2003),3,-16.3,7\nPatel (2003),3,-29.2,5.8\nPinter (1999) - Long FU,3,-32.9,29\nRodriguez-Oroz (2000),3,-36.7,17.8\nRomito (2003),3,-29.7,10.4\nSchneider (2003),3,-36,27.7\nSimuni (2002),3,-20.5,1.5\nThobois (2002),3,-27.9,17.1\nVingerhoets (2002),3,-24.3,18.2\nVolkman (2001),3,-34,26.4\nHerzog (2003),4,-25.7,15.4\nKleiner-Fisman (1999),4,-19.5,13\nKrack (2003),4,-32.9,6.1\nKrause (2004),4,-23,15.4\nMoro (1999),4,-28.3,34.6\nPahwa (2003),4,-11.5,12.7\nRomito (2003),4,-31.9,13.3\nRussman (2004) (21m),4,-22.9,20\nSeif (2004) (17.5m),4,-22.5,20.3\nValldeoriola (2002),4,-27.4,201.6\nVingerhoets (2002),4,-21.9,16.7","inner":"time","outer":"study","struct":"HAR"},"hasselblad":{"text":"study,treatment,yi,vi\n1,no_contact,-2.1686726754077785,0.014857723577235773\n1,ind_counseling,0.033616610798985064,0.005603823785641967\n2,no_contact,-2.677972745864932,0.11874469889737065\n2,ind_counseling,-1.6266797188686064,0.05202526941657376\n2,grp_counseling,-2.5494451709255714,0.1078125\n3,no_contact,-3.951243718581427,0.5096153846153846\n3,ind_counseling,-3.0808900818942977,0.11621315192743764\n4,no_contact,-2.1360011172481013,0.019278039188145236\n4,ind_counseling,-1.7203525953618224,0.0049746962917638655\n5,ind_counseling,-1.466337068793427,0.13675213675213674\n6,self_help,-0.37156355643248296,0.08448275862068966\n6,ind_counseling,-0.5232481437645479,0.09953703703703703\n7,no_contact,-3.4760986898352733,0.3436426116838488\n7,ind_counseling,-0.7707054149058198,0.04718343765045739\n8,no_contact,-3.4011973816621555,1.0333333333333334\n8,ind_counseling,-0.9760099665757773,0.05295429208472687\n9,self_help,-1.8067973465925955,0.10583446404341927\n9,ind_counseling,-1.8055527913603908,0.09703196347031963\n9,grp_counseling,-1.5814640603916943,0.041574957202249935\n10,no_contact,-1.7047480922384253,0.19696969696969696\n10,ind_counseling,-1.2611312181658847,0.07549019607843137\n11,no_contact,-2.0650986663204316,0.014263364284698377\n11,self_help,-2.081063602051704,0.014607758529962744\n12,no_contact,-3.5912053713802665,0.05708694912370257\n12,self_help,-3.197700827731742,0.04956457291087641\n13,no_contact,-2.200690785312706,0.017355103806228372\n13,ind_counseling,-1.8102785169952926,0.010874846380290949\n14,ind_counseling,-1.6739764335716716,0.09895833333333333\n14,grp_counseling,-0.9932517730102834,0.06851851851851852\n15,ind_counseling,-1.6314168191528755,0.1328502415458937\n15,grp_counseling,-2.03688192726104,0.37681159420289856\n16,self_help,-2.1316272948504063,0.15980629539951574\n16,grp_counseling,-1.0881409888008142,0.04177631578947368\n17,no_contact,-2.4336133554004498,0.21754385964912282\n17,ind_counseling,-2.327277705584417,0.13719512195121952\n18,no_contact,-2.3702437414678603,0.054672897196261686\n18,ind_counseling,-1.786845454425626,0.03433787308026659\n19,grp_counseling,-0.2006706954621511,0.20202020202020202\n20,no_contact,-2.6026896854443837,0.13425925925925924\n20,self_help,-1.923095471289142,0.06032388663967611\n21,no_contact,-2.36580695824687,0.011514458081963802\n21,ind_counseling,-1.826127112732263,0.008119133119133119\n22,no_contact,-2.439444275711243,0.07248062015503876\n22,ind_counseling,-2.5649493574615367,0.029914529914529912\n23,no_contact,-1.8698278425978738,0.014796797405493056\n23,ind_counseling,-2.10979800416043,0.015359759705092613\n24,no_contact,-2.7762053627099696,0.015395280699000681\n24,ind_counseling,-2.7372493557944724,0.019717559285904608","inner":"treatment","outer":"study","struct":"CS"}}/*END-EXAMPLES*/;

  var sec = document.createElement("section");
  sec.id = "alm-struct"; sec.className = "almst"; sec.setAttribute("aria-labelledby", "almst-title");
  sec.innerHTML =
    '<h2 id="almst-title">Covariance structure between levels</h2>' +
    '<p class="hint almst-lead">For effect sizes that come in a fixed set of kinds inside each study: several outcomes, several treatment arms, or several time points. The true effects of one study are then allowed to differ by kind, with variances and correlations that follow a chosen structure. This is <code>rma.mv(yi, V, random = ~ inner | outer, struct = ...)</code> in the R package metafor. This panel has its own data box; it does not change the analysis above.</p>' +
    '<div class="almst-grid"><div>' +
      '<label for="almst-data" id="almst-format" class="hint almst-block">One effect size per line, with a header row. Needed: <code>yi</code> and <code>vi</code> (sampling variance) or <code>sei</code> (standard error), a column that names the study (outer) and a column that names the kind of effect (inner). Comma, semicolon or tab separated.</label>' +
      '<textarea id="almst-data" data-alm-noautosave aria-describedby="almst-format" spellcheck="false" rows="12"></textarea>' +
      '<div class="almst-row"><label for="almst-example">Example</label> <select id="almst-example" data-alm-noautosave><option value="">Choose an example…</option>' +
        '<option value="berkey">Two outcomes in 5 trials (Berkey 1998)</option><option value="ishak">Four time points in 46 studies (Ishak 2007)</option><option value="hasselblad">Four treatment arms in 24 trials, log odds per arm (Hasselblad 1998)</option><option value="spatial">Sites on a map: 3 regions of 9 sites, exponential spatial correlation (simulated)</option></select></div>' +
      '<div id="almst-issues" role="alert"></div>' +
    '</div><div>' +
      '<div class="field"><label for="almst-outer">Study column (outer)</label><input type="text" id="almst-outer" data-alm-noautosave autocomplete="off" spellcheck="false"></div>' +
      '<div class="field"><label for="almst-inner">Kind-of-effect column (inner)</label><input type="text" id="almst-inner" data-alm-noautosave autocomplete="off" spellcheck="false"></div>' +
      '<div class="field"><label for="almst-struct">Structure</label><select id="almst-struct" data-alm-noautosave>' + ORDER.map(function (s) { return '<option value="' + s + '">' + STRUCT_TEXT[s] + "</option>"; }).join("") + '<optgroup label="Spatial: rows of one study at known locations">' + SPATIAL.map(function (s) { return '<option value="' + s + '">' + STRUCT_TEXT[s] + "</option>"; }).join("") + "</optgroup></select></div>" +
      '<div id="almst-spatial" hidden><div class="field"><label for="almst-coords">Location columns (spatial structures)</label><input type="text" id="almst-coords" data-alm-noautosave autocomplete="off" spellcheck="false" aria-describedby="almst-coords-help"></div>' +
      '<p class="hint" id="almst-coords-help">Names of the numeric columns that hold the coordinates (one for a line or a time axis, two for a map), separated by commas. Rows of one study are correlated by the distance between their locations; the kind-of-effect column is not used.</p>' +
      '<div class="field"><label for="almst-distance">Distance</label><select id="almst-distance" data-alm-noautosave><option value="euclidean" selected>straight line (euclidean)</option><option value="manhattan">sum of the differences (manhattan)</option><option value="maximum">largest difference (maximum)</option></select></div></div>' +
      '<div class="field"><label for="almst-fixed">Mean effect</label><select id="almst-fixed" data-alm-noautosave><option value="levels" selected>one mean for every level</option><option value="intercept">one common mean</option></select></div>' +
      '<div class="field"><label for="almst-method">Estimation</label><select id="almst-method" data-alm-noautosave><option value="REML" selected>restricted maximum likelihood (REML)</option><option value="ML">maximum likelihood (ML)</option></select></div>' +
      '<div class="field"><label for="almst-test">Interval and test based on</label><select id="almst-test" data-alm-noautosave><option value="z" selected>normal distribution (z)</option><option value="t">t distribution, k − p df</option></select></div>' +
      '<div class="field"><label for="almst-level">Confidence level</label><select id="almst-level" data-alm-noautosave><option value="0.9">90%</option><option value="0.95" selected>95%</option><option value="0.99">99%</option></select></div>' +
      '<div class="field"><label for="almst-rhow">Correlation between sampling errors within a study</label><input type="text" id="almst-rhow" data-alm-noautosave value="0" inputmode="decimal" autocomplete="off" aria-describedby="almst-rhow-help"></div>' +
      '<p class="hint" id="almst-rhow-help">0 treats the estimates of one study as measured on separate participants. For estimates from the same participants enter an assumed value such as 0.5.</p>' +
      '<div class="field check"><input type="checkbox" id="almst-profile" data-alm-noautosave checked><label for="almst-profile">Profile-likelihood intervals for variances and correlations</label></div>' +
      '<div class="field check"><input type="checkbox" id="almst-restarts" data-alm-noautosave aria-describedby="almst-restarts-help"><label for="almst-restarts">Show the fit from the wider search when it finds a higher maximum</label></div>' +
      '<p class="hint" id="almst-restarts-help">Off by default: the result is then the one from the standard starting values, and a warning appears when a wider search (CS, HCS, AR, HAR, CAR, the spatial structures, and UN with up to three levels) reaches a higher log-likelihood.</p>' +
      '<div class="field check"><input type="checkbox" id="almst-compare" data-alm-noautosave><label for="almst-compare">Also fit every other structure and compare (AIC, BIC)</label></div>' +
      '<div class="almst-row"><button type="button" id="almst-run" class="primary">Fit this structure</button> <button type="button" id="almst-csv" disabled>Download results (CSV)</button> <button type="button" id="almst-r" disabled>Download R script</button></div>' +
    "</div></div>" +
    '<p id="almst-status" class="msg" role="status">Not fitted for the current input.</p>' +
    '<div id="almst-out" aria-live="polite"></div>';
  var main = document.querySelector("main"), anchor = main && main.nextElementSibling;
  if (main && main.parentNode) main.parentNode.insertBefore(sec, anchor); else document.body.appendChild(sec);

  var $ = function (id) { return document.getElementById(id); };
  var SPEC = { allowExtra: true, headerRequired: true, columns: [
    { key: "yi", names: ["y", "es", "effect", "effect_size", "te", "d", "g", "smd", "zr"], type: "number" },
    { key: "vi", names: ["v", "var", "variance", "sampling_variance"], type: "number", required: false },
    { key: "sei", names: ["se", "sete", "std_error", "standard_error"], type: "number", required: false }] };
  var last = null;

  function readInputs() {
    var spatial = isSP($("almst-struct").value), coordNames = $("almst-coords").value.split(",").map(function (c) { return c.trim(); }).filter(function (c) { return c !== ""; });
    var spec = Object.assign({}, SPEC, { extraColumns: spatial ? coordNames : [] });
    var t = K.parseTable($("almst-data").value, spec), issues = t.issues.slice(), yi = [], vi = [], inner = [], outer = [], coords = [];
    var names = t.extraNames || [], lower = Object.create(null);
    names.forEach(function (nm) { lower[nm.trim().toLowerCase()] = nm; });
    var find = function (nm) { return names.indexOf(nm) >= 0 ? nm : lower[nm.toLowerCase()]; };
    var innerName = spatial ? (coordNames[0] || "") : $("almst-inner").value.trim(), outerName = $("almst-outer").value.trim();
    var rw = K.parseNumber($("almst-rhow").value.trim() === "" ? "0" : $("almst-rhow").value, true);
    if (rw == null || !(rw > -1 && rw < 1)) issues.push('Correlation between sampling errors: "' + $("almst-rhow").value + '" is not a number between -1 and 1');
    if (!issues.length || t.rows.length) {
      var hasV = t.rows.some(function (r) { return r.values.vi != null; }), hasS = t.rows.some(function (r) { return r.values.sei != null; });
      if (!t.issues.length) {
        if (!hasV && !hasS) issues.push('the table needs a "vi" (sampling variance) or "sei" (standard error) column');
        if (hasV && hasS) issues.push('the table has both "vi" and "sei": keep one of them');
        var cols = names.join(", ") || "none besides yi and vi";
        if (!outerName) issues.push("Study column (outer): name a column (columns: " + cols + ")");
        else if (!find(outerName)) issues.push('Study column (outer): there is no column "' + outerName + '" (columns: ' + cols + ")");
        if (spatial) {
          if (!coordNames.length) issues.push("Location columns: name the numeric column(s) that hold the coordinates (columns: " + cols + ")");
          var seenCoords = Object.create(null);
          coordNames.forEach(function (cn) {
            var resolved = find(cn);
            if (!resolved) issues.push('Location columns: there is no column "' + cn + '" (columns: ' + cols + ")");
            else {
              if (seenCoords[resolved]) issues.push('Location columns: "' + resolved + '" appears twice; choose each column only once');
              seenCoords[resolved] = true;
              if (resolved === find(outerName)) issues.push("The study column cannot also be a location column");
            }
          });
        } else if (!innerName) issues.push("Kind-of-effect column (inner): name a column (columns: " + cols + ")");
        else if (!find(innerName)) issues.push('Kind-of-effect column (inner): there is no column "' + innerName + '" (columns: ' + cols + ")");
        if (!spatial && innerName && outerName && find(innerName) && find(innerName) === find(outerName)) issues.push("The study column and the kind-of-effect column must be two different columns");
        var ri = spatial ? null : find(innerName), ro = find(outerName), rc = spatial ? coordNames.map(find) : [];
        t.rows.forEach(function (r) {
          var v = r.values.vi != null ? r.values.vi : (r.values.sei != null ? r.values.sei * r.values.sei : null);
          if (v == null) issues.push("line " + r.line + ": no sampling variance");
          else if (r.values.vi == null && !(r.values.sei > 0)) issues.push("line " + r.line + ": the standard error must be greater than 0");
          else if (!(v > 0)) issues.push("line " + r.line + ": the sampling variance must be greater than 0");
          yi.push(r.values.yi); vi.push(v);
          var a = ri ? String(r.extra[ri] == null ? "" : r.extra[ri]).trim() : "x", b = ro ? String(r.extra[ro] == null ? "" : r.extra[ro]).trim() : "x";
          if (spatial && rc.every(function (c) { return c; })) {
            var cv = rc.map(function (c) { return K.parseNumber(r.extra[c] == null ? "" : r.extra[c], t.delimiter !== ","); });
            cv.forEach(function (x, k) { if (x == null) issues.push("line " + r.line + ': "' + (r.extra[rc[k]] == null ? "" : r.extra[rc[k]]) + '" is not a number (location column ' + rc[k] + ")"); });
            coords.push(cv); a = cv.join(" | ");
          }
          if (ri && a === "") issues.push("line " + r.line + ': column "' + ri + '" is empty');
          if (ro && b === "") issues.push("line " + r.line + ': column "' + ro + '" is empty');
          inner.push(a); outer.push(b);
        });
        if (yi.length > 1500) issues.push(yi.length + " rows: this panel stops at 1,500 rows");
      }
    }
    return { issues: issues, notes: t.notes.filter(function (n) { return !/is not used/.test(n); }),
      input: { yi: yi, vi: vi, inner: inner, outer: outer, coords: spatial ? coords : undefined, coordNames: spatial ? coordNames.map(function (c) { return find(c) || c; }) : undefined, distance: spatial ? $("almst-distance").value : undefined, innerName: spatial ? coordNames.map(function (c) { return find(c) || c; }).join(", ") : (find(innerName) || innerName), outerName: find(outerName) || outerName, struct: $("almst-struct").value, fixed: spatial ? "intercept" : $("almst-fixed").value,
        method: $("almst-method").value, test: $("almst-test").value, level: +$("almst-level").value, rhoW: rw == null ? 0 : rw, restarts: !!($("almst-restarts") || {}).checked } };
  }

  function setStatus(cls, text) { var s = $("almst-status"); s.className = "msg" + (cls ? " " + cls : ""); s.textContent = text; }
  function clearOut(text, cls) { $("almst-out").innerHTML = ""; last = null; window.__almStruct = null; $("almst-csv").disabled = true; $("almst-r").disabled = true; setStatus(cls || "", text); }

  // Estimates with intervals, one row per level: dots and whiskers on a common axis.
  function meansPlot(f, pct) {
    var p = f.p, W = 640, left = 150, right = 20, rowH = 26, top = 30, H = top + p * rowH + 40;
    var lo = Math.min.apply(null, f.lower.concat([0])), hi = Math.max.apply(null, f.upper.concat([0])), pad = (hi - lo) * 0.06 || 1; lo -= pad; hi += pad;
    var x = function (v) { return left + (W - left - right) * (v - lo) / (hi - lo); };
    var s = '<svg viewBox="0 0 ' + W + " " + H + '" width="' + W + '" height="' + H + '" role="img" aria-labelledby="almst-plot-t almst-plot-d"><title id="almst-plot-t">Mean effect by level with ' + pct + " confidence intervals</title>";
    s += '<desc id="almst-plot-d">' + K.esc(f.names.map(function (nm, i) { return nm + ": " + K.fmt(f.beta[i], 4) + " (" + K.fmt(f.lower[i], 4) + " to " + K.fmt(f.upper[i], 4) + ")"; }).join("; ")) + ".</desc>";
    s += '<line x1="' + x(0) + '" x2="' + x(0) + '" y1="' + (top - 8) + '" y2="' + (top + p * rowH) + '" stroke="currentColor" stroke-dasharray="3 3" stroke-opacity=".6"/>';
    f.names.forEach(function (nm, i) {
      var y = top + i * rowH + rowH / 2, label = nm.length > 20 ? nm.slice(0, 19) + "…" : nm;
      s += '<text x="' + (left - 10) + '" y="' + (y + 4) + '" text-anchor="end" font-size="12">' + K.esc(label) + "</text>";
      s += '<line class="almst-ci" x1="' + x(f.lower[i]) + '" x2="' + x(f.upper[i]) + '" y1="' + y + '" y2="' + y + '" stroke="currentColor" stroke-width="2"/><circle class="almst-pt" cx="' + x(f.beta[i]) + '" cy="' + y + '" r="4.5" fill="currentColor"/>';
    });
    var yAx = top + p * rowH + 6; s += '<line x1="' + left + '" x2="' + (W - right) + '" y1="' + yAx + '" y2="' + yAx + '" stroke="currentColor"/>';
    [lo + pad, (lo + hi) / 2, hi - pad].forEach(function (v) { s += '<line x1="' + x(v) + '" x2="' + x(v) + '" y1="' + yAx + '" y2="' + (yAx + 5) + '" stroke="currentColor"/><text x="' + x(v) + '" y="' + (yAx + 19) + '" text-anchor="middle" font-size="11">' + K.fmt(v, 3) + "</text>"; });
    return s + "</svg>";
  }

  function render(inp, f, cis, comp) {
    var pct = Math.round(f.level * 100) + "%", stat = f.test === "t" ? "t" : "z", h = "", v0 = function (v) { return v === 0 ? "0" : K.fmt(v, 4); };
    if (inp.notes.length) h += '<p class="msg warn">' + K.esc(inp.notes.join(" ")) + "</p>";
    if (f.numericallySingular) h += '<p class="msg err" id="almst-singular" role="alert"><strong>Do not use the numbers below.</strong> The search stopped, without converging, where the marginal covariance matrix of the estimates is singular or nearly so. No maximum was found, and the log-likelihood, estimates, standard errors and intervals there can be rounding noise. Choose a simpler structure.</p>';
    if (!f.converged) h += '<p class="msg err" id="almst-notconv">The optimiser did not bring the gradient below 1e-10 (it is ' + f.gradMax.toExponential(1) + "). Treat the numbers with caution, or choose a simpler structure.</p>";
    var hm = f.higherMaximum, ll7 = function (v) { return K.fmt(v, 7); }, gapText = function (g) { return g >= 0.001 ? K.fmt(g, 4) : g.toExponential(2); };
    var spatialHm = !!inp.input.coords || /^SP/.test(f.struct), unHm = f.struct === "UN", rhoWord = spatialHm ? "range" : "correlation";
    var hmAt = function (t2, rho) { return "τ² " + t2.map(v0).join(", ") + (rho.length ? "; " + (spatialHm ? "range ρ " + K.fmt(rho[0], 4) : "ρ " + (unHm ? rho : rho.slice(0, 1)).map(function (r) { return K.fixed(r, 3); }).join(", ")) : ""); };
    var hmHow = spatialHm ? "(the range held at each value of a grid, then released)" : unHm ? "(further starting values for the whole covariance matrix)" : "(the correlation held at each value of a grid, then released)";
    var hmLimit = !hm || !hm.rangeLimit ? "" : hm.rangeLimit === "long" ? " That range is far beyond the largest distance in the data: the likelihood is at its long-range limit, so the range itself is not determined." : " That range is far below the smallest distance in the data: the locations behave as uncorrelated, and the range itself is not determined.";
    if (hm && !f.restarted) h += '<div class="msg warn" id="almst-higher" role="alert"><p><strong>The result below is not the highest point of the likelihood.</strong> It is the fit from the page\'s standard starting values, shown unchanged: log-likelihood <span id="almst-higher-default">' + ll7(hm.defaultLogLik) + '</span>. A wider search ' + hmHow + ' reaches log-likelihood <span id="almst-higher-ll">' + ll7(hm.logLik) + '</span>, higher by <span id="almst-higher-gap">' + gapText(hm.gap) + "</span>, at " + hmAt(hm.tau2, hm.rho) + "." + hmLimit + " " + (hm.defaultTau2.every(function (t) { return t <= 0; }) ? "The optimiser stopped with a gradient of zero at a lower point (with every variance at 0 the " + rhoWord + " drops out of the likelihood, so the search cannot move along it)" : hm.defaultConverged ? "The optimiser stopped with a gradient of zero, but at a lower local maximum" : "The optimiser did not converge at that lower point (see the message above)") + "; the variances, " + rhoWord + ", standard errors, intervals, AIC and BIC below belong to that lower point and are not the " + (f.method === "REML" ? "restricted " : "") + "maximum-likelihood estimates of this structure.</p>" +
      "<p>The default is kept so that the page gives what a single run from standard starting values gives. In the checks made for this page, R's metafor from its default starting values stopped at this same lower point on some data sets and reached the higher one on others, so compare the log-likelihood that R prints with the two values above." + (hm.indefiniteG ? " At the higher point the correlation is below −1/(levels − 1): that matrix is not a possible covariance matrix of true effects (metafor allows it, and so does this page)." : "") + '</p><p><button type="button" id="almst-higher-show">Show the fit from the wider search</button></p></div>';
    if (f.restarted) h += '<div class="msg warn" id="almst-restarted" role="status"><p><strong>Shown: the fit from the wider search, not the default result.</strong> Log-likelihood <span id="almst-higher-ll">' + ll7(hm.logLik) + '</span>. The standard starting values stop at <span id="almst-higher-default">' + ll7(hm.defaultLogLik) + '</span>, lower by <span id="almst-higher-gap">' + gapText(hm.gap) + "</span> (" + hmAt(hm.defaultTau2, hm.defaultRho) + "). R's metafor may stop at that lower point from its default starting values; it reaches the fit shown here when started near it (the R code below lists them as a control argument to add). Untick “Show the fit from the wider search” to return to the default result.</p></div>";
    h += '<p id="almst-summary"><strong>' + f.k + " effect sizes</strong> in " + f.outerLevels + " levels of " + K.esc(inp.input.outerName) + ", " + (inp.input.coords ? f.m + " locations (" + K.esc(inp.input.innerName) + ", " + inp.input.distance + " distance)" : f.m + " levels of " + K.esc(inp.input.innerName) + " (" + K.esc(f.levels.join(", ")) + ")") + "; structure " + f.struct + ", " + f.method +
      (f.test === "t" ? ", t distribution with " + f.ddf + " df" : "") + (f.rhoW !== 0 ? ", sampling errors within a study correlated " + f.rhoW : "") + ".</p>";
    h += K.table(f.fixed === "levels" ? "Mean effect for every level, " + pct + " confidence intervals" : "Common mean effect, " + pct + " confidence interval", [f.fixed === "levels" ? "Level" : "Coefficient", "Estimate", "SE", stat, "p-value", pct + " CI"],
      f.beta.map(function (b, i) { return [f.fixed === "levels" ? f.names[i] : "Common mean", K.fmt(b, 4), K.fmt(f.se[i], 4), K.fmt(f.statistic[i], 4), K.fmtP(f.pval[i]), K.fmt(f.lower[i], 4) + " to " + K.fmt(f.upper[i], 4)]; }), { id: "almst-coef" });
    if (f.fixed === "levels") h += '<div id="almst-plot">' + meansPlot(f, pct) + "</div>";
    var tests = [["Residual heterogeneity (Q)", K.fmt(f.QE.statistic, 5), String(f.QE.df), K.fmtP(f.QE.p)]];
    var dfText = function (q) { return f.test === "t" ? q.df + ", " + q.df2 : String(q.df); }, nm = f.test === "t" ? "F" : "Wald chi-square";
    if (f.QM) tests.push(["All means are zero (" + nm + ")", K.fmt(f.QM.statistic, 5), dfText(f.QM), K.fmtP(f.QM.p)]);
    if (f.equal) tests.push(["All means are equal (" + nm + ")", K.fmt(f.equal.statistic, 5), dfText(f.equal), K.fmtP(f.equal.p)]);
    h += K.table("Tests", ["Test", "Statistic", "df", "p-value"], tests, { id: "almst-tests" });
    var head = ["Parameter", "Estimate"]; if (cis) head.push(pct + " CI (profile likelihood)"); head.push("Note");
    h += K.table("Variances and correlations of the true effects", head, f.params.map(function (pm, i) {
      var r = [pm.kind === "range" ? "range ρ (distance at which the correlation fades)" : pm.name.replace("tau2", "variance τ²").replace("rho", "correlation ρ"), /not identified|not estimable/.test(pm.note) ? "not available" : v0(pm.estimate)];
      if (cis) {
        var c = cis[i];
        var lower = c.lower !== c.lower ? "not available" : v0(c.lower) + (c.lowerAtBound ? " (bound)" : "");
        var upper = c.upper !== c.upper ? "not available" : c.upper === Infinity ? "no upper limit" : v0(c.upper) + (c.upperAtBound ? " (bound)" : "");
        r.push((lower === "not available" && upper === "not available" ? lower : lower + " to " + upper) + (c.unreliable ? " (a profile fit failed, did not converge or was numerically unreliable: limit not reliable)" : ""));
      }
      r.push(pm.note || ""); return r;
    }), { id: "almst-params" });
    if (f.params.some(function (pm) { return /boundary/.test(pm.note); })) h += '<p class="hint">An estimate on a boundary is where the likelihood is highest inside the allowed range (variance at least 0, correlation between -1 and 1). R approaches such a value without reaching it.</p>';
    if (f.indefiniteG) h += '<p class="msg warn" id="almst-indefinite">' + (f.struct === "UN"
      ? "The UN matrix below is not a possible covariance matrix of true effects (it is not positive semidefinite). As in R's metafor, missing-pair correlations are replaced by 0 after constructing the Cholesky covariance. This replacement can make the reported matrix indefinite; fully observed submatrices retain their constraints. Read it as a sign that this structure does not suit the data."
      : /^SP/.test(f.struct) ? "The fitted spatial matrix is not positive semidefinite and is not a valid covariance matrix of true effects. This kernel and distance combination can produce an invalid covariance even when the marginal covariance is positive definite and the optimiser converges. Do not interpret this fit as a valid random-effects model; choose a suitable kernel or distance."
      : "With this correlation (" + K.fixed(f.rho[0], 3) + ") and " + f.m + " levels the matrix below is not a possible covariance matrix of true effects (the correlation is below −1/(levels − 1)). R's metafor allows such estimates for the structures CS and HCS, and the page follows it so that the numbers agree; read it as a sign that this structure does not suit the data.") + "</p>";
    if (inp.input.coords && f.m > 12) h += '<p class="hint" id="almst-bigG">The covariance matrix of the ' + f.m + " locations is not listed: it is τ² times the correlation function of the distance (range ρ above).</p>";
    else h += K.table("Covariance matrix of the true effects (variances on the diagonal, covariances below it, correlations above it)", [""].concat(f.levels), f.levels.map(function (lv, i) {
      return [lv].concat(f.levels.map(function (_, j) { return j <= i ? v0(f.G[i][j]) : K.fixed(f.R[i][j], 3); })); }), { id: "almst-G" });
    if (!(inp.input.coords && f.m > 12)) h += K.table("Data behind each " + (inp.input.coords ? "location" : "level"), [inp.input.coords ? "Location" : "Level", "Effect sizes", "Levels of " + inp.input.outerName], f.levels.map(function (lv, i) { return [lv, String(f.kLevel[i]), String(f.outerPerLevel[i])]; }), { id: "almst-counts" });
    h += '<p class="hint" id="almst-fit">Log-likelihood ' + K.fmt(f.logLik, 7) + " (" + f.method + "); " + f.parms + " parameters; AIC " + K.fmt(f.AIC, 6) + "; BIC " + K.fmt(f.BIC, 6) + "; AICc " + K.fmt(f.AICc, 6) + ".</p>";
    if (comp) {
      h += K.table("All structures on the same data (" + f.method + ")", ["Structure", "Parameters", "Log-likelihood", "AIC", "BIC", "AICc"], comp.map(function (c) {
        return c.error ? [c.struct, "", "not fitted: " + c.error, "", "", ""] : [c.struct + (c.struct === f.struct ? " (shown above)" : "") + (c.indefiniteG ? " (invalid covariance: not positive semidefinite)" : ""), String(c.parms), K.fmt(c.logLik, 7) + (c.converged ? "" : " (not converged)") + (c.higherMaximum ? (c.restarted ? " (wider search; the standard starting values stop at " + K.fmt(c.higherMaximum.defaultLogLik, 7) + ")" : " (not the maximum: a wider search reaches " + K.fmt(c.higherMaximum.logLik, 7) + ", higher by " + gapText(c.higherMaximum.gap) + ")") : ""), K.fmt(c.AIC, 6), K.fmt(c.BIC, 6), K.fmt(c.AICc, 6)]; }), { id: "almst-compare-table" });
      if (comp.some(function (c) { return c.higherMaximum && !c.restarted; })) h += '<p class="msg warn" id="almst-compare-higher">A row marked “not the maximum” shows the fit from the standard starting values; its AIC and BIC are too high by twice the stated gap. Tick “Show the fit from the wider search” to compare the higher fits.</p>';
      h += '<p class="hint">Lower AIC or BIC is better only among valid covariance models. Invalid rows are shown for diagnostics and must not be used to select a random-effects model. ' + (f.method === "REML" ? "REML log-likelihoods can be compared between structures here because the mean model is the same in every row." : "") + "</p>";
    }
    h += '<details class="almst-rbox"><summary>R code for this fit</summary><pre id="almst-rcode">' + K.esc(rScript(inp.input, f)) + "</pre></details>";
    $("almst-out").innerHTML = h;
  }

  // What the R script says when a wider search reaches a higher log-likelihood than the standard starting values.
  function higherNote(L, f) {
    var hm = f.higherMaximum;
    if (!hm) return;
    var spatial = /^SP/.test(f.struct), rhoInit = hm.rho.map(function (r) { return spatial ? r : Math.max(-0.999999, Math.min(0.999999, r)); });
    var init = "control = list(tau2.init = " + K.rVec(hm.tau2.map(function (t) { return Math.max(t, 1e-8); })) + ", rho.init = " + (f.struct === "UN" && rhoInit.length > 1 ? K.rVec(rhoInit) : rhoInit[0]) + ")";
    L.push("", f.restarted ? "# The page result above is the fit from the page's WIDER SEARCH (asked for). The standard starting values stop at" : "# NOT THE MAXIMUM: the page result above is the fit from the standard starting values (the page's default). A wider",
      f.restarted ? "# log-likelihood " + hm.defaultLogLik + " (lower by " + hm.gap + "). metafor may stop there too from its default start." : "# search reaches log-likelihood " + hm.logLik + " (higher by " + hm.gap + "). metafor's default start may give either, or another value.",
      "# To start metafor near the higher point, add this argument to rma.mv():", "#   " + init);
  }
  function rName(s) { return /^[A-Za-z.][A-Za-z0-9._]*$/.test(s) ? s : "`" + String(s).replace(/`/g, "") + "`"; }
  function rScriptSpatial(inp, f) {
    // Headers may be R keywords or data.frame arguments. Use only internal names in code.
    var coordVars = inp.coordNames.map(function (_, k) { return "coord" + (k + 1); });
    var yi = "yi", vi = "vi", outer = "outer", obs = "obs";
    var L = ["# Spatial random effects, as run on the Ahmadmeta page 'Crossed and multilevel random effects' (crossed-ma),", "# panel 'Covariance structure between levels'.", "library(metafor)", "", "dat <- data.frame(",
      "  " + yi + " = " + K.rVec(inp.yi) + ",", "  " + vi + " = " + K.rVec(inp.vi) + ",", "  " + outer + " = " + K.rStrVec(inp.outer) + ","];
    coordVars.forEach(function (c, k) { L.push("  " + c + " = " + K.rVec(inp.coords.map(function (r) { return r[k]; })) + ","); });
    L.push("  stringsAsFactors = FALSE, check.names = FALSE)", "", "# " + outer + " is " + inp.outerName);
    L.push("# Coordinate mapping: internal column -> original header",
      "coordinate_headers <- setNames(" + K.rStrVec(inp.coordNames) + ", " + K.rStrVec(coordVars) + ")");
    if (f.rhoW !== 0) L.push("dat$" + obs + " <- seq_len(nrow(dat))", "V <- vcalc(" + vi + ", cluster = " + outer + ", obs = " + obs + ", rho = " + f.rhoW + ", data = dat)"); else L.push("V <- dat$" + vi);
    L.push("res <- rma.mv(" + yi + ", V, random = ~ " + coordVars.join(" + ") + ' | ' + outer + ', struct = "' + f.struct + '", dist = "' + inp.distance + '",',
      '  data = dat, method = "' + f.method + '", test = "' + f.test + '", level = ' + f.level * 100 + ")", "print(res)", "# confint(res)   # profile-likelihood intervals", "",
      "# Page result: mean " + f.beta[0] + " (SE " + f.se[0] + "); tau2 " + f.tau2[0] + "; range rho " + f.rho[0], "# log-likelihood: " + f.logLik,
      "# The page checks the free-parameter gradient (one-sided range derivatives at SPLIN corners).",
      "# Both optimisers can stop at local optima or fail to converge; compare convergence and log-likelihoods.");
    return L.join("\n") + "\n";
  }
  function rScript(inp, f) {
    if (inp.coords) {
      var script = rScriptSpatial(inp, f), extra = [];
      if (f.higherMaximum) higherNote(extra, f);
      return extra.length ? script + extra.join("\n") + "\n" : script;
    }
    var time = f.struct === "CAR", L = ["# Random effects with a covariance structure between levels, as run on the Ahmadmeta page", "# 'Crossed and multilevel random effects' (crossed-ma), panel 'Covariance structure between levels'.", "library(metafor)", "", "dat <- data.frame("];
    L.push("  yi = " + K.rVec(inp.yi) + ",", "  vi = " + K.rVec(inp.vi) + ",", "  inner = " + K.rStrVec(inp.inner) + ",", "  outer = " + K.rStrVec(inp.outer) + ",", "  stringsAsFactors = FALSE)");
    var numeric = f.levels.every(function (l) { return String(+l) === l; });
    if (numeric) L.push("dat$inner <- as.character(as.numeric(dat$inner))");
    L.push("dat$inner <- factor(dat$inner, levels = " + K.rStrVec(f.levels) + ")   # " + inp.innerName, "# outer is " + inp.outerName);
    if (time) L.push("dat$time <- as.numeric(as.character(dat$inner))");
    if (f.rhoW !== 0) L.push("dat$obs <- seq_len(nrow(dat))", "V <- vcalc(vi, cluster = outer, obs = obs, rho = " + f.rhoW + ", data = dat)"); else L.push("V <- dat$vi");
    L.push("res <- rma.mv(yi, V, mods = ~ " + (f.fixed === "levels" ? "inner - 1" : "1") + ", random = ~ " + (time ? "time" : "inner") + ' | outer, struct = "' + f.struct + '",',
      '  data = dat, method = "' + f.method + '", test = "' + f.test + '", level = ' + f.level * 100 + ")", "print(res)");
    if (f.equal) L.push("anova(res, X = cbind(-1, diag(" + (f.p - 1) + ")))   # are all means equal?");
    L.push("# confint(res)   # profile-likelihood intervals (slow for the larger structures)", "",
      "# Page result: " + f.names.map(function (n, i) { return n + " " + f.beta[i] + " (SE " + f.se[i] + ")"; }).join("; "),
      "# tau2: " + f.tau2.join(", ") + (f.rho.length ? "; rho: " + f.rho.join(", ") : ""), "# log-likelihood: " + f.logLik,
      "# The page iterates until the gradient of the log-likelihood vanishes; metafor's optimiser stops a little",
      "# earlier, so expect agreement to about four to six digits, and a log-likelihood that is never above the page's.",
      "# Where the page reports a correlation of exactly 1 or -1 (a boundary), metafor prints a value close to it.");
    if (f.higherMaximum) higherNote(L, f);
    return L.join("\n") + "\n";
  }
  function csv() {
    var f = last.fit, rows = [["section", "name", "estimate", "se", "statistic", "p_value", "lower", "upper", "note"]];
    rows.push(["fit", "indefiniteG", f.indefiniteG ? "true" : "false", "", "", "", "", "", f.indefiniteG ? "invalid covariance: not positive semidefinite; do not use for inference or model selection" : ""]);
    if (f.numericallySingular) rows.push(["warning", "numerically singular covariance: do not use these numbers", "", "", "", "", "", "", ""]);
    f.beta.forEach(function (b, i) { rows.push(["mean effect", f.names[i], b, f.se[i], f.statistic[i], f.pval[i], f.lower[i], f.upper[i], ""]); });
    f.params.forEach(function (pm, i) { var c = last.cis ? last.cis[i] : null; rows.push([pm.kind === "rho" ? "correlation" : pm.kind === "range" ? "range" : "variance", pm.name, /not identified|not estimable/.test(pm.note) ? "" : pm.estimate, "", "", "", c ? c.lower : "", c ? c.upper : "", pm.note + (c && c.unreliable ? (pm.note ? "; " : "") + "a profile fit failed or did not converge: limit not reliable" : "")]); });
    f.levels.forEach(function (a, i) { f.levels.forEach(function (b, j) { if (j <= i) rows.push(["covariance of true effects", a + " : " + b, f.G[i][j], "", "", "", "", "", ""]); }); });
    rows.push(["test", "residual heterogeneity Q (df " + f.QE.df + ")", "", "", f.QE.statistic, f.QE.p, "", "", ""]);
    if (f.QM) rows.push(["test", "all means zero (df " + f.QM.df + (f.QM.df2 ? ", " + f.QM.df2 : "") + ")", "", "", f.QM.statistic, f.QM.p, "", "", ""]);
    if (f.equal) rows.push(["test", "all means equal (df " + f.equal.df + (f.equal.df2 ? ", " + f.equal.df2 : "") + ")", "", "", f.equal.statistic, f.equal.p, "", "", ""]);
    [["logLik", f.logLik], ["AIC", f.AIC], ["BIC", f.BIC], ["AICc", f.AICc], ["parameters", f.parms]].forEach(function (r) { rows.push(["fit", r[0], r[1], "", "", "", "", "", ""]); });
    rows.push(["fit", "structure", f.struct, "", "", "", "", "", ""], ["fit", "method", f.method, "", "", "", "", "", ""]);
    if (f.higherMaximum) rows.push(["fit", "search", f.restarted ? "wider search (asked for)" : "standard starting values (default)", "", "", "", "", "", f.restarted ? "the standard starting values stop at a lower log-likelihood" : "NOT THE MAXIMUM: a wider search reaches a higher log-likelihood; the estimates in this file belong to the lower point"],
      ["fit", "logLik, standard starting values", f.higherMaximum.defaultLogLik, "", "", "", "", "", ""], ["fit", "logLik, wider search", f.higherMaximum.logLik, "", "", "", "", "", "tau2 " + f.higherMaximum.tau2.join(", ") + "; rho " + f.higherMaximum.rho.join(", ") + (f.higherMaximum.indefiniteG ? "; not positive semidefinite" : "")], ["fit", "logLik gap", f.higherMaximum.gap, "", "", "", "", "", ""]);
    if (last.comp) last.comp.forEach(function (c) { if (!c.error) rows.push(["structure comparison", c.struct, c.logLik, "", "", "", "", "", "AIC " + c.AIC + "; BIC " + c.BIC + "; parameters " + c.parms + (c.indefiniteG ? "; invalid covariance: not positive semidefinite; do not use for model selection" : "") + (c.higherMaximum ? (c.restarted ? "; wider search (standard starting values stop at " + c.higherMaximum.defaultLogLik + ")" : "; not the maximum: a wider search reaches " + c.higherMaximum.logLik) : "")]); });
    return K.toCSV(rows.map(function (r) { return r.map(function (v) { return typeof v === "number" ? K.numOut(v) : v; }); }));
  }

  function run() {
    var inp = readInputs();
    $("almst-issues").innerHTML = "";
    if (inp.issues.length) {
      $("almst-issues").innerHTML = '<div class="msg err"><strong>Not fitted.</strong> Nothing is left out silently, so fix these first:<ul>' + inp.issues.slice(0, 12).map(function (m) { return "<li>" + K.esc(m) + "</li>"; }).join("") + (inp.issues.length > 12 ? "<li>… and " + (inp.issues.length - 12) + " more</li>" : "") + "</ul></div>";
      clearOut("No result: the input has problems (listed under the data box).", "err"); return false;
    }
    var f, cis = null, comp = null;
    try {
      f = G.fit(inp.input);
      if ($("almst-profile").checked) cis = f.params.map(function (_, i) { return f.profileInterval(i); });
      if ($("almst-compare").checked) comp = (inp.input.coords ? ["ID"].concat(SPATIAL) : ORDER).map(function (s) {
        if (s === f.struct) return { struct: s, parms: f.parms, logLik: f.logLik, AIC: f.AIC, BIC: f.BIC, AICc: f.AICc, converged: f.converged, indefiniteG: f.indefiniteG, higherMaximum: f.higherMaximum, restarted: f.restarted };
        try { var o = Object.assign({}, inp.input, { struct: s }), g = G.fit(o); return { struct: s, parms: g.parms, logLik: g.logLik, AIC: g.AIC, BIC: g.BIC, AICc: g.AICc, converged: g.converged, indefiniteG: g.indefiniteG, higherMaximum: g.higherMaximum, restarted: g.restarted }; }
        catch (e) { return { struct: s, error: /must hold numbers/.test(e.message) ? "the levels are not numbers" : /Too few rows/.test(e.message) ? "too few rows" : e.message }; }
      });
    } catch (e) { clearOut("No result: " + e.message, "err"); return false; }
    last = { input: inp.input, fit: f, cis: cis, comp: comp };
    render(inp, f, cis, comp);
    window.__almStruct = last;
    $("almst-csv").disabled = false; $("almst-r").disabled = false;
    var invalidComparison = comp && comp.some(function (c) { return c.indefiniteG; });
    var lowerFit = f.higherMaximum && !f.restarted, lowerComparison = comp && comp.some(function (c) { return c.higherMaximum && !c.restarted; });
    setStatus(f.indefiniteG || invalidComparison || f.higherMaximum || lowerComparison ? "warn" : "ok", lowerFit ? "Fitted from the standard starting values, but a wider search reaches a higher log-likelihood. See the warning below." + (f.indefiniteG ? " The random-effects covariance is also invalid." : "") : f.indefiniteG ? "Fitted, but the random-effects covariance is invalid. See the warning below." : f.restarted ? "Showing the fit from the wider search (asked for), not the default result." : invalidComparison ? "Fitted, but a comparison model has an invalid random-effects covariance. See the flagged comparison rows below." : lowerComparison ? "Fitted, but a comparison model is not at its maximum. See the flagged comparison rows below." : "Fitted for the current input.");
    var showBtn = $("almst-higher-show");
    if (showBtn && showBtn.addEventListener) showBtn.addEventListener("click", function () { $("almst-restarts").checked = true; $("almst-out").classList.remove("almst-stale"); run(); var note = $("almst-restarted"); if (note && note.scrollIntoView) note.scrollIntoView({ block: "nearest" }); });
    return true;
  }

  $("almst-run").addEventListener("click", run);
  $("almst-example").addEventListener("change", function () {
    var e = EX[this.value] || EXS[this.value]; if (!e) return;
    $("almst-data").value = e.text; $("almst-coords").value = e.coords || ""; $("almst-inner").value = e.inner; $("almst-outer").value = e.outer; $("almst-struct").value = e.struct; $("almst-fixed").value = e.coords ? "intercept" : "levels"; $("almst-rhow").value = "0"; showSpatial();
    this.value = ""; run();
  });
  $("almst-csv").addEventListener("click", function () { if (last) K.download("crossed-ma-structure.csv", csv(), "text/csv;charset=utf-8"); });
  $("almst-r").addEventListener("click", function () { if (last) K.download("crossed-ma-structure.R", rScript(last.input, last.fit), "text/plain;charset=utf-8"); });
  ["input", "change"].forEach(function (ev) { sec.addEventListener(ev, function (e) {
    if (e.target.id === "almst-example" || !e.target.closest("textarea, input, select")) return;
    if (last) { setStatus("warn", "The inputs changed after these results were made. Press Fit this structure."); $("almst-csv").disabled = true; $("almst-r").disabled = true; last = null; window.__almStruct = null; $("almst-out").classList.add("almst-stale"); }
  }); });
  $("almst-run").addEventListener("click", function () { $("almst-out").classList.remove("almst-stale"); });
  // the spatial structures read coordinates and have no kind-of-effect column
  function showSpatial() {
    var sp = isSP($("almst-struct").value);
    $("almst-spatial").hidden = !sp; $("almst-inner").closest(".field").hidden = sp; $("almst-fixed").closest(".field").hidden = sp;
  }
  $("almst-struct").addEventListener("change", showSpatial); showSpatial();
  window.__almStructExports = { csv: function () { return csv(); }, rScript: function () { return rScript(last.input, last.fit); }, examples: EX };
  $("almst-data").value = EX.berkey ? EX.berkey.text : ""; $("almst-inner").value = EX.berkey ? EX.berkey.inner : ""; $("almst-outer").value = EX.berkey ? EX.berkey.outer : "";
})();
