# Decisions log

Every decision below was taken by the maintainer (Jonathan Mercier) on 2026-11-29. Times are CET. Do not reopen a decision silently: if new evidence challenges one, write it down and ask.

Most of them were taken in the first consumer's repository (`/home/jmercier/Codes/me/familly`) and are recorded there; the source of each is given. Entries marked *proposal* are not decisions.

| Time | Decision | Source |
|---|---|---|
| 13:15 | *Request, not a decision.* The maintainer wants an editor "like Tiptap or GrapesJS" without depending on a paid offer: either a truly free library or an in-house editing library. | `familly/docs/beartmagazine-veille.md`, section "Compléments après les retours de Jonathan" |
| 14:06 | **The article editor is a 100 % open-source, in-house component**, split into a library (`lib:editeur`) and an editing application (`service:studio`). The same decision set chooses Nuxt for web applications, Elysia for back-end services, Scaleway for AI and Storybook for the component catalogue. | `familly/docs/beartmagazine-architecture.md`, section 1; `familly/docs/beartmagazine-veille.md`, "Décisions demandées à Jonathan" |
| 19:48 | **The editing library gets its own repository, on the model of lugos** (remark: "do the same as lugos for the editor"). | `familly` ticket `familly-fuw.13` (Why); amendment in `familly/docs/beartmagazine-architecture.md`, section 2 |
| 19:55 | *Proposal* (written in the familly session, not a decision): the amendment that defines the three packages (`core`, `blocks`, `vue`), keeps the magazine's blocks in the host application, forbids any dependency on lugos, chooses ProseMirror with the MIT core of Tiptap as a fallback decided by a one-week spike, and proposes the names *Belisama* and *Ogmios*. The lugos rule and the spike scope were changed at 22:13 (below). | `familly/docs/beartmagazine-architecture.md`, section 2, box "Amendement proposé le 29/11/2026, 19:55" |
| 19:56 | **Validated: a dedicated repository on the model of lugos, named `belisama`** (Belisama, the Gaulish goddess of the arts and of light), with a **local git repository and no remote**, and **no publication**. Packages are planned under `@belisama/*`; the scope is not reserved. | Maintainer's instruction of 19:56, relayed to this session |
| 22:13 | **`argparse` is allowed by a named exception to the licence allow-list.** Only the package `argparse`, declared `PSF-2.0`, pulled transitively by `prosemirror-markdown` → `markdown-it` 15 → `argparse` `^3`, and used only by the command-line `bin` of `markdown-it`. The exception is by package name and licence: `PSF-2.0` is **not** added to the allow-list, any other `PSF-2.0` package is still refused, and the exception is reviewed if `argparse`'s licence or its use changes. Resolves open question 2. | Maintainer's instruction of 22:13, relayed to this session |
| 22:13 | **lugos will probably become a dependency of belisama later; work starts with the non-AI editor.** The rule "no dependency between belisama and lugos, in either direction" is replaced: `core`, `blocks` and `vue` never depend on `@lugos/*` nor on any AI SDK or client, and stay usable without AI; AI integration comes later in a separate, **optional** package (provisional name `@belisama/ai`) that may depend on `@lugos/*`, decided by its own ADR at the start of the AI milestone; lugos never depends on belisama (no cycle); there is still no network call in `core`, `blocks` and `vue` (calls go through lugos's adapters in the AI package, under the host's control). The plan is re-prioritised: M0 foundations and a spike on the non-AI rich-text editor, M1 `core`, M2 `blocks`, M3 `vue`, M4 hardening, then an AI milestone (M5): suggestions in diff, dictation at the cursor and the AI package. Suggestions and dictation leave the spike. | Maintainer's instruction of 22:13, relayed to this session |
| — | **`vue-learning`: the maintainer writes the Vue adapter himself**, to learn Vue 3. Agents write the core, the tests and the tooling, and do not write `packages/vue` unless asked. Exact time not recorded in the sources. | `familly-fuw.13` (Scope and non-goals); `familly/docs/beartmagazine-veille.md`, rapport F summary ("L'objectif de Jonathan d'apprendre Vue est préservé") |

## Taken over from the familly session

These come with the 19:48 and 19:56 decisions ("on the model of lugos") and with the familly ticket `familly-fuw.13`. ADR 0001 proposes them explicitly so that the maintainer confirms them in one place:

