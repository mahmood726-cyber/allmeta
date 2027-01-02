/* Example data for the "Analyse my data" page and its tests. Every example except the two BCG examples is ARTIFICIAL
 * (made up to exercise the layout), not from any real study. The BCG examples use the BCG vaccine trial set (Colditz 1994,
 * R metadat::dat.bcg), the standard metafor example. */
(function (global) {
  "use strict";
  var E = {
    "binary-bcg": { title: "Binary outcome, two groups (BCG vaccine trials, 13 studies)", text:
"study,events_treatment,n_treatment,events_control,n_control\nAronson 1948,4,123,11,139\nFerguson & Simes 1949,6,306,29,303\nRosenthal 1960,3,231,11,220\nHart & Sutherland 1977,62,13598,248,12867\nFrimodt-Moller 1973,33,5069,47,5808\nStein & Aronson 1953,180,1541,372,1451\nVandiviere 1973,8,2545,10,629\nMadras 1980,505,88391,499,88391\nCoetzee & Berjak 1968,29,7499,45,7277\nRosenthal 1961,17,1716,65,1665\nComstock 1974,186,50634,141,27338\nComstock & Webster 1969,5,2498,3,2341\nComstock 1976,27,16913,29,17854\n" },
    "binary-bcg-latitude": { title: "BCG vaccine trials with absolute latitude (a moderator; 13 studies)", text:
"study,events_treatment,n_treatment,events_control,n_control,latitude\nAronson 1948,4,123,11,139,44\nFerguson & Simes 1949,6,306,29,303,55\nRosenthal 1960,3,231,11,220,42\nHart & Sutherland 1977,62,13598,248,12867,52\nFrimodt-Moller 1973,33,5069,47,5808,13\nStein & Aronson 1953,180,1541,372,1451,44\nVandiviere 1973,8,2545,10,629,19\nMadras 1980,505,88391,499,88391,13\nCoetzee & Berjak 1968,29,7499,45,7277,27\nRosenthal 1961,17,1716,65,1665,42\nComstock 1974,186,50634,141,27338,18\nComstock & Webster 1969,5,2498,3,2341,33\nComstock 1976,27,16913,29,17854,33\n" },
    "continuous": { title: "Continuous outcome, two groups (artificial)", text:
"study,mean_treatment,sd_treatment,n_treatment,mean_control,sd_control,n_control\nTrial A,12.1,4.2,40,14.6,4.5,42\nTrial B,10.8,3.9,65,12.2,4.1,63\nTrial C,13.4,5.1,28,14.0,5.0,30\nTrial D,9.9,3.5,120,12.1,3.8,118\nTrial E,11.5,4.8,52,13.0,4.6,50\n" },
    "effect-se": { title: "Effect size with standard error (artificial, log odds ratios)", text:
"study,yi,sei\nS1,-0.42,0.20\nS2,-0.18,0.15\nS3,-0.65,0.31\nS4,-0.05,0.12\nS5,-0.30,0.22\nS6,-0.51,0.27\n" },
    "effect-ci-hr": { title: "Hazard ratios with 95% confidence intervals (artificial)", text:
"study,HR,lower,upper\nTrial 1,0.78,0.60,1.01\nTrial 2,0.85,0.70,1.03\nTrial 3,0.62,0.41,0.94\nTrial 4,0.91,0.74,1.12\nTrial 5,0.70,0.55,0.89\n" },
    "correlation": { title: "Correlations (artificial)", text:
"study,r,n\nA,0.32,85\nB,0.41,120\nC,0.18,60\nD,0.27,210\nE,0.36,95\n" },
    "dta": { title: "Diagnostic accuracy 2x2 tables (artificial)", text:
"study,TP,FP,FN,TN\nS1,45,8,5,92\nS2,38,12,9,101\nS3,60,15,7,118\nS4,29,5,6,60\nS5,51,20,4,125\n" },
    "network": { title: "Network: one row per study arm (artificial)", text:
"study,treatment,events,total\nS1,Placebo,20,100\nS1,Drug A,12,98\nS2,Placebo,25,120\nS2,Drug B,15,118\nS3,Drug A,14,80\nS3,Drug B,10,82\nS4,Placebo,30,150\nS4,Drug A,18,149\nS4,Drug B,16,152\n" },
    "dose-response": { title: "Dose-response (artificial)", text:
"study,dose,logrr,se\nS1,0,0,0.10\nS1,10,0.12,0.11\nS1,20,0.25,0.12\nS2,0,0,0.09\nS2,10,0.08,0.10\nS2,30,0.31,0.13\nS3,0,0,0.12\nS3,15,0.20,0.14\n" },
    "proportion": { title: "Single-group proportions (artificial)", text:
"study,events,total\nA,12,80\nB,30,150\nC,8,60\nD,22,110\nE,5,45\n" },
    "messy": { title: "Messy data (artificial): errors the checks should catch", text:
"study,events_treatment,n_treatment,events_control,n_control\nTrial 1,10,100,20,100\nTrial 2,15,120,25,118\nTrial 2,15,120,25,118\nTrial 3,40,30,22,90\nTrial 4,x,80,12,82\nTrial 5,0,50,0,48\n" }
  };
  if (typeof module !== "undefined" && module.exports) module.exports = E;
  global.AlmAnalyseExamples = E;
})(typeof window !== "undefined" ? window : globalThis);
