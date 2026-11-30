(function(g){
 function build(yi,sei,measure){if (["SMD","OR","RR","HR","ZCOR"].indexOf(measure) < 0) throw new Error("Select the effect measure before downloading.");
 return g.AlmRoBMA.buildRCode(yi,sei) .replace(/^if \(!requireNamespace.*$/m, "if (!requireNamespace('RoBMA', quietly = TRUE)) stop('Install RoBMA 4.0.0 and JAGS separately before running this script.')\nif (as.character(utils::packageVersion('RoBMA')) != '4.0.0') stop('This script requires RoBMA 4.0.0; review other versions explicitly.')")
 .replace('measure = "SMD"', 'measure = "' + measure + '"');}
 g.RobmaFullR={build:build};
})(typeof window!=="undefined"?window:globalThis);
