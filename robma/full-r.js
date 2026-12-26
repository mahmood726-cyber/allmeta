(function(g){
 function build(yi,sei,measure){if (["SMD","OR","RR","HR","ZCOR"].indexOf(measure) < 0) throw new Error("Select the effect measure before downloading.");
 return g.AlmRoBMA.buildRCode(yi,sei) .replace(/^if \(!requireNamespace.*$/m, "if (!requireNamespace('RoBMA', quietly = TRUE)) stop('Install RoBMA (4.0.0 or later) and JAGS separately before running this script.')\nrv <- utils::packageVersion('RoBMA')\nif (rv < '4.0.0') stop('This script needs RoBMA 4.0.0 or later (yi/sei/measure arguments); installed ', as.character(rv), '.')\nif (rv != '4.0.0') warning('The page and its paper were checked with RoBMA 4.0.0; installed is ', as.character(rv), '. The call below uses the same arguments and priors; the MCMC bias-model part can differ in the last digits and by version defaults.')")
 .replace('measure = "SMD"', 'measure = "' + measure + '"');}
 g.RobmaFullR={build:build};
})(typeof window!=="undefined"?window:globalThis);
