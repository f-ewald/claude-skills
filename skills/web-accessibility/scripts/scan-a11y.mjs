#!/usr/bin/env node

/**
 * Zero-dependency, read-only static accessibility scanner grounded in MDN
 * HTML and WAI-ARIA guidance.
 *
 * Scans markup/template files and stylesheets for accessibility tags, ARIA
 * roles/attributes, and deterministic static defects.
 */

import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { extname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const MAX_FILE_BYTES = 2 * 1024 * 1024;
const DEFAULT_MAX_FILES = 2000;

const IGNORED_DIRS = new Set([
  '.cache',
  '.git',
  '.next',
  '.nuxt',
  '.svelte-kit',
  'build',
  'coverage',
  'dist',
  'node_modules',
  'out',
  'target',
  'vendor',
]);

const MARKUP_EXTENSIONS = new Set([
  '.astro',
  '.cshtml',
  '.ejs',
  '.erb',
  '.handlebars',
  '.hbs',
  '.htm',
  '.html',
  '.jsx',
  '.njk',
  '.php',
  '.svelte',
  '.tsx',
  '.twig',
  '.vue',
  '.xhtml',
]);

const STYLE_EXTENSIONS = new Set(['.css', '.less', '.scss']);

const INVENTORY_TAGS = new Set([
  'a', 'aside', 'audio', 'button', 'caption', 'dialog', 'fieldset',
  'figcaption', 'figure', 'footer', 'form', 'h1', 'h2', 'h3', 'h4', 'h5',
  'h6', 'header', 'html', 'img', 'input', 'label', 'legend', 'main', 'nav',
  'search', 'select', 'svg', 'table', 'textarea', 'th', 'title', 'track',
  'video',
]);

const ABSTRACT_ROLES = new Set([
  'command', 'composite', 'input', 'landmark', 'range', 'roletype',
  'section', 'sectionhead', 'select', 'structure', 'widget', 'window',
]);

const IMPLICIT_LANDMARK_ROLES = new Map([
  ['aside', 'complementary'],
  ['footer', 'contentinfo'],
  ['form', 'form'],
  ['header', 'banner'],
  ['main', 'main'],
  ['nav', 'navigation'],
  ['search', 'search'],
]);

const AVOIDABLE_ROLES = new Map([
  ['article', '<article>'],
  ['button', '<button>'],
  ['cell', '<td>'],
  ['checkbox', '<input type="checkbox">'],
  ['columnheader', '<th scope="col">'],
  ['definition', '<dfn>'],
  ['figure', '<figure>'],
  ['heading', '<h1>-<h6>'],
  ['img', '<img>'],
  ['link', '<a href>'],
  ['list', '<ul> or <ol>'],
  ['listitem', '<li>'],
  ['meter', '<meter>'],
  ['option', '<option>'],
  ['progressbar', '<progress>'],
  ['radio', '<input type="radio">'],
  ['row', '<tr>'],
  ['rowgroup', '<thead>/<tbody>/<tfoot>'],
  ['rowheader', '<th scope="row">'],
  ['table', '<table>'],
  ['term', '<dfn>'],
  ['textbox', '<input> or <textarea>'],
]);

const DEPRECATED_ARIA_ATTRS = new Set(['aria-dropeffect', 'aria-grabbed']);

const VALID_ARIA_ATTRS = new Set([
  'aria-activedescendant', 'aria-atomic', 'aria-autocomplete',
  'aria-braillelabel', 'aria-brailleroledescription', 'aria-busy',
  'aria-checked', 'aria-colcount', 'aria-colindex', 'aria-colindextext',
  'aria-colspan', 'aria-controls', 'aria-current', 'aria-describedby',
  'aria-description', 'aria-details', 'aria-disabled', 'aria-dropeffect',
  'aria-errormessage', 'aria-expanded', 'aria-flowto', 'aria-grabbed',
  'aria-haspopup', 'aria-hidden', 'aria-invalid', 'aria-keyshortcuts',
  'aria-label', 'aria-labelledby', 'aria-level', 'aria-live', 'aria-modal',
  'aria-multiline', 'aria-multiselectable', 'aria-orientation', 'aria-owns',
  'aria-placeholder', 'aria-posinset', 'aria-pressed', 'aria-readonly',
  'aria-relevant', 'aria-required', 'aria-roledescription', 'aria-rowcount',
  'aria-rowindex', 'aria-rowindextext', 'aria-rowspan', 'aria-selected',
  'aria-setsize', 'aria-sort', 'aria-valuemax', 'aria-valuemin',
  'aria-valuenow', 'aria-valuetext',
]);

const IDREF_ATTRS = new Set([
  'aria-activedescendant', 'aria-controls', 'aria-describedby',
  'aria-details', 'aria-errormessage', 'aria-flowto', 'aria-labelledby',
  'aria-owns', 'commandfor', 'for', 'htmlfor', 'popovertarget',
]);

const NON_LABELED_INPUT_TYPES = new Set([
  'button', 'hidden', 'image', 'reset', 'submit',
]);

const NATIVELY_FOCUSABLE_TAGS = new Set([
  'button', 'input', 'select', 'summary', 'textarea',
]);

/**
 * Increments a numeric counter in a plain object map.
 *
 * @param {Record<string, number>} map - Target frequency map.
 * @param {string} key - Counter key.
 */
function increment(map, key) {
  map[key] = (map[key] || 0) + 1;
}

/**
 * Replaces matched text with spaces while preserving line breaks.
 *
 * @param {string} text - Substring to mask.
 * @returns {string} Masked string with identical line offsets.
 */
function maskPreservingLines(text) {
  return text.replace(/[^\r\n]/g, ' ');
}

/**
 * Strips HTML comments, Astro frontmatter, and (for non-JSX files) script/style tag bodies.
 *
 * @param {string} source - Raw file source.
 * @param {string} extension - Lowercased file extension.
 * @returns {string} Sanitized source preserving line numbers.
 */
function sanitizeMarkup(source, extension) {
  let cleaned = source;
  if (extension === '.astro') {
    cleaned = cleaned.replace(/^---\r?\n[\s\S]*?\r?\n---(?=\r?\n|$)/, maskPreservingLines);
  }
  cleaned = cleaned.replace(/<!--[\s\S]*?-->/g, maskPreservingLines);
  if (extension !== '.jsx' && extension !== '.tsx') {
    cleaned = cleaned
      .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, maskPreservingLines)
      .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, maskPreservingLines);
  }
  return cleaned;
}

