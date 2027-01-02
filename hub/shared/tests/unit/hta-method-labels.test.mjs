// Pins the wording of the HTA Pro (and Truthcert1) methods that are simplified
// versions of a published method. They used to carry the published method's
// name (RoBMA, MR-PRESSO, NMA ranking distance, Reitsma with fewer than 4
// studies). The numbers are unchanged; the labels say what is computed and point
// to the dedicated Ahmadmeta page where the published method is implemented.
// Four entries have left the list because the page now runs the published method
// itself, checked against R: Copas and Andrews-Kasy (shared/copas-core.js and
// shared/andrews-kasy.js; hta-copas-r-validation.test.mjs and
// andrews-kasy-r-validation.test.mjs), whose labels carry the method's name again
// and are pinned separately here, the Mathur-VanderWeele sensitivity analysis
// (hta-mathur-vanderweele-r.test.mjs) and the NMA threshold analysis of Phillippo
// et al. (hta-nma-threshold-r.test.mjs). The old ranking-distance calculation
// stays as its own, simplified, option.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, '../../../..');
const require = createRequire(import.meta.url);
const labels = require(path.join(repo, 'HTA/src/ui/methodLabels.js'));
const read = rel => fs.readFileSync(path.join(repo, rel), 'utf8');
const html = read('HTA/index.html');
const ui = read('HTA/src/ui/advancedUI.js');

const PINNED = {
    'pb:robma': 'Model-averaged estimate, BIC weights (simplified, RoBMA-style)',
    'mr:mr-presso': 'Outlier-removed IVW (simplified, MR-PRESSO-style)',
    'threshold:nma-distance': 'NMA ranking: distance to the best treatment (simplified)',
    'dta:bivariate-small': 'Bivariate model: fewer than 4 studies'
};
// the two methods that are the published method, computed by a shared engine
const PUBLISHED = {
    'pb:copas': 'Copas selection model',
    'pb:andrews-kasy': 'Andrews-Kasy publication-probability model'
};
// select id and option value of each method that has an entry in a dropdown
const OPTIONS = {
    'pb:copas': ['pb-method', 'copas'],
    'pb:robma': ['pb-method', 'robma'],
    'pb:andrews-kasy': ['pb-method', 'andrews-kasy'],
    'mr:mr-presso': ['mr-method', 'mr-presso'],
    'threshold:nma-distance': ['threshold-context', 'nma-distance']
};

function selectBlock(id) {
    const m = html.match(new RegExp(`<select id="${id}"[\\s\\S]*?</select>`));
    assert.ok(m, `select #${id} is on the page`);
    return m[0];
}
function optionText(id, value) {
    const m = selectBlock(id).match(new RegExp(`<option value="${value}"[^>]*>([^<]*)</option>`));
    assert.ok(m, `option ${value} in #${id}`);
    return m[1].trim();
}

test('the registry holds exactly the pinned labels', () => {
    assert.deepEqual(Object.keys(labels.METHODS).sort(), Object.keys(PINNED).sort());
    for (const [key, label] of Object.entries(PINNED)) {
        assert.equal(labels.get(key).label, label, key);
    }
    assert.equal(labels.get('pb:nope'), null);
});

