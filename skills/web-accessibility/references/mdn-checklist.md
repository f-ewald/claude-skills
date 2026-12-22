# MDN Web Accessibility Audit and Remediation Reference

This reference summarizes Mozilla Developer Network (MDN) guidance for auditing
an existing web application's HTML and WAI-ARIA markup and remediating missing
accessibility items safely.

## 1. Foundational principles

- **First Rule of ARIA:** Prefer a native HTML element or attribute that
  already provides the required semantics and behavior instead of repurposing
  an element with ARIA roles, states, or properties.
- **ARIA does not add behavior:** ARIA modifies only the accessibility tree
  exposed to assistive technology. It does not change DOM structure,
  focusability, or keyboard events. Custom ARIA widgets require JavaScript to
  implement equivalent keyboard handling and dynamic state synchronization.
- **No ARIA is better than bad ARIA:** Incorrect, incomplete, or mismatched
  ARIA can degrade screen-reader usability worse than plain HTML.
- **WCAG baseline:** MDN lists WCAG 2.2 as the most recent version (with 2.1
  and 2.0 still widely used and 3.0 a working draft) and cites W3C WAI's
  recommendation to use the latest version unless a contract or regulation
  requires another target.
- **Layered auditing:** Automated and static checks cannot prove accessibility
  alone. Combine static/automated scans with manual inspection, keyboard-only
  testing, real assistive technology, and user testing.

## 2. Document structure and landmarks

| Check | MDN guidance | Remediation notes |
| --- | --- | --- |
| Document language | Set valid BCP 47 `lang` on `<html>` (WCAG 3.1.1) and on passages in other languages (WCAG 3.1.2). | Never leave `lang=""` empty; empty sets language to unknown. |
| Page title | Provide a unique, descriptive `<title>` per page or route. | Update `<title>` on client-side SPA route changes. |
| Landmarks | Use `<header>`, `<nav>`, `<main>`, `<aside>`, `<footer>`, and `<search>` (`role="search"` only as fallback). | Do not duplicate implicit roles (avoid `<nav role="navigation">`, `<main role="main">`). Use landmarks sparingly to avoid screen-reader noise; label repeated landmarks with `aria-label` or `aria-labelledby`. |
| Headings | Use `<h1>`–`<h6>` to represent content hierarchy, not visual size. | Avoid skipped heading levels; style size with CSS. |
| Skip link | Place a skip link near the start of `<body>` to jump to `<main>`. | Keep it visible on keyboard focus and verify the target receives focus cleanly. |
| Source order | Keep DOM order aligned with logical reading order. | Verify manually by disabling CSS in a browser. |

## 3. Interactive controls and links

- **Actions vs navigation:** Use `<button>` for actions and `<a href="...">`
  for real navigation. Replace `<a href="#">`, `<a href="javascript:void(0)">`,
  and clickable `<div>`/`<span>` elements with native `<button>` (and update
  dependent CSS selectors).
- **Keyboard activation difference:** Native `<button>` activates on both
  `Enter` and `Space`; native `<a href>` activates on `Enter` only.
- **Accessible names:** Every button and link must expose a clear accessible
  name (visible text, `<img alt="...">`, `aria-label`, or `aria-labelledby`).
  Avoid ambiguous link text such as "click here" or "more" without context.
- **Fake buttons (last resort only):** If a non-native element cannot be
  replaced, it requires `tabindex="0"`, `role="button"`, `Enter` and `Space`
  keyboard handling, disabled-state handling, and forced-colors/focus styling.
  MDN explicitly advises using native `<button>` instead.

## 4. Forms and validation

- **Explicit labels:** Associate every `<input>`, `<select>`, and `<textarea>`
  programmatically with `<label for="id">` matching the control's `id`
  (explicit `for`/`id` also enlarges the click target). Visual proximity and
  `placeholder` text alone are insufficient.
- **Control groups:** Group related controls (radio groups, checkbox sets,
  multi-part fields) with `<fieldset>` and `<legend>`.
- **Input ergonomics:** Use semantic `type` values (`email`, `tel`, `url`,
  `number`, `search`) and `autocomplete` tokens where helpful for mobile and
  cognitive accessibility.
- **Error communication:** Connect inline errors programmatically with
  `aria-invalid="true"` and `aria-describedby` (or `aria-errormessage` when
  supported and visible), keep server-side validation alongside client
  validation, and present clear submit-time error summaries.

## 5. Images, SVG, and multimedia

- **Informative `<img>`:** Supply concise, contextual `alt` text. Omitting
  `alt` causes many screen readers to announce the image URL or filename. Avoid
  embedding readable text inside images when HTML text works.
- **Decorative `<img>`:** Use `alt=""` (or `role="presentation"` /
  `role="none"`).
- **Visible labels:** `aria-labelledby` can reference visible text as an
  accessible name.
- **Inline `<svg>`:** Hide decorative icons with `aria-hidden="true"`. Name
  informative SVGs with `role="img"` plus `<title>` (linked via
  `aria-labelledby`) or `aria-label`.
