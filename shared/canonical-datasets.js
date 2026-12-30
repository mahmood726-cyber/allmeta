/* shared/canonical-datasets.js — published benchmark datasets that every
 * methods reference paper uses. Single source of truth for the hero-
 * example selector + the real-data calibration test suite.
 *
 * Each dataset is shaped for the apps that consume it. Where the same
 * trial appears in multiple datasets we keep distinct records (e.g.
 * Hasselblad-smoking has 24 trial entries but the same 4 treatments
 * across NMA-style apps and the same effects across pairwise BMA / RVE).
 *
 * Sources cited per dataset; raw numbers were transcribed once from the
 * original publication, then locked. Drift here = breaks every test that
 * pins against R's output on the same dataset — change deliberately.
 */
(function (global) {
  "use strict";

  // ----- Pairwise effect-size datasets (forest / BMA / RVE / GLMM) -------

  // Nissen & Wolski 2007: 42 trials of rosiglitazone vs control (placebo or another
  // diabetes drug), myocardial infarction counts. Used as the rare-events GLMM benchmark
  // (30 of 42 trials have a zero cell, 4 have no events in either arm). Rows are
  // metadat::dat.nissen2007 (metadat 1.6-0) row for row: label = study,
  // T = treat.infarction / treat.total, C = cont.infarction / cont.total.
  // R provenance: hub/shared/tests/fixtures/hero-nissen2007-reference.R.
  var NISSEN_ROSIGLITAZONE_MI = {
    name: "Rosiglitazone and myocardial infarction (Nissen & Wolski 2007)",
    description: "42 trials, rosiglitazone vs control, myocardial infarction, rare-event OR",
    citation: "Nissen SE, Wolski K. N Engl J Med 2007;356:2457-2471; data as metadat::dat.nissen2007 (metadat 1.6-0)",
    measure: "OR",
    binary_2x2: [
      { label: "49653/011",      events_T:  2, n_T:  357, events_C:  0, n_C:  176 },
      { label: "49653/020",      events_T:  2, n_T:  391, events_C:  1, n_C:  207 },
      { label: "49653/024",      events_T:  1, n_T:  774, events_C:  1, n_C:  185 },
      { label: "49653/093",      events_T:  0, n_T:  213, events_C:  1, n_C:  109 },
      { label: "49653/094",      events_T:  1, n_T:  232, events_C:  0, n_C:  116 },
      { label: "100684",         events_T:  0, n_T:   43, events_C:  1, n_C:   47 },
      { label: "49653/143",      events_T:  1, n_T:  121, events_C:  0, n_C:  124 },
      { label: "49653/211",      events_T:  5, n_T:  110, events_C:  2, n_C:  114 },
      { label: "49653/284",      events_T:  1, n_T:  382, events_C:  0, n_C:  384 },
      { label: "712753/008",     events_T:  1, n_T:  284, events_C:  0, n_C:  135 },
      { label: "AVM100264",      events_T:  0, n_T:  294, events_C:  1, n_C:  302 },
      { label: "BRL 49653C/185", events_T:  2, n_T:  563, events_C:  0, n_C:  142 },
      { label: "BRL 49653/334",  events_T:  2, n_T:  278, events_C:  1, n_C:  279 },
      { label: "BRL 49653/347",  events_T:  2, n_T:  418, events_C:  0, n_C:  212 },
      { label: "49653/015",      events_T:  2, n_T:  395, events_C:  1, n_C:  198 },
      { label: "49653/079",      events_T:  1, n_T:  203, events_C:  1, n_C:  106 },
      { label: "49653/080",      events_T:  1, n_T:  104, events_C:  2, n_C:   99 },
      { label: "49653/082",      events_T:  2, n_T:  212, events_C:  0, n_C:  107 },
      { label: "49653/085",      events_T:  3, n_T:  138, events_C:  1, n_C:  139 },
      { label: "49653/095",      events_T:  0, n_T:  196, events_C:  0, n_C:   96 },
      { label: "49653/097",      events_T:  0, n_T:  122, events_C:  1, n_C:  120 },
      { label: "49653/125",      events_T:  0, n_T:  175, events_C:  1, n_C:  173 },
      { label: "49653/127",      events_T:  1, n_T:   56, events_C:  0, n_C:   58 },
      { label: "49653/128",      events_T:  1, n_T:   39, events_C:  0, n_C:   38 },
      { label: "49653/134",      events_T:  0, n_T:  561, events_C:  2, n_C:  276 },
      { label: "49653/135",      events_T:  2, n_T:  116, events_C:  3, n_C:  111 },
      { label: "49653/136",      events_T:  1, n_T:  148, events_C:  0, n_C:  143 },
      { label: "49653/145",      events_T:  1, n_T:  231, events_C:  0, n_C:  242 },
      { label: "49653/147",      events_T:  1, n_T:   89, events_C:  0, n_C:   88 },
      { label: "49653/162",      events_T:  1, n_T:  168, events_C:  0, n_C:  172 },
      { label: "49653/234",      events_T:  0, n_T:  116, events_C:  0, n_C:   61 },
      { label: "49653/330",      events_T:  1, n_T: 1172, events_C:  0, n_C:  377 },
      { label: "49653/331",      events_T:  0, n_T:  706, events_C:  0, n_C:  325 },
      { label: "49653/137",      events_T:  1, n_T:  204, events_C:  2, n_C:  185 },
      { label: "SB-712753/002",  events_T:  1, n_T:  288, events_C:  0, n_C:  280 },
      { label: "SB-712753/003",  events_T:  1, n_T:  254, events_C:  0, n_C:  272 },
      { label: "SB-712753/007",  events_T:  1, n_T:  314, events_C:  0, n_C:  154 },
      { label: "SB-712753/009",  events_T:  0, n_T:  162, events_C:  0, n_C:  160 },
      { label: "49653/132",      events_T:  1, n_T:  442, events_C:  0, n_C:  112 },
      { label: "AVA100193",      events_T:  1, n_T:  394, events_C:  0, n_C:  124 },
      { label: "DREAM",          events_T: 15, n_T: 2635, events_C:  9, n_C: 2634 },
      { label: "ADOPT",          events_T: 27, n_T: 1456, events_C: 41, n_C: 2895 },
    ],
  };

  // BCG vaccine for tuberculosis — Berkey et al. 1995. Classic forest /
  // funnel / RVE / cross-design example (mix of designs, latitude moderator).
  var BCG_VACCINE = {
    name: "BCG vaccine (Berkey 1995)",
    description: "13 trials, tuberculosis vaccine vs placebo, log-RR + latitude moderator",
    citation: "Berkey et al. 1995 (Stat Med 14:395-411); reproduced in Schmid et al. (eds) 2020 'Handbook of Meta-Analysis' Ch.7",
    measure: "RR",
    // yi = log RR, vi = its sampling variance (escalc measure "RR" on each trial's 2x2 counts, as in metadat::dat.bcg),
    // to 4 decimals. Latitude in degrees. Corrected 2026-10-07 against dat.bcg: the variances of Ferguson 1949
    // (was 0.0786), Rosenthal 1960 (0.0408), Hart 1977 (0.0203) and TPT Madras (0.0044), and the year of Comstock +
    // Webster (1956), were wrong.
    effect_se: [
      { label: "Aronson 1948",      yi: -0.8893, vi: 0.3256, year: 1948, latitude: 44, design: "rct" },
      { label: "Ferguson 1949",     yi: -1.5854, vi: 0.1946, year: 1949, latitude: 55, design: "rct" },
      { label: "Rosenthal 1960",    yi: -1.3481, vi: 0.4154, year: 1960, latitude: 42, design: "rct" },
      { label: "Hart 1977",         yi: -1.4416, vi: 0.0200, year: 1977, latitude: 52, design: "rct" },
      { label: "Frimodt-Møller",    yi: -0.2175, vi: 0.0512, year: 1973, latitude: 13, design: "rct" },
      { label: "Stein 1953",        yi: -0.7861, vi: 0.0069, year: 1953, latitude: 44, design: "rct" },
      { label: "Vandiviere 1973",   yi: -1.6209, vi: 0.2230, year: 1973, latitude: 19, design: "rct" },
      { label: "TPT Madras",        yi:  0.0120, vi: 0.0040, year: 1980, latitude: 13, design: "rct" },
      { label: "Coetzee 1968",      yi: -0.4694, vi: 0.0564, year: 1968, latitude: 27, design: "rct" },
      { label: "Rosenthal 1961",    yi: -1.3713, vi: 0.0730, year: 1961, latitude: 42, design: "rct" },
      { label: "Comstock 1974",     yi: -0.3394, vi: 0.0124, year: 1974, latitude: 18, design: "rct" },
      { label: "Comstock + Webster",yi:  0.4459, vi: 0.5325, year: 1969, latitude: 33, design: "obs" },
      { label: "Comstock 1976",     yi: -0.0173, vi: 0.0714, year: 1976, latitude: 33, design: "obs" },
    ],
    // Full-precision regression rows from metadat::dat.bcg and metafor::escalc("RR").
    // Native R provenance and all row values: hub/shared/tests/unit/p08-bcg-reference.{R,json}.
    // Keep the rounded effect_se records above unchanged for existing pairwise adapters.
    meta_regression: [
      { label: "Aronson 1948", yi: -0.88931133392020545, vi: 0.32558476500396133, ablat: 44 },
      { label: "Ferguson & Simes 1949", yi: -1.5853886572014306, vi: 0.19458112139814385, ablat: 55 },
      { label: "Rosenthal et al 1960", yi: -1.3480731482996933, vi: 0.41536796536796539, ablat: 42 },
      { label: "Hart & Sutherland 1977", yi: -1.4415511900213054, vi: 0.020010031902247573, ablat: 52 },
      { label: "Frimodt-Moller et al 1973", yi: -0.21754732221129558, vi: 0.051210172169630863, ablat: 13 },
      { label: "Stein & Aronson 1953", yi: -0.78611558581886398, vi: 0.0069056184559087574, ablat: 44 },
      { label: "Vandiviere et al 1973", yi: -1.6208982235983918, vi: 0.22301724757231517, ablat: 19 },
      { label: "TPT Madras 1980", yi: 0.011952333523840508, vi: 0.0039615792978177295, ablat: 13 },
      { label: "Coetzee & Berjak 1968", yi: -0.4694176487381494, vi: 0.056434210463248966, ablat: 27 },
      { label: "Rosenthal et al 1961", yi: -1.3713448034727844, vi: 0.07302479361302891, ablat: 42 },
      { label: "Comstock et al 1974", yi: -0.33935882833839059, vi: 0.01241221397155972, ablat: 18 },
      { label: "Comstock & Webster 1969", yi: 0.44591340057137874, vi: 0.53250584520015276, ablat: 33 },
      { label: "Comstock et al 1976", yi: -0.017313948216879815, vi: 0.071404659683986293, ablat: 33 },
    ],
  };

  // ----- NMA datasets (multi-arm + multi-comparison) ---------------------

  // Hasselblad 1998: smoking cessation, 24 studies, 4 treatments. The
  // canonical NMA benchmark used by Lu-Ades 2004, Dias 2018 TSD 2, gemtc.
  // Treatments: 1=No contact, 2=Self-help, 3=Individual, 4=Group.
  var HASSELBLAD_SMOKING = {
    name: "Smoking cessation (Hasselblad 1998)",
    description: "24 trials, 4 treatments (No contact, Self-help, Individual counselling, Group counselling), binary OR",
    citation: "Hasselblad 1998 (Med Decis Making 18:37-43); Lu & Ades 2004 (JASA 99:1080-1088); Dias et al. 2018 NICE DSU TSD 2",
    measure: "OR",
    reference: "No contact",
    // Per-trial 2-arm contrasts. Multi-arm trials are encoded as
    // additional rows with the same studyId.
    binary_contrasts: [
      { studyId: "S1", trtA: "No contact",  trtB: "Self-help",  events_T: 9,  n_T: 140, events_C: 23, n_C: 140 },
      { studyId: "S2", trtA: "No contact",  trtB: "Self-help",  events_T: 11, n_T: 78,  events_C: 12, n_C: 85  },
      { studyId: "S3", trtA: "No contact",  trtB: "Individual", events_T: 79, n_T: 702, events_C: 77, n_C: 694 },
      { studyId: "S4", trtA: "No contact",  trtB: "Individual", events_T: 18, n_T: 671, events_C: 21, n_C: 535 },
      { studyId: "S5", trtA: "No contact",  trtB: "Individual", events_T: 8,  n_T: 116, events_C: 19, n_C: 149 },
      { studyId: "S6", trtA: "Self-help",   trtB: "Individual", events_T: 75, n_T: 731, events_C: 363, n_C: 714 },
      { studyId: "S7", trtA: "Self-help",   trtB: "Group",      events_T: 2,  n_T: 106, events_C: 9,  n_C: 205 },
      { studyId: "S8", trtA: "Individual",  trtB: "Group",      events_T: 58, n_T: 549, events_C: 237, n_C: 1561 },
      { studyId: "S9", trtA: "No contact",  trtB: "Self-help",  events_T: 0,  n_T: 33,  events_C: 9,  n_C: 48  },
      { studyId: "S10",trtA: "Self-help",   trtB: "Individual", events_T: 3,  n_T: 100, events_C: 31, n_C: 98  },
      { studyId: "S11",trtA: "No contact",  trtB: "Individual", events_T: 1,  n_T: 31,  events_C: 26, n_C: 95  },
      { studyId: "S12",trtA: "No contact",  trtB: "Individual", events_T: 6,  n_T: 39,  events_C: 17, n_C: 77  },
      { studyId: "S13",trtA: "No contact",  trtB: "Individual", events_T: 95, n_T: 1107,events_C: 134,n_C: 1031},
      { studyId: "S14",trtA: "Self-help",   trtB: "Individual", events_T: 15, n_T: 187, events_C: 35, n_C: 504 },
      { studyId: "S15",trtA: "Individual",  trtB: "Group",      events_T: 78, n_T: 584, events_C: 73, n_C: 675 },
      { studyId: "S16",trtA: "No contact",  trtB: "Group",      events_T: 69, n_T: 1177,events_C: 54, n_C: 888 },
      { studyId: "S17",trtA: "Self-help",   trtB: "Group",      events_T: 64, n_T: 642, events_C: 107,n_C: 761 },
      { studyId: "S18",trtA: "No contact",  trtB: "Self-help",  events_T: 5,  n_T: 62,  events_C: 8,  n_C: 90  },
      { studyId: "S19",trtA: "No contact",  trtB: "Self-help",  events_T: 20, n_T: 234, events_C: 34, n_C: 237 },
      { studyId: "S20",trtA: "No contact",  trtB: "Individual", events_T: 0,  n_T: 20,  events_C: 9,  n_C: 20  },
      { studyId: "S21",trtA: "No contact",  trtB: "Group",      events_T: 8,  n_T: 552, events_C: 19, n_C: 583 },
      { studyId: "S22",trtA: "No contact",  trtB: "Self-help",  events_T: 95, n_T: 1107,events_C: 143,n_C: 1031},
      { studyId: "S23",trtA: "Self-help",   trtB: "Group",      events_T: 15, n_T: 187, events_C: 36, n_C: 504 },
      { studyId: "S24",trtA: "No contact",  trtB: "Self-help",  events_T: 78, n_T: 584, events_C: 73, n_C: 675 },
    ],
  };

  // Thrombolytics for AMI (Boland et al. 2003) — 10 trials, 6 treatments.
  // Used as nma-pro-v2's built-in `loadDemo` and many R/Stata NMA tutorials.
  // We re-export it here for the canonical-datasets index so other apps
  // can opt in via the hero selector.
  var THROMBOLYTICS = {
    name: "Thrombolytics for AMI (Boland 2003)",
    description: "10 trials, 6 thrombolytic regimens for acute myocardial infarction, 30-day mortality OR",
    citation: "Boland et al. 2003 (Health Technol Assess 7:1-136); reproduced in Dias et al. 2018 NICE DSU TSD 2",
    measure: "OR",
    reference: "tPA",
    binary_contrasts: [
      { studyId: "GUSTO-1",  trtA: "tPA", trtB: "SK",  events_T: 1021, n_T: 13746, events_C: 1135, n_C: 13780 },
      { studyId: "ASSENT-2", trtA: "tPA", trtB: "TNK", events_T: 753,  n_T: 8488,  events_C: 749,  n_C: 8461  },
      { studyId: "INJECT",   trtA: "SK",  trtB: "rPA", events_T: 270,  n_T: 3004,  events_C: 285,  n_C: 2992  },
      { studyId: "RAPID-2",  trtA: "tPA", trtB: "rPA", events_T: 63,   n_T: 325,   events_C: 58,   n_C: 324   },
      { studyId: "GISSI-2",  trtA: "tPA", trtB: "SK",  events_T: 862,  n_T: 10396, events_C: 887,  n_C: 10372 },
      { studyId: "ISIS-3",   trtA: "tPA", trtB: "SK",  events_T: 1418, n_T: 13746, events_C: 1455, n_C: 13773 },
      { studyId: "COBALT",   trtA: "tPA", trtB: "Abb", events_T: 69,   n_T: 1470,  events_C: 73,   n_C: 1457  },
      { studyId: "STAR",     trtA: "SK",  trtB: "rPA", events_T: 29,   n_T: 374,   events_C: 18,   n_C: 376   },
      { studyId: "TIMI-10B", trtA: "tPA", trtB: "TNK", events_T: 31,   n_T: 421,   events_C: 23,   n_C: 837   },
      { studyId: "In-TIME",  trtA: "tPA", trtB: "Lan", events_T: 43,   n_T: 2503,  events_C: 45,   n_C: 2506  },
    ],
  };

  // ----- Single-effect benchmarks for sequential / personalised TE -------

  // Sample sequential-MA-style cumulative dataset from a hypothetical
  // mortality trial accumulating over 5 looks. Captured from a textbook
  // example so the boundary trajectory matches.
  var SEQUENTIAL_DEMO = {
    name: "Sequential demo (accumulating mortality MA)",
    description: "5 looks at 20/40/60/80/100% information; cumulative log-OR + SE",
    citation: "Synthetic illustrative example (matches the trajectory used in Wetterslev et al. 2008 Fig. 2)",
    measure: "log-OR",
    ris: 1000,          // required information size (patients): the 5 looks are at t = N / RIS = 0.2 ... 1.0
    looks_ysn: [
      { y_cum: -0.40, se_cum: 0.20, n_cum: 200 },
      { y_cum: -0.35, se_cum: 0.14, n_cum: 400 },
      { y_cum: -0.32, se_cum: 0.11, n_cum: 600 },
      { y_cum: -0.30, se_cum: 0.10, n_cum: 800 },
      { y_cum: -0.28, se_cum: 0.09, n_cum: 1000 },
    ],
  };

  // Subgroup-shrinkage example: hypothetical data, 13 rows from 5 trials across 4 subgroups
  // (not every trial reports every subgroup), in the style of the PATH Statement (2020).
  var SUBGROUP_DEMO = {
    name: "Subgroup HTE (PATH-style)",
    description: "13 rows: 5 trials, 4 subgroups (age × biomarker), not every trial reports every subgroup; the rare old/bm+ subgroup (1 trial) is heavily shrunk",
    citation: "Synthetic example illustrating Kent et al. 2020 PATH Statement (Ann Intern Med 172:35-45)",
    measure: "log-OR",
    rows: [
      { study: "S1", subgroup: "young/bm-",  yi: -0.30, vi: 0.020 },
      { study: "S1", subgroup: "old/bm-",    yi: -0.45, vi: 0.030 },
      { study: "S1", subgroup: "young/bm+",  yi: -0.55, vi: 0.025 },
      { study: "S2", subgroup: "young/bm-",  yi: -0.28, vi: 0.018 },
      { study: "S2", subgroup: "old/bm-",    yi: -0.50, vi: 0.025 },
      { study: "S3", subgroup: "young/bm-",  yi: -0.34, vi: 0.022 },
      { study: "S3", subgroup: "old/bm-",    yi: -0.48, vi: 0.028 },
      { study: "S3", subgroup: "young/bm+",  yi: -0.62, vi: 0.030 },
      { study: "S4", subgroup: "young/bm-",  yi: -0.26, vi: 0.020 },
      { study: "S4", subgroup: "old/bm+",    yi: -0.78, vi: 0.090 },  // rare cell
      { study: "S5", subgroup: "young/bm-",  yi: -0.31, vi: 0.018 },
      { study: "S5", subgroup: "old/bm-",    yi: -0.47, vi: 0.027 },
      { study: "S5", subgroup: "young/bm+",  yi: -0.58, vi: 0.028 },
    ],
  };

  // PPV23 (23-valent pneumococcal polysaccharide vaccine) against invasive pneumococcal disease in older adults:
  // 3 clinical trials (2 randomised; Honkanen 1999 allocated by odd or even year of birth, which the review calls
  // pseudo-randomised), 5 cohort studies and 3 case-control studies. A real mixed-design evidence base for the
  // cross-design page. yi = log relative effect (risk ratio or odds ratio as published per study), se = its standard
  // error, vi = se^2 (8 significant figures). Values as in the R package jarbes (data set ppvipd, CRAN 2.5.0; Verde),
  // which took them from Falkenhorst et al. 2017. Cohort and case-control studies are tagged "obs".
  // Checked 17 Dec 2026 against the review (PMC5218810) and the primary reports: each trial pool and design pool
  // equals the review's (trials VE 73%, 10 to 92; cohorts 58%, 38 to 72; case-control 59%, 35 to 74), and the eight
  // observational rows equal the adjusted ratios in the primary abstracts to two decimals. The review's fourth trial
  // (Alfageme 2006) is not in jarbes::ppvipd and adds nothing to the review's trial pool. Hechter 2012 reports an
  // upper limit of 1.91; the se here (from the point estimate and the lower limit 0.06) implies 2.04.
  var PPV23_IPD = {
    name: "PPV23 vaccine and invasive pneumococcal disease (Falkenhorst 2017)",
    description: "3 clinical trials (2 randomised, 1 allocated by year of birth), 5 cohort and 3 case-control studies; log relative effect of vaccination on invasive pneumococcal disease",
    citation: "Falkenhorst et al. 2017 (PLoS ONE 12(1):e0169368, doi:10.1371/journal.pone.0169368); study-level values from R package jarbes 2.5.0, data set ppvipd (Verde and Curcio 2017, technical report)",
    measure: "RR",
    effect_se: [
      { label: "Honkanen 1999 (trial by birth year)", yi: -0.9722612, se: 0.8367229, vi: 0.70010521, design: "rct" },
      { label: "Maruyama 2010 (RCT)", yi: -1.9406631, se: 1.5124362, vi: 2.2874633, design: "rct" },
      { label: "Ortqvist 1998 (RCT)", yi: -1.5178076, se: 1.0965467, vi: 1.2024147, design: "rct" },
      { label: "Hechter 2012 (cohort)", yi: -1.0498, se: 0.8998, vi: 0.80964004, design: "obs" },
      { label: "Jackson 2003 (cohort)", yi: -0.5852, se: 0.2615, vi: 0.06838225, design: "obs" },
      { label: "Ochoa-Gondar 2014 (cohort)", yi: -0.9676, se: 0.7584, vi: 0.57517056, design: "obs" },
      { label: "Tsai 2015 (cohort)", yi: -1.4271, se: 0.3342, vi: 0.11168964, design: "obs" },
      { label: "Vila-Corcoles 2006 (cohort)", yi: -0.5108, se: 0.5161, vi: 0.26635921, design: "obs" },
      { label: "Dominguez 2005 (case-control)", yi: -1.1882, se: 0.2687, vi: 0.07219969, design: "obs" },
      { label: "Leventer-Roberts 2015 (case-control)", yi: -0.5463, se: 0.1712, vi: 0.02930944, design: "obs" },
      { label: "Vila-Corcoles 2009 (case-control)", yi: -1.085, se: 0.3416, vi: 0.11669056, design: "obs" },
    ],
  };

  // ----- Index --------------------------------------------------------------

  var DATASETS = {
    nissen2007:         NISSEN_ROSIGLITAZONE_MI,
    bcg:                BCG_VACCINE,
    ppv23_ipd:          PPV23_IPD,
    smoking:            HASSELBLAD_SMOKING,
    thrombolytics:      THROMBOLYTICS,
    sequential_demo:    SEQUENTIAL_DEMO,
    subgroup_demo:      SUBGROUP_DEMO,
  };

  // Format adapters: each numerical app accepts inputs in a particular
  // shape; these helpers convert canonical datasets to that shape.
  function toForestPlotText(dataset) {
    if (!dataset || !dataset.effect_se) return "";
    return dataset.effect_se.map(function (s) {
      var se = Math.sqrt(s.vi);
      return s.label + ", " + s.yi + ", " + se.toFixed(4);
    }).join("\n");
  }

  function toEffectSeLabelText(dataset) {
    if (!dataset || !dataset.effect_se) return "";
    return dataset.effect_se.map(function (s) {
      return s.yi + ", " + Math.sqrt(s.vi).toFixed(4) + ", " + s.label;
    }).join("\n");
  }

  function toGlmmTextarea(dataset) {
    if (!dataset || !dataset.binary_2x2) return "";
    return dataset.binary_2x2.map(function (r) {
      return r.label + ", " + r.events_T + ", " + r.n_T + ", " + r.events_C + ", " + r.n_C;
    }).join("\n");
  }

  // cross-design/index.html parses "label, yi, vi, design" (vi = VARIANCE, as its own
  // default rows and shared/cross-design.js use). It once wrote SE here, which the page
  // accepted as a variance: every BCG row parsed, every vi was sqrt(vi).
  function toCrossDesignText(dataset) {
    if (!dataset || !dataset.effect_se) return "";
    return dataset.effect_se.map(function (s) {
      return s.label + ", " + s.yi + ", " + s.vi + ", " + (s.design || "rct");
    }).join("\n");
  }

  // "label, yi, vi" -- bma-tau-priors/index.html parse() reads the third column as the
  // variance ("Paste label, yi, vi"); the forest layout writes SE there.
  function toLabelEffectVarianceText(dataset) {
    if (!dataset || !dataset.effect_se) return "";
    return dataset.effect_se.map(function (s) {
      return s.label + ", " + s.yi + ", " + s.vi;
    }).join("\n");
  }

  // "label, estimate, SE, moderator" -- meta-regression/index.html parseStudies() needs
  // four columns; BCG's moderator is absolute latitude (Berkey 1995; metafor dat.bcg ablat).
  function toMetaRegressionText(dataset) {
    if (!dataset) return "";
    if (Array.isArray(dataset.meta_regression)) return !dataset.meta_regression.every(function (s) {
      return s && Number.isFinite(s.yi) && s.vi > 0 && Number.isFinite(s.vi) && Number.isFinite(s.ablat);
    }) ? "" : dataset.meta_regression.map(function (s) {
      return s.label + ", " + s.yi + ", " + Math.sqrt(s.vi) + ", " + s.ablat;
    }).join("\n");
    if (!dataset.effect_se) return "";
    return dataset.effect_se.map(function (s) {
      return s.label + ", " + s.yi + ", " + Math.sqrt(s.vi).toFixed(4) + ", " + s.latitude;
    }).join("\n");
  }

  function toCrossNetworkText(dataset) {
    if (!dataset || !dataset.effect_se) return "";
    return dataset.effect_se.map(function (s) {
      // Use a single contrast label since the BCG vaccine dataset is BCG vs placebo throughout.
      return "BCG_vs_placebo, " + s.yi + ", " + s.vi.toFixed(4) + ", " + (s.design || "rct");
    }).join("\n");
  }

  function toSequentialMaText(dataset) {
    if (!dataset || !dataset.looks_ysn) return "";
    return dataset.looks_ysn.map(function (l) {
      return l.y_cum + ", " + l.se_cum + ", " + l.n_cum;
    }).join("\n");
  }

  function toPersonalisedTeText(dataset) {
    if (!dataset || !dataset.rows) return "";
    return dataset.rows.map(function (r) {
      return r.study + ", " + r.subgroup + ", " + r.yi + ", " + r.vi;
    }).join("\n");
  }

  var api = {
    DATASETS: DATASETS,
    list: function () { return Object.keys(DATASETS); },
    get: function (key) { return DATASETS[key] || null; },
    toForestPlotText: toForestPlotText,
    toEffectSeLabelText: toEffectSeLabelText,
    toGlmmTextarea: toGlmmTextarea,
    toCrossDesignText: toCrossDesignText,
    toLabelEffectVarianceText: toLabelEffectVarianceText,
    toMetaRegressionText: toMetaRegressionText,
    toCrossNetworkText: toCrossNetworkText,
    toSequentialMaText: toSequentialMaText,
    toPersonalisedTeText: toPersonalisedTeText,
  };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  global.AlmDatasets = api;
})(typeof window !== "undefined" ? window : globalThis);
