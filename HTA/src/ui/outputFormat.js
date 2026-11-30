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
    evpiDecision(result) { return result.currentDecision === 'adopt' ? 'Intervention' : result.currentDecision === 'reject' ? 'Comparator' : '-'; }
};
if (typeof module !== 'undefined' && module.exports) module.exports = HTAOutputFormat;
