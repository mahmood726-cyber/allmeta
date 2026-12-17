/**
 * Labels and one-line descriptions for the methods on this page that are
 * simplified versions of the published method whose name they used to carry.
 *
 * Each entry says what the page computes, so that the label does not claim
 * more than the calculation delivers, and points to the dedicated allmeta
 * page where the published method is implemented and checked against R.
 *
 * The numbers each method returns are unchanged; only the wording is.
 * Pinned by hub/shared/tests/unit/hta-method-labels.test.mjs.
 */
(function (root, factory) {
    const api = factory();
    if (typeof module !== 'undefined' && module.exports) {
        module.exports = api;
    }
    if (root) {
        root.HTAMethodLabels = api;
    }
})(typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : null), function () {
    'use strict';

    const METHODS = {
        'pb:copas': {
            label: 'Selection-weighted mean (simplified, Copas-style)',
            note: 'Simplified: not the Copas selection model. Each study is weighted by a selection probability times its inverse variance over a grid of two selection parameters; there is no selection likelihood and no correlation parameter, and the adjusted value can equal the fixed-effect mean.',
            seeAlso: { text: 'Copas selection model page', href: '../copas/index.html' }
        },
        'pb:robma': {
            label: 'Model-averaged estimate, BIC weights (simplified, RoBMA-style)',
            note: 'Simplified: not RoBMA. Sixteen models are weighted by an approximate BIC with a fixed penalty; no priors are sampled and no MCMC is run, so the probabilities shown are approximate model weights, not RoBMA posterior probabilities.',
            seeAlso: { text: 'RoBMA page', href: '../robma/index.html' }
        },
        'pb:andrews-kasy': {
            label: 'P-value bin reweighting (simplified, Andrews-Kasy-style)',
            note: 'Simplified: not the Andrews-Kasy estimator. Studies are reweighted by the ratio of observed to expected counts in each p-value bin; no selection-model likelihood is fitted, and the "robust" interval is the usual interval widened by a fixed factor.',
            seeAlso: { text: 'Limit meta-analysis page (three-parameter selection model)', href: '../limit-ma/index.html' }
        },
        'pb:mathur-vanderweele': {
            label: 'E-value for the pooled estimate (no bias adjustment)',
            note: 'Simplified: only the E-value is computed. The Mathur-VanderWeele bias-adjusted estimate is not: with this page\'s settings (selection ratio 1, confounding bias 0) the "adjusted" estimate always equals the unadjusted one.',
            seeAlso: { text: 'E-value page', href: '../evalue/index.html' }
        },
        'mr:mr-presso': {
            label: 'Outlier-removed IVW (simplified, MR-PRESSO-style)',
            rowLabel: 'Outlier-removed IVW (simplified, MR-PRESSO-style)',
            note: 'Simplified: not MR-PRESSO. A global test compares Cochran\'s Q with a simulated null, then at most one variant is removed and IVW is rerun; there is no per-variant outlier test and no distortion-test p-value.',
            seeAlso: null
        },
        'threshold:nma': {
            label: 'NMA ranking: distance to the best treatment (simplified)',
            note: 'Simplified: not the Phillippo threshold analysis. Each threshold is the difference in point estimates from the best treatment, and the robustness ratio divides it by that treatment\'s standard error; study-level influence on the network is not used.',
            seeAlso: null
        },
        'dta:bivariate-small': {
            label: 'Bivariate model: fewer than 4 studies',
            note: 'Simplified: with fewer than 4 studies the bivariate random-effects model is not fitted. The summary shown is the unweighted mean of the logit sensitivities and specificities with moment-based variances.',
            seeAlso: { text: 'DTA SROC page', href: '../dta-sroc/index.html' }
        }
    };

    function get(key) {
        return Object.prototype.hasOwnProperty.call(METHODS, key) ? METHODS[key] : null;
    }

    /**
     * Write the note for `key` into `element` (text only, plus one link built
     * with DOM calls). An unknown key, or null, clears and hides the note.
     */
    function render(element, key) {
        if (!element) return false;
        const entry = key ? get(key) : null;
        while (element.firstChild) element.removeChild(element.firstChild);
        if (!entry) {
            element.hidden = true;
            return false;
        }
        const doc = element.ownerDocument;
        element.appendChild(doc.createTextNode(entry.note));
        if (entry.seeAlso) {
            element.appendChild(doc.createTextNode(' For the published method see the '));
            const link = doc.createElement('a');
            link.href = entry.seeAlso.href;
            link.textContent = entry.seeAlso.text;
            element.appendChild(link);
            element.appendChild(doc.createTextNode('.'));
        }
        element.hidden = false;
        return true;
    }

    return { METHODS, get, render };
});