test('Copas and Andrews-Kasy are no longer in the simplified list and carry the method name', () => {
    assert.deepEqual(Object.keys(labels.PUBLISHED).sort(), Object.keys(PUBLISHED).sort());
    for (const [key, label] of Object.entries(PUBLISHED)) {
        assert.equal(labels.get(key).label, label, key);
        assert.equal(labels.isSimplified(key), false, key);
        assert.ok(!/simplified/i.test(labels.get(key).label + labels.get(key).note), key);
    }
    assert.equal(labels.isSimplified('pb:robma'), true);
    assert.match(labels.get('pb:copas').note, /metasens/);
    assert.match(labels.get('pb:andrews-kasy').note, /authors' R code/);
    // the engine behind each label is the shared, R-checked one
    const engine = read('HTA/src/engine/frontierMeta.js');
    assert.ok(engine.includes('globalThis.AlmCopasCore') && engine.includes('globalThis.AlmAndrewsKasy'));
    assert.ok(!engine.includes('Simplified robust CI') && !engine.includes('simplified EM'));
});

test('every note says "Simplified" and says in a sentence what is computed', () => {
    for (const [key, entry] of Object.entries(labels.METHODS)) {
        assert.match(entry.note, /^Simplified: /, key);
        assert.ok(entry.note.length > 80 && entry.note.endsWith('.'), key);
    }
    assert.match(labels.get('pb:robma').note, /not RoBMA/);
    assert.match(labels.get('mr:mr-presso').note, /not MR-PRESSO/);
    assert.match(labels.get('threshold:nma-distance').note, /not the Phillippo threshold analysis/);
    assert.match(labels.get('dta:bivariate-small').note, /fewer than 4 studies .* not fitted/);
});

test('the dropdowns on the page show the pinned labels, with option values unchanged', () => {
    for (const [key, [selectId, value]] of Object.entries(OPTIONS)) {
        assert.equal(optionText(selectId, value), PINNED[key] || PUBLISHED[key], key);
    }
});

test('the old method names are gone from the page headings, menu and dropdowns', () => {
    assert.ok(!html.includes('Copas/RoBMA'), 'menu entry');
    assert.ok(!html.includes('Advanced Publication Bias (Copas, RoBMA, Andrews-Kasy)'), 'section heading');
    for (const old of ['>Copas Selection Model<', '>RoBMA (Robust Bayesian MA)<', '>Andrews-Kasy<',
        '>Mathur-VanderWeele E-value<', '>MR-PRESSO<', '>NMA Treatment Ranking<']) {
        assert.ok(!html.includes(old), old);
    }
    // the panel now holds two published methods and two simplified ones, each labelled in the dropdown
    assert.match(html, /Publication bias\s*<\/a>/);
    assert.ok(html.includes('<h2>Publication Bias: selection models and sensitivity</h2>'));
    assert.ok(!ui.includes("'MR-PRESSO (corrected)'"), 'results row label');
    assert.ok(!ui.includes('P(Publication Bias)'), 'approximate model weights are not called posterior probabilities');
    assert.ok(!ui.includes('Robust CI'), 'the widened interval is not called robust');
});

test('each panel has a note element, hidden until a simplified method is chosen', () => {
    for (const id of ['pb-method-note', 'mr-method-note', 'threshold-method-note', 'dta-method-note']) {
        const m = html.match(new RegExp(`<p id="${id}"[^>]*>`));
        assert.ok(m, id);
        assert.match(m[0], /\shidden\s/, `${id} starts hidden`);
        assert.match(m[0], /role="note"/, id);
        assert.ok(ui.includes(`'${id}'`), `advancedUI.js fills ${id}`);
    }
});

test('the registry is loaded before the UI code and is in the offline cache', () => {
    const a = html.indexOf('<script src="src/ui/methodLabels.js"></script>');
    const b = html.indexOf('<script src="src/ui/advancedUI.js"></script>');
    assert.ok(a > 0 && a < b);
    assert.ok(read('HTA/service-worker.js').includes("'./src/ui/methodLabels.js'"));
});

test('the Copas and Andrews-Kasy engines are loaded before the HTA engine and are in the offline cache', () => {
    const core = html.indexOf('<script src="../shared/copas-core.js"></script>');
    const ak = html.indexOf('<script src="../shared/andrews-kasy.js"></script>');
    const engine = html.indexOf('<script src="src/engine/frontierMeta.js"></script>');
    assert.ok(core > 0 && core < ak && ak < engine, 'copas-core, then andrews-kasy (which needs it), then the engine');
    const sw = read('HTA/service-worker.js');
    assert.ok(sw.includes("'../shared/copas-core.js'") && sw.includes("'../shared/andrews-kasy.js'"));
    assert.ok(fs.existsSync(path.join(repo, 'shared/copas-core.js')) && fs.existsSync(path.join(repo, 'shared/andrews-kasy.js')));
});

test('the Andrews-Kasy options are on the page and read by the UI', () => {
    assert.match(html, /<input type="text" id="pb-cutoffs" value="0\.05"/);
    const shape = selectBlock('pb-ak-shape');
    assert.match(shape, /<option value="symmetric">/); assert.match(shape, /<option value="asymmetric">/);
    assert.ok(ui.includes("'pb-ak-shape'") && ui.includes("'pb-cutoffs'"));
    assert.ok(!ui.includes('Widened interval'), 'the fixed-factor interval is gone');
});

test('every "see the published method" link points to a page that exists', () => {
    const expected = {
        'pb:copas': '../copas/index.html', 'pb:robma': '../robma/index.html',
        'pb:andrews-kasy': '../limit-ma/index.html',
        'dta:bivariate-small': '../dta-sroc/index.html', 'mr:mr-presso': null, 'threshold:nma-distance': null
    };
    for (const [key, href] of Object.entries(expected)) {
        const see = labels.get(key).seeAlso;
        if (href === null) { assert.equal(see, null, key); continue; }
        assert.equal(see.href, href, key);
        assert.ok(fs.existsSync(path.resolve(repo, 'HTA', href)), `${href} exists`);
    }
});

// A very small stand-in for the DOM calls render() uses.
function fakeElement() {
    const doc = {
        createTextNode: text => ({ nodeType: 3, textContent: text }),
        createElement: tag => ({ nodeType: 1, tagName: tag.toUpperCase(), href: '', textContent: '' })
    };
    const el = {
        ownerDocument: doc, children: [], hidden: true,
        get firstChild() { return this.children[0] || null; },
        removeChild(c) { this.children.splice(this.children.indexOf(c), 1); },
        appendChild(c) { this.children.push(c); },
        get text() { return this.children.map(c => c.textContent).join(''); }
    };
    return el;
}

test('render() writes the note and link as text, and clears it for an ordinary method', () => {
    const el = fakeElement();
    assert.equal(labels.render(el, 'pb:robma'), true);
    assert.equal(el.hidden, false);
    assert.equal(el.text, labels.get('pb:robma').note + ' For the published method see the RoBMA page.');
    const link = el.children.find(c => c.tagName === 'A');
    assert.equal(link.href, '../robma/index.html');

    assert.equal(labels.render(el, 'pb:copas'), true);
    assert.equal(el.text, labels.get('pb:copas').note + ' For the contour plot and further options see the Copas selection model page.');
    assert.equal(el.children.find(c => c.tagName === 'A').href, '../copas/index.html');

    assert.equal(labels.render(el, 'mr:mr-presso'), true);
    assert.equal(el.text, labels.get('mr:mr-presso').note, 'no link where Ahmadmeta has no dedicated page');

    assert.equal(labels.render(el, 'mr:ivw'), false);
    assert.equal(el.hidden, true);
    assert.equal(el.children.length, 0);
    assert.equal(labels.render(null, 'pb:copas'), false);
});

test('Truthcert1: the Copas card is relabelled and points to the Copas page', () => {
    const tc = read('Truthcert1/TruthCert-PairwisePro-v1.0-production.html');
    assert.ok(tc.includes('Selection-weighted mean (simplified, Copas-style)</h3>'));
    assert.ok(!tc.includes('Copas Selection Model</h3>'));
    assert.ok(!tc.includes('Best-performing bias adjustment'));
    assert.ok(!tc.includes('>Run Copas<'));
    assert.match(tc, /id="copasSimplifiedNote">Simplified: not the Copas selection model\./);
    assert.ok(tc.includes('<a href="../copas/index.html">Copas selection model page</a>'));
    assert.ok(fs.existsSync(path.join(repo, 'copas/index.html')));
});

test('the two methods that are no longer simplified have no "Simplified" note and say what they are', () => {
    assert.equal(labels.get('pb:mathur-vanderweele'), null);
    assert.equal(labels.get('threshold:nma'), null);
    assert.equal(optionText('pb-method', 'mathur-vanderweele'), 'Mathur-VanderWeele sensitivity analysis (selection ratio, S-value, E-value)');
    assert.equal(optionText('threshold-context', 'nma'), 'NMA threshold analysis (Phillippo et al.): study level');
    // choosing them clears the note
    const el = fakeElement();
    labels.render(el, 'threshold:nma-distance');
    assert.equal(el.hidden, false);
    labels.render(el, 'threshold:nma');
    assert.equal(el.hidden, true);
    // their engines and inputs are on the page and in the offline cache
    for (const src of ['../shared/pubbias-sensitivity.js', 'src/engine/nmaThreshold.js']) {
        const a = html.indexOf(`<script src="${src}"></script>`), b = html.indexOf('<script src="src/engine/frontierMeta.js"></script>');
        assert.ok(a > 0 && a < b, src);
    }
    const sw = read('HTA/service-worker.js');
    assert.ok(sw.includes("'../shared/pubbias-sensitivity.js'") && sw.includes("'./src/engine/nmaThreshold.js'"));
    for (const id of ['pb-mv-eta', 'pb-mv-direction', 'pb-mv-model', 'pb-mv-q', 'threshold-direction', 'threshold-tau2', 'threshold-rank', 'threshold-mcid']) {
        assert.ok(html.includes(`id="${id}"`), id);
        assert.ok(html.includes(`<label for="${id}">`), 'label for ' + id);
    }
});
