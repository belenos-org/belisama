# Spike: the MIT core of Tiptap

M0 spike variant (plan, "M0 — spike"): the same non-AI rich-text editor as [the ProseMirror variant](../prosemirror-direct/README.md), built on `@tiptap/core`, `@tiptap/pm` and MIT Tiptap extensions only. **Never published**; no `@tiptap-pro` package, private registry or hosted service is used. The outcome is recorded in [ADR 0002](../../docs/decisions/0002-editing-foundation.md) and the [spike report](../../docs/spikes/m0-spike-report.md).

- **Feature set**: identical to the ProseMirror variant, with the extensions configured to the same behaviour (headings 1 to 3 validated, the same link allow-list, no autolink, no link-on-paste, no opening on click). Markdown uses `@tiptap/markdown` (`marked`).
- **Sources**: `src/` (`// feature: <name>` markers attribute each line to a feature for the measurements).
- **Tests**: `test/editor.test.ts` runs the shared suite of [`../shared/suite.ts`](../shared/suite.ts) on happy-dom.
- **Demo**: `demo/` (`scripts/ci-local.sh spikes` builds it into `dist/spikes/tiptap-core/`).

Non-goals: a public API, the slash menu, the generic blocks and anything that M1 decides.
