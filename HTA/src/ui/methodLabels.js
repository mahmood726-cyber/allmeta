/**
 * Labels and one-line descriptions for the methods on this page that are
 * simplified versions of the published method whose name they used to carry
 * (METHODS), and for the two that have since been replaced by the published
 * method itself (PUBLISHED: Copas and Andrews-Kasy).
 *
 * Each entry says what the page computes, so that the label does not claim
 * more than the calculation delivers, and points to the dedicated allmeta
 * page where the published method is implemented and checked against R.
 *
 * For the simplified methods the numbers are unchanged; only the wording is.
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
        'pb:robma': {
            label: 'Model-averaged estimate, BIC weights (simplified, RoBMA-style)',
            note: 'Simplified: not RoBMA. Sixteen models are weighted by an approximate BIC with a fixed penalty; no priors are sampled and no MCMC is run, so the probabilities shown are approximate model weights, not RoBMA posterior probabilities.',
            seeAlso: { text: 'RoBMA page', href: '../robma/index.html' }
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

    // Methods that used to be simplified and are now the published method,
    // computed by a shared allmeta engine that is checked against R. Their
    // note says which engine and which R code it was checked against.
    const PUBLISHED = {
        'pb:copas': {
            label: 'Copas selection model',
            note: 'The Copas selection model as in the R package metasens (copas): maximum likelihood over a grid of selection parameters, the estimate along the orthogonal line with a test for residual selection bias at each point, and the adjusted estimate chosen by the metasens rule. Computed by the same engine as the Copas page and checked against metasens.',
            seeAlso: { text: 'Copas selection model page', href: '../copas/index.html', lead: ' For the contour plot and further options see the ' }
        },
        'pb:andrews-kasy': {
            label: 'Andrews-Kasy publication-probability model',
            note: 'The Andrews-Kasy (2019) meta-study estimator, normal model: the mean and spread of true effects and the relative publication probability of each z-statistic cell are estimated together by maximum likelihood, with robust (sandwich) standard errors. Checked against the authors\' R code, and for asymmetric cutoffs against metafor (selmodel) and weightr.',
            seeAlso: { text: 'Limit meta-analysis page', href: '../limit-ma/index.html', lead: ' For the one-sided three-parameter selection model see the ' }
        }
    };

    function get(key) {
        if (Object.prototype.hasOwnProperty.call(METHODS, key)) return METHODS[key];
        return Object.prototype.hasOwnProperty.call(PUBLISHED, key) ? PUBLISHED[key] : null;
    }

    function isSimplified(key) {
        return Object.prototype.hasOwnProperty.call(METHODS, key);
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
            element.appendChild(doc.createTextNode(entry.seeAlso.lead || ' For the published method see the '));
            const link = doc.createElement('a');
            link.href = entry.seeAlso.href;
            link.textContent = entry.seeAlso.text;
            element.appendChild(link);
            element.appendChild(doc.createTextNode('.'));
        }
        // a simplified method is a caution (amber); a published one is information (blue)
        if (element.style) {
            const simplified = isSimplified(key);
            element.style.background = simplified ? '#fffbeb' : '#eff6ff';
            element.style.borderLeftColor = simplified ? '#d97706' : '#2563eb';
            element.style.color = simplified ? '#78350f' : '#1e3a8a';
        }
        element.hidden = false;
        return true;
    }

    return { METHODS, PUBLISHED, get, isSimplified, render };
});
