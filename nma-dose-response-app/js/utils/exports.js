// ============================================================================
// EXPORT UTILITIES - DOCX and LaTeX
// NMA Dose-Response Studio
// ============================================================================

/**
 * Export summary statistics as LaTeX table code
 * @param {Array} stats - Summary statistics from state.lastStats
 * @returns {string} LaTeX code
 */
// Every line below ends in a real newline ('\n'). The strings once wrote '\\n' (a backslash and
// an "n"), so the whole .tex file was one line, and the "% No data available" comment then
// swallowed the rest of it, \end{document} included (re-review lane rrev61, F2).
function exportLatexTables(stats) {
  if (!stats || !stats.length) return 'No model summary is available: no analysis has been run.\n\n';

  let latex = '\\begin{table}[htbp]\n\\centering\n';
  latex += '\\caption{Model Summary}\n\\label{tab:model-summary}\n';
  latex += '\\begin{tabular}{lcccccc}\n\\hline\n';
  latex += 'Treatment & Model & Emax / slope & ED50 & AICc & SUCRA & P(best) \\\\\n\\hline\n';

  stats.forEach(item => {
    const t = escapeLatex(item.treatment || '');
    const m = escapeLatex(item.modelDetail || item.modelLabel || 'N/A');
    const emax = formatLatexNumber(item.emax);
    const ed50 = formatLatexNumber(item.ed50);
    const aicc = formatLatexNumber(item.aicc);
    const sucra = formatLatexNumber(item.sucra);
    const pbest = formatLatexNumber(item.pbest);

    latex += `${t} & ${m} & ${emax} & ${ed50} & ${aicc} & ${sucra} & ${pbest} \\\\\n`;
  });

  latex += '\\hline\n\\end{tabular}\n\\end{table}\n\n';
  return latex;
}

/**
 * Export full analysis as LaTeX document
 * @param {Object} data - Complete analysis data. data.globalMetrics carries the values the
 *   Diagnostics panel shows: Q (Global Q), df (Global df), Qp (Global Q p), I2 as a FRACTION
 *   (0.931 is printed 93.1%, as Diagnostics prints it) and tau2.
 * @returns {string} Complete LaTeX document
 */
function exportLatexDocument(data) {
  const { stats, globalMetrics } = data;

  let latex = '\\documentclass{article}\n\\usepackage{booktabs}\n\\usepackage{longtable}\n\\usepackage{graphicx}\n\n';
  latex += '\\title{Network Meta-Analysis Dose-Response Results}\n';
  latex += '\\author{NMA Dose-Response Studio}\n\\date{\\today}\n\\begin{document}\n\\maketitle\n\n';

  // Summary statistics section
  latex += '\\section{Model Summary}\n';
  latex += exportLatexTables(stats);

  // Heterogeneity statistics: the Diagnostics panel's values (Global Q is the sum of the
  // per-treatment residual Q statistics, on the summed residual df). With no analysis, or no
  // Global Q (no treatment has residual df), NO number is printed: a Q of 0 on 0 df, an I² of 0%
  // or an I² left over from an earlier run is not a heterogeneity estimate (agy review of #565).
  const g = globalMetrics;
  latex += '\\section{Heterogeneity}\n';
  if (!stats || !stats.length) {
    latex += 'Heterogeneity was not computed: no analysis has been run.\n\n';
  } else if (!g || !latexIsFinite(g.Q) || !latexIsFinite(g.df) || g.df <= 0) {
    latex += 'Heterogeneity was not computed: no treatment has residual degrees of freedom.\n\n';
  } else {
    let qLine = `Global Q (sum of the per-treatment residual Q): ${formatLatexNumber(g.Q)}`;
    qLine += ` (df = ${Number(g.df)}${latexIsFinite(g.Qp) ? `, p = ${formatLatexNumber(g.Qp)}` : ''})`;
    const i2 = latexIsFinite(g.I2) ? `${(Number(g.I2) * 100).toFixed(1)}\\%` : 'N/A';
    latex += '\\begin{itemize}\n';
    latex += `\\item ${qLine}\n`;
    latex += `\\item $I^2$: ${i2}\n`;
    latex += `\\item $\\tau^2$: ${formatLatexNumber(g.tau2)}\n`;
    latex += '\\end{itemize}\n\n';
  }

  latex += '\\end{document}\n';
  return latex;
}

