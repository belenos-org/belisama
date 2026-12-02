# ADR 0004 — Design of the M2 blocks

- **Status:** **Accepted** on 2026-11-30 at 11:27 CET by the agent under the maintainer's rule of 10:36, open to his veto. Proposed at 11:20 (commit `0f57325`, plan task M2-T1); revised after an independent review (delegated, read-only, 11:25: reject as written, 2 blockers, 9 major, 10 minor findings, all answered below).
- **Decider:** Jonathan Mercier (maintainer)
- **Applies to:** `packages/blocks` from M2 onward, and the additions it needs in `packages/core`.
- **Sources:** the [M2 specification](../context/plan.md#m2--specification); [requirements](../context/requirements.md) E1, E2, E9 to E11; [design](../context/design.md); [ADR 0001](0001-foundations.md) (packages, allowed edges); AGENTS.md principles 4, 6, 8, 10, 12 and 13; [ADR 0003](0003-core-design.md) (extension API, Markdown mappings, HTML renderer, styles); the M0 spike's figure (`git show 6fc5814:spikes/prosemirror-direct/src/figure.ts`, `…/markdown.ts`, `…/urls.ts`); the WHATWG HTML standard, section 4.4 ([facts §1i](../context/facts.md)); the installed sources of `prosemirror-model` 1.25.13, `prosemirror-schema-list` 1.6.1, `prosemirror-view` 1.44.0 and `markdown-it` 15.0.3, read by the reviewer and the agent on 2026-11-30.

## Context

M2 delivers `@belisama/blocks`: the generic figure, gallery, quote with attribution and embed, on `core`'s public extension API only (principle 8; FR-X3 proved that the built-ins need nothing private). What the blocks need and `core` lacks:

1. **Image sources.** `core` refuses every resource attribute (`src` and the like) in `toDOM` and in the HTML renderer (ADR 0003, sections 2 and 7), because it had no image in M1.
2. **Asynchronous ports.** The image picker returns later. Its result must reach the document through the composition guard, but only `editor.run` reaches the guard today, and a slash entry's command is synchronous.
3. **Markdown images.** `![alt](src "caption")` is a paragraph holding one image token for markdown-it; prosemirror-markdown maps one token type to one node type, and `core` turns images into their description (FR-M2).
4. **A public validity check.** Blocks must test a node they build (a picker's result, a pasted image) with the editor's own rules; `core`'s check is internal.
5. **Isolating textblocks under core's keys.** The reviewer showed that core's list-item Enter (`splitListItem`) runs before a definition's Enter and, in the empty caption of a figure inside a list item, deletes the figure.

**Timing.** M2 starts before M1's exit (plan: "one milestone at a time"). The maintainer asked at 11:10 why the agent stopped when nothing blocked: the agent reads it as his go-ahead to work on M2 while he runs M1-T13. A finding of his M1 checks is fixed in `core` first.

## Decisions

### 1. Package and ports

- `@belisama/blocks` (already allowed by ADR 0001 and `dependency-graph.json`). ESM only, explicit `exports` (`.` and `./style.css`), `sideEffects: ["**/*.css"]`, no side effect on import, CeCILL-C. It depends on `@belisama/core` at the exact same version (the two are released together).
- **Definition factories**, one per block, each taking its options and returning node definitions: `figure(options)`, `gallery(options)`, `quote(options)`, `embed(options)`, and `blocks(options)` for all four. A host passes the same definitions to `createEditor`, `htmlRenderer` and the Markdown entry.
- **Edges.** `blocks` may also import the `prosemirror-*` modules its sources use (expected: `prosemirror-model`, `prosemirror-state`; `prosemirror-view` for types), **at the exact versions `core` pins**, checked by the dependency check, so that a host installs one copy. This amends ADR 0001, section 8 ("`blocks` → `core`"): re-exporting ProseMirror classes from `core` would widen its API for nothing. `dependency-graph.json` lists them.
- **Strings.** Each factory takes `strings` (partial, English defaults): a `BlockStrings` port of `blocks`. `core`'s `Strings` does not grow.
- **Ports** (principle 6: owned by the core): `core` exports their **types only** — `ImageChoice` (`src`, `alt`, and optional `caption` text, `credit`, `width`, `height`), `ImagePicker` (`(request: { multiple: boolean }) => Promise<readonly ImageChoice[]>`, an empty list for a cancel), `EmbedChoice` (`url`, optional `title`), `EmbedPicker` (`() => Promise<EmbedChoice | null>`) and `EmbedPolicy` (`(url: string) => { dom: HTMLElement; destroy?(): void } | null`). The blocks' factories take the functions.
- **Host validation** (principle 12). Each factory takes `validate?: Validator`, run after the block's own checks, so that a host can restrict sources (for example its own domain only) or add a rule. What may be published stays the host's.

### 2. Image sources in `core` (task M2-T2)

- **Resource attributes.** A node definition may declare `resources: { src: 'image' }`: the key is a **node attribute** whose value `toDOM` writes as the DOM attribute `src` of an element whose tag is exactly `img`. Only such a definition may write `src`, and only there. `srcset`, `srcdoc`, `poster`, `action`, `formaction`, `background`, `data` and `ping` stay refused everywhere. A node with required attributes is not sampled at registration (ADR 0003), so a wrong `toDOM` of such a node is reported at its first render, as a configuration error.
- **One image check**, applied to every declared resource attribute by the node's validation (before the definition's validator): JSON load, commands, paste and Markdown import (which drop what fails), and **at render time** on the rendered `src` value by the HTML renderer (like `href`). Default allow-list:
  - `http`, `https` and relative URLs;
  - `data:` URLs whose media type, read without case and before any `;` parameter or the `,`, is `image/png`, `image/jpeg`, `image/gif` or `image/webp` — the spike's rule, also the set markdown-it 15 accepts; `image/svg+xml`, `image/avif` and every other type are refused. A `data:` scheme seen only in the percent-decoded form gets the same rule;
  - the link check's refusals: control characters, U+FFFD, surrounding white space, a refused scheme in the decoded form.
- **`imageProtocols`**, an option of `createEditor` and `htmlRenderer`, adds schemes (for example `blob` for local previews); the check lives in the schema's validation, so the Markdown entry follows it without an option of its own. `javascript`, `vbscript`, `file` and `data` cannot be added (configuration error).
- **Principle 4, read here.** belisama never creates an element that loads something on its own initiative: an image's URL comes from the document or from the host's picker. Showing a document's images does load them, which can reveal the reader's address to their server (a tracking pixel in pasted HTML). The figure's node view therefore sets `referrerpolicy="no-referrer"`, `loading="lazy"` and `decoding="async"` on its `img`, and a host that wants no third-party image uses `validate` (section 1).
- **Rejected:** a callback that rewrites every `src` (the host controls its picker and `validate`); `srcset` and `<picture>` (responsive images belong to the host's public pages).

### 3. Commands from ports and node views (task M2-T3)

- `runCommand(view, name, command): Outcome`, exported by `core`, runs a command through the composition guard of the editor that owns `view`: `done` (one undo step: it closes the history group before and after), `queued` during a composition (then `onSettled` with `name`), `refused` when the command does not apply, or when the view has no belisama editor or was destroyed. The guard is found through a plugin state of the view, with no module-level registry (principle 13). `NodeViewContext` also gains `run(name, command)`.
- **Asynchronous slash entries.** The entry's command dispatches synchronously (`menu.select` then removes `/query` as one undo step) and starts the picker once. When the picker resolves, the block inserts through `runCommand` at the selection of that moment (where a word processor inserts), at the nearest valid position at or after it — never inside a caption: after the enclosing figure or gallery. A cancel leaves `/query` removed. Focus returns to the editor after the picker resolves or is cancelled.
- **Public validity check.** `core` exports `nodeRefusal(node): string | null`, the check of `setJSON` (schema, resource attributes, validators, for the node and all inside it), so that blocks and hosts never re-implement it.

### 4. Markdown rewriting in `core` (task M2-T3)

- A custom mapping (ADR 0003, section 4) may carry `rewrite(tokens, { schema })`: a function over markdown-it's block tokens that returns tokens, possibly replacing a pattern by plain token objects of its node type. Rewrites run in registration order, **before** `core`'s own rewrite (which turns remaining images into their description). It is typed loosely, like `parse` and `serialize`, so the main entry carries no Markdown type.
- The figure uses it: a paragraph holding exactly one image becomes `figure_open`, the caption text, `figure_close` **only if** the figure it would make passes `nodeRefusal` with the schema (so `imageProtocols` and `validate` apply); otherwise the image keeps its description as text.

### 5. Isolating textblocks in `core` (task M2-T2)

`core`'s list and quote keys (`splitListItem` on Enter, `liftEmptyBlock`, joins on Backspace) **decline when the caret's textblock is `isolating`**, so that a block's own keys run. This closes the reviewer's finding (Enter in an empty caption inside a nested list item deleted the figure).

*Note of 2026-11-30, 11:34* (M2-T2): the same holds for `setParagraph` and `setHeading` (ProseMirror's `setBlockType` would turn a figure into a paragraph and lose its image) and for ProseMirror's base Enter; the slash menu does not open in an isolating textblock; `insertNode` from inside one inserts after it, or after the nearest ancestor that can be followed by the node. A validator now runs before the render check, so that a refused attribute gives its reason rather than a configuration error from `toDOM`.

*Note of 2026-11-30, 12:02* (M2-T7, section 2): the quote's `cite` (section 8) and the embed's `url` (section 9) must pass the link check with the editor's `linkProtocols`, which a factory of `blocks` cannot see. `resources` therefore gains a second kind, `'link'`: the attribute is `null` or passes the link check, on every path, before the definition's validator; the renderer already re-checks `href` and `cite`. Only an `'image'` resource allows `src`.

*Note of 2026-11-30, 12:31* (M2-T9, after the independent judge of `706eb71^..6fcd3e2`): isolating nodes are never split. `insertBlock` inserts after a selected node instead of replacing it, and after the outermost isolating ancestor that the insertion would split; `quote_body` is isolating too; core's paste turns blocks pasted into an isolating textblock into its inline content (joined by spaces), and a paste that would still split an isolating block gives its text in place. The figure's node view puts its fields beside the `figure` (in a `div.belisama-figure-view`), so that the `figcaption` stays its last child; its error is a polite status. A pasted `img` is a figure only when it stands alone in its block; a foreign `figure` holding other content is read as its parts. The embed keeps its text when refused on paste (`leafText`), and a plain click on its link in the editor is prevented. The gallery's columns are at least 10rem, as section 7 says.

*Note of 2026-11-30, 12:50* (M2-T9, after the second judge, of `6fcd3e2..bc75d9f`): a paste over a selection that crosses into or out of an isolating node replaces only the part outside it. `quote_body` is **not** isolating after all: the quote around it is, and core's insertion and paste guards act on the quote, so the flag protected nothing (no test needed it). An insertion over a text range still replaces the range, as typing does; only a selected node is kept. Empty inline wrappers beside an image, and wrappers without text of their own around it, do not stop it from being a figure.

### 6. Figure

- **Node** `figure`, group `block`, content `inline*` (the caption, with marks), `isolating`, `draggable: false`; attributes `src` (image resource, required), `alt` (required: a string not blank after trimming), `credit` (string, default empty), `width` and `height` (positive integers or `null`, written on the `img` to reserve space).
- **Alternative text is required** by the validator. This is an invariant of the content model, like heading levels, backed by WCAG 2.2 SC 1.1.1 and principle 10, not a publication rule: a figure is an informative image with a caption (WHATWG `figure`). Consequences, documented: paste and Markdown import **drop images without alternative text** (Word and Google Docs images often have none) and keep the text around them; decorative images are not figures.
- **Render:** `figure.belisama-figure` > `img` (`src`, `alt`, `width`, `height`) and `figcaption` > `span.belisama-figure-caption` (the content hole, alone in its parent) and, when not empty, `small.belisama-figure-credit`.
- **Parse (paste):** `figure.belisama-figure`, then any `figure` holding an `img`, with its caption from `figcaption` minus `.belisama-figure-credit` (read into `credit`); an `img` outside a figure becomes a figure without caption; a node that fails `nodeRefusal` is dropped and its text kept (FR-P1). Parse rules use class selectors and priorities so that the quote's and the embed's `figure` win for their own classes.
- **Caption keys:** Enter anywhere in the caption (no split) creates a paragraph after the figure, or after its gallery, with the caret in it; Shift-Enter inserts a hard break; Backspace at the caption's start and Delete at its end never merge it with a neighbour or delete the image (isolating).
- **Node view** (plain DOM): the image, the caption as editable content, then two fields, each wrapped in its `label`: **alternative text** (`aria-required="true"`, `aria-invalid="true"` while blank) and **credit**.
  - **Keyboard path:** the fields have `tabindex="-1"` unless the figure is selected or the caret is in its caption; then Tab from the caption reaches them in DOM order, and Escape in a field returns the caret to the end of the caption.
  - **Commits** on `change` (and Enter), never on `input` during a composition; a blank alternative text is refused and the last valid value restored; each commit is one undo step through `context.run`.
  - `stopEvent` claims the fields' events and `ignoreMutation` their mutations; `update()` does not overwrite a field that has focus; `destroy()` removes every listener.
- **Commands:** `insertFigure(image)` (refused when the figure fails `nodeRefusal`) and `setFigure(attrs)` on the selected figure or the figure holding the caret.
- **Slash entry** "Image" (keywords image, photo, picture, figure), present only when the host gives `pickImages`; it requests one image.
- **Markdown:** `![alt](src "caption")` alone in a paragraph, with escaping of `[`, `]` and `\` in the alternative text, `<…>` for a source with spaces or parentheses, and `\` before `"` and `\` in the title. **Documented losses:** the caption's marks and hard breaks (text kept, a break becomes a space), the credit, `width` and `height`; a figure first in a list item comes back after an empty paragraph (prosemirror-markdown fills the item).

### 7. Gallery

- **Node** `gallery`, group `block`, content `figure*`, no attribute. `figure+` is impossible: ProseMirror refuses a required position for a node with required attributes, which it cannot create. Default attributes would let ProseMirror make invalid figures by itself, so the figure keeps required attributes and the **empty gallery is valid**: it renders as an empty group, and commands never create one.
- **Render:** `div.belisama-gallery` with `role="group"` and `aria-label` from the strings; parse the same.
- **Command** `insertGallery(images)` (the valid images; refused when none is valid). **Slash entry** "Gallery" with `pickImages({ multiple: true })`.
- **Edits:** typing at a gap cursor between figures, deleting a figure, or pasting into a gallery never creates a figure with default attributes (ProseMirror splits the gallery instead); deleting its only figure removes the gallery.
- **Markdown:** the fenced mapping (`belisama:gallery`), lossless.
- **Layout:** a grid in `style.css` with `auto-fill` columns of at least 10rem, no breakpoint.

### 8. Quote with attribution

- **Nodes:** `quote` (group `block`, content `quote_body quote_attribution`, `isolating`); `quote_body` (content `paragraph+`, `defining`, attribute `cite`: a link target, default `null`, checked by the link check); `quote_attribution` (content `inline*`). The body is a node of `blocks`, not `core`'s `blockquote`, so that it can carry `cite`; `core`'s quote command is refused inside it (its content holds paragraphs only).
- **Render**, the WHATWG pattern: `figure.belisama-quote` > `blockquote.belisama-quote-body` (`cite` when set) and `figcaption.belisama-quote-attribution`. Parse rules use those classes, with `context` on the inner rules, so that a foreign `<figure>` with a `<figcaption>` is never read as a quote.
- **Keys:** Enter in the empty last paragraph of the body moves the caret to the attribution (removing that paragraph unless it is the only one); Enter in the attribution creates a paragraph after the quote.
- **Command** `insertQuote()` (an empty quote, caret in its body) and `setQuoteSource(cite)`; **slash entry** "Quote with attribution". A plain `>` stays `core`'s `blockquote`.
- **Markdown:** fenced (`belisama:quote`).

### 9. Embed

- **Node** `embed`, group `block`, atom, attributes `url` (required, link check) and `title` (string, default empty).
- **Render, everywhere belisama renders:** `figure.belisama-embed` > `a` (`href`, the title or else the URL). belisama never creates an `iframe`, `video` or `audio` (they stay refused by `toDOM`).
- **Embed policy** (node view only): when the host gives `embedPolicy(url)` and it returns `{ dom, destroy }`, the node view shows that element, created by the host, above the link; otherwise only the link. The policy receives checked URLs only; it runs again when the URL changes, and `destroy` is called when the node view is destroyed or the element replaced. `stopEvent` claims the host element's events. A host element must not trap the keyboard (WCAG 2.1.2): that stays the host's responsibility, stated in the README.
- **Commands** `insertEmbed(choice)` and `setEmbed(choice)`; **slash entry** "Embed", present only when the host gives `pickEmbed`.
- **Markdown:** fenced (`belisama:embed`). The HTML renderer always writes the link.

### 10. Styles and checks

`@belisama/blocks/style.css`, in `@layer belisama`: images `max-width: 100%` and `height: auto`, the gallery grid, the fields at `--belisama-target-size`, component tokens `--belisama-figure-*` read with semantic defaults. FR-Y1's checker gains options: the ProseMirror rules and the target-size declaration are required only for `core`'s sheet, and `blocks`' sheet may read `core`'s tokens without declaring them.

### 11. Tooling

`packages/blocks` gets what `core` has: build with `tsc -b`, the API snapshot `api/blocks.d.ts`, a size target of **15 KB** gzip for its own code (ProseMirror and `core` excluded), coverage at 90 % of lines and 85 % of branches, and the network, SPDX, lint, dependency and licence checks; tests under Bun and Node on happy-dom.

## Consequences

- `core` gains public additions — `resources` and `imageProtocols`, `runCommand` and `NodeViewContext.run`, `nodeRefusal`, `rewrite`, the port types — and one behaviour change (section 5). Each is documented in its README and tested.
- A host gets images, galleries, quotes with attribution and link-only embeds with no network in belisama, and decides uploads, storage, players, sources and publication rules.
- Markdown is lossy for figures (documented) and opaque but lossless for the other blocks (fenced JSON); JSON stays canonical.
- Images without alternative text are lost on paste and import, by design (section 6).
- Node views are plain DOM; `vue` may replace them in M3 by node name.

## Follow-ups

- Whether `vue` ships node views for the generic blocks (design question 8): the maintainer's choice in M3 — **answered on 2026-12-02 at 16:29 (ADR 0008, section 6, option A)**: no; `vue` provides the mechanism, and the blocks keep their DOM node views.
- Decorative images, dimensions read from files, responsive sources and a size cap for `data:` images (a host can set one with `validate`) are out of M2.
