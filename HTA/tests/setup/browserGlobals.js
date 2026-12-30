/**
 * Names that the browser gets from earlier <script> tags and that the engines use without declaring (a second
 * declaration in the same page is a SyntaxError, so ea9452f3 removed the duplicates). Under Jest each file is
 * loaded on its own, so define the same names once here, from the files that own them. Nothing in src/ changes.
 */
'use strict';
const { KahanSum, NeumaierSum } = require('../../src/utils/kahan');
global.KahanSum = KahanSum;
global.NeumaierSum = NeumaierSum;
// canonical in src/engine/thresholdAnalysis.js (const, not exported)
global.DEFAULT_BISECTION_MAX_ITER = 100;
// canonical in src/engine/evppi.js and src/engine/performanceEngine.js (loaded first by the page)
global.EVPPICalculator = require('../../src/engine/evppi').EVPPICalculator;
global.Environment = require('../../src/engine/performanceEngine').Environment;
global.NetworkMetaAnalysis = require('../../src/engine/nma').NetworkMetaAnalysis;
