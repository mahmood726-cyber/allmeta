import assert from 'node:assert/strict';
import {readFileSync, writeFileSync, mkdirSync, mkdtempSync, rmSync} from 'node:fs';
import {createRequire} from 'node:module';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import vm from 'node:vm';
import test from 'node:test';

const harness = fileURLToPath(new URL('./incomplete_r_harness.cjs', import.meta.url));
const root = path.resolve(path.dirname(harness), '../..');

function page() {
  // Reuse the app's existing DOM harness and real shared engine, without changing production code.
  const context = {require: createRequire(harness), __dirname: path.dirname(harness),
    console, TextEncoder, URLSearchParams, setTimeout, crypto: globalThis.crypto,
    process: {argv: ['', '', '[]'], stdout: {write() {}}}};
  vm.runInNewContext(readFileSync(harness, 'utf8') +
    '\nglobalThis.page = {el, sb, fit, FIELDS};', context);
  const {el, sb, fit, FIELDS} = context.page;
  return {
    // Matching parser fixture, not independent R parity evidence.
    output: FIELDS.map(([key, name]) => `${name}=${fit[key].toFixed(10)}`).join('\n') + '\n',
    exportR() {
      let script;
      sb.Blob = class { constructor(parts) { script = parts.join(''); } };
      el('btn-export-r').fire('click');
      return script;
    },
    parse(text) {
      el('f-r-output').value = text;
      el('btn-parse-r').fire('click');
      return {status: el('status').textContent, table: el('compare-host').textContent};
    }
  };
}

const ignored = [
  ['R prompts', '> estimate=NA\n+ pi.lb=NA\n'],
  ['echoed format assignment', '> fmt <- "se=%.10f"\n'],
  ['continued format assignment', '+ fmt <- "se=%.10f"\n'],
  ['double-quoted format string', 'cat(sprintf("estimate=%.10f\\nse=%.10f\\n", x, y))\n'],
  ['single-quoted format string', "cat(sprintf('pi.lb=%.10f\\npi.ub=%.10f\\n', x, y))\n"],
  ['escaped quotes', 'cat("a \\"quoted\\" label; estimate=NA")\n'],
];
for (const [name, commands] of ignored) {
  test(`ignores ${name} around matching output`, () => {
    const p = page();
    const result = p.parse(commands + p.output + commands);
    assert.equal(result.status, 'Match');
    assert.ok(!result.table.includes('∞'), result.table);
  });
}

for (const field of ['se', 'pi.lb']) {
  for (const value of ['', '0,9', '999', 'NA']) {
    test(`still rejects actual duplicate ${field}=${value} in a transcript`, () => {
      const p = page();
      const commands = ignored.map(([, text]) => text).join('');
      assert.equal(p.parse(commands + p.output + `${field}=${value}\n`).status, 'Mismatch');
    });
  }
}

for (const field of ['se', 'pi.lb']) {
  for (const value of ['999', 'NA', '0,9', '']) {
    for (const position of ['before', 'after']) {
      test(`rejects printed ${field}=${value} ${position} matching output`, () => {
        const p = page();
        const printed = `[1] "${field}=${value}"\n`;
        const text = position === 'before' ? printed + p.output : p.output + printed;
        assert.equal(p.parse(text).status, 'Mismatch');
      });
    }
  }
}

test('accepts all result fields printed as R character strings', () => {
  const p = page();
  const printed = p.output.trim().split('\n').map(line => `[1] "${line}"`).join('\n');
  assert.equal(p.parse(printed).status, 'Match');
});

test('accepts escaped line endings in printed R character results', () => {
  const p = page();
  const printed = p.output.trim().split('\n').map(line => `[1] "${line}\\n"`).join('\n');
  const result = p.parse(printed);
  assert.equal(result.status, 'Match');
  assert.ok(!result.table.includes('∞'), result.table);
});

test('checks conflicts after an escaped newline in a printed R character result', () => {
  const p = page();
  const printed = '[1] "Results:\\nse=999"\n';
  assert.equal(p.parse(p.output + printed).status, 'Mismatch');
  assert.equal(p.parse(printed + p.output).status, 'Mismatch');
});