- **`<video>` and `<audio>`:** Provide WebVTT `<track kind="captions"
  srclang="...">` (plus subtitles/descriptions as needed), publish transcripts
  concurrently for audio, and verify keyboard-accessible media controls.
  *MDN caveat:* If custom controls remove the native `controls` attribute via
  JavaScript, ensure native controls remain available if script initialization
  fails before custom controls are wired.

## 6. Data tables

- Use `<table>` only for tabular data, not layout.
- Prefer `<caption>` over the deprecated `summary` attribute (`<figcaption>`
  replaces `<caption>` when the table is the sole child of `<figure>`).
- Use `<thead>`/`<tbody>`/`<tfoot>` and `<th>` for header cells. Adding
  `scope="col"` / `scope="row"` on `<th>` improves AT reliability in simple
  tables; complex multi-level tables should use explicit `id` and `headers`.

## 7. Focus, keyboard navigation, and visibility

- **`tabindex="0"`:** Adds an element to sequential Tab navigation in DOM
  source order.
- **`tabindex="-1"`:** Removes an element from sequential Tab navigation while
  still allowing focus via `element.focus()`, mouse click, and link targeting
  (do not treat it as programmatic-only).
- **Positive `tabindex` (`> 0`):** Avoid; it overrides natural source order and
  creates confusing focus jumps.
- **Composite widgets:** Use roving `tabindex` or `aria-activedescendant`
  inside composite controls (`tablist`, `menu`, `tree`, `toolbar`).
- **Visible focus:** Never strip focus outlines unconditionally (`outline:
  none` or `outline: 0`); prefer `:focus-visible` with high-contrast focus
  indicators.
- **`aria-hidden="true"` rules:**
  - Removes the element and its entire subtree from the accessibility tree
    without hiding it visually.
  - **Never** set `aria-hidden="true"` on a focusable element or an ancestor of
    a focusable element.
  - Do not add redundant `aria-hidden="true"` on elements already hidden via
    HTML `hidden`, `display: none`, or `visibility: hidden`.
  - Setting `aria-hidden="false"` on a descendant cannot undo an ancestor's
    `aria-hidden="true"`.
- **CSS hiding nuance:** `display: none` and `visibility: hidden` hide elements
  from visual display and normal screen-reader navigation, except when directly
  referenced by `aria-labelledby` or `aria-describedby` (which can still supply
  names/descriptions). Use visually-hidden CSS utility classes when text must
  remain readable by screen readers.
- **`role="presentation"` / `role="none"`:** Strips an element's semantics
  while keeping its text content exposed. `aria-label` and `aria-labelledby`
  are disallowed on `presentation`/`none`.

## 8. Dialogs, popovers, and `inert`

- Prefer native `<dialog>` opened with `.showModal()` (which automatically
  makes the rest of the page inert) or `.show()` for non-modal dialogs.
- **Never** put `tabindex` on `<dialog>` itself (explicit MDN warning).
- Every `<dialog>` needs a close mechanism that works without a physical
  keyboard (visible close `<button>`, `<form method="dialog">`, or light
  dismiss when appropriate), initial focus inside the dialog, and focus return
  on close.
- Use the HTML `inert` attribute for non-interactive or offscreen background
  sections (blocks clicks, focus, selection, find-in-page, and accessibility
  tree exposure); use `disabled` for single controls, and provide clear visual
  cues for inert visible regions.

## 9. WAI-ARIA role and attribute catalog (MDN Reference)

### Forbidden abstract roles (never use in markup)

`command`, `composite`, `input`, `landmark`, `range`, `roletype`, `section`,
`sectionhead`, `select`, `structure`, `widget`, `window`.

### Avoidable roles (prefer native HTML)

- Document structure: `article` (`<article>`), `cell` (`<td>`), `columnheader`
  (`<th scope="col">`), `definition` (`<dfn>`), `figure` (`<figure>`),
  `heading` (`<h1>`–`<h6>`), `img` (`<img>`/`<picture>`), `list`
  (`<ul>`/`<ol>`), `listitem` (`<li>`), `meter` (`<meter>`), `row` (`<tr>`),
  `rowgroup` (`<thead>`/`<tbody>`/`<tfoot>`), `rowheader` (`<th scope="row">`),
  `sectionfooter` (`<footer>`), `sectionheader` (`<header>`), `separator`
  (`<hr>` when non-focusable), `table` (`<table>`), `term` (`<dfn>`).
- Widgets: `button` (`<button>`), `checkbox` (`<input type="checkbox">`),
  `link` (`<a href>`), `option` (`<option>`), `progressbar` (`<progress>`),
  `radio` (`<input type="radio">`), `textbox` (`<input>`/`<textarea>`).
- Landmarks: do not duplicate implicit roles on `<header>`, `<nav>`, `<main>`,
  `<aside>`, `<footer>`, `<form>`, `<search>`, or named `<section>`.

### Valid ARIA roles without direct native equivalents

