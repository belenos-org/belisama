# Design

The public feature description is in [../../README.md](../../README.md). This page adds what an implementer needs: layers, build-versus-reuse choices, invariants, the suggestion and dictation models (AI milestone), the extension API and open design questions. [ADR 0002](../decisions/0002-editing-foundation.md), accepted on 2026-11-30 at 00:03, settled the foundation, the Markdown parser, the DOM test environment and the size targets; everything else here is a **design proposal** until its milestone and ADR confirm it.

## Layers

```text
host application (for example a Nuxt editing studio)
  owns: AI provider and its configuration, speech recognition, storage, uploads, auth, product blocks, embed policy
  │   typed data in: images, strings; later (AI milestone): suggestions, dictated text
  │   events out:   document changes, selection; later: suggestion outcomes
  ▼
@belisama/ai       later, optional (provisional name, own ADR): AI integration, possibly on @lugos/*,
                   calls only through adapters the host supplies and controls
@belisama/vue      thin adapter: mounts the view, renders node views and menus as Vue components
@belisama/blocks   generic blocks (figure, gallery, quote, embed), on the public extension API only
@belisama/core     base schema, commands, plugins, serialisers, extension API, ports
  ▼
prosemirror-* (MIT)  model, state, view, transform, commands, history, keymap, inputrules, changeset
```

Rules:

- `core` depends only on ProseMirror modules. `blocks` depends on `core`. `vue` depends on `core`, with Vue 3 as a peer. `core`, `blocks` and `vue` never depend on `@lugos/*` nor on any AI SDK, AI client or service client, and are complete without AI.
- The later, optional `@belisama/ai` may depend on `core` and, if its ADR (at the start of the AI milestone) decides so, on `@lugos/*`. lugos never depends on belisama (no cycle).
- Data crosses the boundary with the host application as plain, typed values. The host never reaches into ProseMirror internals to use the editor, although advanced hosts may.

## Build versus reuse