test('decodes R whitespace escapes while preserving vector boundaries', () => {
  const p = page();
  for (const escape of ['\\t', '\\r', '\\f', '\\v']) {
    const printed = `[1] ${p.output.trim().split('\n').map(line => `"${line}${escape}"`).join(' ')}\n`;
    assert.equal(p.parse(printed).status, 'Match', escape);
    assert.equal(p.parse(printed + `[1] "se=${escape}" "0 warnings"\n`).status, 'Mismatch', escape);
  }
});

test('decodes each printed escape once without stripping literal backslashes or quotes', () => {
  const p = page();
  for (const value of ['\\\\n', '\\"']) {
    const printed = `[1] ${p.output.trim().split('\n').map(line => `"${line}${value}"`).join(' ')}\n`;
    assert.equal(p.parse(printed).status, 'Mismatch', value);
  }
  const printed = '[1] "Results: \\"quoted\\"\\nse=999"\n';
  assert.equal(p.parse(p.output + printed).status, 'Mismatch');
});

test('accepts identical printed vector results and checks every quoted element', () => {
  const p = page();
  const fields = p.output.trim().split('\n');
  const printed = `[1] ${fields.map(line => `"${line}"`).join(' ')}\n`;
  assert.equal(p.parse(printed + p.output).status, 'Match');
  assert.equal(p.parse(printed.trimEnd() + ' "se=999"\n' + p.output).status, 'Mismatch');
});

for (const field of ['estimate', 'se', 'ci.lb', 'ci.ub', 'tau^2', 'I^2', 'QE', 'pi.lb', 'pi.ub']) {
  test(`does not borrow a value from the next vector element for ${field}`, () => {
    const p = page();
    const lines = p.output.trim().split('\n');
    const assignment = lines.find(line => line.startsWith(`${field}=`));
    assert.ok(assignment, field);
    const value = assignment.slice(assignment.indexOf('=') + 1);
    const remaining = lines.filter(line => line !== assignment).join('\n') + '\n';
    // A matching number in a separate string is not this quantity's value.
    const printed = `[1] "${field}=" "${value} warnings"\n`;
    assert.equal(p.parse(remaining + printed).status, 'Mismatch');
    // Supplying a valid duplicate must not hide the empty assignment either.
    assert.equal(p.parse(p.output + printed).status, 'Mismatch');
    assert.equal(p.parse(printed + p.output).status, 'Mismatch');
  });
}

const rscript = process.env.RSCRIPT || 'Rscript';
const rAvailable = spawnSync(rscript, ['--version'], {encoding: 'utf8'}).status === 0;
const printedFormats = [
  ['named character vector', strings => `   check\n${strings}\n`, 'print(c(check = "se=999"))'],
  ['character matrix', strings => `     [,1]\n[1,] ${strings}\n`, 'print(matrix("se=999"))'],
  ['row-named character matrix', strings => `      value\ncheck ${strings}\n`,
    'print(matrix("se=999", dimnames=list("check", "value")))'],
  // Matrix row names can begin with console prompt characters; these are still results.
  ['prompt-like > matrix row', strings => `          value\n>65 years ${strings}\n`,
    'print(matrix("se=999", dimnames=list(">65 years", "value")))'],
  ['prompt-like + matrix row', strings => `            value\n+ treatment ${strings}\n`,
    'print(matrix("se=999", dimnames=list("+ treatment", "value")))'],
];
for (const [name, format, command] of printedFormats) {
  for (const position of ['before', 'after']) {
    test(`rejects conflicting or malformed ${name} results ${position} matching output`, () => {
      const p = page();
      for (const field of ['se', 'pi.lb']) {
        for (const value of ['999', 'NA', '0,9', '']) {
          const printed = format(`"${field}=${value}"`);
          const text = position === 'before' ? printed + p.output : p.output + printed;
          assert.equal(p.parse(text).status, 'Mismatch', printed);
        }
      }
    });
  }

  test(`accepts matching ${name} results, including decoded escapes and identical repeats`, () => {
    const p = page();
    const printed = p.output.trim().split('\n').map(line => format(`"${line}\\n"`)).join('');
    assert.equal(p.parse(printed).status, 'Match');
    assert.equal(p.parse(printed + p.output).status, 'Match');
  });

  test(`keeps ${name} element boundaries when an assignment is empty`, () => {
    const p = page();
    assert.equal(p.parse(p.output + format('"se=" "0 warnings"')).status, 'Mismatch');
  });

  test(`actual R ${name} conflict cannot be hidden by the exported script`,
    {skip: !rAvailable && 'Rscript not installed'}, () => {
      const p = page();
      const scratch = path.join(root, '.codex-scratch');
      mkdirSync(scratch, {recursive: true});
      const dir = mkdtempSync(path.join(scratch, 'validator-printed-'));
      try {
        writeFileSync(path.join(dir, 'validate.R'), p.exportR(), 'utf8');
        writeFileSync(path.join(dir, 'source.R'), `${command}\nsource("validate.R")\n`, 'utf8');
        const run = spawnSync(rscript, ['--vanilla', 'source.R'],
          {cwd: dir, encoding: 'utf8', timeout: 60000});
        assert.equal(run.status, 0, run.stderr);
        assert.match(run.stdout, /"se=999"/);
        assert.match(run.stdout, /^se=0\.\d+/m);
        assert.equal(p.parse(run.stdout).status, 'Mismatch', run.stdout);
      } finally {
        rmSync(dir, {recursive: true, force: true});
      }
    });
}

