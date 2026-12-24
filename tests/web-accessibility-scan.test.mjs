/**
 * Tests the zero-dependency MDN static accessibility scanner.
 */

import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import {
  formatMarkdownReport,
  scanMarkup,
  scanStylesheet,
  scanTarget,
} from '../skills/web-accessibility/scripts/scan-a11y.mjs';

const repositoryRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const scannerPath = join(repositoryRoot, 'skills/web-accessibility/scripts/scan-a11y.mjs');

/**
 * Creates an empty inventory accumulator for unit tests.
 *
 * @returns {{ tags: object, roles: object, ariaAttributes: object, attributes: object }}
 */
function emptyInventory() {
  return { tags: {}, roles: {}, ariaAttributes: {}, attributes: {} };
}

/**
 * Creates a temporary workspace directory and removes it after the test.
 *
 * @param {import('node:test').TestContext} context - Node test context.
 * @returns {string} Temporary directory path.
 */
function temporaryDirectory(context) {
  const dir = mkdtempSync(join(tmpdir(), 'a11y-scan-test-'));
  context.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}

test('passes clean semantic HTML with zero findings and accurate inventory', () => {
  const html = `<!doctype html>
<html lang="en">
  <head><title>Dashboard</title></head>
  <body>
    <header><nav aria-label="Primary"><a href="/home">Home</a></nav></header>
    <main id="content">
      <h1>Overview</h1>
      <h2>Details</h2>
      <img src="chart.png" alt="Quarterly revenue grew 12%">
      <img src="divider.png" alt="">
      <form>
        <label for="email">Email</label>
        <input id="email" type="email">
        <button type="submit">Save</button>
      </form>
      <video src="demo.mp4" controls><track kind="captions" srclang="en" src="demo.vtt"></video>
      <div role="status" aria-live="polite" aria-atomic="true"></div>
    </main>
    <footer><p>Footer</p></footer>
  </body>
</html>`;

  const inventory = emptyInventory();
  const findings = scanMarkup(html, 'index.html', '.html', inventory);

  assert.deepEqual(findings, []);
  assert.equal(inventory.tags.main, 1);
  assert.equal(inventory.tags.nav, 1);
  assert.equal(inventory.tags.img, 2);
  assert.equal(inventory.roles.status, 1);
  assert.equal(inventory.ariaAttributes['aria-live'], 1);
  assert.equal(inventory.attributes.lang, 1);
});

test('flags MDN HTML, ARIA, focus, dialog, live-region, and IDREF defects', () => {
  const cases = [
    { name: 'missing lang', html: '<html><head><title>T</title></head><body><main></main></body></html>', rule: 'html-missing-lang' },
    { name: 'missing title', html: '<html lang="en"><head></head><body><main></main></body></html>', rule: 'doc-missing-title' },
    { name: 'missing main', html: '<html lang="en"><head><title>T</title></head><body><p>Hi</p></body></html>', rule: 'doc-missing-main' },
    { name: 'missing img alt', html: '<img src="hero.png">', rule: 'img-missing-alt' },
    { name: 'pseudo-button link', html: '<a href="#">Open</a>', rule: 'pseudo-button-link' },
    { name: 'clickable div', html: '<div onClick={save}>Save</div>', rule: 'clickable-non-interactive' },
    { name: 'abstract role', html: '<div role="widget">Item</div>', rule: 'abstract-aria-role' },
    { name: 'duplicate landmark role', html: '<nav role="navigation"><a href="/">Home</a></nav>', rule: 'duplicate-landmark-role' },
    { name: 'avoidable role', html: '<div role="button">Go</div>', rule: 'avoidable-aria-role' },
    { name: 'presentation with aria-label', html: '<img src="x.png" role="presentation" aria-label="bad">', rule: 'aria-label-on-presentation' },
    { name: 'alert with aria-live', html: '<div role="alert" aria-live="assertive">Error</div>', rule: 'alert-with-aria-live' },
    { name: 'unknown aria attribute', html: '<button aria-labeledby="x">Go</button>', rule: 'unknown-aria-attribute' },
    { name: 'deprecated aria attribute', html: '<div aria-grabbed="true">Card</div>', rule: 'deprecated-aria-attribute' },
    { name: 'positive tabindex', html: '<button tabindex="2">Next</button>', rule: 'positive-tabindex' },
    { name: 'dialog tabindex', html: '<dialog tabindex="-1"><button>Close</button></dialog>', rule: 'dialog-tabindex' },
    { name: 'aria-hidden focusable', html: '<button aria-hidden="true">Hidden</button>', rule: 'aria-hidden-focusable' },
    { name: 'unlabeled input', html: '<input type="text" placeholder="Search">', rule: 'control-missing-label' },
    { name: 'empty button', html: '<button><span aria-hidden="true"></span></button>', rule: 'empty-button-or-link' },
    { name: 'heading skip', html: '<html lang="en"><head><title>T</title></head><body><main><h1>A</h1><h3>B</h3></main></body></html>', rule: 'heading-level-skip' },
    { name: 'video without track', html: '<video src="a.mp4"></video>', rule: 'media-missing-track' },
    { name: 'duplicate id', html: '<div id="dup">1</div><div id="dup">2</div>', rule: 'duplicate-id' },
    { name: 'broken aria-labelledby', html: '<html lang="en"><head><title>T</title></head><body><main><button aria-labelledby="missing">X</button></main></body></html>', rule: 'broken-aria-idref' },
  ];

  for (const entry of cases) {
    const findings = scanMarkup(entry.html, 'fixture.html', '.html', emptyInventory());
    const rules = findings.map((f) => f.ruleId);
    assert.ok(rules.includes(entry.rule), `${entry.name}: expected ${entry.rule}, got [${rules.join(', ')}]`);
  }
});