| Concern | Choice | Reason |
|---|---|---|
| Editing engine (`contenteditable`, selection, DOM sync) | **Reuse ProseMirror.** Never reimplement `contenteditable` | MIT, maintained, strict schemas suit typed blocks (report E, section 2) |
| Ergonomic layer over ProseMirror | **None: ProseMirror directly**, decided by [ADR 0002](../decisions/0002-editing-foundation.md) (accepted on 2026-11-30 at 00:03). The MIT core of Tiptap was measured by the M0 spike | The spike's Tiptap variant needed 23.9 % less code, below the 30 % of the decision rule, with a 21 % larger bundle ([spike report](../spikes/m0-spike-report.md)); ProseMirror directly avoids a second abstraction and a commercial pull |
| Diff of a suggestion (AI milestone) | **Reuse `prosemirror-changeset`** to compute insertions and deletions; own decorations and commands | No mature free "AI diff" library exists (report E); the equivalent features of known editors are paid |
| Persistent suggestion marks | **Not in the MVP nor planned for the AI milestone yet.** `@handlewithcare/prosemirror-suggest-changes` (MIT, young) stays an option to evaluate | Decorations are enough for one editor; marks would change the document format |
| Markdown | `prosemirror-markdown` (CommonMark, raw HTML off) behind a separate entry point, decided by [ADR 0002](../decisions/0002-editing-foundation.md) | Its `markdown-it` dependency pulls `argparse`, declared `PSF-2.0`, allowed since 2026-11-29 (22:13) by a named exception that does not widen the allow-list: see [facts.md](facts.md#licence-finding-markdown-it-and-argparse) |
| Slash menu | **Own plugin**: trigger detection, query, filtering, active item; headless | Small; must follow the ARIA combobox and listbox pattern |
| Dictation (AI milestone) | **Own plugin**: interim decoration and committed insertion; no audio, no recognition | Speech recognition may run on a remote server (MDN), which would break the no-network promise; it belongs to the host |
| Vue node views | Own adapter, written by the maintainer; `@prosemirror-adapter/vue` (MIT) may be studied | Learning goal of the maintainer; the adapter must stay thin |
| AI integration | **Later, optional `@belisama/ai`** (provisional name), possibly built on lugos (`@lugos/*`); decided by its own ADR at the start of the AI milestone | Keeps `core`, `blocks` and `vue` free of AI SDKs and usable without AI; lugos is a free AI-agent SDK by the same maintainer |
| Collaboration | None. `prosemirror-collab` or Yjs remain possible later, through an ADR | One editor |

Every reuse goes through the licence check of the whole tree, and `@tiptap-pro/*` is refused by name.

## Suggestion model (proposal, AI milestone)

Suggestions and dictation come with the AI milestone (M5). Both mechanisms take typed data and need no AI SDK; whether they live in `core` or in `@belisama/ai` is decided by the ADR of the AI package.

A suggestion is data, created by the host:

```ts
interface Suggestion {
  id: string
  range: { from: number; to: number }  // positions in the document the host saw
  replacement:
    | { text: string }                 // plain text, inserted with the marks at `from`
    | { content: JSONContent }         // a fragment, validated against the schema
  label?: string                       // shown and announced, e.g. "Shorter"
  baseVersion?: number                 // the editor version the range refers to
}

type SuggestionState = 'pending' | 'applied' | 'ignored' | 'stale'
```

Behaviour:

1. **Add.** The payload is validated: the range lies inside the document, the fragment fits the schema, the text contains no raw HTML. An invalid suggestion is rejected with a typed error and never shown.
2. **Show.** The diff between the current range and the replacement is computed with `prosemirror-changeset` and shown as decorations. The document is unchanged. Each suggestion is reachable from the keyboard and announced politely ("suggestion: 2 insertions, 1 deletion").
3. **Map.** Each transaction maps pending ranges. If a change touches the range, the suggestion becomes `stale`: it stays visible but cannot be applied until the host replaces it.
4. **Apply.** One transaction replaces the range, with one undo step. It is refused during an IME composition and queued until `compositionend`.
5. **Ignore.** Decorations are removed; the document is untouched.
6. **Outcome event.** The host receives `applied`, `ignored` or `stale` with the suggestion id, for example to log the editor's choice.

## Dictation model (proposal, AI milestone)

- `interim(text)` shows or replaces a decoration at the cursor. It never modifies the document.
- `commit(text)` inserts the text at the current selection in one transaction and clears the interim decoration.
- During a composition, `commit` is queued and replayed after `compositionend`, at the mapped position.
- The host decides punctuation, capitalisation and language; belisama inserts what it receives.

## Extension API

Decided by [ADR 0003](../decisions/0003-core-design.md), section 3 (accepted on 2026-11-30): node and mark definitions made by `defineNode` and `defineMark`, built-ins included, registered at editor creation as `extensions`. A node definition has:

- `name` and the ProseMirror node specification (attributes with defaults, content expression, group, atom or not);
- parse rules (from HTML) and render rules (to DOM and to HTML);
- a Markdown mapping (to and from), mandatory so that export never loses a block silently;
- an optional node view, framework-agnostic, that adapters may override;
- an optional slash-menu entry (label, keywords, icon id) and commands;
- an attribute validator, so that loaded JSON is checked.

`packages/blocks` is written only with this API: if a generic block needs a private hook, the API is incomplete.

## Mobile-first, responsive design

Decided by the maintainer on 2026-11-30 at 00:03 ([requirements E8](requirements.md#e8-mobile-first-and-how-it-is-verified)): "mobile" means a **mobile-first, responsive** editor, checked in the device mode of Chrome DevTools. The proposal below follows from it; its CSS mechanics are decided in M1 ([plan](plan.md)).

- **Mobile-first.** belisama's styles start from the narrowest viewport and only widen. The editing surface takes the width of its container, wraps long words and URLs, and never forces horizontal scrolling down to 320 CSS pixels (WCAG 2.2 success criterion 1.4.10, part of the accepted AA target).
- **Breakpoints belong to the host.** The page around the editor, its typography, its toolbar layout and its breakpoints follow the host's graphic charter. belisama ships **minimal, responsive styles** for what it renders itself, easy to override, with no breakpoint of its own where the container's width is enough.
- **Touch targets.** belisama's own controls — for example the handles and fields of a figure node view (M2), or menu options if belisama ever renders them — are **44 × 44 CSS pixels by default**, through a CSS custom property that the host may lower down to 24 × 24, the minimum of WCAG 2.2 AA (2.5.8). Decided by the maintainer on 2026-11-30 at 00:43 (D-8, option A); 44 is the level of 2.5.5 (AAA) and Apple's iOS default ([facts](facts.md#1d-target-sizes-verified-for-d-8-2026-11-30-0038-cet)).
- **Basic gestures.** Tap places the caret; selection, scrolling and the context menu stay the browser's own; no action needs a drag or a multi-finger gesture (WCAG 2.2, 2.5.7). belisama adds no custom gesture.
- **Verification and its limit.** Narrow viewports are checked in Chrome DevTools device mode (for example 360 × 800, 768 × 1024, 1280 × 800). That mode emulates size, pixel ratio, touch and user agent, not real virtual keyboards, autocorrect, prediction or iOS selection handles: an accepted residual risk, re-examined if the editor really writes on a phone (optional M4 item). The IME-safety rule is unchanged and is tested on a workstation (dead keys, a desktop IME).

## Invariants (each must have tests)

1. Showing, mapping or ignoring a suggestion never changes the document (AI milestone).
2. Applying a suggestion is exactly one transaction and one undo step (AI milestone).
3. No transaction is dispatched by belisama while a composition is in progress.
4. Loading JSON either produces a schema-valid document or fails with a typed error; it never keeps unknown nodes silently.
5. Pasted or imported content never yields raw HTML, script, event-handler attributes or disallowed link protocols.
6. Markdown export followed by import gives back the same document for every built-in block (round-trip tests), or the loss is documented.
7. Importing any package has no side effects: no network, no timers, no global patching.
8. `packages/core` and `packages/blocks` contain no `node:*` import and no framework import.
9. No code in `core`, `blocks` or `vue` calls a network API (lint rule plus a test that fails on `fetch`, `XMLHttpRequest`, `WebSocket`, `EventSource` and `sendBeacon`).

## Package boundaries

The machine-readable source of truth will be `dependency-graph.json` (M0), checked by a script as in lugos.

| Package | May depend on |
|---|---|
| `core` | `prosemirror-*` modules approved by the spike ADR; nothing else at run time |
| `blocks` | `core` |
| `vue` | `core`; `vue` 3 as a peer dependency |
| `ai` *(later, optional; provisional name)* | `core`; `@lugos/*` only if its ADR decides so. The package does not exist before that ADR, so until then `@lugos/*` is refused everywhere |
| `core`, `blocks`, `vue` | never `@lugos/*`, an AI SDK or AI client, or a service client |
| any | never `@tiptap-pro/*` |
| lugos (outside this repository) | never depends on belisama (no cycle) |

Whether `vue` may depend on `blocks` (to ship Vue node views for generic blocks) is open.

## Open design questions (decide by ADR when reached)

1. ~~**Foundation**~~: ProseMirror directly or Tiptap's MIT core. *Decided by [ADR 0002](../decisions/0002-editing-foundation.md) (accepted on 2026-11-30 at 00:03): ProseMirror directly.*
2. **Markdown parser** and the mapping of custom blocks (directives, fenced blocks or HTML comments). *Parser decided by ADR 0002: `prosemirror-markdown`. The spike mapped its figure to a paragraph holding one image, `![alt](src "caption")`; the mapping of other blocks stays open for M2.*
3. **HTML rendering on the server**: `DOMSerializer` with a server-side document implementation, or a pure JSON-to-HTML renderer.
4. **Replacement shape** (AI milestone): text only at first, or fragments from the start. *Proposed in [ADR 0005](../decisions/0005-suggestions-dictation-ai.md) (2026-11-30, 16:50): both, with text anchoring (`expected`) instead of `baseVersion`.*
5. **Undo granularity** of dictation (AI milestone): one step per committed phrase, or merged with typing. *Proposed in ADR 0005: one undo step per commit.*
6. **Test environment for DOM tests** (a DOM implementation in Node and Bun) and the end-to-end tool for IME and mobile. *DOM decided by ADR 0002: happy-dom; the end-to-end tool stays for M4. Narrow screens are checked by hand in Chrome DevTools device mode (2026-11-30, 00:03).*
7. ~~**Size targets**~~ for each package. *Decided by ADR 0002.*
8. **Whether `vue` ships node views for the generic blocks** or leaves them to the application.
9. **The AI package** (`@belisama/ai`, provisional name): its scope, whether it builds on `@lugos/*`, how its calls go through adapters the host controls, and which SDK-free mechanisms (suggestion diff, dictation insertion) live in `core` instead. ADR at the start of the AI milestone (M5). *Proposed in ADR 0005: the mechanisms in `core` behind `./suggestions` and `./dictation`; `@belisama/ai` only adapts model answers and transcripts through ports the host supplies, adaptable from lugos's (revised at 16:57).*