for (const position of ['before', 'after']) {
  test(`accepts a signed-zero duplicate ${position} matching output`, () => {
    const p = page();
    assert.match(p.output, /^tau\^2=0\.0000000000$/m);
    const duplicate = 'tau2=-0\n';
    const text = position === 'before' ? duplicate + p.output : p.output + duplicate;
    assert.equal(p.parse(text).status, 'Match');
  });
}

for (const [name, options, prelude = ''] of [
  ['output only', 'echo=FALSE'],
  ['default echoed console transcript', 'echo=TRUE'],
  ['echoed format assignment', 'echo=TRUE', 'fmt <- "se=%.10f"\n'],
  ['untruncated echoed console transcript', 'echo=TRUE, max.deparse.length=10000'],
  ['printed character results with escaped newlines', 'echo=FALSE'],
]) {
  test(`exported R script matches: ${name}`, {skip: !rAvailable && 'Rscript not installed'}, () => {
    const p = page();
    const scratch = path.join(root, '.codex-scratch');
    mkdirSync(scratch, {recursive: true});
    const dir = mkdtempSync(path.join(scratch, 'validator-transcript-'));
    try {
      writeFileSync(path.join(dir, 'validate.R'), prelude + p.exportR(), 'utf8');
      const source = name.startsWith('printed character')
        ? 'for (x in capture.output(source("validate.R"))) print(paste0(x, "\\n"))\n'
        : `source("validate.R", ${options})\n`;
      writeFileSync(path.join(dir, 'source.R'), source, 'utf8');
      const run = spawnSync(rscript, ['--vanilla', 'source.R'],
        {cwd: dir, encoding: 'utf8', timeout: 60000});
      assert.equal(run.status, 0, run.stderr);
      assert.match(run.stdout, /estimate=-?\d/);
      if (prelude) assert.match(run.stdout, /^> fmt <- "se=%\.10f"/m);
      if (options.includes('TRUE')) assert.match(run.stdout, /> cat\(sprintf/);
      if (options.includes('10000')) assert.match(run.stdout, /\+\s+cat\(sprintf\("pi.lb/);
      const result = p.parse(run.stdout);
      assert.equal(result.status, 'Match', run.stdout);
      assert.ok(!result.table.includes('∞'), result.table);
      // Actual print() output must not disappear behind the matching cat() results.
      assert.equal(p.parse('[1] "se=999"\n' + run.stdout).status, 'Mismatch');
      const missingTau = run.stdout.replace(/^(?:\[1\] ")?tau\^2=.*\r?\n/m, '');
      assert.notEqual(missingTau, run.stdout);
      assert.equal(p.parse(missingTau + '\n[1] "tau2=" "0 warnings"\n').status, 'Mismatch');
    } finally {
      rmSync(dir, {recursive: true, force: true});
    }
  });
}
