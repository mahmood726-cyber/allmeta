/* Page-local presentation policy, shared by the cards and their Node contracts. */
const HTAOutputFormat = {
    chartTableHTML(headers, rows) {
        const escape = value => String(value).replace(/&/g, '&amp;').replace(/</g, '&lt;')
            .replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
        return '<table><caption>Chart values</caption><thead><tr>' +
            headers.map(value => '<th scope="col">' + escape(value) + '</th>').join('') +
            '</tr></thead><tbody>' + rows.map(row => '<tr>' +
                row.map(value => '<td>' + escape(value) + '</td>').join('') + '</tr>').join('') +
            '</tbody></table>';
    },
    currencyCode(settings) { return settings?.currency || 'OMR'; },
    hasSummaryValue(value) { return Number.isFinite(value); },
    /**
     * Quadrant of (dC, dE) on the CE plane (x = incremental QALYs, y = incremental costs) and the decision at
     * the threshold. The decision is NMB = dE * wtp - dC > 0, so it reverses in the SW quadrant: a cheaper,
     * less effective option is cost-effective when its savings per QALY lost (the ICER) exceed the threshold.
     * |dE| < 1e-10 is no QALY difference (as MarkovEngine): no quadrant and no ICER.
     */
    icerQuadrant(dC, dE, wtp, currency = '') {
        if (!Number.isFinite(dC) || !Number.isFinite(dE)) return { quadrant: null, costEffective: null, unit: 'per QALY gained', text: '' };
        const nmb = dE * wtp - dC;
        const costEffective = Number.isFinite(wtp) ? nmb > 0 : null;
        const at = Number.isFinite(wtp) ? ` at ${currency ? currency + ' ' : ''}${Math.round(wtp).toLocaleString()}/QALY` : '';
        const verdict = costEffective === null
            ? ` No verdict: the project sets no willingness-to-pay threshold${currency ? ' in ' + currency : ''} (settings.wtp_thresholds).` : nmb === 0 ? ` Indifferent${at} (net monetary benefit 0).`
            : costEffective ? ` Intervention cost-effective${at}.` : ` Intervention not cost-effective${at}.`;
        if (Math.abs(dE) < 1e-10) {
            return { quadrant: null, costEffective, unit: 'per QALY gained',
                text: `No QALY difference: no ICER; ${dC > 0 ? 'more costly' : dC < 0 ? 'less costly' : 'same cost'}.` + verdict };
        }
        if (dE > 0 && dC > 0) {
            return { quadrant: 'NE', costEffective, unit: 'per QALY gained',
                text: 'NE quadrant: more costly, more effective. The ICER is the cost per QALY gained; cost-effective when it is below the threshold.' + verdict };
        }
        if (dE < 0 && dC < 0) {
            return { quadrant: 'SW', costEffective, unit: 'saved per QALY lost',
                text: 'SW quadrant: less costly, less effective. The ICER is the cost saved per QALY lost; the rule reverses: cost-effective when it is above the threshold.' + verdict };
        }
        if (dE < 0) {
            return { quadrant: 'NW', costEffective, unit: 'per QALY gained',
                text: 'NW quadrant: dominated (no less costly, less effective).' + (costEffective === null ? '' : verdict) };
        }
        return { quadrant: 'SE', costEffective, unit: 'per QALY gained',
            text: 'SE quadrant: dominant (no more costly, more effective).' + (costEffective === null ? '' : verdict) };
    },
    evpiDecision(result) { return result.currentDecision === 'adopt' ? 'Intervention' : result.currentDecision === 'reject' ? 'Comparator' : '-'; }
};
if (typeof module !== 'undefined' && module.exports) module.exports = HTAOutputFormat;
