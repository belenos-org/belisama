# belisama

**An editing ecosystem that is entirely free software, with no toll — starting with a small TypeScript editing library built on ProseMirror for structured articles, with a slash menu, and, in a later optional milestone, AI-assisted suggestions you accept or reject and dictation.**

`belisama` is named after *Belisama*, the Gaulish goddess of the arts and of light. It gives an application a rich-text editor for **structured articles**: headings, lists and task lists, links, figures, galleries, quotes, embeds, code blocks, tables and any block the application defines itself. With the optional AI milestone (M5), suggestions — whether they come from a person or from a model — are shown as a readable diff and applied or ignored in one step.

> **Status: pre-alpha (milestones M1, the non-AI core, and M2, the generic blocks: automated parts done; their exits wait for the maintainer's manual checks and acceptance).** `@belisama/core` and `@belisama/blocks` are written and tested: see [core's README](packages/core/README.md) and [blocks' README](packages/blocks/README.md) for the real API. `@belisama/vue` (M3), the Vue 3 adapter, is written and tested, and not published yet ([vue's README](packages/vue/README.md)). The optional AI milestone (M5) is done on the agent's side: core's suggestion and dictation entries and the optional, still unpublished `@belisama/ai` are written, tested and shown in the demo with a fake model and a fake recogniser ([ADR 0005](docs/decisions/0005-suggestions-dictation-ai.md), [ai's README](packages/ai/README.md), [M5 report](docs/reports/m5-report.md)); its exit waits for an independent judge, the maintainer's manual check MC-4 and his acceptance, and the suggestion and dictation entries are released since `0.2.0`. Milestone M6, block editing, is under way: its second lot adds core's entries `./block-actions` and `./files` and `selectionInfo`, shown in the demo and described in the [block actions guide](docs/guides/block-actions.md); its third lot adds code blocks (`@belisama/blocks`), task lists (`./tasks`) and GFM tables (`./tables`), shown in the demo and described in the [guide to code blocks, task lists and tables](docs/guides/code-tasks-tables.md); both lots are released since `0.2.0` too. This README describes the intended feature set; `@belisama/core` and `@belisama/blocks` are on npm since `0.1.0` (`0.2.0` is the current minor version), and names and signatures may change in any minor version before `1.0`. Work started with the rich-text editor itself, without AI (milestones M0 to M4); the AI features come in a separate and optional milestone (M5).

---

## Why belisama

belisama exists so that editing does not come with a toll. Its goal is an **editing ecosystem that is 100 % free software**: no paid tier, no "pro" extensions, no private registry, no licence key, no hosted service required, and no feature held back behind a toll. The editing library below is its first building block. It keeps a small core with optional packages; further packages of the ecosystem will come later, each decided by its own ADR.

- **Free software, all the way down.** Every package is released under the [CeCILL-C](#license) licence. There is no paid edition, no "pro" extension, no private registry and no licence key. Every dependency is under a permissive free licence.
- **No telemetry.** No analytics, no beacons, no update checks, no crash reports.
- **No network calls in `core`, `blocks` and `vue`.** These packages never open a connection. They do not call an AI model, a transcription service, an upload endpoint or a collaboration server. The application does, and hands the results to the editor as typed data. The AI integration lives in a separate, optional package, `@belisama/ai`, and is never required: it opens no connection either, and every call it makes goes through ports that the application supplies and controls.
- **Framework-agnostic core.** `@belisama/core` uses only the DOM and ProseMirror. Framework adapters are thin and optional.
- **JSON is the canonical format.** A document is stored as validated JSON that does not depend on any framework. Markdown import and export are provided for interchange.
- **Accessible, mobile-first and IME-safe.** Every menu and popup works with the keyboard and is announced to screen readers. The layout is responsive, designed from a phone-sized screen up, and belisama's own controls are sized for touch. The document is never modified during an input-method composition, so programmatic changes — and, later, dictation and suggestions — do not break typing in any language.
- **Mechanisms, not policies.** belisama knows nothing about your content model, your users or your AI provider. It provides the extension points; your application decides.

### Why another editor?

belisama stands on [ProseMirror](https://prosemirror.net/), by Marijn Haverbeke, under the MIT licence: most of its editing model comes from there. Good free editors already exist — Lexical, Milkdown, Editor.js, Quill and others — and if one of them fits your needs, use it. belisama exists for a gap we kept running into when building an editor for structured articles:

- **Reviewing changes is where the toll usually sits.** Suggestions that a person accepts or rejects — track changes, and the AI rewrites built on them — are paid in the main editor kits. Tiptap's core is MIT, but Track Changes, Comments and the AI Toolkit are paid extensions installed from a private registry with a token. BlockNote's core is under MPL-2.0, but its AI package, `@blocknote/xl-ai`, is under "GPL-3.0 OR PROPRIETARY". CKEditor 5 and TinyMCE 8 are offered under the GNU GPL (version 2 or later) or commercial terms. belisama will build that layer as free software, in the same repository, under the same licence (milestone M5).
- **Free all the way down.** Not only the editor: every dependency, development tools included, is under a permissive free licence, and a check enforces it on every commit.
- **Structured articles, JSON first.** A validated JSON document with Markdown interchange, generic blocks (figure, gallery, quote, embed, code block; task lists and tables in core) and an extension API for your own, on a framework-agnostic core with a thin Vue 3 adapter.
- **Accessibility, mobile-first layout and IME safety are requirements**, each backed by tests, not features for later.

These facts were checked on the npm registry and on the vendors' own pages on 2026-11-30. Offers change: if one is out of date, please open an issue and we will correct it.

### belisama and lugos

[lugos](https://github.com/belenos-org/lugos) is a sibling project by the same maintainer: a small free-software TypeScript SDK for AI agents, under the same licence and the same rules — no toll, no telemetry, every outside service behind an adapter that the application supplies. The two stand alone. `core`, `blocks` and `vue` never depend on lugos, and lugos never depends on belisama. Only the optional AI package of milestone M5 may build on lugos, so that suggestions made by a model reach the editor through adapters that the application controls, and are reviewed like any other suggestion.

---

## Packages

| Package | Purpose |
|---|---|
| [`@belisama/core`](#belisamacore) | Base schema, commands, plugins (history, input rules, paste cleaning, slash menu), JSON and Markdown serialisation, extension API for custom blocks; the separate entries `./suggestions` and `./dictation` (M5), `./block-actions`, `./files`, `./tasks` and `./tables` (M6) |
| [`@belisama/blocks`](#belisamablocks) | Generic blocks built with the public extension API: figure, gallery, quote, embed, code block (with a port for the application's highlighter) |
| [`@belisama/vue`](#belisamavue) | Vue 3 adapter: mounts the editor and renders node views and menus as Vue components |
| [`@belisama/ai`](packages/ai/README.md) *(optional; private, not released yet)* | Turns a model's structured answer into suggestions and a transcript into dictated text, through ports the application supplies ([AI features](#ai-features-optional-milestone)). No AI SDK and no `@lugos/*`: lugos's ports adapt in a few lines |

```text
prosemirror-* (MIT)  <- core       (prosemirror-tables in ./tables only)
core                 <- blocks
core                 <- vue        (vue 3 as a peer dependency)
core                 <- ai         (optional; its model and recogniser are the application's ports)

your application     -> core, blocks, vue, its own blocks through the extension API, and optionally ai
```

There are no other edges. In particular, `core`, `blocks` and `vue` depend on no AI SDK, no agent framework (including `@lugos/*`) and no service client, and are complete without the AI package. Only the optional `@belisama/ai` may ever depend on `@lugos/*`, through an amendment of ADR 0005 once lugos is published; today it depends on `core` alone. lugos never depends on belisama.

---

## Quick look

> **Not a stable API before `1.0`.** Both examples follow the current API and are type-checked against it (see the READMEs of [core](packages/core/README.md), [blocks](packages/blocks/README.md) and [ai](packages/ai/README.md)).

<!-- example-prelude
import type { NodeDefinition, NodeJSON } from '@belisama/core'
declare const savedDocument: NodeJSON
declare const artwork: NodeDefinition
declare function saveDraft(document: NodeJSON): void
-->
```ts
import { createEditor } from '@belisama/core'
import { blocks } from '@belisama/blocks'
import '@belisama/core/style.css'
import '@belisama/blocks/style.css'

const editor = createEditor({
  mount: document.querySelector<HTMLElement>('#editor')!,
  content: savedDocument, // canonical JSON, or undefined for an empty document
  extensions: [
    // figure, gallery, quote, embed and code block; images and embeds come from your application
    ...blocks({ pickImages: async () => [{ src: '/media/cat.png', alt: 'A cat on a mat' }] }),
    artwork, // a block your application defines with defineNode
  ],
  onChange: (editor) => saveDraft(editor.getJSON()),
})
```

The optional AI milestone (M5) adds suggestions and dictation. The application keeps the model, the microphone and the transcription; the editor receives data:

<!-- example-prelude
import type { AskPort, TranscribePort } from '@belisama/ai'
declare const mount: HTMLElement
declare const askMyBackEnd: AskPort
declare const transcribeOnMyServer: TranscribePort<Blob>
declare const recording: Blob
-->
```ts
import { createEditor } from '@belisama/core'
import { dictation, dictationFeature } from '@belisama/core/dictation'
import { suggestions } from '@belisama/core/suggestions'
import { dictateFrom, requestSuggestions } from '@belisama/ai'

const editor = createEditor({
  mount,
  content: {
    type: 'doc',
    content: [{ type: 'paragraph', content: [{ type: 'text', text: 'A very long sentence.' }] }],
  },
  features: [suggestions(), dictationFeature()],
})

// A suggestion is data, from a person, a rule or a model; core checks it and shows it as a diff.
editor.run('addSuggestions', [
  {
    id: 's-42',
    range: { from: 3, to: 12 },
    expected: 'very long', // the text the application saw there
    replacement: { text: 'short' },
    label: 'Shorter',
  },
])
editor.run('applySuggestion', 's-42') // one transaction, one undo step
editor.run('ignoreSuggestion', 's-42') // or: the document is untouched

// With the optional @belisama/ai, your back end asks the model; quotes are found in the text.
const answer = await requestSuggestions({
  ask: askMyBackEnd,
  instructions: 'Suggest tighter wordings.',
  state: editor.view.state,
  idPrefix: 'tighter-1',
})
editor.run('addSuggestions', answer.suggestions)

// Your application owns the microphone and the transcription.
const dictating = dictation(editor) // at the caret
dictating.interim('the exhibition opens') // shown, not inserted
dictating.commit('The exhibition opens on Friday.') // inserted, one undo step
await dictateFrom(transcribeOnMyServer, recording, dictating) // or through @belisama/ai
```

---

## Features

### `@belisama/core`

The editing engine, with no framework.

- **Base schema.** Paragraphs, headings, ordered and bullet lists, links, emphasis, strong, inline code, hard breaks and horizontal rules. The schema is strict: content that does not fit it is normalised or dropped on parse, never kept as raw HTML.
- **Task lists.** A list item can be a task, checked or not, with a native checkbox that screen readers read, in the editor and in HTML output; the entry `./tasks` lets the writer tick it by click, key (`Mod-Enter`) or input rule (`[ ] `), and lets a read-only host decide what a reader's tick does. In Markdown, `* [ ]` and `* [x]`.
- **Tables.** The entry `./tables`, on `prosemirror-tables`: GFM tables with a header row and column alignment, Tab and Enter between cells, cell selections, commands in the slash menu, and Markdown, HTML and paste that keep their structure. No merged cells, so that every table writes back to Markdown.
- **Commands and keyboard.** Formatting, lists, history (undo and redo), Markdown-style input rules (`# ` for a heading, `- ` for a list) and a documented keymap.
- **Slash menu.** Typing `/` opens a filterable menu of the registered blocks and commands. Its state is headless (query, items, active item, ARIA attributes); rendering is left to an adapter or to the application. Focus stays in the text: the editable area keeps `role="textbox"` and points to the listbox and its active option (`aria-controls`, `aria-activedescendant`), and the opening, the number of results and the closing are announced politely.
- **Serialisation.**
  - **JSON** is the canonical format. Loading JSON validates it against the schema.
  - **Markdown** import and export, with a documented mapping for every block, including custom ones.
  - **HTML** output for previews and public pages, from the same schema.
- **Paste.** Pasted HTML (from word processors or web pages) is parsed through the schema and cleaned. Unknown markup never survives.
- **Extension API for custom blocks.** An application defines its own blocks (name, attributes, content, parse and render rules, Markdown mapping, optional node view, slash-menu entry) and registers them like built-in ones. The generic blocks of `@belisama/blocks` use only this public API.
- **Localisable.** Every user-facing string (menu labels, announcements) can be replaced by the application.
- **Themeable.** One stylesheet in a CSS cascade layer, so the application's rules always win, and a contract of CSS custom properties for several brands and for light and dark schemes.

### `@belisama/blocks`

Generic blocks, useful in most structured articles, built on the public extension API only.

- **Figure.** An image with alternative text, caption and credit. The application supplies the image picker and the URLs; belisama does not upload anything.
- **Gallery.** An ordered list of figures.
- **Quote.** Quoted text with its author and source.
- **Embed.** A reference to external content (a video or a post). It renders as a link or a placeholder; whether and how external content is loaded is decided by an embed policy that the application supplies.
- **Code block.** Plain text with an optional language, written as a Markdown fence. Tab leaves it by default; Enter three times or `Mod-Enter` leaves it on a phone or a keyboard. Highlighting goes through a port: the application gives its own highlighter, and belisama renders the spans without loading any grammar or theme.

### `@belisama/vue`

A thin Vue 3 adapter.

- Mounts the editor in a component and exposes its state reactively.
- Renders node views and the slash menu (and, with the AI milestone, the suggestion controls) as Vue components that the application can replace.
- Contains no editing logic: everything it does is available from `@belisama/core`.

### AI features (optional milestone)

Milestone M5, from [ADR 0005](docs/decisions/0005-suggestions-dictation-ai.md): written and tested; the entries of `core` are released since `0.2.0`, and `@belisama/ai` is private, released later; the demo (`scripts/ci-local.sh demo`) shows both with fake sources and no network ([M5 report](docs/reports/m5-report.md)). `core`, `blocks` and `vue` are complete and usable without them, and keep their promise of no network call.

- **Suggestions in diff, applied or ignored.**
  - A suggestion is **typed data**: an id, a range, the text the application saw there, a replacement and an optional label. The application creates it (directly, or through the optional AI package); `core` checks it as untrusted input and never calls a model. They live in the entry `@belisama/core/suggestions`.
  - The difference between the current range and the replacement is computed with `prosemirror-changeset` and shown as decorations (insertions and deletions). Showing a suggestion **does not modify the document**.
  - **Apply** replaces the range in **one transaction**, which is also one undo step. **Ignore** removes the decorations and leaves the document untouched.
  - When the document changes under a pending suggestion, its range is mapped through the change. If the edited text overlaps the suggestion, the suggestion becomes **stale** and can no longer be applied blindly.
  - Every suggestion is announced to screen readers and reachable from the keyboard; no key is bound by default.
- **Dictation.**
  - The application captures audio and transcribes it, locally or on its server. belisama only receives text.
  - Interim text is shown as a text widget at the cursor, never in the document. Final text is inserted at a bookmark taken from the cursor, in one transaction and one undo step. It lives in the entry `@belisama/core/dictation`.
  - **Nothing is inserted during an input-method composition.** Text that arrives during a composition waits for `compositionend`.
- **An optional AI package**, `@belisama/ai` (private until its first release is decided). It gives a model a JSON Schema, finds each quote of the model's answer exactly once in the text (positions from a model are never used), and commits a transcript to a dictation; the model and the recogniser are ports that the application supplies. It depends on `core` only: lugos (`@lugos/*`), a free AI-agent SDK by the same maintainer, is not published yet, and its ports adapt to these in a few lines.

---

## Non-goals

- **Real-time collaboration**, at least at first. The first consumer has a single editor. The JSON model leaves the door open for later.
- **A page builder.** belisama edits structured articles, not free-form page or e-mail layouts.
- **Any hosted service**: no cloud documents, no sync server, no paid add-on.
- **Any AI client in `core`, `blocks` or `vue`.** These packages never talk to a model and never depend on an AI SDK. AI integration comes later, in the separate and optional `@belisama/ai` package; the host application keeps prompts, providers, costs and policies.
- **Storage, uploads and authentication.** They belong to the application.
- **Business blocks.** Blocks that belong to one product's content model (an artwork, an event, a venue, a review…) live in that product and use the extension API.

## Requirements (intended)

- A modern evergreen browser. The design is mobile-first and responsive; narrow screens are checked in the device mode of Chrome DevTools, not on real phones, so the behaviour of real virtual keyboards (autocorrect, prediction, iOS selection handles) is not verified.
- TypeScript in strict mode, ESM only.
- Vue 3 for `@belisama/vue`.

## Roadmap

| Milestone | Scope |
|---|---|
| M0 | Decisions, repository, local CI, licence checks, and a one-week spike on the non-AI rich-text editor comparing two foundations |
| M1 | `core`, without AI: schema, commands, history, paste cleaning, slash menu, JSON and Markdown, HTML output, extension API |
| M2 | `blocks`: figure, gallery, quote, embed |
| M3 | `vue`: the Vue 3 adapter |
| M4 | Hardening: accessibility, mobile, IME, end-to-end tests, guides |
| M5 (optional; agent's part done on 2026-12-02; waits for its judge, the manual check MC-4 and the Vue controls of M5-T7) | AI: suggestions in diff applied or ignored, dictation at the cursor (both in `core`, without AI), and the optional `@belisama/ai` package, whose model and recogniser are the application's ports |
| M6 (approved on 2026-12-03; lot 1 closed; lot 2 written and shown in the demo, waiting for its judge, the manual check MC-7 and the Vue components of M6-T18; lot 3 written and shown in the demo, waiting for its judge and the manual check MC-8) | Block editing: read-only mode, placeholder, counts, outline, host keymap (lot 1); block mode, block commands and keys, an actions menu, a block handle with drag and drop, a selection-toolbar state and a port for dropped or pasted files (lot 2, [ADR 0009](docs/decisions/0009-block-manipulation.md)); code blocks, task lists and GFM tables (lot 3, [ADR 0010](docs/decisions/0010-new-blocks.md)); later lots per [the plan](docs/context/plan.md#m6--block-editing-approved) |

## Community

belisama is meant to be built in the open, with the people who use it.

- **A promise that does not change.** Every feature, now and later, is free software in this repository. There will be no paid tier, no "pro" package and no hosted service to unlock: what you contribute stays free for everyone.
- **Decisions in the open.** Design decisions are recorded as ADRs in [`docs/decisions/`](docs/decisions/), with their context, options and consequences. Proposals are welcome as issues.
- **Ways to help.** Try it and report what breaks, especially input methods, screen readers and narrow screens. Build blocks for your own content model with the public extension API and share them as your own packages. Improve the documentation and the default strings. Review accessibility.
- **Where.** The repository, issues and discussions are on GitHub at [`belenos-org/belisama`](https://github.com/belenos-org/belisama). The [`belenos-org`](https://github.com/belenos-org) organisation gathers the free-software projects that share these promises: belisama and lugos. Report security problems privately, as described in [SECURITY.md](SECURITY.md).
- **Governance.** For now, one maintainer, Jonathan Mercier, takes the decisions and records the reasons. As regular contributors arrive, the way decisions are taken will be revisited in an ADR.

## Guides

For hosts: [defining a block](docs/guides/defining-a-block.md), [ports and policies](docs/guides/ports-and-policies.md), [theming](docs/guides/theming.md), [composition safety](docs/guides/composition-safety.md), [block actions and files](docs/guides/block-actions.md), and [code blocks, task lists and tables](docs/guides/code-tasks-tables.md).

## Contributing

See [AGENTS.md](AGENTS.md) for the engineering rules that apply to every contributor, human or AI, and [CONTRIBUTING.md](CONTRIBUTING.md) for the practical steps. Contributions are accepted under the project licence, with a `Signed-off-by` line (DCO).

## License

belisama is free software released under the **CeCILL-C Free Software License Agreement, version 1.0** (SPDX: `CECILL-C`). CeCILL-C is designed for **libraries and components**:

- You may use belisama in software distributed under any licence, including proprietary software.
- Modifications to belisama's own files must be released under CeCILL-C.

The English text is in [LICENSE](LICENSE) and the French text in [LICENSE.fr](LICENSE.fr). Both versions are equally authentic. The agreement is governed by French law.
