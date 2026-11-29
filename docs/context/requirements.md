# Requirements

## First consumer

The first consumer is the **editing studio of an online cultural magazine, beartmagazine.fr**. A **single, non-technical editor** writes, illustrates and publishes the articles. Its planned stack (proposed in the consumer's repository, not built yet):

- Nuxt (Vue 3) front ends: a public site and an editing studio (`service:studio`);
- Elysia/Bun back-end services: a content API and an agent service;
- object storage for media;
- an AI provider (Scaleway Generative APIs, Paris), called by the back end only.

belisama must serve this consumer first **without containing any of its business rules or content model**.

Sources: `/home/jmercier/Codes/me/familly/docs/beartmagazine-architecture.md` (sections 1 and 2) and `/home/jmercier/Codes/me/familly/docs/beartmagazine-veille/editeurs-open-source.md` (report E, scope).

## Use cases (by priority)

Order of work (decision of 2026-11-29, 22:13): the non-AI use cases come first (M0 to M4); E5 and E6 belong to the later, optional AI milestone (M5).

| # | Use case | What belisama must provide | What stays in the application |
|---|---|---|---|
| E1 | **Write a structured article**: headings, lists, links, emphasis, figures, quotes | Base schema, commands, keymap, input rules, undo, toolbar-ready commands | The article's metadata, its publication state |
| E2 | **Add photos**: a figure with alternative text, caption and credit; a gallery | `figure` and `gallery` blocks; an image-picker port | Upload, storage, resizing, rights management, the URLs |
| E3 | **Insert magazine blocks** (artwork, event, venue, review) | The extension API: schema, parse and render rules, Markdown mapping, node view, slash-menu entry | The blocks themselves and their content model |
| E4 | **Keep drafts** | Change events, canonical JSON, validation on load | Storage, autosave policy, preview, publication |
| E5 | *(AI milestone, M5)* **Review AI suggestions as a diff**: see what would change, then apply or ignore | Typed suggestions, diff decorations, apply as one transaction (one undo step), ignore without touching the document, stale detection | Prompts, the AI provider, cost limits, which suggestions to ask for |
| E6 | *(AI milestone, M5)* **Dictate** text at the cursor | Interim text as a decoration; final text inserted at the cursor; nothing during an IME composition | Microphone access, speech recognition (local or server), retention |
| E7 | **Slash menu**: type `/` to insert a block or run a command | Headless menu state, filtering, keyboard navigation, ARIA combobox and listbox semantics | The list of entries it registers, the labels |
| E8 | **Write on a phone or tablet** | Correct behaviour with virtual keyboards, autocorrect and selection handles on iOS and Android | — |
| E9 | **Paste from a word processor or a web page** | Parsing through the schema, cleaning, link-protocol allow-list | — |
| E10 | **Import and export Markdown** | A documented mapping for every block, including custom ones | When to import or export |
| E11 | **Render HTML** for previews and public pages | HTML output from the same schema | Page layout, styles, caching |

## Hard constraints

- **Free software only.** CeCILL-C for belisama; dependencies under the allow-list in `AGENTS.md`; no `@tiptap-pro`, no hosted editor service, no licence key.
- **No network call in `core`, `blocks` and `vue`**, and no telemetry.
- **No AI in the core packages.** `core`, `blocks` and `vue` never depend on `@lugos/*` nor on any AI SDK or client, and stay usable without AI. AI integration comes later in a separate, optional package (provisional name `@belisama/ai`) that may depend on `@lugos/*`, decided by its own ADR; its calls go through adapters the host controls. lugos never depends on belisama.
- **Framework-agnostic core.** The first consumer uses Vue 3 (Nuxt); the core must not assume it.
- **IME safety.** No document change during a composition. This covers dictation, suggestions and any programmatic change.
- **Accessibility.** Keyboard-only use and screen-reader announcements for menus, suggestions and blocks. The target level is WCAG 2.2 AA (accepted with ADR 0001 on 2026-11-29 at 22:37; the device matrix is chosen for M4).
- **One editor, no real-time collaboration** at first.
- **Localisation.** The editor's interface is in French for the first consumer; every user-facing string must be replaceable by the application.

## Out of scope

- Real-time collaboration, comments and cloud history (at least at first).
- A page or e-mail builder.
- Any hosted service, sync server or paid add-on.
- Any AI client in `core`, `blocks` or `vue`: they never call a model or a transcription service. AI features come later, in an optional milestone and package.
- Storage, uploads, authentication, publication workflow.
- The magazine's own blocks (artwork, event, venue, review): they live in the host application.
- A React adapter. It is possible later, through an ADR, if a real consumer needs it.
