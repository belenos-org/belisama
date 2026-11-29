# Spike: ProseMirror directly

M0 spike variant (plan, "M0 — spike"): the non-AI rich-text editor built on the ProseMirror modules directly, with no ergonomic layer. **Never published**; it exists to be measured against [the Tiptap variant](../tiptap-core/README.md). The outcome is recorded in [ADR 0002](../../docs/decisions/0002-editing-foundation.md) and the [spike report](../../docs/spikes/m0-spike-report.md).

- **Feature set**: headings 1 to 3, paragraphs, bullet and ordered lists, blockquote, strong, emphasis, links on an allow-list (`http`, `https`, `mailto`, relative), a figure (image, required alternative text, plain-text caption) with a node view, cleaned paste through the schema, undo and redo, canonical JSON with validation, a Markdown round trip with `prosemirror-markdown`, keymap and input rules, no programmatic change during an IME composition, a named multi-line textbox.
- **Sources**: `src/` (one file per concern; `// feature: <name>` markers attribute each line to a feature for the measurements).
- **Tests**: `test/editor.test.ts` runs the shared suite of [`../shared/suite.ts`](../shared/suite.ts) on happy-dom.
- **Demo**: `demo/` (`scripts/ci-local.sh spikes` builds it into `dist/spikes/prosemirror-direct/`).

Non-goals: a public API, the slash menu, the generic blocks and anything that M1 decides.
