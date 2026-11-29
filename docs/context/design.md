# Design

The public feature description is in [../../README.md](../../README.md). This page adds what an implementer needs: layers, build-versus-reuse choices, invariants, the suggestion model, the extension API and open design questions. Everything here is a **design proposal** until the M0 spike and its ADR confirm it.

## Layers

```text
host application (for example a Nuxt editing studio)
  owns: AI client, speech recognition, storage, uploads, auth, product blocks, embed policy
  │   typed data in: suggestions, dictated text, images, strings
  │   events out:   document changes, selection, suggestion outcomes
  ▼
@belisama/vue      thin adapter: mounts the view, renders node views and menus as Vue components
@belisama/blocks   generic blocks (figure, gallery, quote, embed), on the public extension API only
@belisama/core     base schema, commands, plugins, serialisers, extension API, ports
  ▼
prosemirror-* (MIT)  model, state, view, transform, commands, history, keymap, inputrules, changeset
```

Rules:

- `core` depends only on ProseMirror modules. `blocks` depends on `core`. `vue` depends on `core`, with Vue 3 as a peer. No package depends on lugos or on any AI or service client.
- Data crosses the boundary with the host application as plain, typed values. The host never reaches into ProseMirror internals to use the editor, although advanced hosts may.

## Build versus reuse

| Concern | Choice | Reason |
|---|---|---|
| Editing engine (`contenteditable`, selection, DOM sync) | **Reuse ProseMirror.** Never reimplement `contenteditable` | MIT, maintained, strict schemas suit typed blocks (report E, section 2) |
| Ergonomic layer over ProseMirror | **To be decided by the M0 spike**: ProseMirror directly, or the MIT core of Tiptap (`@tiptap/core`, `@tiptap/pm`) | Report E estimates that Tiptap's core saves 2 to 4 weeks on an MVP, but nothing on the AI diff; ProseMirror directly avoids a second abstraction and a commercial pull |
| Diff of a suggestion | **Reuse `prosemirror-changeset`** to compute insertions and deletions; own decorations and commands | No mature free "AI diff" library exists (report E); the equivalent features of known editors are paid |
| Persistent suggestion marks | **Not in the MVP.** `@handlewithcare/prosemirror-suggest-changes` (MIT, young) stays an option to evaluate | Decorations are enough for one editor; marks would change the document format |
| Markdown | `prosemirror-markdown` **or** another parser, **decided during the spike** | Its `markdown-it` dependency pulls `argparse`, declared `PSF-2.0` (outside the allow-list): see [facts.md](facts.md#licence-finding-markdown-it-and-argparse) |
| Slash menu | **Own plugin**: trigger detection, query, filtering, active item; headless | Small; must follow the ARIA combobox and listbox pattern |
| Dictation | **Own plugin**: interim decoration and committed insertion; no audio, no recognition | Speech recognition may run on a remote server (MDN), which would break the no-network promise; it belongs to the host |
| Vue node views | Own adapter, written by the maintainer; `@prosemirror-adapter/vue` (MIT) may be studied | Learning goal of the maintainer; the adapter must stay thin |
| Collaboration | None. `prosemirror-collab` or Yjs remain possible later, through an ADR | One editor |

Every reuse goes through the licence check of the whole tree, and `@tiptap-pro/*` is refused by name.

## Suggestion model (proposal)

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

## Dictation model (proposal)

- `interim(text)` shows or replaces a decoration at the cursor. It never modifies the document.
- `commit(text)` inserts the text at the current selection in one transaction and clears the interim decoration.
- During a composition, `commit` is queued and replayed after `compositionend`, at the mapped position.
- The host decides punctuation, capitalisation and language; belisama inserts what it receives.

## Extension API (proposal)

A block is a value created by `defineBlock` and registered at editor creation:

- `name` and the ProseMirror node specification (attributes with defaults, content expression, group, atom or not);
- parse rules (from HTML) and render rules (to DOM and to HTML);
- a Markdown mapping (to and from), mandatory so that export never loses a block silently;
- an optional node view, framework-agnostic, that adapters may override;
- an optional slash-menu entry (label, keywords, icon id) and commands;
- an attribute validator, so that loaded JSON is checked.

`packages/blocks` is written only with this API: if a generic block needs a private hook, the API is incomplete.

## Invariants (each must have tests)

1. Showing, mapping or ignoring a suggestion never changes the document.
2. Applying a suggestion is exactly one transaction and one undo step.
3. No transaction is dispatched by belisama while a composition is in progress.
4. Loading JSON either produces a schema-valid document or fails with a typed error; it never keeps unknown nodes silently.
5. Pasted or imported content never yields raw HTML, script, event-handler attributes or disallowed link protocols.
6. Markdown export followed by import gives back the same document for every built-in block (round-trip tests), or the loss is documented.
7. Importing any package has no side effects: no network, no timers, no global patching.
8. `packages/core` and `packages/blocks` contain no `node:*` import and no framework import.
9. No library code calls a network API (lint rule plus a test that fails on `fetch`, `XMLHttpRequest`, `WebSocket`, `EventSource` and `sendBeacon`).

## Package boundaries

The machine-readable source of truth will be `dependency-graph.json` (M0), checked by a script as in lugos.

| Package | May depend on |
|---|---|
| `core` | `prosemirror-*` modules approved by the spike ADR; nothing else at run time |
| `blocks` | `core` |
| `vue` | `core`; `vue` 3 as a peer dependency |
| any | never `@lugos/*`, `@tiptap-pro/*`, an AI SDK or a service client |

Whether `vue` may depend on `blocks` (to ship Vue node views for generic blocks) is open.

## Open design questions (decide by ADR when reached)

1. **Foundation**: ProseMirror directly or Tiptap's MIT core (M0 spike, ADR 0002).
2. **Markdown parser** and the mapping of custom blocks (directives, fenced blocks or HTML comments).
3. **HTML rendering on the server**: `DOMSerializer` with a server-side document implementation, or a pure JSON-to-HTML renderer.
4. **Replacement shape**: text only for the MVP, or fragments from the start.
5. **Undo granularity** of dictation: one step per committed phrase, or merged with typing.
6. **Test environment for DOM tests** (a DOM implementation in Node and Bun) and the end-to-end tool for IME and mobile: licences and behaviour to verify in M0.
7. **Size targets** for each package, set after the spike.
8. **Whether `vue` ships node views for the generic blocks** or leaves them to the application.