- Structure: `toolbar`, `tooltip`, `feed`, `math`, `note`, `presentation`/`none`
- Widgets: `scrollbar`, `searchbox`, `separator` (when focusable), `slider`,
  `spinbutton`, `switch`, `tab`, `tabpanel`, `treeitem`, `combobox`, `menu`,
  `menubar`, `tablist`, `tree`, `treegrid`
- Live regions: `alert`, `log`, `marquee`, `status`, `timer`
- Windows: `alertdialog`, `dialog`

### Live regions (runtime behavior)

- `aria-live` defaults to `off` (changes may still be announced when focus is
  inside the element). Use `polite` by default; reserve `assertive` for
  critical, time-sensitive interruptions.
- Configure `aria-atomic` (default `false`) and `aria-relevant` (default
  `"additions text"`) deliberately.
- Establish live regions empty in initial markup before updating them.
- Do not combine `role="alert"` with explicit `aria-live` (causes VoiceOver iOS
  double-speaking). Test dynamically injected `role="alert"` on real AT because
  MDN pages note inconsistent support when injecting pre-populated alerts.

### Valid WAI-ARIA attribute categories

- **Widget:** `aria-autocomplete`, `aria-checked`, `aria-disabled`,
  `aria-errormessage`, `aria-expanded`, `aria-haspopup`, `aria-hidden`,
  `aria-invalid`, `aria-label`, `aria-level`, `aria-modal`, `aria-multiline`,
  `aria-multiselectable`, `aria-orientation`, `aria-placeholder`,
  `aria-pressed`, `aria-readonly`, `aria-required`, `aria-selected`,
  `aria-sort`, `aria-valuemax`, `aria-valuemin`, `aria-valuenow`,
  `aria-valuetext`.
- **Live region:** `aria-atomic`, `aria-busy`, `aria-live`, `aria-relevant`.
- **Relationship:** `aria-activedescendant`, `aria-colcount`, `aria-colindex`,
  `aria-colspan`, `aria-controls`, `aria-describedby`, `aria-description`,
  `aria-details`, `aria-errormessage`, `aria-flowto`, `aria-labelledby`,
  `aria-owns`, `aria-posinset`, `aria-rowcount`, `aria-rowindex`,
  `aria-rowspan`, `aria-setsize`.
- **Other global/structural:** `aria-current`, `aria-keyshortcuts`,
  `aria-roledescription`, `aria-braillelabel`, `aria-brailleroledescription`,
  `aria-colindextext`, `aria-rowindextext` (plus deprecated drag-and-drop
  `aria-dropeffect`, `aria-grabbed` which should be flagged for review).

## 10. Runtime, visual, and assistive-technology checks

Static scans cannot verify these MDN-recommended checks — always include them
in the report's manual verification checklist:

- **Automated browser/CI tools (only approved/installed):** `axe`, WAVE,
  Firefox Accessibility Inspector, ANDI, Lighthouse.
- **Real screen readers:** JAWS, NVDA, VoiceOver (macOS/iOS), TalkBack
  (Android), Orca, ChromeVox. Emulators and proxy AT are insufficient.
- **Keyboard walkthrough:** Complete core journeys with `Tab`, `Shift+Tab`,
  `Enter`, `Space`, `Escape`, and arrow keys; verify zero keyboard traps and
  visible focus at every step.
- **Visual and personalization:** Text contrast (4.5:1 normal text; 3:1 link vs
  surrounding text; never color alone), CSS `forced-colors` mode,
  `prefers-reduced-motion`, browser zoom (200%+) without horizontal clipping,
  and touch target operability.

## Primary MDN sources

- <https://developer.mozilla.org/en-US/docs/Web/Accessibility>
- <https://developer.mozilla.org/en-US/docs/Learn_web_development/Core/Accessibility/HTML>
- <https://developer.mozilla.org/en-US/docs/Learn_web_development/Core/Accessibility/WAI-ARIA_basics>
- <https://developer.mozilla.org/en-US/docs/Learn_web_development/Core/Accessibility/Multimedia>
- <https://developer.mozilla.org/en-US/docs/Learn_web_development/Core/Accessibility/CSS_and_JavaScript>
- <https://developer.mozilla.org/en-US/docs/Learn_web_development/Core/Accessibility/Tooling>
- <https://developer.mozilla.org/en-US/docs/Web/Accessibility/ARIA>
- <https://developer.mozilla.org/en-US/docs/Web/Accessibility/ARIA/Reference/Roles>
- <https://developer.mozilla.org/en-US/docs/Web/Accessibility/ARIA/Reference/Attributes>
- <https://developer.mozilla.org/en-US/docs/Web/Accessibility/ARIA/Reference/Attributes/aria-hidden>
- <https://developer.mozilla.org/en-US/docs/Web/Accessibility/ARIA/Guides/Live_regions>
- <https://developer.mozilla.org/en-US/docs/Web/Accessibility/Guides/Keyboard-navigable_JavaScript_widgets>
- <https://developer.mozilla.org/en-US/docs/Web/Accessibility/Guides/Understanding_WCAG>
- <https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Elements/dialog>
- <https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Global_attributes/inert>
- <https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Global_attributes/lang>
- <https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Global_attributes/tabindex>
