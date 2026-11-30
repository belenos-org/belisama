# ADR 0004 — Design of the M2 blocks

- **Status:** **Proposed** on 2026-11-30 at 11:20 CET (plan task M2-T1), by the agent under the maintainer's rule of 10:36; to be accepted after an independent review, open to the maintainer's veto.
- **Decider:** Jonathan Mercier (maintainer)
- **Applies to:** `packages/blocks` from M2 onward, and the additions it needs in `packages/core`.
- **Sources:** the [M2 specification](../context/plan.md#m2--specification); [requirements](../context/requirements.md) E1, E2, E9 to E11; [design](../context/design.md); [ADR 0001](0001-foundations.md) (packages, allowed edges, principles 4, 8 and 12 of AGENTS.md); [ADR 0003](0003-core-design.md) (extension API, Markdown mappings, HTML renderer, styles); the M0 spike's figure (`git show 6fc5814:spikes/prosemirror-direct/src/figure.ts`, `…/markdown.ts`, `…/urls.ts`); the WHATWG HTML standard, section 4.4 "Grouping content" (read on 2026-11-30: attribution goes outside `blockquote`, for example in the `figcaption` of a `figure`; [facts §1i](../context/facts.md)).

## Context

M2 delivers `@belisama/blocks`: the generic figure, gallery, quote with attribution and embed, on `core`'s public extension API only (AGENTS.md principle 8; FR-X3 proved that the built-ins need nothing private). Three things that the blocks need do not exist in `core` yet:

1. **Image sources.** `core` refuses every resource attribute (`src` and the like) in `toDOM` and in the HTML renderer (ADR 0003, sections 2 and 7), because it had no image in M1.
2. **Asynchronous ports.** The image picker returns later (a dialog, an upload). Its result must reach the document through the composition guard, but a slash entry's command is synchronous and only `editor.run` reaches the guard today.
3. **Markdown images.** A figure written as `![alt](src "caption")` is a paragraph holding one image token for markdown-it; prosemirror-markdown maps one token type to one node type, and `core` turns images into their description (FR-M2).

## Decisions

### 1. Package

- `@belisama/blocks` (already allowed by ADR 0001 and `dependency-graph.json`: `blocks` → `core`). ESM only, explicit `exports` (`.` and `./style.css`), `sideEffects: ["**/*.css"]`, no side effect on import, CeCILL-C.
- **Definition factories**, one per block, each taking its options and returning node definitions: `figure(options)`, `gallery(options)`, `quote(options)`, `embed(options)`, and `blocks(options)` for all four. A host passes them to `createEditor({ extensions })` and to `htmlRenderer` and `markdownCodec` with the same options.
- **Edges.** `blocks` may import `@belisama/core` (public entries only) and the `prosemirror-*` modules it uses directly (`prosemirror-model`, `prosemirror-state`, and others only if a source imports them), **at the exact versions `core` pins**, so that a host installs one copy. The dependency check enforces the equality. This amends ADR 0001, section 8 ("`blocks` → `core`"): re-exporting ProseMirror classes from `core` would widen its API for no gain.
- **Strings.** Each factory takes `strings` (partial, English defaults), a `BlockStrings` port of `blocks`, like `core`'s (ADR 0003, section 9). `core`'s `Strings` does not grow.
- **Ports of `blocks`**, plain functions supplied by the host: the **image picker** `pickImages({ multiple })` and the **embed picker** `pickEmbed()` (both return a promise; an empty list or `null` means cancelled), and the **embed policy** `embedPolicy(url)`. The glossary's "port … owned by the core" becomes "owned by a belisama package".

### 2. Image sources in `core` (task M2-T2)

- **Resource attributes.** A node definition may declare `resources: { [attribute]: 'image' }`. Only such a definition may set `src`, and only on an `img` element, in `toDOM`. `srcset`, `srcdoc`, `poster`, `action`, `formaction`, `background`, `data` and `ping` stay refused everywhere.
- **One image check**, used by every path: JSON load and commands (through the node's validation, before the definition's own validator), paste and Markdown import (which already drop what fails validation), and the HTML renderer (which re-checks `src` on `img`, like `href`). Default allow-list:
  - `http`, `https` and relative URLs;
  - `data:` URLs of the raster types `image/png`, `image/jpeg`, `image/gif`, `image/webp` and `image/avif` only (the spike's rule); `data:image/svg+xml` and every other `data:` type are refused;
  - the link check's refusals: control characters, U+FFFD, surrounding white space, and a refused scheme in the percent-decoded form.
- **`imageProtocols`**, an option of `createEditor`, `htmlRenderer` and `markdownCodec`, adds schemes (for example `blob` for local previews). `javascript`, `vbscript`, `file` and `data` cannot be added (configuration error), as for `linkProtocols`.
- **Principle 4 holds.** The library never creates an element that loads something on its own initiative: an image's URL comes from the document or from the host's picker. A host that wants no remote image in the editor restricts the sources with its validator or replaces the node view.
- **Rejected:** a host callback that rewrites every `src` (a policy hook belisama does not need: the host controls what its picker returns and what documents it loads); `srcset` and `<picture>` (responsive images are a host's rendering concern, on its public pages).

### 3. `runCommand` in `core` (task M2-T3)

- `runCommand(view, name, command): Outcome`, exported by `core`, runs a ProseMirror command through the composition guard of the editor that owns `view`: `done`, `queued` during a composition (then reported by `onSettled` with `name`), `refused` when the command does not apply or the view has no belisama editor or was destroyed.
- Asynchronous ports use it: when the picker resolves, the block inserts at the **selection of that moment** (the user may have moved; this is what word processors do), as one undo step.
- Node views use it for attribute edits (for example the alternative-text field), so that no path dispatches during a composition.

### 4. Markdown rewriting in `core` (task M2-T3)

- A custom mapping (ADR 0003, section 4) may carry `rewrite(tokens)`: a function over markdown-it's block tokens, run before `core`'s own rewrite, that may replace a pattern by tokens of its node type. It is typed loosely, like `parse` and `serialize`, so the main entry carries no Markdown type.
- The figure uses it: a paragraph holding exactly one image whose source and alternative text pass the checks becomes `figure_open`, the caption, `figure_close`. Any other image keeps its description as text (FR-M2 unchanged).

### 5. Figure

- **Node** `figure`, group `block`, content `inline*` (the caption, with marks), `isolating`, attributes `src` (image resource), `alt` (required, non-empty after trimming), `credit` (string, default empty), `width` and `height` (positive integers or `null`, to reserve space and avoid layout shift).
- **Alternative text is required** by the validator: a figure is an informative image with a caption (WHATWG `figure`); the picker must supply it, paste drops an image without it and the field refuses an empty value. Decorative images are not figures. *A rule on what may be published (for example a minimum length) stays the host's (principle 12).*
- **Render:** `figure.belisama-figure` > `img` (`src`, `alt`, `width`, `height`) and `figcaption` > `span.belisama-figure-caption` (the content) and, when not empty, `small.belisama-figure-credit`.
- **Parse (paste):** a `figure` with an `img` that passes the checks, its caption from `figcaption` (credit from `.belisama-figure-credit`); an `img` with a valid source and non-empty `alt` outside a figure becomes a figure without caption; any other image is dropped and the text around it kept (FR-P1).
- **Node view** (plain DOM): the image, the caption as editable content, and two labelled fields outside the editable content: **alternative text** (`aria-required="true"`, `aria-invalid="true"` while empty, an empty value is refused and the last valid one kept) and **credit**. Their targets use `--belisama-target-size`. Changes go through `runCommand`, one undo step each.
- **Keyboard:** Enter in the caption creates a paragraph after the figure (or after its gallery) and moves the caret there; arrows and the gap cursor do the rest.
- **Commands:** `insertFigure(image)` (refused without a valid source and alternative text), `setFigure(attrs)` on the selected figure.
- **Slash entry** "Image" (keywords image, photo, picture, figure), present only when the host gives `pickImages`.
- **Markdown:** `![alt](src "caption")` alone in a paragraph. **Documented losses:** the caption's marks (its text is kept), the credit, `width` and `height`.

### 6. Gallery

- **Node** `gallery`, group `block`, content `figure+`, no attribute; render `div.belisama-gallery` (`role="group"` and an accessible name from the strings), parse the same.
- **Command** `insertGallery(images)` (at least one valid image); **slash entry** "Gallery" with `pickImages({ multiple: true })`.
- **Markdown:** the generic fenced mapping (`belisama:gallery`), which loses nothing.
- Layout is a responsive grid in `@belisama/blocks/style.css` with no breakpoint (`auto-fill` columns of at least 10rem, within FR-Y1's 320-pixel rule).

### 7. Quote with attribution

- **Node** `quote`, group `block`, content `blockquote quote_attribution` (it reuses `core`'s built-in `blockquote`), attribute `cite` (a link target, checked by the link check, default `null`). **Node** `quote_attribution`, content `inline*`.
- **Render**, the WHATWG pattern: `figure.belisama-quote` > `blockquote` (with `cite` when set) and `figcaption.belisama-quote-attribution`. Parse the same.
- **Command** `insertQuote()` (an empty quote, caret in its first paragraph); **slash entry** "Quote with attribution". Enter at the end of an empty attribution leaves the quote.
- **Markdown:** fenced (`belisama:quote`). A plain `>` stays `core`'s `blockquote`.

### 8. Embed

- **Node** `embed`, group `block`, atom, attributes `url` (required, link check) and `title` (string, default empty).
- **Render, everywhere belisama renders:** `figure.belisama-embed` > `a` (`href`, the title or else the URL). belisama never creates an `iframe`, `video` or `audio` (they stay refused by `toDOM`).
- **Embed policy** (node view only): when the host gives `embedPolicy(url)` and it returns an element, the node view shows that element, which the host created, above the link; otherwise only the link. The HTML renderer always writes the link; a host replaces it on its public pages if it wants a player.
- **Command** `insertEmbed({ url, title })`; **slash entry** "Embed", present only when the host gives `pickEmbed`.
- **Markdown:** fenced (`belisama:embed`).

### 9. Styles

`@belisama/blocks/style.css`, in `@layer belisama`, checked by FR-Y1's checker: images `max-width: 100%` and `height: auto`, the gallery grid, the fields of the figure's node view at the target size, the semantic tokens of `core` (no new semantic token; component tokens `--belisama-figure-*` read with their semantic default).

### 10. Tooling

`packages/blocks` gets what `core` has: build with `tsc -b`, an API snapshot `api/blocks.d.ts`, a size target of **15 KB** gzip for its own code (ProseMirror and `core` excluded; the target of the README), coverage at 90 % of lines and 85 % of branches, the network, SPDX, lint (no `node:*`, no framework import) and dependency checks, and tests under Bun and Node on happy-dom.

## Consequences

- `core` grows by three public additions (`resources` and `imageProtocols`, `runCommand`, `rewrite`); each is documented in its README and tested.
- A host gets images, galleries, quotes with attribution and link-only embeds with no network in belisama, and decides uploads, storage, players and publication rules.
- Markdown is lossy for figures (documented) and opaque but lossless for the other three blocks (fenced JSON), since JSON stays the canonical format.
- Node views of the blocks are plain DOM; `vue` may replace them in M3 by node name (`nodeViews`), as for any definition.

## Follow-ups

- Whether `vue` ships node views for the generic blocks (design question 8) is the maintainer's choice in M3.
- Decorative images, image dimensions read from the file, and responsive sources are out of M2.
