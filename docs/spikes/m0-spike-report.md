# M0 spike report — the non-AI rich-text editor

- **Date:** 2026-11-29, measured between 23:01 and 23:24 CET, on `main` after commit `de3d0e5`.
- **Question** ([plan](../context/plan.md#m0--spike-one-week)): should `core` build on ProseMirror directly, or on the MIT core of Tiptap (`@tiptap/core`, `@tiptap/pm`)?
- **Outcome:** under the decision rule accepted with [ADR 0001](../decisions/0001-foundations.md), **ProseMirror directly**. The Tiptap variant needs **23.9 % less code**, below the 30 % threshold. [ADR 0002](../decisions/0002-editing-foundation.md) proposed this outcome; the maintainer **accepted** it on 2026-11-30 at 00:03 CET.
- **Not yet done:** the manual checks, reduced on 2026-11-30 at 00:03 to a [workstation checklist](#manual-checklist-for-the-maintainer) (Chrome DevTools device mode, keyboard only, dead keys and a desktop IME, real paste, a screen reader if available). The maintainer runs it; it does not block the start of M1 but is required before M1 exits. Real phones and their virtual keyboards are no longer required (accepted residual risk, see the checklist).

This report records measurements and automated results only. The automated checks run on an in-process DOM, so they do not prove behaviour in a browser or on a device.

## Method

- **Two variants, one feature set**: [`spikes/prosemirror-direct/`](../../spikes/prosemirror-direct/README.md) and [`spikes/tiptap-core/`](../../spikes/tiptap-core/README.md). Both are private workspaces, never published, under CeCILL-C, written in TypeScript against the plain DOM (no Vue).
  - Both expose the same surface (`spikes/shared/contract.ts`): `getJSON`, `setJSON`, `getMarkdown`, `setMarkdown`, `run(command)`, `setLink`, `insertFigure`, `select`, `destroy` and the ProseMirror `view`.
- **One behavioural suite for both** ([`spikes/shared/suite.ts`](../../spikes/shared/suite.ts), 95 tests per variant). It reads only the rendered DOM, the JSON and the Markdown, never the internals of a variant. The fixtures (hostile URLs, hostile paste, a Markdown sample) are shared.
- **Same behaviour, not same defaults.** Wherever Tiptap's extensions behave differently by default, the Tiptap variant was configured or extended to match the feature set; that adaptation code is counted.
- **Measurements**: `scripts/ci-local.sh spikes` (offline, pinned Bun image) runs `scripts/spike-metrics.ts`, which:
  - counts code lines, without blank and comment lines, per file and per feature (`// feature: <name>` markers in the sources), after Biome formatting (line width 100);
  - follows each variant's runtime dependency closure in `bun.lock` and reads each installed package's declared licence;
  - builds the library entry (`src/index.ts`, ESM) and the demo page (IIFE) with the Bun 1.4.5 bundler (MIT, `--minify --target=browser`), and compresses them with `node:zlib` gzip level 9.
- **Feature set** (plan items 1 to 9): headings 1 to 3, paragraphs, bullet and ordered lists, blockquote; strong, emphasis and links on an allow-list; a figure (image, required alternative text, plain-text caption) with a node view and a Markdown mapping; cleaned paste; undo and redo; canonical JSON with validation and a Markdown round trip; keymap, input rules and leaving the figure; no programmatic change during an IME composition; a named multi-line textbox and a labelled alternative-text field.

## Results

### Measurements

| Measure | ProseMirror directly | Tiptap core | Tiptap vs ProseMirror |
|---|---|---|---|
| **Code lines we wrote** (`src/`, no tests, no demo) | **485** | **369** | **−23.9 %** |
| of which structure (headings, paragraphs, lists, quote) | 61 | 18 | −70.5 % |
| of which inline formatting and links (with URL validation) | 37 | 25 | −32.4 % |
| of which keyboard (keymap, input rules) | 42 | 0 | −100 % |
| of which Markdown | 62 | 27 | −56.5 % |
| of which figure (schema, node view, commands, Markdown mapping, image URL) | 143 | 165 | +15.4 % |
| of which canonical JSON and validation | 23 | 20 | −13.0 % |
| of which IME composition guard | 25 | 25 | 0 |
| of which undo and redo wiring | 3 | 3 | 0 |
| of which accessibility attributes | 2 | 4 | +2 lines |
| of which assembly (imports, editor factory, public surface) | 87 | 82 | −5.7 % |
| of which paste cleaning | 0 | 0 | parse rules only, counted with their nodes |
| Direct runtime dependencies | 12 | 13 | +1 |
| Runtime packages (whole closure) | 22 | 31 | +9 |
| Library bundle, minified | 350,326 B | 459,547 B | +31.2 % |
| Library bundle, minified + gzip -9 | **119,506 B** | **144,918 B** | **+21.3 %** |
| Demo bundle, minified + gzip -9 | 120,674 B | 146,180 B | +21.1 % |
| Shared suite | 95 / 95 pass | 95 / 95 pass | same tests |
| Line and branch coverage of `src/` (Vitest, v8) | 98.5 % / 89.9 % | 97.4 % / 83.7 % | informative, not a gate |

Files: ProseMirror directly — `commands.ts` 109, `markdown.ts` 96, `schema.ts` 85, `figure.ts` 77, `editor.ts` 57, `composition.ts` 25, `json.ts` 17, `urls.ts` 15, `index.ts` 4. Tiptap core — `figure.ts` 150, `extensions.ts` 94, `editor.ts` 67, `composition.ts` 25, `json.ts` 15, `urls.ts` 15, `index.ts` 3.

Sensitivity: without the three files that are identical in both variants (`urls.ts`, `composition.ts`, `json.ts`), the counts are 428 and 314, that is **−26.6 %**, still below 30 %. The attribution of lines to features is a judgement (markers placed by hand); the totals are not.

### Dependencies and licences

- **ProseMirror directly**: 12 direct, 22 in the closure: 20 MIT, `entities` 8.1.0 (BSD-2-Clause) and `argparse` 3.0.4 (`PSF-2.0`, the named exception). `argparse` is required only by `bin/markdown-it.mjs`: no other file of `markdown-it` 15.0.3 references it, and it is not in the bundle.
- **Tiptap core**: 13 direct, 31 in the closure, all MIT. `@tiptap/pm` pulls `prosemirror-tables`, `prosemirror-changeset` and `prosemirror-dropcursor`, which the feature set does not use. Markdown goes through `marked` 17.0.6, so there is no `argparse`.
- **Test DOM**: `happy-dom` 21.0.4 (development only) adds 7 packages, all allowed: `ws` 8.23.1, `entities` 7.0.1, `whatwg-mimetype` 3.0.0, `buffer-image-size` 0.6.4, `@types/ws` 8.18.2 and `@types/whatwg-mimetype` 3.0.2; `@types/node` is shared at 22.20.7.
- **Whole tree**: `scripts/check-licences.ts` reports 131 installed packages and 0 violations. No `@tiptap-pro/*` package, no private registry, no `.npmrc`.
- **Bundles**: neither library bundle contains `fetch`, `XMLHttpRequest`, `WebSocket`, `EventSource` or `sendBeacon`. The Tiptap bundle contains a `window.open` call (the link extension's click handler, disabled by configuration but still bundled).

Versions and licences were re-verified on the npm registry on 2026-11-29 at 23:01 CET ([table](#versions-and-licences-verified)).

### Behaviour (automated, happy-dom, both variants)

| Plan item | Result, both variants |
|---|---|
| 1. Text structure | Each block command toggles on and off; a list switches between bullet and ordered |
| 2. Inline formatting and links | Strong and emphasis on the selection. Links accept `http`, `https`, `mailto` and relative URLs; they refuse 10 hostile URLs (`javascript:` in any case, with leading spaces, a tab, a newline or a NUL; `vbscript:`; `data:text/html`; `file:`; empty) |
| 3. Figure | Inserted with a caption; refused without alternative text or with a `javascript:` or `data:text/html` source; raster `data:` images accepted. The alternative-text field updates the document and refuses an empty value (`aria-invalid="true"`). Enter in the caption continues in a new paragraph after the figure |
| 4. Cleaned paste | Five hostile fixtures (scripts and event handlers, unsafe links, a Word document, a Google Docs fragment, a web page): no forbidden element, no `on*` attribute and no unsafe URL in the DOM or the JSON. Word headings, bold and italic are kept; the Google Docs wrapper does not make everything bold; images without alternative text are dropped |
| 5. Undo and redo | One undo step reverses each of the 11 changes of the set, and redo restores it; loading a document is not an undoable step |
| 6. Serialisation | Load then save gives identical JSON. Six invalid documents (unknown node, empty alternative text, unsafe image source, unsafe link, heading level 7, text directly in the document) and five non-documents throw an `InvalidDocumentError` and leave the editor unchanged. Markdown export then import gives the same document, including escaped characters, link titles and captions with quotes |
| 7. Keyboard | All 9 formatting shortcuts, undo (`Mod-z`) and redo (`Mod-Shift-z`, `Mod-y`); Enter, Tab and Shift-Tab in lists; 11 input rules; Backspace right after an input rule undoes it |
| 8. IME | See below. Mobile virtual keyboards: **not measured** |
| 9. Accessibility | `role="textbox"`, `aria-multiline="true"`, `aria-label` from the application; the figure's image carries its `alt`; its field has `aria-label` "Alternative text (required)" and `aria-required="true"`. Screen readers: **not measured** |

**Simulated composition** (synthetic `compositionstart` and `compositionend` events): during the composition, `view.composing` is true; bold, link, figure insertion, `setJSON` and `setMarkdown` return `queued`; a `Mod-i` key press and an Enter flagged `isComposing` change nothing; the input-rule handler declines; **no transaction is dispatched** (the test counts calls to `view.dispatch`) and the JSON is unchanged. After `compositionend`, the queued changes run in order. An invalid document is still refused at once.

Limits of this simulation: happy-dom performs no real composition, so ProseMirror's reading of composed text from the DOM, Android's `beforeinput` behaviour, iOS selection in the caption and the timing of real `compositionend` events are not exercised. Both variants share the same guard and rely on ProseMirror for the rest, so the simulation cannot separate them.

### Markdown

- **Choice.** ProseMirror directly: `prosemirror-markdown` 1.14.0 (`markdown-it` 15, CommonMark preset, raw HTML off). Tiptap core: `@tiptap/markdown` 3.35.1 (`marked` 17), chosen because it is the idiomatic Tiptap path and so measures what Tiptap brings; using `prosemirror-markdown` there too would have measured ProseMirror twice.
- **Figure mapping**: a paragraph that holds only an image, `![alt](src "caption")`, is a figure; an image without alternative text or with an unsafe source is dropped.
- **Documented losses, both variants**: heading levels 4 to 6 become level 3; inline code becomes plain text; a hard break becomes a space; a horizontal rule is dropped; images inside text are dropped.
- **Differences outside the set**: ProseMirror directly turns a code block into a paragraph and keeps raw HTML, strikethrough and tables as literal text. Tiptap core **drops fenced code blocks and tables with their text**, parses raw HTML through the schema (`<b>` becomes strong; event handlers are dropped) and drops the strikethrough markers. Matching ProseMirror's "no text lost" behaviour would need one fallback per block token in the Tiptap variant.
- **Weight** (ad hoc bundles of temporary entry files, same bundler and compression, not committed): the ProseMirror variant without its Markdown module weighs 72,228 B, so Markdown adds about 47 KB to the 119,506 B library; `prosemirror-markdown`, `markdown-it` and `prosemirror-model` alone weigh 56,169 B.

### Problems found

1. **`toJSON` shares live attributes** (both variants). ProseMirror's `Node.toJSON` returns the node's own `attrs` objects, so a host that edits the returned JSON mutates the live document. The spike returns a copy (`structuredClone`); a test caught it.
2. **Tiptap accepts `javascript:` links from Markdown**: `marked` does not filter link protocols and the link extension's Markdown parser does not call `isAllowedUri`. The variant overrides the parser; the JSON validator would otherwise refuse the whole import.
3. **Tiptap loses text from Markdown** that has no matching extension: inline code (fixed in the variant by a fallback), code blocks and tables (not fixed, outside the set).
4. **Tiptap's `setContent` is undoable**; both variants load a document by creating a new state, so that undo cannot return to the previous document.
5. **Figure node view semantics**: ProseMirror needs a dedicated content element, so the editing view renders `figure > img + div[contenteditable=false] > input` and `div > figcaption`. The saved HTML is `figure > img + figcaption`. Whether screen readers still name the figure by its caption in the editing view must be checked by hand.
6. **Markdown image alternative text**: `markdown-it` keeps the escapes in the image token's `content`; the variant reads the text of its children. `marked` unescapes only brackets, so the Tiptap variant escapes only brackets.
7. **happy-dom lacks `CSSStyleSheet.rules`**, which ProseMirror's clipboard parser reads; the test DOM adds it as an alias of `cssRules` (`spikes/shared/dom.ts`).
8. **Licence check gap**: `bun pm licenses --json` lists one entry per package name, so a second installed version (`entities` 7.0.1 for happy-dom, 8.1.0 for `markdown-it`) is not read by `scripts/check-licences.ts`. Both versions were verified on the registry (BSD-2-Clause). The check should read every installed `name@version` (follow-up for M1).
9. **Bun's isolated linker** stores packages under `node_modules/.bun/<name>@<version>[+hash]`; the measurement script reads licences there.

### Spike exit criteria

| Criterion ([plan](../context/plan.md#m0--spike-one-week)) | State |
|---|---|
| Both variants implement items 1 to 9, or the gaps are stated | Met for the automated part; item 8 (mobile) and the screen-reader part of item 9 need the manual checks |
| Identical JSON after load and save; Markdown round trip or documented loss | Met |
| One undo step per command, redo restores it | Met (11 changes) |
| Hostile paste yields no raw HTML, script, handler or unsafe protocol | Met (5 fixtures, DOM and JSON) |
| Automated composition tests pass on both; manual checks recorded (since 2026-11-30, 00:03: the workstation checklist) | Automated: met. **Workstation checklist: pending**, required before M1 exits |
| Every feature usable with the keyboard alone | Shortcuts, lists, input rules and leaving the caption: automated. **Moving into the figure with the arrows and reaching the alternative-text field: workstation checklist, pending** |
| Both trees pass the licence check with only the `argparse` exception, no `@tiptap-pro/*` | Met (`argparse` only in the ProseMirror variant) |
| Measurements recorded, ADR 0002 written and submitted | Met; ADR 0002 **accepted** on 2026-11-30 at 00:03 |

### Decision rule

Prefer ProseMirror directly unless the Tiptap variant needs at least 30 % less code for the same feature set **and** passes the same IME, mobile and accessibility checks **and** brings no dependency outside the allow-list.

- Code: −23.9 % (−26.6 % without the identical files). **The first condition fails.**
- IME and accessibility: identical automated results; mobile and screen readers not measured for either.
- Dependencies: the Tiptap variant brings none outside the allow-list (and no `argparse`).

The rule therefore selects **ProseMirror directly**. The Tiptap savings come from the standard nodes and marks (structure, keyboard, Markdown); the custom block cost more with Tiptap (figure +15 %), and generic and host-defined blocks are what belisama is for.

### Re-estimate (judgement, not measurement)

For one developer, on ProseMirror directly, after this spike: M1 `core` 2.5 to 3.5 weeks (the spike already covers the schema, commands, keymap, input rules, paste, JSON and Markdown; the extension API, the headless slash menu, HTML output and packaging remain); M2 `blocks` 1 to 1.5 weeks (the figure is prototyped); M3 `vue` 1 to 2 weeks of adapter work, not counting the time the maintainer spends learning Vue. With the week of M0, the MVP (M0 to M3) is about **5.5 to 8 weeks**; M4 stays at report E's 4 to 7 weeks; M5 is not estimated. ADR 0002 proposes the revised abandonment bound.

## Not measured

- Real mobile devices (iOS Safari, Android Chrome) and their virtual keyboards. Since 2026-11-30 (00:03) this is no longer a requirement: accepted residual risk, see the [checklist](#manual-checklist-for-the-maintainer).
- Real input methods (for example French dead keys, or a Japanese or Chinese IME on desktop). Mobile keyboards (Gboard, iOS kana) are no longer in scope.
- Screen readers (NVDA, Orca, VoiceOver, TalkBack) and the accessible name of the figure in the editing view.
- Arrow-key movement into and out of the figure, gap cursor, focus order of the alternative-text field: they need a real layout engine.
- Pasting from a real clipboard (the fixtures are hand-written HTML in the style of Word, Google Docs and a web page).
- Performance on long documents, and the time spent writing each variant (both were written by an agent in one session, which says nothing about human effort).
- jsdom and linkedom were not installed: the choice of happy-dom rests on its verified licences and its support of `Selection`, `MutationObserver`, `CompositionEvent` and `DOMParser`; jsdom 31.0.1 (MIT) declares 18 dependencies whose licences were not checked, and linkedom 0.18.15 (ISC) is not known to provide the selection API that `prosemirror-view` uses.

## Manual checklist for the maintainer

> **Moved on 2026-11-30 at 10:45 CET** (M1-T12). The spike code was removed (decision D-11; last commit with it: `6fc5814`), so the `scripts/ci-local.sh spikes` stage and its demo pages no longer exist. This checklist now runs on the M1 demo page, with the figure checks moved to M2: see the [M1 report, manual checks](../reports/m1-report.md#manual-checks-for-the-maintainer). The text below is kept as it was.

> **Amended on 2026-11-30 at 00:03 CET** (maintainer's decision). "Mobile" now means a **mobile-first, responsive design**, checked from a workstation with the device mode of Chrome DevTools. The manual checks are reduced to the workstation checklist below. The maintainer runs it; it does **not** block the start of M1 but is **required before M1 exits** ([plan](../context/plan.md#m0--foundations)). The earlier checks on real iOS and Android devices are withdrawn.

**Limit of the emulation.** Chrome DevTools device mode emulates the **screen size**, the **device pixel ratio**, **touch input** and the **user agent**. It still runs desktop Chrome (Blink), not iOS Safari (WebKit), and it does **not** reproduce real virtual keyboards, autocorrect, word prediction or the iOS selection handles. That behaviour is no longer a requirement nor an exit condition: it is an **accepted residual risk**, re-examined if the editor really writes on a phone (optional M4 item).

Build and serve the demos without outgoing network (each page has a Content-Security-Policy that blocks every remote request):

```sh
scripts/ci-local.sh spikes                                   # builds dist/spikes/<variant>/
python3 -m http.server 8000 --bind 127.0.0.1 --directory dist/spikes
# http://127.0.0.1:8000/prosemirror-direct/   (the variant chosen by ADR 0002)
# http://127.0.0.1:8000/tiptap-core/          (optional, for comparison)
```

Check the `prosemirror-direct` demo (the Tiptap variant is optional now that ADR 0002 is accepted). For each check, record the date, OS, browser and version, viewport size, input method or screen reader, variant, result and notes:

1. **Narrow and wide viewports** (Chrome DevTools, device mode, touch on), at **360 × 800**, **768 × 1024** and **1280 × 800** CSS pixels: the page reflows with no horizontal scrolling, including after typing a long URL in a paragraph; a tap places the caret; a long press selects a word; the toolbar buttons, the figure and its alternative-text field stay reachable and usable by touch; nothing needs a drag.
2. **Keyboard only**: Tab into the editor; type; use every shortcut shown in the button titles; Enter, Tab and Shift-Tab in a list; arrows into and out of the figure caption; reach the alternative-text field, change it, try an empty value, come back to the text; focus is never lost or trapped.
3. **Accents and composition**: type French text with **dead keys** (for example `^` then `e`, and Option-e then `e` on macOS, which runs a composition in Chrome and Safari) in a paragraph, a list item and the caption: no lost, doubled or misplaced character. If a desktop IME is available (for example a Japanese or Chinese input method), compose with it too. Press "Bold in 3 s", start composing before it fires: the status shows `queued`, the composed text stays intact and bold applies after the composition ends.
4. **Real paste** from Word (or LibreOffice Writer), from Google Docs and from a web page: structure kept, no script or event handler, unsafe links removed.
5. **Screen reader, if available** (VoiceOver, NVDA or Orca): the editor is announced as "Article body", editable, multi-line; the figure with its image's alternative text and its caption; the field as "Alternative text (required)", required, and invalid when empty; the status line after a toolbar button.

## Versions and licences verified

Each version below was read on 2026-11-29 at 23:01 CET with `curl -s https://registry.npmjs.org/<package>/<version>` (fields `version`, `license`, `dependencies`); all are the versions resolved in `bun.lock`. The `license` field is the publisher's declaration.

| Package | Version | Licence | Used by |
|---|---|---|---|
| `prosemirror-model` | 1.25.13 | MIT | both |
| `prosemirror-state` | 1.4.4 | MIT | both |
| `prosemirror-view` | 1.44.0 | MIT | both |
| `prosemirror-transform` | 1.12.7 | MIT | both |
| `prosemirror-commands` | 1.7.2 | MIT | both |
| `prosemirror-history` | 1.5.2 | MIT | both |
| `prosemirror-keymap` | 1.2.3 | MIT | both |
| `prosemirror-inputrules` | 1.7.0 | MIT | both |
| `prosemirror-schema-list` | 1.6.1 | MIT | both |
| `prosemirror-gapcursor` | 1.4.1 | MIT | both |
| `prosemirror-schema-basic` | 1.2.5 | MIT | ProseMirror directly |
| `prosemirror-markdown` | 1.14.0 | MIT | ProseMirror directly |
| `markdown-it` | 15.0.3 | MIT | ProseMirror directly |
| `argparse` | 3.0.4 | PSF-2.0 (named exception) | ProseMirror directly, via `markdown-it`'s `bin` only |
| `entities` | 8.1.0 | BSD-2-Clause | ProseMirror directly |
| `linkify-it` 6.1.0, `mdurl` 2.1.0, `punycode.js` 2.3.1, `uc.micro` 3.0.0 | — | MIT | ProseMirror directly |
| `orderedmap` 2.1.1, `rope-sequence` 1.3.4, `w3c-keyname` 2.2.8 | — | MIT | both |
| `@tiptap/core`, `@tiptap/pm` | 3.35.1 | MIT | Tiptap core |
| `@tiptap/extension-document`, `-paragraph`, `-text`, `-heading`, `-bold`, `-italic`, `-blockquote`, `-list`, `@tiptap/extensions` | 3.35.1 | MIT | Tiptap core |
| `@tiptap/extension-link` | 3.35.1 | MIT | Tiptap core (with `linkifyjs` 4.4.0, MIT) |
| `@tiptap/markdown` | 3.35.1 | MIT | Tiptap core (with `marked` 17.0.6, MIT) |
| `prosemirror-tables` 1.8.5, `prosemirror-changeset` 2.4.6, `prosemirror-dropcursor` 1.8.4 | — | MIT | Tiptap core, via `@tiptap/pm` |
| `happy-dom` | 21.0.4 | MIT | tests of both |
| `ws` 8.23.1, `whatwg-mimetype` 3.0.0, `buffer-image-size` 0.6.4, `@types/ws` 8.18.2, `@types/whatwg-mimetype` 3.0.2 | — | MIT | tests, via `happy-dom` |
| `entities` | 7.0.1 | BSD-2-Clause | tests, via `happy-dom` |

## Reproduce

```sh
scripts/ci-local.sh all      # gates, including both spike test suites on Bun and on Node
scripts/ci-local.sh spikes   # measurements (printed, and dist/spikes/metrics.json) and demo builds
```