- **Licence CeCILL-C v1.0**, with the same `LICENSE` and `LICENSE.fr` as lugos.
- **Allowed dependency licences:** MIT, Apache-2.0, BSD, ISC, 0BSD and CeCILL (ticket acceptance criterion ED-AC3). Since 22:13, with one named exception: the package `argparse` declared `PSF-2.0` (see the table).
- **No `@tiptap-pro` dependency and no Tiptap Cloud** (report E, recommendation 4; ED-AC3).
- **No network call in the library** (amendment of 19:55; ED-AC3). Since 22:13 the promise is stated for `core`, `blocks` and `vue`; the later, optional AI package makes calls only through adapters that the host controls.
- **lugos (rule replaced at 22:13).** The 19:55 amendment and ED-AC3 forbade any dependency on lugos in either direction. Since 22:13: `core`, `blocks` and `vue` never depend on `@lugos/*` or on any AI SDK; only the later, optional AI package may depend on `@lugos/*`, through its own ADR; lugos never depends on belisama.
- **Magazine blocks stay in the host application**: artwork, event, venue and review use the extension API (amendment of 19:55).
- **Foundation:** ProseMirror (MIT). The library never reimplements `contenteditable`. The MIT core of Tiptap is a fallback if the one-week spike justifies it. GrapesJS is set aside because it is a page builder (amendment of 19:55; report E, sections 1 and 4).
- **The spike is the technical M0** (re-scoped at 22:13). ED-AC2 described a figure block, a suggestion applied or ignored in one transaction and IME-safe dictation. Since 22:13 the spike covers the **non-AI rich-text editor** only ([plan](plan.md#m0--spike-one-week-proposed)), still comparing ProseMirror directly and the MIT core of Tiptap (volume of code, mobile, IME), with the decision recorded in an ADR. Suggestions and dictation move to the AI milestone. The consumer's ticket (`familly-fuw.13`, ED-AC2) is not updated from here.
- **No real-time collaboration in M0** (`familly-fuw.13`, Scope and non-goals).

## Consequences to keep in mind

- **Licence status.** CeCILL-C is free according to the FSF but **not OSI-approved**. Do not describe belisama as OSI-approved.
- **What the licence requires.** CeCILL-C is a weak copyleft that applies per file. Applications may use belisama under any licence, but modifications to belisama's own files stay under CeCILL-C. It is governed by French law, and the English and French texts are both authentic.
- **"100 % free" applies to the whole dependency tree**, development tools included, as in lugos. A licence check that only reads direct dependencies is not enough: see the `markdown-it` finding in [facts.md](facts.md#licence-finding-markdown-it-and-argparse), settled at 22:13 by a named exception for `argparse` only.
- **The library never knows the magazine.** Anything named after the first consumer's content model is a sign that code belongs to the host application.

## Open questions for the maintainer

1. **ADR 0001.** Accept, amend or reject [ADR 0001](../decisions/0001-foundations.md). It is **proposed** only.
2. ~~**Markdown dependency.**~~ **Resolved on 2026-11-29 at 22:13.** `argparse` (declared `PSF-2.0`, pulled by `prosemirror-markdown` → `markdown-it` 15) is allowed by a named exception; `PSF-2.0` is not added to the allow-list (see the table). The Markdown parser is still chosen in ADR 0002, now on technical grounds only.
3. **Consumption before publication.** With no remote, how does the first consumer depend on belisama during development: a local path (`file:` or workspace link), or a git dependency once a remote exists (needs approval)?
4. **npm scope `@belisama`.** Unscoped `belisama` and `@belisama/core`, `@belisama/blocks`, `@belisama/vue` returned 404 on the npm registry on 2026-11-29; whether the npm organisation name is free was not verified. Reserve it now (needs approval) or at first publication?
5. **Real-device testing.** Which iOS and Android devices (and which IME, for example a Japanese or Chinese input method and the Android virtual keyboard) count as evidence for the spike and for M4? Does the maintainer run those checks himself?
6. **Public naming of other editors.** lugos decided that its public documentation does not name the frameworks that inspired it. Does the same apply here? The README currently names only ProseMirror; `AGENTS.md` names `@tiptap-pro` because the ban must be explicit.
7. **Remote host and visibility**, when the time comes: GitHub on the personal account, as for lugos?
8. **The AI milestone.** When M5 starts, and which lugos packages and version the AI package would use. Settled by the ADR of the AI package at the start of M5; not needed before.
