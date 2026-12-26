/* ROBINS-E (Higgins et al., Environ Int 2024;186:108602; tool version 24 March 2024) structure only:
 * item numbers, response sets, skip rules and domain variants. The official question wording is
 * CC BY-NC-ND 4.0 and is NOT reproduced here; labels are this project's own short topic names.
 * Read the official wording at https://www.riskofbias.info/welcome/robins-e-tool.
 * No judgement algorithm is implemented here (the template has none). */
(function (root) {
  var YN = ['Y', 'PY', 'PN', 'N'], YNI = ['Y', 'PY', 'PN', 'N', 'NI'];
  var yy = function (v) { return v === 'Y' || v === 'PY'; };
  var nn = function (v) { return v === 'PN' || v === 'N'; };
  var sy = function (v) { return v === 'SY' || v === 'WY'; };
  var CONF = ['Y', 'PY', 'WN', 'SN', 'NI'];            // control of confounding / validity
  var STR = ['SY', 'WY', 'PN', 'N', 'NI'];             // strong / weak yes
  var LEVELS = ['Low risk', 'Some concerns', 'High risk', 'Very high risk'];
  // Each item: id, label (own words), options, reached(answers of this domain variant, prelim answers)
  var always = function () { return true; };
  var PRELIM = [
    { id: 'B1', label: 'any attempt to control confounding', options: YN, reached: always },
    { id: 'B2', label: 'unadjusted result unusable', options: YN, reached: function (a) { return nn(a.B1); } },
    { id: 'B3', label: 'exposure measure inappropriate', options: YN, reached: always },
    { id: 'B4', label: 'outcome measure inappropriate', options: YN, reached: always },
    { id: 'C4', label: 'exposure analysed quantitatively', options: YN, reached: always },
    { id: 'C5', label: 'repeated exposure measures used', options: YN, reached: always },
    { id: 'C6', label: 'single exposure estimate derived', options: ['NA'].concat(YN), reached: function (a) { return yy(a.C5); } },
    { id: 'C7', label: 'follow-up split by exposure', options: ['NA'].concat(YN), reached: function (a) { return nn(a.C6); } },
    { id: 'C8', label: 'exposure changes tied to outcome predictors', options: ['NA'].concat(YN), reached: function (a) { return yy(a.C7); } }
  ];
  // Keep only the answers of items that are reached. An answer left over from before an earlier answer changed
  // belongs to a skipped item and must not drive anything. Items only depend on items listed before them.
  function live(items, answers) {
    var kept = {};
    items.forEach(function (it) { if (answers && answers[it.id] !== undefined && it.reached(kept)) kept[it.id] = answers[it.id]; });
    return kept;
  }
  // Very high risk, no further assessment, when any of B2, B3, B4 is Y/PY.
  function triageVeryHigh(prelim) { var a = live(PRELIM, prelim); return yy(a.B2) || yy(a.B3) || yy(a.B4); }
  function d1Variant(prelim) { var c = live(PRELIM, prelim); return (yy(c.C7) && yy(c.C8)) ? 'b' : 'a'; }
  function d2Variant(prelim) { var c = live(PRELIM, prelim); return nn(c.C5) ? 'a' : (yy(c.C5) && yy(c.C6)) ? 'b' : (yy(c.C5) && nn(c.C6) && yy(c.C7)) ? 'c' : null; }
  var D1 = {
    a: [
      { id: '1.1', label: 'all important confounders controlled', options: ['Y', 'PY', 'WN', 'SN', 'NI'], reached: always },
      { id: '1.2', label: 'controlled confounders measured validly', options: ['NA'].concat(CONF), reached: function (a) { return yy(a['1.1']) || a['1.1'] === 'WN'; } },
      { id: '1.3', label: 'post-exposure variables controlled', options: ['NA'].concat(YNI), reached: function (a) { return yy(a['1.1']) || a['1.1'] === 'WN'; } },
      { id: '1.4', label: 'negative controls suggest confounding', options: YN, reached: always }
    ],
    b: [
      { id: '1.1', label: 'method handles time-varying confounding', options: YNI, reached: always },
      { id: '1.2', label: 'all baseline and time-varying confounders controlled', options: ['NA', 'Y', 'PY', 'WN', 'SN', 'NI'], reached: function (a) { return yy(a['1.1']); } },
      { id: '1.3', label: 'controlled confounders measured validly', options: ['NA', 'Y', 'WN', 'SN', 'NI'], reached: function (a) { return yy(a['1.2']) || a['1.2'] === 'WN'; } },
      { id: '1.4', label: 'time-varying or later variables controlled', options: ['NA'].concat(YNI), reached: function (a) { return nn(a['1.1']) || a['1.1'] === 'NI'; } },
      { id: '1.5', label: 'negative controls suggest confounding', options: YN, reached: always }
    ]
  };
  var d2items = function () { return [
    { id: '2.1', label: 'measured exposure matches exposure metric', options: ['Y', 'PY', 'WN', 'SN', 'NI'], reached: always },
    { id: '2.2', label: 'exposure measured with error', options: STR, reached: always },
    { id: '2.3', label: 'error possibly differential', options: ['NA'].concat(STR), reached: function (a) { return sy(a['2.2']); } },
    { id: '2.4', label: 'non-differential error likely to bias', options: ['NA'].concat(STR), reached: function (a) { return sy(a['2.2']) && (nn(a['2.3']) || a['2.3'] === 'WY'); } }
  ]; };
  var D2 = { a: d2items(), b: d2items(), c: d2items() };
  var D3 = [
    { id: '3.1', label: 'follow-up began at start of exposure window', options: YNI, reached: always },
    { id: '3.2', label: 'effect constant over follow-up', options: ['NA'].concat(YNI), reached: function (a) { return nn(a['3.1']); } },
    { id: '3.3', label: 'selection on later characteristics', options: YNI, reached: always },
    { id: '3.4', label: 'characteristics tied to exposure', options: ['NA'].concat(YNI), reached: function (a) { return yy(a['3.3']); } },
    { id: '3.5', label: 'characteristics tied to outcome', options: ['NA'].concat(YNI), reached: function (a) { return yy(a['3.4']); } },
    { id: '3.6', label: 'analysis corrected selection biases', options: ['NA'].concat(YNI), reached: function (a) { return nn(a['3.2']) || yy(a['3.5']); } },
    { id: '3.7', label: 'sensitivity analyses show minimal impact', options: ['NA', 'Y', 'PY', 'WN', 'SN'], reached: function (a) { return nn(a['3.2']) || yy(a['3.5']); } }
  ];
  var D4 = [
    { id: '4.1', label: 'post-exposure interventions influenced by exposure', options: YNI, reached: always },
    { id: '4.2', label: 'analysis corrected for them', options: ['NA'].concat(YNI), reached: function (a) { return yy(a['4.1']); } }
  ];
  var someMissing = function (a) { return ['5.1', '5.2', '5.3'].some(function (q) { return nn(a[q]) || a[q] === 'NI'; }); };
  var D5 = [
    { id: '5.1', label: 'exposure data complete', options: YNI, reached: always },
    { id: '5.2', label: 'outcome data complete', options: YNI, reached: always },
    { id: '5.3', label: 'confounder data complete', options: YNI, reached: always },
    { id: '5.4', label: 'complete-case analysis', options: ['NA'].concat(YNI), reached: someMissing },
    { id: '5.5', label: 'exclusion related to true outcome', options: ['NA', 'SY', 'WY', 'PN', 'N', 'NI'], reached: function (a) { return yy(a['5.4']) || a['5.4'] === 'NI'; } },
    { id: '5.6', label: 'predictors of missingness modelled', options: ['NA', 'SY', 'WY', 'PN', 'N', 'NI'], reached: function (a) { return nn(a['5.5']); } },
    { id: '5.7', label: 'missing values imputed', options: ['NA'].concat(YN), reached: function (a) { return nn(a['5.4']); } },
    { id: '5.8', label: 'imputation appropriate', options: ['NA', 'Y', 'PY', 'WN', 'SN', 'NI'], reached: function (a) { return yy(a['5.7']); } },
    { id: '5.9', label: 'alternative correction method used', options: ['NA', 'Y', 'PY', 'WN', 'SN', 'NI'], reached: function (a) { return nn(a['5.7']); } },
    { id: '5.10', label: 'evidence result not biased by missing data', options: ['NA'].concat(YN), reached: function (a) { return someMissing(a); } }
  ];
  var D6 = [
    { id: '6.1', label: 'outcome measurement may differ by exposure', options: YNI, reached: always },
    { id: '6.2', label: 'assessors aware of exposure history', options: YNI, reached: always },
    { id: '6.3', label: 'assessment influenced by that knowledge', options: ['NA'].concat(STR), reached: function (a) { return yy(a['6.2']) || a['6.2'] === 'NI'; } }
  ];
  var D7 = [
    { id: '7.1', label: 'result per pre-determined plan', options: YNI, reached: always },
    { id: '7.2', label: 'selected from multiple exposure measures', options: ['NA'].concat(YNI), reached: function (a) { return nn(a['7.1']) || a['7.1'] === 'NI'; } },
    { id: '7.3', label: 'selected from multiple outcome measures', options: YNI, reached: always },
    { id: '7.4', label: 'selected from multiple analyses', options: YNI, reached: always },
    { id: '7.5', label: 'selected from subgroups', options: YNI, reached: always }
  ];
  function domainItems(domain, prelim) {
    if (domain === 1) return D1[d1Variant(prelim)];
    if (domain === 2) { var v = d2Variant(prelim); return v ? D2[v] : []; }
    return { 3: D3, 4: D4, 5: D5, 6: D6, 7: D7 }[domain];
  }
  // Items a reviewer must answer, in order, given earlier answers (an unreached item is not asked).
  function reachedItems(domain, prelim, answers) {
    var items = domainItems(domain, prelim), kept = live(items, answers);
    return items.filter(function (it) { return it.reached(kept); }).map(function (it) { return it.id; });
  }
  var api = { PRELIM: PRELIM, LEVELS: LEVELS, triageVeryHigh: triageVeryHigh, d1Variant: d1Variant, d2Variant: d2Variant, domainItems: domainItems, reachedItems: reachedItems,
    OVERALL_LEVELS: ['Low risk of bias except for concerns about uncontrolled confounding', 'Some concerns', 'High risk', 'Very high risk'] };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.AlmRobinsEStructure = api;
})(typeof self !== 'undefined' ? self : this);
