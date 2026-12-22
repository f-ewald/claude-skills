<!--
Web accessibility audit report template.
Replace every placeholder and remove guidance comments before writing.
Confirm before overwriting an existing output file.
-->

# Web Accessibility Audit Report — {Application Name}

Created — {YYYY-MM-DD}
Target baseline — {WCAG 2.2 Level AA / MDN HTML & WAI-ARIA guidance (or user-specified target)}
Audit state — {Static + Contextual Review | Static + Contextual + Existing Local Tests}
Application files modified — {None (read-only audit) | N files after remediation}

## Executive Summary

- **Overall status:** {Concise summary of current accessibility posture.}
- **Static/Code Verified findings:** {Critical: N, Major: N, Minor: N}
- **Contextual review items (human input needed):** {N}
- **Runtime / Assistive Technology checks remaining:** {N}
- **Conformance boundary:** Static and source-level review cannot prove full
  WCAG conformance. Rendered browser, keyboard, visual, and real
  assistive-technology testing are still required.

## Audit Scope & Method

- **Target path:** `{path}`
- **Detected stack:** {HTML / React / Vue / Svelte / Angular / CSS / etc.}
- **Files scanned:** {count} (skipped: {count and reason})
- **Tools run:**
  - Bundled static scanner (`scripts/scan-a11y.mjs`)
  - {Existing local repository linters/tests run, or "None configured"}
- **Exclusions & limitations:** {Generated bundles, third-party embeds, dynamic
  runtime states not visible statically, etc.}

## Accessibility Tag & ARIA Inventory

### Document & Semantic Landmarks

| Tag / Feature | Count | Notes |
| --- | ---: | --- |
| `<html>` / `lang` | {n} / {n} | {Missing or valid BCP 47 summary} |
| `<title>` | {n} | {Notes} |
| `<header>` / `<nav>` / `<main>` | {n} / {n} / {n} | {Notes} |
| `<aside>` / `<footer>` / `<search>` | {n} / {n} / {n} | {Notes} |
| `<h1>`–`<h6>` | {counts} | {Hierarchy notes} |
| `<dialog>` / `inert` | {n} / {n} | {Notes} |

### Interactive, Form, Media, & Table Elements

| Tag / Attribute | Count | Notes |
| --- | ---: | --- |
| `<button>` / `<a>` | {n} / {n} | {Notes} |
| `<form>` / `<label>` / `<fieldset>` / `<legend>` | {n} / {n} / {n} / {n} | {Notes} |
| `<input>` / `<select>` / `<textarea>` | {n} / {n} / {n} | {Notes} |
| `<img>` / `alt` / `<svg>` | {n} / {n} / {n} | {Notes} |
| `<video>` / `<audio>` / `<track>` | {n} / {n} / {n} | {Notes} |
| `<table>` / `<caption>` / `<th>` | {n} / {n} / {n} | {Notes} |
| `tabindex` | {n} | {Breakdown of `0`, `-1`, and `> 0`} |

### WAI-ARIA Roles & Attributes Found

- **Roles:** `{role: count, ...}` (or None)
- **ARIA attributes:** `{aria-*: count, ...}` (or None)

## Findings

### Critical

| # | Category | File:Line | Evidence | MDN / WCAG Guidance | Verification State | Proposed Native-First Fix |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | {Category} | `{file:line}` | {Exact element/attribute} | {MDN rule & WCAG SC} | Static/Code Verified | {Concrete fix} |

### Major

| # | Category | File:Line | Evidence | MDN / WCAG Guidance | Verification State | Proposed Native-First Fix |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | {Category} | `{file:line}` | {Exact element/attribute} | {MDN rule & WCAG SC} | {State} | {Concrete fix} |

### Minor

| # | Category | File:Line | Evidence | MDN / WCAG Guidance | Verification State | Proposed Native-First Fix |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | {Category} | `{file:line}` | {Exact element/attribute} | {MDN rule & WCAG SC} | {State} | {Concrete fix} |

### Contextual Review Items (Requires Human Copy or UX Decision)

| # | File:Line | Element / Context | Question for Owner |
| --- | --- | --- | --- |
| 1 | `{file:line}` | {Element} | {e.g., Is this image decorative (`alt=""`) or informative? If informative, what exact `alt` text should be used?} |

## Runtime & Assistive Technology Verification Checklist

- [ ] **CSS-disabled reading order:** Disable styles in a browser and confirm
  logical source order.
- [ ] **Keyboard-only journeys:** Walk every core user flow with `Tab`,
  `Shift+Tab`, `Enter`, `Space`, `Escape`, and arrow keys; confirm visible
  focus and zero keyboard traps.
- [ ] **Real screen-reader testing:** Test rendered journeys on target AT
  (NVDA/JAWS on Windows, VoiceOver on macOS/iOS, TalkBack on Android, Orca or
  ChromeVox as applicable), especially live regions, dialogs, and custom
  widgets.
- [ ] **Visual & personalization:** Verify text contrast (4.5:1 text; 3:1 link
  vs surrounding text; never color alone), `forced-colors` mode,
  `prefers-reduced-motion`, 200%+ zoom, and mobile touch targets.
- [ ] **Dynamic error & media states:** Test form error summaries, modal focus
  entry/return, and media caption/control operability.

## Proposed Remediation Plan (Next Step)

1. **Interactive controls & native semantics:** {Items}
2. **Document structure & landmarks:** {Items}
3. **Forms, labels, images, tables, & media:** {Items}
4. **ARIA cleanup, dialogs, focus, & live regions:** {Items}
5. **Items awaiting user copy/decisions:** {Items}

## Remediation Results (After Approval)

<!-- Complete this section only after Phase 6 remediation finishes. -->

- **Before / After static findings:** {Before -> After}
- **Validation commands run:** {Commands and outcomes}
- **Remaining open items:** {Any skipped, user-blocked, or runtime-only items}