function latexIsFinite(v) {
  return typeof v === 'number' && Number.isFinite(v);
}

/**
 * Export as DOCX using docx.js library
 * @param {Object} data - Analysis data
 * @returns {Promise<Blob>} DOCX file blob
 */
async function exportDocx(data) {
  // Requires docx.js library
  // Load from: https://cdn.jsdelivr.net/npm/docx@7.1.0/build/index.js

  const { Document, Packer, Paragraph, Table, TableRow, TableCell, WidthType } = docx;
  const { stats } = data;

  if (!stats || stats.length === 0) {
    throw new Error('No statistics data available for export');
  }

  const tableRows = [
    new TableRow({
      children: [
        new TableCell({ children: [new Paragraph('Treatment')] }),
        new TableCell({ children: [new Paragraph('Model')] }),
        new TableCell({ children: [new Paragraph('Emax / slope')] }),
        new TableCell({ children: [new Paragraph('ED50')] }),
        new TableCell({ children: [new Paragraph('AICc')] }),
        new TableCell({ children: [new Paragraph('SUCRA')] }),
        new TableCell({ children: [new Paragraph('P(best)')] }),
      ],
    }),
  ];

  stats.forEach(item => {
    tableRows.push(
      new TableRow({
        children: [
          new TableCell({ children: [new Paragraph(item.treatment || '')] }),
          new TableCell({ children: [new Paragraph(item.modelDetail || item.modelLabel || 'N/A')] }),
          new TableCell({ children: [new Paragraph(formatNumber(item.emax))] }),
          new TableCell({ children: [new Paragraph(formatNumber(item.ed50))] }),
          new TableCell({ children: [new Paragraph(formatNumber(item.aicc))] }),
          new TableCell({ children: [new Paragraph(formatNumber(item.sucra))] }),
          new TableCell({ children: [new Paragraph(formatNumber(item.pbest))] }),
        ],
      })
    );
  });

  const doc = new Document({
    sections: [{
      properties: {},
      children: [
        new Paragraph({
          text: 'NMA Dose-Response Analysis Results',
          heading: 'Heading1',
        }),
        new Paragraph({
          text: `Generated: ${new Date().toLocaleDateString()}`,
        }),
        new Table({
          rows: tableRows,
          width: {
            size: 100,
            type: WidthType.PERCENTAGE,
          },
        }),
      ],
    }],
  });

  return await Packer.toBlob(doc);
}

/**
 * Escape special LaTeX characters
 * @param {string} text - Text to escape
 * @returns {string} Escaped text
 */
function escapeLatex(text) {
  if (!text) return '';
  return String(text)
    .replace(/\\/g, '\\textbackslash{}')
    .replace(/&/g, '\\&')
    .replace(/%/g, '\\%')
    .replace(/\$/g, '\\$')
    .replace(/#/g, '\\#')
    .replace(/_/g, '\\_')
    .replace(/\{/g, '\\{')
    .replace(/\}/g, '\\}')
    .replace(/~/g, '\\textasciitilde{}')
    .replace(/\^/g, '\\textasciicircum{}');
}

/**
 * Format number for LaTeX output
 * @param {number} num - Number to format
 * @returns {string} Formatted number
 */
function formatLatexNumber(num) {
  return formatNumber(num);
}

/**
 * Format number for display
 * @param {number} num - Number to format
 * @returns {string} Formatted number
 */
function formatNumber(num) {
  if (num === null || num === undefined || isNaN(num)) return 'N/A';
  // The page's rounding (formatNumber in app.js), so an export shows the number on screen.
  const abs = Math.abs(num);
  return Number(num).toFixed(abs >= 1000 ? 1 : abs >= 10 ? 2 : 3);
}
