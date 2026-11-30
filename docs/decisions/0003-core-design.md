# ADR 0003 — Design of the M1 core

- **Status:** **Accepted** on 2026-11-30 at 01:01 CET, by the agent under the maintainer's standing rule of 01:00 (questions that the best experts of the fields involved can answer are settled without asking him; open to his veto). Proposed at 00:56 (plan task M1-T1), after an independent review (delegated, read-only, 2026-11-30 at 00:50).
- **Decider:** Jonathan Mercier (maintainer)
- **Applies to:** `packages/core` from M1 onward, and to every package built on its extension API (`blocks` in M2, host applications).
- **Sources:** the [M1 specification](../context/plan.md#m1--specification-approved) and the maintainer's answers of 2026-11-30, 00:37 and 00:43 ([decisions log](../context/decisions.md)); [ADR 0001](0001-foundations.md), sections 3, 4 and 11; [ADR 0002](0002-editing-foundation.md); the [spike report](../spikes/m0-spike-report.md) and `spikes/prosemirror-direct/src`; [design](../context/design.md); the installed sources of `prosemirror-model` 1.25.13, `prosemirror-view` 1.44.0, `prosemirror-markdown` 1.14.0 and `happy-dom` 21.0.4; lugos ADR 0002, section 10 (build and API report; read-only); [facts.md](../context/facts.md), sections 1d and 1e (WCAG 2.2 target sizes, WAI-ARIA 1.2, the APG combobox pattern, read on 2026-11-30).

## Context

The M1 specification was approved on 2026-11-30 at 00:37. It leaves the design questions D-1 to D-11 to this ADR. The maintainer accepted every proposal as written, delegated D-5 (the ARIA mapping of the slash menu) to this ADR, and chose at 00:43 a touch-target size of 44 × 44 CSS pixels by default, adjustable by the host (D-8). D-12 (keep the manual criterion MC-2) needs no design.

Decisions already taken are restated briefly so that this ADR is the single reference for the M1 design. The new reasoning concerns D-5, the extension API, the Markdown mapping of definitions, the HTML renderer, the composition queue and the build. Four points need an explicit answer from the maintainer; they were listed under [Settled questions](#settled-questions).

## Decisions

### 1. One ADR for M1 (D-1)

This ADR covers every M1 design question, one section each. A later change to a section is made by a new ADR that supersedes that section by name.

### 2. Schema options (D-2, D-3, D-4)

- **Heading levels** (D-2): `headingLevels`, a non-empty, strictly increasing list of integers from 1 to 6, gaps allowed; default `[1, 2, 3]`.
  - JSON load refuses a level outside the list (typed document error).
  - Paste and Markdown import map a level outside the list to the **nearest allowed level that is not shallower**, or to the deepest allowed level when there is none (with `[1, 3]`: 2 → 3, 5 → 3). This is FR-M1's documented loss.
  - Shortcuts and input rules are generated from the list (`##` and its shortcut exist only if level 2 is allowed).
- **`blockquote`** (D-3) is a built-in node of `core` (Markdown `>`). The M2 `quote` block adds attribution and is a different node type.
- **URLs** (D-4). Two allow-lists, one check function each, used by every path that accepts a URL: `setLink`, paste, Markdown import, JSON load and HTML output.
  - **Link targets** (`href`, `cite`): `http`, `https`, `mailto` and relative URLs by default. A host may add schemes with `linkProtocols`; `javascript`, `vbscript`, `data` and `file` are refused by name in any case, even if listed (configuration error).
  - **Resource sources** (`src` and the like): `core` has no such attribute in M1, so every resource attribute is refused by the HTML renderer (section 7). The list for images, including the spike's raster `data:image/*` question, comes with the figure in M2.
  - In both lists, a URL with a control character or surrounding white space is refused, as in `spikes/prosemirror-direct/src/urls.ts`.

### 3. Extension API (scope item 11)

- **One definition type per kind.** A node definition and a mark definition, both frozen values created by two exported functions (`defineNode` and `defineMark`, [question 1](#settled-questions)). **Every node and mark of `core`, built-ins included, is made with them.** `createEditor` builds the schema only from definitions, so FR-X3 can rebuild the default schema from the exported built-in definitions.
- **A node definition** carries:
  - `name` and a ProseMirror `NodeSpec` (attributes with defaults, content, group, `atom`, `parseDOM`, `toDOM`);
  - `toDOM` restricted to the **array form** of ProseMirror's `DOMOutputSpec` (no DOM node, no `{ dom, contentDOM }`, no bare string), without `style` attributes and without namespaced tags or attributes. The same definition then renders on the server (section 7);
  - `markdown`: **mandatory** (FR-M4), see section 4;
  - `validate(attrs)`: optional; returns `null` or a short reason;
  - `nodeView(context)`: optional, plain DOM. `context` gives the node, `getPos`, the view, the strings and the editor's id prefix. A host or an adapter replaces it by node name with `createEditor({ nodeViews: { [name]: factory } })`;
  - `commands`, `keymap`, `inputRules`: optional;
  - `slash`: optional menu entries, each with an `id` (unique in the editor), a `label` (a key of the strings port, or a literal supplied by the host), `keywords` (used by FR-L2's filtering), an optional `icon` id that the renderer interprets, and the command it runs.
- **A mark definition** carries `name`, a `MarkSpec` (with the same `toDOM` restriction), `markdown`, and optionally `validate`, `commands`, `keymap` and `inputRules`.
- **Validation failure.** JSON load refuses the whole document (typed document error). Paste and Markdown import drop the offending node or mark and **keep its text**, as they do for a disallowed URL. A command refuses (`refused`).
- **Registration.** `createEditor` takes the definitions to add after the built-ins, in the given order (option `extensions`, question 1). Before touching the DOM, the registry refuses with a typed **configuration error** naming the definition:
  - a duplicate name or slash-entry id;
  - the name of a built-in;
  - a missing Markdown mapping;
  - a `NodeSpec` or `MarkSpec` that ProseMirror refuses;
  - a `toDOM` whose result, on a sample made with `createAndFill()` and default attributes, breaks the restriction above. A node that cannot be sampled is checked when it is first rendered.
- **Nothing private.** `core` uses no hook that a definition cannot use; `blocks` (M2) uses only the exported API (AGENTS.md principle 8). Exact TypeScript names are fixed by the tests of M1-T5 and frozen by the API report (section 10).
- **Note of 2026-11-30, 01:37** (M1-T5, [decisions](../context/decisions.md)): `doc` and `text` are the fixed frame of every schema, with reserved names, not definitions; `paragraph` is the first built-in definition. `keymap`, `inputRules` and `slash` join the types with the task that wires them (M1-T6, M1-T10). A definition whose attributes do not all have defaults is not sampled: its render rule is checked on the first node or mark of its type that is loaded or inserted. **Amended at 02:01**: every render is checked, and the restriction also refuses elements that run code, style or load resources and resource attributes ([decisions](../context/decisions.md)).

### 4. Markdown mapping of definitions

- **Built-ins** map to CommonMark as in the spike, plus inline code, hard break and horizontal rule (FR-M1).
- **A block node definition** chooses one of two mappings:
  - a **custom mapping** onto tokens that CommonMark already produces (for example the M2 figure as `![alt](src "caption")`), with prosemirror-markdown's serializer function and parse specification;
  - the **generic fenced mapping** `markdown: 'fenced'`: the node is written as a fenced code block whose info string is `belisama:<name>` and whose only line is the node's canonical JSON (`attrs` and `content`). JSON text never contains a newline, so the fence cannot close early.
- **How the fenced mapping is parsed**, with public APIs only. prosemirror-markdown maps one token type to one fixed node type and builds nodes without content from a token, so it cannot do this by itself.
  1. The Markdown entry wraps the tokenizer, as the spike already does (`spikes/prosemirror-direct/src/markdown.ts`).
  2. Each `fence` token whose info string is `belisama:<registered name>` is checked: the JSON is parsed, then validated through the schema and the definition's validator. A valid fence becomes a token mapped to that node type, and its checked node is kept in a list.
  3. After parsing, one pass replaces the nodes of fenced types in document order with the checked nodes from the list.
  4. An invalid or unknown `belisama:` fence is left alone and keeps its text as a paragraph, like any other code block (FR-M2).
- **Note of 2026-11-30, 01:47** (M1-T6, [decisions](../context/decisions.md)): a definition may also name one of prosemirror-markdown's default CommonMark mappings, `markdown: { commonmark: 'heading' }`. The built-ins use it, so the main entry carries no Markdown code; the Markdown entry resolves the names (M1-T8).
- **Marks and inline nodes** cannot be fenced. They give a custom mapping or declare a **documented loss** (`markdown: { loss: 'text' }`: export keeps the text and drops the mark or node). FR-M1 lists every declared loss.
- The mapping types are imported as types only. The main entry contains no `prosemirror-markdown` or `markdown-it` module (FR-M3); `@belisama/core/markdown` builds the parser and serializer from the registry.
- **Rejected:**
  - Markdown directives (`:::name`) need a `markdown-it` plugin, which is a dependency outside the modules approved by ADR 0002, or a tokenizer rule of our own, which costs more than a fence.
  - HTML comments would need raw HTML, which stays off.

### 5. Commands and the composition guard

- Every programmatic path returns `done`, `queued` or `refused` (FR-C1, FR-I1).
  - Input is validated first: invalid input is refused at once, never queued.
  - A change requested while `view.composing` is true is queued.
- **Queue order invariant.** belisama's `compositionend` listener is registered after ProseMirror's own listener, which is registered when the view is created. It runs the queue in a microtask, once `view.composing` is false and ProseMirror has read the composed text, in request order (as in `spikes/prosemirror-direct/src/composition.ts`). A test fixes this order.
- **Queued changes** are re-checked when they run:
  - positions they hold (for example the `/query` range of a queued slash-menu selection) are mapped through every transaction dispatched meanwhile;
  - if the change no longer applies, it is refused;
  - the final outcome (`done` or `refused`) reaches the host through an optional listener with the name of the path (`onSettled`, name fixed in M1-T4).
- **Typed errors.**
  - A **document error**: invalid JSON, a checked Markdown result that fails, or a hostile document given to the HTML renderer.
  - A **configuration error**: invalid definitions or options.
  - Each carries a short reason and, when known, the name of the node or definition. Class names are fixed by M1-T3 and M1-T5.

### 6. Slash menu: headless state and ARIA mapping (D-5, D-6)

**Headless only** (D-6). `core` exposes the menu's state (open or closed, query, filtered entries, active entry) and the attributes of the listbox and options; the host or an adapter renders the listbox. The demo's plain-DOM renderer stays in the demo.

**Ownership.**

- **The editable area.** `core` itself applies the attributes of the editable area, through the `attributes` prop of its menu plugin. prosemirror-view recomputes the attributes of `view.dom` from that prop, so a renderer cannot keep them otherwise.
- **Ids.** All ids derive from an **id prefix**: `createEditor({ idPrefix })`, defaulting to the `id` of the mount element. With neither, creation fails with a configuration error. This keeps ids unique on a page with several editors, without hidden global state or randomness (NFR-4). The listbox id is `<prefix>-menu` and each option id is `<prefix>-option-<entry id>`.
- **Announcements.**
  - By default `core` creates one visually hidden polite live region (`aria-live="polite"`) next to the editable area when the editor is created, never at import, and removes it on `destroy`.
  - A host or an adapter that renders its own region passes `onAnnounce(text)`, and then `core` creates none.
  - Texts come from the strings port (FR-G2).

**ARIA mapping (D-5, delegated to this ADR).** The editable area **keeps `role="textbox"` and `aria-multiline="true"` at all times**; it never switches to `role="combobox"`.

- While the menu is open, the editable area carries:
  - `aria-controls`: the listbox id;
  - `aria-activedescendant`: the active option's id, removed when no option is active;
  - `aria-autocomplete="list"`.
- The listbox has `role="listbox"` and an accessible name from the strings port.
- Each option has `role="option"`, its id and `aria-selected="true"` only when it is active.
- The opening of the menu, every change of the result count and the closing are announced politely (for example "Insert menu, 5 results", "No result").
- When the menu closes, the three attributes are removed.

Reasons (sources read on 2026-11-30, [facts](../context/facts.md#1e-aria-mapping-of-the-slash-menu-verified-for-d-5-2026-11-30-0046-cet)):

- WAI-ARIA 1.2 says a `combobox` input "*MAY* be either a single-line text field that supports editing and typing or an element that only displays the current value". An article body is neither: it is multi-line, and as a combobox its value would be the whole article.
- WAI-ARIA 1.2 lists `aria-activedescendant` and `aria-autocomplete` among the supported properties of `textbox`, and `aria-controls` is global. Its definition of `aria-activedescendant` explicitly allows "a `combobox`, `textbox` or `searchbox` with `aria-controls` referring to an element that supports `aria-activedescendant`", with DOM focus left on the text field. That is the slash menu: focus stays in the editable area (FR-L3).
- `aria-expanded` is **not** supported on `textbox` in WAI-ARIA 1.2: its "Used in Roles" list has `combobox` but not `textbox`. The open state is therefore announced through the live region.
- `aria-haspopup`, although supported on `textbox`, is not set. On an article body it would be announced on every visit, while the menu appears only after `/`.

**Rejected:**

- Switching the editable area to `role="combobox"` while the menu is open. This is outside the ARIA 1.2 definition above, and it would change how the whole article body is announced in the middle of typing.
- Moving DOM focus into the listbox, which would take focus out of the text and break IME and typing in the query.

*Note of 2026-11-30, 09:34* (M1-T10, [decisions](../context/decisions.md)): a slash entry's `label` is a literal or a function of the strings, so that `slashHeading(level)` can depend on the level; the listbox and option attributes are given as plain objects in the menu state; a selection starts its own undo step.

**Limit.** This mapping follows the specification. Whether screen readers announce the active option of a `textbox` as they do for a `combobox` is **not verified**. MC-2 checks it with a screen reader before M1 exits; if it fails, a new ADR revisits this section.

**Consequence for FR-L5**, within the delegation of D-5: "with the expanded state and `aria-autocomplete="list"` as decided in D-5" becomes "with `aria-autocomplete="list"`; the opening and closing of the menu are announced through the polite live region; the editable area gets no `aria-expanded` and no change of `role`". The change of FR-L3 (keyboard behaviour) goes beyond D-5 and is [question 2](#settled-questions).

### 7. HTML output for the server (D-7)

- **A separate entry**, `@belisama/core/html`, exports a **pure renderer**. It takes the canonical JSON and **the same options as `createEditor`** for everything that shapes the schema: definitions, `headingLevels` and `linkProtocols`. It returns an HTML string and needs no DOM.
- **Validation first.** It builds the schema and loads the document exactly like `setJSON`. A hostile document is refused with the typed document error before anything is rendered.
- **Interpretation of `toDOM`.** It interprets the array form of each node and mark `toDOM` with the same rules as ProseMirror's `DOMSerializer` (read in `prosemirror-model` 1.25.13):
  - a `0` hole receives the content;
  - attribute values `null` or `undefined` are skipped;
  - marks whose spec says `spanning: false` are not kept open across nodes;
  - marks without `toDOM` are skipped;
  - the guard that refuses an output spec built from an attribute array (`blockArraysIn`) is applied too.
- **Refused** (configuration error): anything outside the restriction of section 3, meaning DOM nodes, `{ dom, contentDOM }`, bare strings, `style` attributes, namespaced tags or attributes, and attribute names that are not plain names or start with `on`.
- **URL attributes.** `href` and `cite` are re-checked against the link list. Every other URL-bearing attribute is refused in M1: `src`, `srcset`, `poster`, `action`, `formaction`, `background`, `data` and `xlink:href`.
- **Escaping**, as the DOM's HTML serialisation does it (observed with happy-dom 21.0.4 on 2026-11-30): text escapes `&`, `<`, `>` and U+00A0 (`&nbsp;`); attribute values, always double-quoted, escape `&` and `"` only (U+00A0 stays as is). Void elements (`br`, `hr`, `img`) have no closing tag. Recent HTML-standard work may also escape `<` and `>` in attribute values; that was not verified. Inside a double-quoted value they are harmless, and FR-H1 compares with happy-dom. *Note of 2026-11-30, 02:43:* they are harmless only outside raw-text containers, where an attribute value could close the container; the `toDOM` restriction of section 3 therefore refuses `textarea`, `title`, `noscript`, `xmp`, `noembed`, `noframes`, `plaintext` and `template`, and also `svg`, `math`, `animate` and `set`, until an ADR covers foreign content (decision of 02:43).
- Node views and editing-only attributes are not used by the renderer.
- **Import without a DOM.** The main entry, and therefore any definition module, must import without DOM globals. `prosemirror-view` 1.44.0 guards its own reads (`typeof navigator != "undefined"`, `typeof document != "undefined"`); FR-G1 and FR-H3 test the rest.
- **Rejected:** `DOMSerializer` with a DOM that the host supplies on the server. Every server would then depend on a DOM implementation and on its HTML serialisation.

### 8. Styles (D-8)

- **One stylesheet entry**, `@belisama/core/style.css`, with every rule inside `@layer belisama`, so that any unlayered host rule wins.
- **Naming.** Classes are prefixed `belisama-`. Theming goes through custom properties prefixed `--belisama-`.
- **Responsive rules.** No width breakpoint, and no width or minimum width above 320 CSS pixels. Long words and URLs wrap (`overflow-wrap: anywhere`).
- **Touch targets** of belisama's own controls: `--belisama-target-size`, default `44px`.
  - This is the maintainer's decision of 2026-11-30, 00:43, at the level of WCAG 2.2 SC 2.5.5 and Apple's iOS default.
  - A host may lower it down to 24 CSS pixels, the AA minimum of SC 2.5.8, under its own responsibility.
  - FR-Y1 checks the default.
  - In M1 the only such controls are in the demo; the figure's controls come with M2.
- **`sideEffects`.** FR-Y1 requires the stylesheet to appear in `sideEffects`, which contradicts the `"sideEffects": false` of AGENTS.md: [question 3](#settled-questions).

### 9. Strings (D-9)

- **The port.** `createEditor({ strings })` takes a partial object of every user-facing text: the editable area's name, the menu's name, the announcements and the built-in slash-entry labels.
- **Language.** Defaults are English; the first consumer supplies French.
- **Plurals.** Announcements that contain a number are functions (`results: (count) => string`), so that a host can handle plural forms.
- **Check.** FR-G2 verifies that no default string remains when all of them are supplied, in the DOM and in the announcements.

### 10. Build, entries and API report (D-10)

- **Entries**: `.` (editor, definitions, commands, headless menu), `./markdown`, `./html` and `./style.css`.
  - ESM only, with explicit `exports` pointing to `dist`.
  - `private: true` stays in every `package.json` until the maintainer approves a publication.
- **Build**: `tsc -b` with one `tsconfig.build.json` per package, as in lugos:
  - declarations, `rewriteRelativeImportExtensions`, and comments kept so that the SPDX header survives;
  - TypeScript 7.0.2, already pinned;
  - a build script copies `style.css` to `dist`, runs under Bun and Node, and fails on any emitted file without its SPDX header.
- **Two tools, two jobs.** `bun build` stays the **size** tool only (ADR 0002). It is not the build tool, because it drops the SPDX header.
- **How tests resolve code.**
  - Tests inside `core` import its sources by relative path.
  - The tests that import entries by package name (FR-G1, FR-H3, FR-M3) run after the build. `scripts/ci-local.sh` builds before testing, as lugos's does.
  - FR-G1 imports the JavaScript entries; the stylesheet is checked statically by FR-Y1.
- **API report.**
  - Each package's emitted declarations are concatenated into `api/<package>.d.ts`, which is committed.
  - `check` fails on any difference; `--update` regenerates the file on purpose.
- **Rejected:** api-extractor. According to lugos ADR 0002, section 10 (not re-verified here), two of its dependencies are `BlueOak-1.0.0`, outside the allow-list, and it ships a second TypeScript.

### 11. The spikes (D-11)

`spikes/` stays, with its shared suite green, until `core`'s own tests cover the shared suite's behaviours. M1-T12 then removes the spikes from the workspaces and the tree. Git history keeps them.

*Note of 2026-11-30, 10:45* (M1-T12): done. Every behaviour of the shared suite is covered by `core`'s tests ([M1 report](../reports/m1-report.md#the-spikes-shared-suite)), except the `figure` ones, which belong to `@belisama/blocks` and become M2 requirements. The last commit with the spikes is `6fc5814` (`git show 6fc5814:spikes/shared/suite.ts`).

## Settled questions

These four questions were first put to the maintainer at 00:56. Under his rule of 01:00 they were settled at 01:01 as proposed below, each by the reasoning of its field (API design and ProseMirror; accessibility and the APG; JavaScript bundling; technical design reviewed independently). The horizontal rule **is a block** (an atomic node inserted as a unit, with a slash entry); `createEditor` takes definitions as `extensions`.

1. **Term and names of the extension API.** The design notes and the README call the function `defineBlock`. The [glossary](../context/glossary.md) defines a **block** as "a node type that a user inserts as a unit (figure, gallery, quote, embed, or a host-defined one), defined with the extension API". FR-X3 requires the built-in paragraph, heading and list item to use the same API, and those are not blocks in that sense.
   - **Proposal:**
     - **block** stays the glossary's domain term;
     - the API is named after what it creates, `defineNode` and `defineMark`, which produce a **node definition** and a **mark definition**;
     - a block is a node definition that a user inserts as a unit;
     - the option of `createEditor` becomes `extensions`, since it takes both kinds; the README's `blocks` changes with it.
   - **Boundary case:** is a **horizontal rule** a block (an atomic node inserted as a unit, with a slash entry), or a plain node?
2. **FR-L3 (keyboard in the menu).** The approved criterion says the active item "moves and wraps", with Home and End.
   - The APG combobox pattern says that Down Arrow on the last option "either returns focus to the combobox or does nothing", so wrapping is not part of it.
   - Home and End are optional there.
   - The APG also advises leaving the browser's editing keys alone in a `contenteditable`.
   - **Proposal:** the active item stops at the first and last option, and Home and End stay with the caret, so the menu does not capture them.
3. **AGENTS.md and `sideEffects`.** AGENTS.md asks every package for `"sideEffects": false`, while FR-Y1 requires the stylesheet to be listed in `sideEffects`, so that bundlers keep it when it is imported.
   - **Proposal:** `"sideEffects": ["**/*.css"]` for packages that ship a stylesheet, with AGENTS.md amended in the same commit: "no side effects on import, except stylesheets".
4. **Acceptance** of this ADR as a whole, including the FR-L5 change of section 6.

## Consequences

**Positive.**

- One definition mechanism serves built-ins, `blocks` and hosts, and FR-X3 proves that the public API is sufficient before M2 starts.
- Server-side HTML needs no DOM and shares the editor's validation.
- The ARIA mapping stays within WAI-ARIA 1.2 for a multi-line editor.
- Block nodes always round-trip through Markdown, even without a custom mapping, and every other loss is declared.

**Costs.**

- A pure renderer to maintain beside `DOMSerializer`, kept in line by FR-H1.
- Restrictions on `toDOM`: array form only, no `style`, no namespace.
- The fenced mapping needs a tokenizer wrapper and a pass after parsing.
- An id prefix is required when the mount element has no `id`.
- The open state of the menu relies on announcements rather than `aria-expanded`.

**Risks.**

- Screen-reader support for `aria-activedescendant` on a `textbox` is not verified (MC-2).
- happy-dom is not a browser: FR-H1 compares with `DOMSerializer` on happy-dom, not on a real engine, and its escaping may differ from browsers' current serialisation.
- The queue relies on the order of `compositionend` listeners. A change in prosemirror-view could break it; a test guards it.

## Follow-ups

- Done with the acceptance, in the same change:
  - FR-L5 (and FR-L3, per question 2) are updated in the specification;
  - the glossary, the design notes and the README's quick look follow the settled terms;
  - AGENTS.md follows question 3.
- M1-T2 (tooling) starts after acceptance.