test('ignores HTML comments and script bodies while preserving accurate line numbers', () => {
  const html = [
    '<html lang="en">',
    '<head><title>Test</title></head>',
    '<body>',
    '  <main>',
    '    <!-- <img src="commented.png"> <div role="widget"></div> -->',
    '    <script>const s = "<img src=x>";</script>',
    '    <img src="real.png">',
    '  </main>',
    '</body>',
    '</html>',
  ].join('\n');

  const findings = scanMarkup(html, 'lines.html', '.html', emptyInventory());
  assert.equal(findings.length, 1);
  assert.equal(findings[0].ruleId, 'img-missing-alt');
  assert.equal(findings[0].line, 7);
});

test('respects JSX spread props, htmlFor labels, and tabindex=-1 on non-dialog elements', () => {
  const tsx = `export function Form({ ...rest }) {
    return (
      <section>
        <h2 tabIndex={-1}>Section</h2>
        <label htmlFor="name">Name</label>
        <input id="name" type="text" />
        <img {...rest} />
      </section>
    );
  }`;

  const findings = scanMarkup(tsx, 'Form.tsx', '.tsx', emptyInventory());
  assert.deepEqual(findings, []);
});

test('masks Astro frontmatter scripts while scanning Astro template markup with accurate lines', () => {
  const astro = [
    '---',
    'const sample = "<img src=ignored>";',
    'const items: Array<string> = [];',
    '---',
    '<html lang="en">',
    '  <head><title>Astro Page</title></head>',
    '  <body>',
    '    <main><img src="hero.png"></main>',
    '  </body>',
    '</html>',
  ].join('\n');

  const findings = scanMarkup(astro, 'index.astro', '.astro', emptyInventory());
  assert.equal(findings.length, 1);
  assert.equal(findings[0].ruleId, 'img-missing-alt');
  assert.equal(findings[0].line, 8);
});

test('detects unconditional CSS focus outline removal but allows :focus-visible or replacements', () => {
  const css = `
    button:focus { outline: none; }
    a:focus { outline: 0; box-shadow: 0 0 0 2px blue; }
    input:focus-visible { outline: none; }
  `;
  const findings = scanStylesheet(css, 'app.css');
  assert.equal(findings.length, 1);
  assert.equal(findings[0].ruleId, 'css-outline-none');
  assert.equal(findings[0].line, 2);
});

test('scans directories while skipping ignored folders and supports CLI --json', (context) => {
  const root = temporaryDirectory(context);
  mkdirSync(join(root, 'src'), { recursive: true });
  mkdirSync(join(root, 'node_modules/pkg'), { recursive: true });
  writeFileSync(join(root, 'src/page.html'), '<img src="a.png">\n');
  writeFileSync(join(root, 'src/styles.css'), 'a:focus { outline: none; }\n');
  writeFileSync(join(root, 'node_modules/pkg/ignored.html'), '<img src="b.png">\n');

  const direct = scanTarget(root);
  assert.equal(direct.filesScanned, 2);
  assert.equal(direct.summary.totalFindings, 2);
  assert.match(formatMarkdownReport(direct), /img-missing-alt/);

  const rawJson = execFileSync(process.execPath, [scannerPath, root, '--json'], {
    encoding: 'utf8',
  });
  const parsed = JSON.parse(rawJson);
  assert.equal(parsed.ok, true);
  assert.equal(parsed.filesScanned, 2);
  assert.equal(parsed.summary.totalFindings, 2);
});

test('throws on nonexistent target path', () => {
  assert.throws(() => scanTarget('/nonexistent-a11y-path-for-test'), /Target path does not exist/);
});
