# Glossary

Each term has one meaning. Code, tests, events and documentation use these words and no synonyms. Terms taken from ProseMirror keep their ProseMirror meaning.

| Term | Meaning | Not to be confused with |
|---|---|---|
| **Document** | The tree of nodes being edited. Its canonical form is JSON validated against the schema. | An article (the host's business object) |
| **Schema** | The set of node and mark types a document may contain, with their attributes and content rules. | A JSON Schema |
| **Node** | An element of the document tree: paragraph, heading, list item, figure… | A DOM node |
| **Mark** | Inline formatting attached to text: emphasis, strong, link, code. | A suggestion mark |
| **Block** | A node type that a user inserts as a unit: the built-in horizontal rule, the figure, gallery, quote and embed of `blocks`, or a host-defined one. Each is a node definition. A paragraph, a heading or a list item is not a block. | A paragraph-level "block" in the CSS sense; ProseMirror's `block` group, which also holds paragraphs |
| **Node definition** | The value made by `defineNode`: one node type with its specification, Markdown mapping, validator and optional node view, commands and slash entries. Built-in nodes are node definitions too. | A block (only some node definitions are blocks); a node of a document |
| **Mark definition** | The value made by `defineMark`: one mark type with its specification, Markdown mapping and optional validator and commands. | A mark in a document |
| **Extension API** | The public API (`defineNode`, `defineMark` and their companions) through which `core`'s built-ins, `blocks` and host applications add node and mark types, commands and menu entries; `createEditor` receives the definitions as `extensions`. | A plugin |
| **Plugin** | A ProseMirror plugin: state, decorations and event handling, owned by belisama. | An extension |
| **Command** | A function that checks whether an editing action applies and, if so, dispatches a transaction. | A shell command |
| **Transaction** | One atomic change to the editor state, possibly made of several steps. One transaction can be undone as one step. | A step |
| **Step** | One elementary document change inside a transaction. | A transaction |
| **Decoration** | Something drawn over the document without changing it: diff highlights, interim dictation, menu trigger. | A mark |
| **Node view** | Custom rendering and behaviour for one node type. Adapters may render it with a framework. | A component of the host |
| **Suggestion** | Typed data from the host: a range, a replacement and an optional label. Shown as a diff; applied or ignored. | An AI call (`core`, `blocks` and `vue` never make one) |
| **Apply** | Replace a suggestion's range in one transaction, which is one undo step. | Accept a change in a collaboration system |
| **Ignore** | Discard a suggestion. The document is unchanged. | Reject in a review workflow of the host |
| **Stale suggestion** | A pending suggestion whose range was touched by a later change. It cannot be applied. | An ignored suggestion |
| **Changeset** | The insertions and deletions computed by `prosemirror-changeset` between two versions of a range. | A Changesets release note |
| **Dictation** | Text produced by the host's speech recognition and handed to the editor. | Speech recognition itself |
| **Interim text** | Provisional dictated text, shown as a decoration and never inserted. | Committed text |
| **Committed text** | Final dictated text, inserted at the cursor in one transaction. | Interim text |
| **Composition** | An input-method (IME) session, between `compositionstart` and `compositionend`, during which the browser owns the text being composed. Also used by mobile keyboards for autocorrect. | A composite block |
| **Slash menu** | The menu opened by typing `/`, listing blocks and commands. Its state is headless; adapters render it. | A toolbar |
| **Host application** | The application that embeds belisama and owns storage, uploads, AI, speech, policies and product blocks. | An adapter |
| **Port** | An interface owned by the core (its type is exported by `core`) and implemented by the host: strings, image picker, embed picker, embed policy. | An adapter |
| **Resource attribute** | A node attribute that holds the URL of a resource the node shows (an image's `src`), declared by its definition and checked by the image check on every path. | A link target (`href`, `cite`) |
| **Embed policy** | A host function that, given a checked URL, returns an element the host created (for example a player) for the editor to show above the embed's link. Without it, an embed is a link. | An embed |
| **Adapter** | A package that binds belisama to a UI framework (`@belisama/vue`). | A port |
| **Serialiser** | Code that converts a document to or from JSON, Markdown or HTML. | — |
| **Spike** | The time-boxed M0 experiment comparing two foundations on the non-AI rich-text editor. Its code is never published. | A prototype for users |
| **AI milestone** | The later, optional milestone (M5) that adds suggestions in diff, dictation and the AI package. | The non-AI MVP (M0 to M3) |
| **AI package** | The later, optional package for AI integration (provisional name `@belisama/ai`), the only belisama package that may depend on `@lugos/*`; it needs its own ADR. | `core`, which never depends on an AI SDK |
| **Named licence exception** | Permission for one named package under one declared licence outside the allow-list (only `argparse` under `PSF-2.0`). It does not widen the allow-list. | Adding a licence to the allow-list |