/**
 * Builds an index of character offsets for every line start.
 *
 * @param {string} text - File text.
 * @returns {number[]} Zero-based line start offsets.
 */
function buildLineIndex(text) {
  const starts = [0];
  for (let i = 0; i < text.length; i += 1) {
    if (text[i] === '\n') {
      starts.push(i + 1);
    }
  }
  return starts;
}

/**
 * Resolves a character offset to a 1-based line number.
 *
 * @param {number[]} starts - Sorted line-start offsets.
 * @param {number} offset - Character offset.
 * @returns {number} 1-based line number.
 */
function lineAt(starts, offset) {
  let low = 0;
  let high = starts.length - 1;
  while (low <= high) {
    const mid = (low + high) >> 1;
    if (starts[mid] <= offset) {
      low = mid + 1;
    } else {
      high = mid - 1;
    }
  }
  return high + 1;
}

/**
 * Parses attributes from an opening HTML/JSX/template tag body.
 *
 * @param {string} attrSource - Text between tag name and closing bracket.
 * @returns {{ attrs: Map<string, { raw: string|null, dynamic: boolean }>, hasSpread: boolean }}
 */
function parseAttributes(attrSource) {
  const attrs = new Map();
  const hasSpread = /\{\s*\.\.\.|\bv-bind\s*=|\[\.\.\./.test(attrSource);
  const pattern = /([:@(\[]?[a-zA-Z_][\w:.-]*[\])]?)\s*(?:=\s*(?:"([^"]*)"|'([^']*)'|\{([^{}]*)\}|([^\s"'=<>`]+)))?/g;

  for (const match of attrSource.matchAll(pattern)) {
    const rawName = match[1];
    const normalized = normalizeAttrName(rawName);
    const hasExplicitValue = match[0].includes('=');
    const raw = match[2] ?? match[3] ?? match[4] ?? match[5] ?? null;
    const dynamic = match[4] !== undefined
      || rawName.startsWith(':')
      || rawName.startsWith('[')
      || (typeof raw === 'string' && /\{\{|\$\{/.test(raw));
    attrs.set(normalized, { raw: hasExplicitValue ? raw : '', dynamic });
  }
  return { attrs, hasSpread };
}

/**
 * Normalizes framework attribute syntax to canonical lowercase HTML names.
 *
 * @param {string} name - Raw attribute name.
 * @returns {string} Canonical lowercase attribute name.
 */
function normalizeAttrName(name) {
  let clean = name.toLowerCase();
  if (clean.startsWith(':') || clean.startsWith('@')) {
    clean = clean.slice(1);
  } else if (clean.startsWith('v-bind:')) {
    clean = clean.slice(7);
  } else if (clean.startsWith('v-on:')) {
    clean = clean.slice(5);
  } else if (clean.startsWith('[attr.') && clean.endsWith(']')) {
    clean = clean.slice(6, -1);
  } else if ((clean.startsWith('[') && clean.endsWith(']'))
    || (clean.startsWith('(') && clean.endsWith(')'))) {
    clean = clean.slice(1, -1);
  }
  return clean === 'htmlfor' ? 'for' : clean;
}

/**
 * Extracts opening HTML/JSX tags with positions, attributes, and self-closing state.
 *
 * @param {string} text - Sanitized markup text.
 * @returns {Array<{ tag: string, offset: number, end: number, raw: string, attrs: Map<string, any>, hasSpread: boolean, selfClosing: boolean }>}
 */
function extractOpeningTags(text) {
  const tags = [];
  const pattern = /<([a-z][a-z0-9-]*)(\s+(?:[^"'<>={}]|"[^"]*"|'[^']*'|\{[^{}]*\}|=)*)?\s*(\/?)>/gi;

  for (const match of text.matchAll(pattern)) {
    const tag = match[1].toLowerCase();
    const { attrs, hasSpread } = parseAttributes(match[2] || '');
    tags.push({
      tag,
      offset: match.index,
      end: match.index + match[0].length,
      raw: match[0].replace(/\s+/g, ' ').slice(0, 140),
      attrs,
      hasSpread,
      selfClosing: match[3] === '/',
    });
  }
  return tags;
}

/**
 * Creates a standardized accessibility finding record.
 *
 * @param {object} details - Finding fields.
 * @returns {object} Finding object.
 */
function createFinding(details) {
  return {
    ruleId: details.ruleId,
    severity: details.severity,
    category: details.category,
    file: details.file,
    line: details.line,
    snippet: details.snippet,
    message: details.message,
    mdnGuidance: details.mdnGuidance,
  };
}

/**
 * Records a tag's inventory statistics into the shared accumulator.
 *
 * @param {object} token - Parsed opening tag token.
 * @param {object} inventory - Inventory accumulator.
 */
function recordTagInventory(token, inventory) {
  if (INVENTORY_TAGS.has(token.tag)) {
    increment(inventory.tags, token.tag);
  }
  const roleEntry = token.attrs.get('role');
  if (roleEntry && roleEntry.raw && !roleEntry.dynamic) {
    for (const role of roleEntry.raw.trim().split(/\s+/).filter(Boolean)) {
      increment(inventory.roles, role.toLowerCase());
    }
  }
  for (const attrName of token.attrs.keys()) {
    if (attrName.startsWith('aria-')) {
      increment(inventory.ariaAttributes, attrName);
    } else if (['alt', 'headers', 'inert', 'lang', 'popover', 'popovertarget', 'scope', 'tabindex'].includes(attrName)) {
      increment(inventory.attributes, attrName);
    }
  }
}

/**
 * Checks whether an element has an explicit static or dynamic accessible name attribute.
 *
 * @param {Map<string, any>} attrs - Parsed attributes.
 * @returns {boolean} True when aria-label, aria-labelledby, or title is non-empty.
 */
function hasNamingAttr(attrs) {
  for (const key of ['aria-label', 'aria-labelledby', 'title']) {
    const entry = attrs.get(key);
    if (entry && (entry.dynamic || (entry.raw && entry.raw.trim() !== ''))) {
      return true;
    }
  }
  return false;
}

/**
 * Checks whether an element has a click handler attribute.
 *
 * @param {Map<string, any>} attrs - Parsed attributes.
 * @returns {boolean} True when click or onclick is present.
 */
function hasClickHandler(attrs) {
  return attrs.has('onclick') || attrs.has('click');
}

/**
 * Checks whether an element has a keyboard event handler attribute.
 *
 * @param {Map<string, any>} attrs - Parsed attributes.
 * @returns {boolean} True when keydown, keyup, or keypress handler is present.
 */
function hasKeyboardHandler(attrs) {
  return attrs.has('onkeydown') || attrs.has('keydown')
    || attrs.has('onkeyup') || attrs.has('keyup')
    || attrs.has('onkeypress') || attrs.has('keypress');
}

/**
 * Validates one explicit ARIA role value on an opening tag.
 *
 * @param {object} token - Opening tag token.
 * @param {string} role - Lowercased ARIA role.
 * @param {string} file - Relative file path.
 * @param {number} line - 1-based line number.
 * @param {object[]} findings - Findings output list.
 */
function checkRoleOnTag(token, role, file, line, findings) {
  if (ABSTRACT_ROLES.has(role)) {
    findings.push(createFinding({
      ruleId: 'abstract-aria-role',
      severity: 'Critical',
      category: 'ARIA',
      file,
      line,
      snippet: token.raw,
      message: `Forbidden abstract ARIA role="${role}" must not be used in markup.`,
      mdnGuidance: 'MDN ARIA Roles: Abstract roles are ontology-only and must not be used by authors.',
    }));
  } else if (IMPLICIT_LANDMARK_ROLES.get(token.tag) === role) {
    findings.push(createFinding({
      ruleId: 'duplicate-landmark-role',
      severity: 'Minor',
      category: 'Landmarks',
      file,
      line,
      snippet: token.raw,
      message: `Redundant role="${role}" duplicates the implicit role of <${token.tag}>.`,
      mdnGuidance: 'MDN ARIA: Landmark elements have implicit roles; do not duplicate them.',
    }));
  } else if (AVOIDABLE_ROLES.has(role) && !IMPLICIT_LANDMARK_ROLES.has(token.tag)) {
    findings.push(createFinding({
      ruleId: 'avoidable-aria-role',
      severity: 'Major',
      category: 'ARIA',
      file,
      line,
      snippet: token.raw,
      message: `Avoid role="${role}" on <${token.tag}>; prefer native ${AVOIDABLE_ROLES.get(role)}.`,
      mdnGuidance: 'MDN First Rule of ARIA: Prefer native semantic HTML over ARIA roles when built-in semantics exist.',
    }));
  }

  if ((role === 'presentation' || role === 'none')
    && (token.attrs.has('aria-label') || token.attrs.has('aria-labelledby'))) {
    findings.push(createFinding({
      ruleId: 'aria-label-on-presentation',
      severity: 'Major',
      category: 'ARIA',
      file,
      line,
      snippet: token.raw,
      message: `aria-label/aria-labelledby is disallowed on role="${role}".`,
      mdnGuidance: 'MDN ARIA Attributes: aria-label and aria-labelledby are disallowed on presentation/none roles.',
    }));
  }

  if (role === 'alert' && token.attrs.has('aria-live')) {
    findings.push(createFinding({
      ruleId: 'alert-with-aria-live',
      severity: 'Minor',
      category: 'Live Regions',
      file,
      line,
      snippet: token.raw,
      message: 'Combining role="alert" with explicit aria-live causes VoiceOver iOS double-speaking.',
      mdnGuidance: 'MDN Live Regions: role="alert" already implies an assertive live region; do not duplicate aria-live.',
    }));
  }
}

/**
 * Validates ARIA roles and ARIA attributes on a single opening tag.
 *
 * @param {object} token - Opening tag token.
 * @param {string} file - Relative file path.
 * @param {number} line - 1-based line number.
 * @param {object[]} findings - Findings output list.
 */
function checkAriaOnTag(token, file, line, findings) {
  const roleEntry = token.attrs.get('role');
  const roles = roleEntry && roleEntry.raw && !roleEntry.dynamic
    ? roleEntry.raw.trim().toLowerCase().split(/\s+/).filter(Boolean)
    : [];

  for (const role of roles) {
    checkRoleOnTag(token, role, file, line, findings);
  }

  for (const attrName of token.attrs.keys()) {
    if (!attrName.startsWith('aria-')) {
      continue;
    }
    if (!VALID_ARIA_ATTRS.has(attrName)) {
      findings.push(createFinding({
        ruleId: 'unknown-aria-attribute',
        severity: 'Major',
        category: 'ARIA',
        file,
        line,
        snippet: token.raw,
        message: `Unrecognized ARIA attribute "${attrName}" (check spelling against WAI-ARIA).`,
        mdnGuidance: 'MDN ARIA Attributes: Only standard WAI-ARIA states and properties are exposed to assistive technology.',
      }));
    } else if (DEPRECATED_ARIA_ATTRS.has(attrName)) {
      findings.push(createFinding({
        ruleId: 'deprecated-aria-attribute',
        severity: 'Minor',
        category: 'ARIA',
        file,
        line,
        snippet: token.raw,
        message: `Deprecated ARIA drag-and-drop attribute "${attrName}" found.`,
        mdnGuidance: 'MDN ARIA Attributes: aria-dropeffect and aria-grabbed are deprecated in WAI-ARIA.',
      }));
    }
  }
}

/**
 * Validates focus, tabindex, dialog, and aria-hidden rules on a single tag.
 *
 * @param {object} token - Opening tag token.
 * @param {string} file - Relative file path.
 * @param {number} line - 1-based line number.
 * @param {object[]} findings - Findings output list.
 */
function checkFocusAndVisibility(token, file, line, findings) {
  const tabEntry = token.attrs.get('tabindex');
  const parsedTab = tabEntry && tabEntry.raw !== null && /^-?\d+$/.test(tabEntry.raw.trim())
    ? Number.parseInt(tabEntry.raw.trim(), 10)
    : null;

  if (token.tag === 'dialog' && tabEntry) {
    findings.push(createFinding({
      ruleId: 'dialog-tabindex',
      severity: 'Major',
      category: 'Dialogs',
      file,
      line,
      snippet: token.raw,
      message: 'Do not use tabindex on <dialog> elements.',
      mdnGuidance: 'MDN <dialog>: Warning — the tabindex attribute must not be used on the <dialog> element.',
    }));
  }

  if (parsedTab !== null && parsedTab > 0) {
    findings.push(createFinding({
      ruleId: 'positive-tabindex',
      severity: 'Major',
      category: 'Keyboard & Focus',
      file,
      line,
      snippet: token.raw,
      message: `Avoid positive tabindex="${parsedTab}"; it disrupts natural DOM focus order.`,
      mdnGuidance: 'MDN tabindex: Avoid positive tabindex values; use DOM order, tabindex="0", or roving tabindex="-1".',
    }));
  }

  const ariaHidden = token.attrs.get('aria-hidden');
  const isHiddenTrue = ariaHidden && !ariaHidden.dynamic && ariaHidden.raw?.trim().toLowerCase() === 'true';
  const isFocusable = NATIVELY_FOCUSABLE_TAGS.has(token.tag)
    || (token.tag === 'a' && token.attrs.has('href'))
    || (parsedTab !== null && parsedTab >= 0);

  if (isHiddenTrue && isFocusable) {
    findings.push(createFinding({
      ruleId: 'aria-hidden-focusable',
      severity: 'Critical',
      category: 'Keyboard & Focus',
      file,
      line,
      snippet: token.raw,
      message: `aria-hidden="true" on focusable <${token.tag}> hides a keyboard-reachable control from AT.`,
      mdnGuidance: 'MDN aria-hidden: Do not use aria-hidden="true" on focusable elements or ancestors of focusable elements.',
    }));
  }
}

/**
 * Validates interactive elements, images, links, and html lang on a single tag.
 *
 * @param {object} token - Opening tag token.
 * @param {string} file - Relative file path.
 * @param {number} line - 1-based line number.
 * @param {object[]} findings - Findings output list.
 */
function checkSemanticsOnTag(token, file, line, findings) {
  if (token.tag === 'html') {
    const lang = token.attrs.get('lang');
    if (!lang || (!lang.dynamic && (!lang.raw || lang.raw.trim() === ''))) {
      findings.push(createFinding({
        ruleId: 'html-missing-lang',
        severity: 'Critical',
        category: 'Document Structure',
        file,
        line,
        snippet: token.raw,
        message: '<html> element is missing a non-empty BCP 47 lang attribute.',
        mdnGuidance: 'MDN lang (WCAG 3.1.1): Always specify a valid BCP 47 lang on <html> so AT uses correct pronunciation.',
      }));
    }
  }

  if (token.tag === 'img' && !token.attrs.has('alt') && !token.hasSpread) {
    const role = token.attrs.get('role')?.raw?.trim().toLowerCase();
    const ariaHidden = token.attrs.get('aria-hidden')?.raw?.trim().toLowerCase();
    if (role !== 'presentation' && role !== 'none' && ariaHidden !== 'true') {
      findings.push(createFinding({
        ruleId: 'img-missing-alt',
        severity: 'Critical',
        category: 'Images & Media',
        file,
        line,
        snippet: token.raw,
        message: '<img> is missing an alt attribute (use contextual alt text or alt="" for decorative images).',
        mdnGuidance: 'MDN HTML Accessibility: Without alt, screen readers often announce the image filename or URL.',
      }));
    }
  }

  if (token.tag === 'a') {
    const href = token.attrs.get('href');
    const hrefVal = href && !href.dynamic ? (href.raw || '').trim().toLowerCase() : null;
    const isPseudoHref = hrefVal === '' || hrefVal === '#' || hrefVal?.startsWith('javascript:');
    if (isPseudoHref || (!href && hasClickHandler(token.attrs))) {
      findings.push(createFinding({
        ruleId: 'pseudo-button-link',
        severity: 'Critical',
        category: 'Interactive Controls',
        file,
        line,
        snippet: token.raw,
        message: 'Anchor used as pseudo-button (href="#", javascript:, or click without href); use <button>.',
        mdnGuidance: 'MDN HTML Accessibility: Reserve <a> for real navigation and use native <button> for actions.',
      }));
    }
  }

  if ((token.tag === 'div' || token.tag === 'span') && hasClickHandler(token.attrs)) {
    const hasKb = hasKeyboardHandler(token.attrs) && token.attrs.has('tabindex') && token.attrs.has('role');
    findings.push(createFinding({
      ruleId: 'clickable-non-interactive',
      severity: hasKb ? 'Major' : 'Critical',
      category: 'Interactive Controls',
      file,
      line,
      snippet: token.raw,
      message: hasKb
        ? `Clickable <${token.tag}> emulates a control; prefer native <button> or <a href> when possible.`
        : `Clickable <${token.tag}> lacks native semantics, keyboard handler, or focusability; replace with <button>.`,
      mdnGuidance: 'MDN HTML Accessibility: Native <button> supplies semantics, focus, and Enter/Space activation automatically.',
    }));
  }
}

/**
 * Checks form controls for programmatic labels.
 *
 * @param {string} cleaned - Sanitized file source.
 * @param {object[]} tokens - Opening tag tokens.
 * @param {number[]} lineIndex - Line start index.
 * @param {string} file - Relative file path.
 * @param {object[]} findings - Findings output list.
 */
function checkFormControlLabels(cleaned, tokens, lineIndex, file, findings) {
  const labelForIds = new Set();
  for (const token of tokens) {
    const target = token.tag === 'label' ? token.attrs.get('for') : null;
    if (target && target.raw && !target.dynamic) {
      labelForIds.add(target.raw.trim());
    }
  }

  const labelRanges = [...cleaned.matchAll(/<label\b[^>]*>[\s\S]*?<\/label>/gi)]
    .map((match) => [match.index, match.index + match[0].length]);

  for (const token of tokens) {
    if (!['input', 'select', 'textarea'].includes(token.tag) || token.hasSpread) {
      continue;
    }
    const inputType = token.attrs.get('type')?.raw?.trim().toLowerCase();
    if (token.tag === 'input' && inputType && NON_LABELED_INPUT_TYPES.has(inputType)) {
      continue;
    }
    const idVal = token.attrs.get('id')?.raw?.trim();
    const wrapped = labelRanges.some(([start, end]) => token.offset > start && token.offset < end);
    if (!hasNamingAttr(token.attrs) && !wrapped && (!idVal || !labelForIds.has(idVal))) {
      findings.push(createFinding({
        ruleId: 'control-missing-label',
        severity: 'Critical',
        category: 'Forms',
        file,
        line: lineAt(lineIndex, token.offset),
        snippet: token.raw,
        message: `<${token.tag}> has no programmatically associated <label for>/id or aria-label/aria-labelledby.`,
        mdnGuidance: 'MDN HTML Accessibility: Associate form controls with <label for>/id; placeholder text is insufficient.',
      }));
    }
  }
}

/**
 * Checks buttons and links for missing accessible names.
 *
 * @param {string} cleaned - Sanitized file source.
 * @param {number[]} lineIndex - Line start index.
 * @param {string} file - Relative file path.
 * @param {object[]} findings - Findings output list.
 */
function checkEmptyInteractiveControls(cleaned, lineIndex, file, findings) {
  for (const match of cleaned.matchAll(/<(button|a)\b([^>]*)>([\s\S]*?)<\/\1>/gi)) {
    const tag = match[1].toLowerCase();
    const { attrs, hasSpread } = parseAttributes(match[2] || '');
    if (hasSpread || hasNamingAttr(attrs) || (tag === 'a' && !attrs.has('href'))) {
      continue;
    }
    const inner = match[3];
    const hasInnerText = inner.replace(/<[^>]+>/g, '').trim().length > 0;
    const hasInnerLabel = /\b(?:alt|aria-label|aria-labelledby)\s*=\s*(?:"[^"]+"|'[^']+'|\{[^}]+\})/i.test(inner)
      || /<title\b[^>]*>[\s\S]*?\S[\s\S]*?<\/title>/i.test(inner);
    if (!hasInnerText && !hasInnerLabel) {
      findings.push(createFinding({
        ruleId: 'empty-button-or-link',
        severity: 'Critical',
        category: 'Interactive Controls',
        file,
        line: lineAt(lineIndex, match.index),
        snippet: match[0].replace(/\s+/g, ' ').slice(0, 140),
        message: `<${tag}> has no visible text or accessible name (aria-label / aria-labelledby / inner alt).`,
        mdnGuidance: 'MDN HTML Accessibility: Interactive controls require a clear accessible name for assistive technology.',
      }));
    }
  }
}

/**
 * Checks static duplicate IDs and heading skips, returning the discovered ID map.
 *
 * @param {object[]} tokens - Opening tag tokens.
 * @param {number[]} lineIndex - Line start index.
 * @param {string} file - Relative file path.
 * @param {boolean} isFullHtmlDoc - Whether the file is a standalone HTML document.
 * @param {object[]} findings - Findings output list.
 * @returns {Map<string, number>} Map of static id values to their first line number.
 */
function checkIdsAndHeadings(tokens, lineIndex, file, isFullHtmlDoc, findings) {
  const seenIds = new Map();
  let previousHeading = 0;

  for (const token of tokens) {
    const idEntry = token.attrs.get('id');
    const id = idEntry && idEntry.raw && !idEntry.dynamic ? idEntry.raw.trim() : '';
    if (id && seenIds.has(id)) {
      findings.push(createFinding({
        ruleId: 'duplicate-id',
        severity: 'Major',
        category: 'Document Structure',
        file,
        line: lineAt(lineIndex, token.offset),
        snippet: token.raw,
        message: `Duplicate static id="${id}" (first seen on line ${seenIds.get(id)}) breaks label and ARIA references.`,
        mdnGuidance: 'MDN HTML/ARIA: IDs referenced by for and aria-* relationship attributes must be unique.',
      }));
    } else if (id) {
      seenIds.set(id, lineAt(lineIndex, token.offset));
    }

    if (isFullHtmlDoc && /^h[1-6]$/.test(token.tag)) {
      const level = Number.parseInt(token.tag[1], 10);
      if (previousHeading > 0 && level > previousHeading + 1) {
        findings.push(createFinding({
          ruleId: 'heading-level-skip',
          severity: 'Minor',
          category: 'Document Structure',
          file,
          line: lineAt(lineIndex, token.offset),
          snippet: token.raw,
          message: `Heading level jumped from <h${previousHeading}> to <h${level}>.`,
          mdnGuidance: 'MDN HTML Accessibility: Reflect logical hierarchy with h1-h6 without skipping levels for styling.',
        }));
      }
      previousHeading = level;
    }
  }
  return seenIds;
}

/**
 * Checks static ID references in standalone HTML documents.
 *
 * @param {object[]} tokens - Opening tag tokens.
 * @param {Map<string, number>} seenIds - Static IDs present in the document.
 * @param {number[]} lineIndex - Line start index.
 * @param {string} file - Relative file path.
 * @param {object[]} findings - Findings output list.
 */
function checkBrokenIdRefs(tokens, seenIds, lineIndex, file, findings) {
  for (const token of tokens) {
    for (const [attrName, entry] of token.attrs.entries()) {
      if (!IDREF_ATTRS.has(attrName) || !entry.raw || entry.dynamic) {
        continue;
      }
      const single = attrName === 'for' || attrName === 'popovertarget' || attrName === 'commandfor';
      const refs = single ? [entry.raw.trim()] : entry.raw.trim().split(/\s+/);
      for (const ref of refs.filter(Boolean)) {
        if (!seenIds.has(ref)) {
          findings.push(createFinding({
            ruleId: 'broken-aria-idref',
            severity: 'Major',
            category: 'ARIA',
            file,
            line: lineAt(lineIndex, token.offset),
            snippet: token.raw,
            message: `Attribute ${attrName}="${ref}" references an id that does not exist in this document.`,
            mdnGuidance: 'MDN ARIA Relationship Attributes: ID references must resolve to existing elements.',
          }));
        }
      }
    }
  }
}

/**
 * Checks document-level structure, video tracks, IDs, headings, and IDREFs.
 *
 * @param {string} cleaned - Sanitized file source.
 * @param {object[]} tokens - Opening tag tokens.
 * @param {number[]} lineIndex - Line start index.
 * @param {string} file - Relative file path.
 * @param {object[]} findings - Findings output list.
 */
function checkDocumentLevelRules(cleaned, tokens, lineIndex, file, findings) {
  const hasHead = tokens.some((token) => token.tag === 'head');
  const hasBody = tokens.some((token) => token.tag === 'body');
  const isFullHtmlDoc = hasHead || hasBody;

  if (hasHead && !/<title\b[^>]*>[\s\S]*?\S[\s\S]*?<\/title>/i.test(cleaned)) {
    findings.push(createFinding({
      ruleId: 'doc-missing-title',
      severity: 'Major',
      category: 'Document Structure',
      file,
      line: 1,
      snippet: '<head>',
      message: 'HTML document has <head> but no non-empty <title> element.',
      mdnGuidance: 'MDN HTML Accessibility: Every page requires a meaningful, unique <title>.',
    }));
  }

  const hasMain = tokens.some((token) => {
    return token.tag === 'main' || token.attrs.get('role')?.raw?.trim().toLowerCase() === 'main';
  });
  if (hasBody && !hasMain) {
    findings.push(createFinding({
      ruleId: 'doc-missing-main',
      severity: 'Major',
      category: 'Landmarks',
      file,
      line: 1,
      snippet: '<body>',
      message: 'HTML document has <body> but no <main> landmark.',
      mdnGuidance: 'MDN WAI-ARIA Basics: Provide a native <main> landmark for primary page content.',
    }));
  }

  const firstVideo = tokens.find((token) => token.tag === 'video');
  if (firstVideo && !tokens.some((token) => token.tag === 'track')) {
    findings.push(createFinding({
      ruleId: 'media-missing-track',
      severity: 'Major',
      category: 'Images & Media',
      file,
      line: lineAt(lineIndex, firstVideo.offset),
      snippet: firstVideo.raw,
      message: '<video> element found without any <track> captions/subtitles element in this file.',
      mdnGuidance: 'MDN Accessible Multimedia: Provide WebVTT <track kind="captions" srclang="..."> for video content.',
    }));
  }

  const seenIds = checkIdsAndHeadings(tokens, lineIndex, file, isFullHtmlDoc, findings);
  if (isFullHtmlDoc) {
    checkBrokenIdRefs(tokens, seenIds, lineIndex, file, findings);
  }
}

/**
 * Scans one markup/template file's source text.
 *
 * @param {string} source - Raw file text.
 * @param {string} file - Display/relative file path.
 * @param {string} extension - Lowercased extension (e.g. ".html", ".tsx").
 * @param {object} inventory - Shared inventory accumulator.
 * @returns {object[]} Static findings for this file.
 */
export function scanMarkup(source, file, extension, inventory) {
  const cleaned = sanitizeMarkup(source, extension);
  const lineIndex = buildLineIndex(cleaned);
  const tokens = extractOpeningTags(cleaned);
  const findings = [];

  for (const token of tokens) {
    const line = lineAt(lineIndex, token.offset);
    recordTagInventory(token, inventory);
    checkSemanticsOnTag(token, file, line, findings);
    checkAriaOnTag(token, file, line, findings);
    checkFocusAndVisibility(token, file, line, findings);
  }

  checkFormControlLabels(cleaned, tokens, lineIndex, file, findings);
  checkEmptyInteractiveControls(cleaned, lineIndex, file, findings);
  checkDocumentLevelRules(cleaned, tokens, lineIndex, file, findings);
  return findings;
}

/**
 * Scans one stylesheet for unconditional focus outline removal.
 *
 * @param {string} source - Raw CSS/SCSS/Less text.
 * @param {string} file - Display/relative file path.
 * @returns {object[]} Static stylesheet findings.
 */
export function scanStylesheet(source, file) {
  const cleaned = source.replace(/\/\*[\s\S]*?\*\//g, maskPreservingLines);
  const lineIndex = buildLineIndex(cleaned);
  const findings = [];
  const blockPattern = /([^{}]*:focus(?![\w-])(?![^{}]*:focus-visible)[^{}]*)\{([^{}]*)\}/gi;

  for (const match of cleaned.matchAll(blockPattern)) {
    const body = match[2];
    if (/\boutline\s*:\s*(?:none|0(?:px|em|rem)?)\b/i.test(body)
      && !/\b(?:box-shadow|border|outline-color)\s*:/i.test(body)) {
      const leadingOffset = match[1].search(/\S/);
      const selectorOffset = match.index + (leadingOffset === -1 ? 0 : leadingOffset);
      findings.push(createFinding({
        ruleId: 'css-outline-none',
        severity: 'Major',
        category: 'Keyboard & Focus',
        file,
        line: lineAt(lineIndex, selectorOffset),
        snippet: `${match[1].trim().slice(0, 80)} { outline: none }`,
        message: 'Focus rule removes outline without a visible replacement or :focus-visible scoping.',
        mdnGuidance: 'MDN Keyboard Widgets & CSS Accessibility: Never remove focus outlines unconditionally; prefer :focus-visible.',
      }));
    }
  }
  return findings;
}

/**
 * Collects scannable file paths under a target file or directory.
 *
 * @param {string} targetPath - Absolute file or directory path.
 * @param {number} maxFiles - Maximum files to scan.
 * @returns {{ files: string[], skippedFiles: Array<{ file: string, reason: string }> }}
 */
function collectTargetFiles(targetPath, maxFiles) {
  const files = [];
  const skippedFiles = [];
  const stats = statSync(targetPath);

  if (stats.isFile()) {
    const ext = extname(targetPath).toLowerCase();
    if (MARKUP_EXTENSIONS.has(ext) || STYLE_EXTENSIONS.has(ext)) {
      files.push(targetPath);
    } else {
      skippedFiles.push({ file: targetPath, reason: `unsupported extension "${ext || '(none)'}"` });
    }
    return { files, skippedFiles };
  }

  const stack = [targetPath];
  while (stack.length > 0) {
    const current = stack.pop();
    const entries = readdirSync(current, { withFileTypes: true })
      .sort((a, b) => a.name.localeCompare(b.name));
    for (let i = entries.length - 1; i >= 0; i -= 1) {
      const entry = entries[i];
      const fullPath = join(current, entry.name);
      if (entry.isDirectory()) {
        if (!IGNORED_DIRS.has(entry.name)) {
          stack.push(fullPath);
        }
        continue;
      }
      if (!entry.isFile()) {
        continue;
      }
      const ext = extname(entry.name).toLowerCase();
      if (!MARKUP_EXTENSIONS.has(ext) && !STYLE_EXTENSIONS.has(ext)) {
        continue;
      }
      if (files.length >= maxFiles) {
        skippedFiles.push({ file: fullPath, reason: `exceeded --max-files limit (${maxFiles})` });
        continue;
      }
      files.push(fullPath);
    }
  }

  files.sort();
  return { files, skippedFiles };
}

/**
 * Scans a target file or web application directory and returns structured results.
 *
 * @param {string} rawTarget - File or directory path to audit.
 * @param {{ maxFiles?: number }} [options] - Optional scan bounds.
 * @returns {object} Structured scan report.
 * @throws {Error} If the target path does not exist.
 */
export function scanTarget(rawTarget, options = {}) {
  const target = resolve(rawTarget);
  if (!existsSync(target)) {
    throw new Error(`Target path does not exist: ${target}`);
  }
  const maxFiles = Number.isInteger(options.maxFiles) && options.maxFiles > 0
    ? options.maxFiles
    : DEFAULT_MAX_FILES;
  const baseDir = statSync(target).isDirectory() ? target : resolve(target, '..');
  const { files, skippedFiles } = collectTargetFiles(target, maxFiles);

  const inventory = {
    tags: {},
    roles: {},
    ariaAttributes: {},
    attributes: {},
  };
  const findings = [];
  let filesScanned = 0;

  for (const filePath of files) {
    const displayPath = relative(baseDir, filePath) || filePath;
    const size = statSync(filePath).size;
    if (size > MAX_FILE_BYTES) {
      skippedFiles.push({ file: displayPath, reason: `exceeds ${MAX_FILE_BYTES} byte limit` });
      continue;
    }
    const source = readFileSync(filePath, 'utf8');
    const ext = extname(filePath).toLowerCase();
    filesScanned += 1;
    if (STYLE_EXTENSIONS.has(ext)) {
      findings.push(...scanStylesheet(source, displayPath));
    } else {
      findings.push(...scanMarkup(source, displayPath, ext, inventory));
    }
  }

  const bySeverity = { Critical: 0, Major: 0, Minor: 0 };
  const byRule = {};
  for (const finding of findings) {
    increment(bySeverity, finding.severity);
    increment(byRule, finding.ruleId);
  }

  return {
    ok: true,
    target,
    filesScanned,
    skippedFiles,
    inventory,
    summary: {
      totalFindings: findings.length,
      bySeverity,
      byRule,
    },
    findings,
  };
}

/**
 * Formats a scan result as a concise Markdown summary.
 *
 * @param {object} result - Result returned by scanTarget.
 * @returns {string} Markdown text.
 */
export function formatMarkdownReport(result) {
  const lines = [
    `# Static Accessibility Scan — ${result.target}`,
    '',
    `- Files scanned: ${result.filesScanned} (skipped: ${result.skippedFiles.length})`,
    `- Findings: ${result.summary.totalFindings} `
      + `(Critical: ${result.summary.bySeverity.Critical}, `
      + `Major: ${result.summary.bySeverity.Major}, `
      + `Minor: ${result.summary.bySeverity.Minor})`,
    '',
    '## Findings',
    '',
  ];

  if (result.findings.length === 0) {
    lines.push('No static defects detected. Manual contextual and real assistive-technology checks are still required.');
    return `${lines.join('\n')}\n`;
  }

  lines.push('| Severity | Rule | File:Line | Message |');
  lines.push('| --- | --- | --- | --- |');
  for (const f of result.findings) {
    lines.push(`| ${f.severity} | \`${f.ruleId}\` | \`${f.file}:${f.line}\` | ${f.message.replace(/\|/g, '\\|')} |`);
  }
  return `${lines.join('\n')}\n`;
}

/**
 * Runs the command-line scanner.
 *
 * @param {string[]} argv - Process argv array.
 */
function main(argv) {
  const args = argv.slice(2);
  let targetPath = null;
  let jsonOutput = false;
  let maxFiles = DEFAULT_MAX_FILES;

  for (let i = 0; i < args.length; i += 1) {
    const arg = args[i];
    if (arg === '--json') {
      jsonOutput = true;
    } else if (arg === '--max-files') {
      maxFiles = Number.parseInt(args[i + 1] || '', 10);
      i += 1;
    } else if (!arg.startsWith('-') && !targetPath) {
      targetPath = arg;
    } else {
      process.stderr.write(`Usage: scan-a11y.mjs <target-path> [--json] [--max-files N]\n`);
      process.exitCode = 2;
      return;
    }
  }

  if (!targetPath) {
    process.stderr.write(`Usage: scan-a11y.mjs <target-path> [--json] [--max-files N]\n`);
    process.exitCode = 2;
    return;
  }

  try {
    const result = scanTarget(targetPath, { maxFiles });
    process.stdout.write(jsonOutput ? `${JSON.stringify(result, null, 2)}\n` : formatMarkdownReport(result));
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (jsonOutput) {
      process.stdout.write(`${JSON.stringify({ ok: false, error: message })}\n`);
    } else {
      process.stderr.write(`scan-a11y error: ${message}\n`);
    }
    process.exitCode = 1;
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main(process.argv);
}
