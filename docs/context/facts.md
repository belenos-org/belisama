# External facts

Two kinds of facts live here, kept apart:

1. **Checked in this session**, on 2026-11-29 between 19:58 and 19:59 CET, with `curl -s https://registry.npmjs.org/<package>/latest` (version, `license` field, dependencies) and the package documents of the registry (publication times).
2. **Taken from report E** (a private document of the first consumer), whose sources were all consulted on 2026-11-29. They were **not re-checked here** unless repeated in part 1. Source numbers refer to that report's list.

Re-check versions before pinning: they move weekly. The registry's `license` field is a declaration by the publisher, not a legal review of the files.

## 1. Checked in this session (npm registry, 2026-11-29, 19:58–19:59 CET)

### ProseMirror modules

| Package | `latest` | Licence | Runtime dependencies |
|---|---|---|---|
| `prosemirror-model` | 1.25.13 | MIT | `orderedmap` |
| `prosemirror-state` | 1.4.4 | MIT | `prosemirror-model`, `prosemirror-transform`, `prosemirror-view` |
| `prosemirror-view` | 1.44.0 (published 2026-11-24) | MIT | `prosemirror-model`, `prosemirror-state`, `prosemirror-transform` |
| `prosemirror-transform` | 1.12.7 | MIT | `prosemirror-model` |
| `prosemirror-commands` | 1.7.2 | MIT | model, state, transform |
| `prosemirror-history` | 1.5.2 | MIT | `rope-sequence`, view, state, transform |
| `prosemirror-keymap` | 1.2.3 | MIT | `w3c-keyname`, state |
| `prosemirror-inputrules` | 1.7.0 | MIT | state, transform |
| `prosemirror-schema-basic` | 1.2.5 | MIT | model |
| `prosemirror-schema-list` | 1.6.1 | MIT | model, state, transform |
| `prosemirror-dropcursor` | 1.8.4 | MIT | view, state, transform |
| `prosemirror-gapcursor` | 1.4.1 | MIT | view, model, state, keymap |
| `prosemirror-changeset` | 2.4.6 (published 2026-11-02) | MIT | `prosemirror-transform` |
| `prosemirror-markdown` | 1.14.0 | MIT | `markdown-it` (`>=14 <=15`), model |
| `orderedmap` 2.1.1, `rope-sequence` 1.3.4, `w3c-keyname` 2.2.8 | — | MIT | none |

### Licence finding: `markdown-it` and `argparse`

- `markdown-it` 15.0.3 (`latest`, MIT) depends on `argparse` `^3.0.3`, `entities` `^8.1.0`, `linkify-it`, `mdurl`, `punycode.js` and `uc.micro`.
- `argparse` 3.0.1 to 3.0.4 declare **`PSF-2.0`**; 2.0.x and 3.0.0 declare `Python-2.0`. **Neither is in the allow-list.** `markdown-it` 14.x depended on `argparse` `^2.0.1`.
- The other dependencies are allowed: `entities` 8.1.0 (BSD-2-Clause), `linkify-it` 6.1.0, `mdurl` 2.1.0, `punycode.js` 2.3.1 and `uc.micro` 3.0.0 (MIT).
- Consequence: `prosemirror-markdown` could not pass the whole-tree licence check under the allow-list alone. This was open question 2 in [decisions.md](decisions.md#open-questions-for-the-maintainer), resolved on 2026-11-29 at 22:13 by a named exception for `argparse` declared `PSF-2.0` only (`argparse` declaring `Python-2.0` is not covered). The version actually resolved by an install was **not** checked (nothing was installed).

### Tiptap (MIT core, fallback candidate)

| Package | `latest` | Licence | Notes |
|---|---|---|---|
| `@tiptap/core` | 3.35.1 (published 2026-11-27) | MIT | No runtime dependency; peer `@tiptap/pm` |
| `@tiptap/pm` | 3.35.1 | MIT | Re-exports ProseMirror modules, including `prosemirror-changeset` `^2.4.4` and `prosemirror-tables`, but **not** `prosemirror-markdown` |
| `@tiptap/vue-3` | 3.35.1 | MIT | Peers: `vue`, `@tiptap/core`, `@tiptap/pm`, `@floating-ui/dom` |
| `@tiptap/markdown` | 3.35.1 | MIT | Depends on `marked` `^17.0.1` (`marked` 18.3.0 is MIT, no dependency) |
| `prosemirror-tables` | 1.8.5 | MIT | Pulled by `@tiptap/pm` |

### Other candidates

| Package | `latest` | Licence | Notes |
|---|---|---|---|
| `@handlewithcare/prosemirror-suggest-changes` | 0.1.8 | MIT | No runtime dependency; ProseMirror modules as peers |
| `@prosemirror-adapter/vue` | 0.5.5 | MIT | Depends on `@prosemirror-adapter/core` 0.5.5 (MIT, depends on `@ocavue/utils`, MIT 1.13.0); peer `vue` |
| `vue` | 3.5.46 | MIT | Peer of the adapter |

### Name availability (`belisama`)

- On 2026-11-29 at 19:58 CET, the npm registry returned **404** for `belisama`, `@belisama/core`, `@belisama/blocks` and `@belisama/vue`. An npm search for `belisama` returned one unrelated package (`krolis`).
- Whether an npm **user or organisation** named `belisama` exists was **not** verified (the npm website answered 403 to a script).
- GitHub search returned 9 repositories whose names contain `belisama`, all unrelated (for example `belisama/Belisama`, "Art and Stories").

## 1b. Toolchain pins re-verified for M0 task T2 (2026-11-29, 22:39 CET)

Re-checked before pinning, as required by ADR 0001, section 4. **No difference from lugos's pins.**

- **npm packages**, with `curl -s https://registry.npmjs.org/<package>/<version>` (`version` and `license` fields of the version document):

  | Package | Version | Declared licence | Note |
  |---|---|---|---|
  | `@biomejs/biome` | 2.6.9 | MIT OR Apache-2.0 | also `latest` |
  | `@changesets/cli` | 3.1.0 | MIT | |
  | `@types/node` | 22.20.7 | MIT | |
  | `@vitest/coverage-v8` | 5.1.2 | MIT | |
  | `typescript` | 7.0.2 | Apache-2.0 | also `latest` |
  | `vite` | 7.3.8 | MIT | `latest` is 8.4.0; held at 7.x (lugos: Vite 8 pulls `lightningcss`, MPL-2.0). Vitest 5.1.2 accepts `vite` `^6.4.0 \|\| ^7.0.0 \|\| ^8.0.0` as a peer |
  | `vitest` | 5.1.2 | MIT | also `latest` |
  | `bun` (npm package of the runtime) | 1.4.5 | MIT | |

- **Container images**, with `skopeo inspect --raw docker://<image>` (sha256 of the raw OCI index) and `skopeo inspect` (`Digest` field), both equal to lugos's pins:
  - `docker.io/oven/bun:1.4.5-slim` → index `sha256:b780593f3e10918cbdaec3d5a08d52224b9198069a65eb47812085c2ec007643` (linux/amd64 and linux/arm64);
  - `docker.io/library/node:22.23.5-bookworm-slim` → index `sha256:be979e5523c76fa4d5ca4ebd3099078f220aa47ec39c48ad5b5df9314debd6eb` (linux/amd64, arm/v7, arm64/v8, ppc64le), image environment `NODE_VERSION=22.23.5`.
- **Installed tree.** `bun.lock` was started from lugos's M0 lockfile (commit `e7454fd`, same seven development dependencies) with only the workspace names changed; `bun install --frozen-lockfile` in the pinned Bun image accepted it unchanged and installed 85 packages. The licence of every installed package is checked by `scripts/check-licences.ts` (task T3): on 2026-11-29, `bun pm licenses --json` reported 85 packages — 76 MIT, 3 ISC, 3 Apache-2.0, 2 `MIT OR Apache-2.0`, 1 BSD-3-Clause — with no violation, no `argparse` (no Markdown dependency yet) and no package resolved from a registry other than `registry.npmjs.org`.

## 1c. Spike dependencies verified for M0 task T7 (2026-11-29, 23:01 CET)

Every version resolved in `bun.lock` for the two spike variants and the test DOM was read with `curl -s https://registry.npmjs.org/<package>/<version>`. The full table is in the [spike report](../spikes/m0-spike-report.md#versions-and-licences-verified). In short:

- ProseMirror modules as in section 1, unchanged since 19:58 (`prosemirror-view` 1.44.0, `prosemirror-model` 1.25.13 and so on), all MIT; `prosemirror-markdown` 1.14.0 and `markdown-it` 15.0.3 (MIT).
- **`markdown-it` 15.0.3 still depends on `argparse` `^3.0.3`**; the install resolved `argparse` **3.0.4, declared `PSF-2.0`**, covered by the named exception. In the installed package, only `bin/markdown-it.mjs` references `argparse` (checked in the sources), and the spike bundle does not contain it.
- `markdown-it` requires `entities` `^8.1.0` (8.1.0, BSD-2-Clause) although `entities` 9.0.0 is the `latest`; `happy-dom` requires `^7.0.1` (7.0.1, BSD-2-Clause). Both versions are installed.
- Tiptap 3.35.1: `@tiptap/core`, `@tiptap/pm` and the extensions used are MIT; `@tiptap/pm` also pulls `prosemirror-tables` 1.8.5, `prosemirror-changeset` 2.4.6 and `prosemirror-dropcursor` 1.8.4 (MIT); `@tiptap/extension-link` pulls `linkifyjs` 4.4.0 (MIT); `@tiptap/markdown` requires `marked` `^17.0.1`, resolved to 17.0.6 (MIT; `latest` is 18.3.0).
- `happy-dom` 21.0.4 (MIT) depends on `ws` 8.23.1, `entities` 7.0.1, `whatwg-mimetype` 3.0.0, `buffer-image-size` 0.6.4, `@types/ws` 8.18.2, `@types/whatwg-mimetype` 3.0.2 and `@types/node` (`>=20.0.0`, deduplicated to 22.20.7): all allowed. jsdom 31.0.1 (MIT, 18 dependencies) and linkedom 0.18.15 (ISC) were read on the registry only.
- After install, `scripts/check-licences.ts` reported 131 installed packages and no violation. **Finding**: `bun pm licenses --json` lists one entry per package name, so the second installed version of `entities` is not read by the check; both versions were verified by hand.

## 1d. Target sizes verified for D-8 (2026-11-30, 00:38 CET)

Read with `curl -sL` (and `html2text`) on 2026-11-30 between 00:37 and 00:38 CET:

- **WCAG 2.2, SC 2.5.8 Target Size (Minimum), Level AA** ([Understanding 2.5.8](https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum.html)): pointer targets at least **24 × 24 CSS pixels**, with five exceptions: *spacing* (an undersized target whose 24-pixel circle, centred on it, intersects no other target or circle), *equivalent* (another control does the same and meets the size), *inline* (in a sentence, or constrained by the line height of text), *user-agent control* (unmodified browser control) and *essential*. The page names the people it serves: hand tremors, spasticity, specialised input devices, touchscreen users, one-handed use, shaking environments such as public transport, large fingers. It advises "for important links/controls, consider aiming for the stricter 2.5.5".
- **WCAG 2.2, SC 2.5.5 Target Size (Enhanced), Level AAA** ([Understanding 2.5.5](https://www.w3.org/WAI/WCAG22/Understanding/target-size-enhanced.html)): at least **44 × 44 CSS pixels**, with the exceptions *equivalent*, *inline*, *user-agent control* and *essential* (no spacing exception).
- **Apple Human Interface Guidelines, Accessibility** (JSON of the page, `developer.apple.com/tutorials/data/design/human-interface-guidelines/accessibility.json`): iOS and iPadOS default control size **44 × 44 pt**, minimum **28 × 28 pt**; macOS 28 × 28 pt default, 20 × 20 pt minimum. "Consider spacing between controls as important as size."
- **Android developers, "Make apps more accessible"** ([page](https://developer.android.com/guide/topics/ui/accessibility/apps)): a touch target size of at least **48 dp × 48 dp**.

Not verified: how a CSS pixel maps to a point or a dp on a given device (it depends on the device pixel ratio and the browser's viewport); the three units are close but not equal.

## 1e. ARIA mapping of the slash menu, verified for D-5 (2026-11-30, 00:46 CET)

Read with `curl -sL` (and `html2text`) on 2026-11-30 between 00:44 and 00:46 CET, for [ADR 0003](../decisions/0003-core-design.md), section 6:

- **WAI-ARIA 1.2** ([W3C Recommendation](https://www.w3.org/TR/wai-aria-1.2/)):
  - `combobox`: "A `combobox` input *MAY* be either a single-line text field that supports editing and typing or an element that only displays the current value of the `combobox`." Authors *MUST* set `aria-expanded` on it and `aria-controls` to its popup (`listbox`, `tree`, `grid` or `dialog`); its implicit `aria-haspopup` is `listbox`.
  - `textbox`: supported states and properties `aria-activedescendant`, `aria-autocomplete`, `aria-errormessage`, `aria-haspopup`, `aria-invalid`, `aria-multiline`, `aria-placeholder`, `aria-readonly`, `aria-required`; `aria-controls` is inherited (global). `aria-expanded` is **not** among them.
  - `aria-expanded`, "Used in Roles": `application`, `button`, `checkbox`, `combobox`, `gridcell`, `link`, `listbox`, `menuitem`, `row`, `rowheader`, `tab`, `treeitem` (no `textbox`).
  - `aria-activedescendant`: allowed when "the element with DOM focus is a `combobox`, `textbox` or `searchbox` with `aria-controls` referring to an element that supports `aria-activedescendant`, and the value of `aria-activedescendant` refers to an owned element of the controlled element".
- **WAI-ARIA Authoring Practices, combobox pattern** ([APG](https://www.w3.org/WAI/ARIA/apg/patterns/combobox/)), listbox popup: DOM focus stays on the combobox and `aria-activedescendant` moves the assistive-technology focus; Down Arrow on the last option "either returns focus to the combobox or does nothing" (Up Arrow likewise on the first); Home and End are optional (first or last option, or the text cursor); Escape closes the popup; Enter accepts the active option. The APG also advises relying on the browser's editing functions for `contenteditable` and not capturing their keys.
- **HTML serialisation of happy-dom 21.0.4**, observed on 2026-11-30 at 00:55 CET in the pinned Bun image (`outerHTML` of a `p` with a `title` attribute and text, both holding `<`, `>`, `&`, `"` and U+00A0): `<p title="a<b>&amp;&quot;c ">x&nbsp;&lt;y&gt;&amp;"</p>`. Text escapes `&`, `<`, `>` and U+00A0; attribute values escape `&` and `"` only. Whether current browsers also escape `<` and `>` in attribute values was not checked.
- Not verified: how screen readers (VoiceOver, NVDA, Orca) announce `aria-activedescendant` on a `textbox` rather than a `combobox`. The manual criterion MC-2 checks it.

## 1f. ProseMirror behaviour observed in M1-T5 (2026-11-30, 01:37 CET)

Observed in the pinned Bun image with prosemirror-model 1.25.13 (and read in its `dist/index.js`):

- `NodeType.createAndFill()` without attributes passes `null` to `computeAttrs`, which reads `value && value[name]`: a required attribute (no `default`) gets `null` instead of raising "No value supplied for attribute". With an attribute object that lacks the attribute, it does raise. `MarkType.create()` takes the same path.
- `Node.check()` runs `checkAttrs`, which refuses attributes that the type does not declare ("Unsupported attribute").

## 1g. Vue 3 component libraries, verified for the maintainer's question on the UI (2026-11-30, 10:06 CET)

Read from the npm registry (`registry.npmjs.org`, latest dist-tag) and unpkg on 2026-11-30. Transitive licences are those of each dependency's latest version, an approximation of a real install.

| Package | Latest (date) | Licence | Notes |
|---|---|---|---|
| `reka-ui` | 2.12.0 (2026-11-27) | MIT | Headless, successor of `radix-vue` (1.9.17, last release 2025-02-28). 18 packages in its tree: 14 MIT, 3 Apache-2.0 (`@internationalized/date`, `@internationalized/number`, `@swc/helpers`), 1 0BSD (`tslib`); no install script. Exports `ToolbarRoot`, `ToggleGroupRoot`, `DropdownMenuRoot`, `PopoverRoot`, `TooltipRoot`, `DialogRoot`, `ListboxRoot`, `ComboboxRoot`, `Separator`, `Label`, `VisuallyHidden`. 13,257,732 downloads from 2026-10-31 to 2026-11-29. Repository github.com/unovue/reka-ui. |
| `@ark-ui/vue` | 5.40.1 (2026-11-23) | MIT | Headless, on Zag.js state machines. 89 packages in its tree: 86 MIT, 3 Apache-2.0. 189,419 downloads over the same month. |
| `@headlessui/vue` | 1.7.23 (2024-09-09) | MIT | No release for more than two years. |
| `vuetify` | 4.3.5 (2026-11-26) | MIT | Styled (Material Design). |
| `quasar` | 2.36.0 (2026-11-26) | MIT | Styled framework. |
| `@nuxt/ui` | 4.13.1 (2026-11-23) | MIT | Built on `reka-ui` and Tailwind CSS; depends on Nuxt modules and on `@tiptap/*` (its own editor component). |
| `primevue` | 5.0.6 (2026-11-27) | `SEE LICENSE IN LICENSE.md` | **Commercial since version 5**: its LICENSE.md (unpkg) describes "a family of commercial UI libraries by PrimeTek Informatics", a free Community License only below revenue, staff and funding limits, a paid Commercial License, and "A valid license key is required"; it depends on `@primeui/license-manager`. Refused by AGENTS.md principle 2 (`SEE LICENSE IN`, licence key). |

## 1h. CSS `light-dark()` support, verified for the stylesheet's fallback (2026-11-30, 11:05 CET)

Read from MDN's browser-compat-data (`css/types/color.json`, branch `main`, `css.types.color.light-dark`) on 2026-11-30: standard track, not experimental; added in Chrome 123, Firefox 120 and Safari 17.5. `core`'s stylesheet keeps the light colours in an `@supports not (color: light-dark(#000, #fff))` block for older browsers.

## 1i. HTML figure and quotation attribution, verified for ADR 0004 (2026-11-30, 11:15 CET)

Read in the WHATWG HTML Living Standard, section 4.4 "Grouping content" (`html.spec.whatwg.org/multipage/grouping-content.html`) on 2026-11-30: "Attribution for the quotation, if any, must be placed outside the blockquote element"; one example uses "a blockquote element … in conjunction with a figure element and its figcaption to clearly relate a quote to its attribution"; "The figure element represents some flow content, optionally with a caption, that is self-contained"; "The figcaption element represents a caption or legend for the rest of the contents of the figcaption element's parent figure element".

## 1j. npm scope, GitHub and licence texts, checked for publication (2026-11-30, 16:36–16:45 CET)

- **npm scope.** `npm org ls belisama` answered `404 Not Found - GET https://registry.npmjs.org/-/org/belisama/user - Scope not found`, and `https://registry.npmjs.org/-/org/belisama/package` answered `404 {"error":"Scope not found"}`: the organisation `belisama` does not exist. `belisama`, `@belisama/core`, `@belisama/blocks`, `@belisama/vue` and `@belisama/ai` all answered 404. `npm org --help` lists only `set`, `rm` and `ls`: the command line cannot create an organisation. npm's documentation (`npm/documentation`, `content/organizations/creating-and-managing-organizations/creating-an-organization.mdx`, branch `main`) says that an organisation is created from the npm website while signed in; its name becomes the scope, and the "Unlimited public packages" plan is free.
- **GitHub.** `bioinfornatics/lugos` is public (`gh api repos/bioinfornatics/lugos`); `bioinfornatics/belisama` answered 404 (not created). `gh auth status` shows `bioinfornatics` active, with the `repo` and `workflow` scopes.
- **Licence texts.** `https://cecill.info/licences/Licence_CeCILL-C_V1-en.txt` and `-fr.txt`, fetched over HTTPS with certificate verification (the server omits its intermediate certificate, *GEANT TLS RSA 1*; it was fetched from the address in the certificate and verified against the system's HARICA root), have the sha256 `6d042f4f…` and `e328dda9…`: byte-identical to `LICENSE` and `LICENSE.fr`. The caveat on `LICENSE.fr` below is closed.
- **Other editors' licences** (npm registry, `latest`, for the README's *Why another editor?*): `@tiptap/core` 3.35.1 MIT; `@blocknote/core` 0.57.0 MPL-2.0 and `@blocknote/xl-ai` 0.57.0 `GPL-3.0 OR PROPRIETARY`; `ckeditor5` 49.1.0 and `tinymce` 8.11.0 `SEE LICENSE IN …`, whose texts offer the GNU GPL version 2 or later or commercial terms; `lexical` 0.53.0 MIT; `@milkdown/core` 7.23.1 MIT; `@editorjs/editorjs` 2.31.7 Apache-2.0; `quill` 2.0.3 BSD-3-Clause; `prosemirror-view` 1.44.0 MIT. Tiptap's guide to Pro extensions (`tiptap.dev/docs/guides/pro-extensions`) still names `registry.tiptap.dev` and `TIPTAP_PRO_TOKEN`, and its pricing page lists Track Changes, Comments and the AI Toolkit.

## 1k. Suggestion libraries, lugos ports and speech recognition, checked for ADR 0005 (2026-11-30, 16:50 CET)

Gathered by a delegated read-only research task on 2026-11-30 and used by [ADR 0005](../decisions/0005-suggestions-dictation-ai.md).

- **npm registry** (`latest` and the `time` field): `prosemirror-changeset` 2.4.6, published 2026-11-02, MIT, depends on `prosemirror-transform ^1.0.0` only (MIT down to `orderedmap` 2.1.1); `@handlewithcare/prosemirror-suggest-changes` 0.1.8, published 2025-11-18 (8 versions since 2025-03-04), MIT, no dependency, peers `prosemirror-model`, `-state`, `-transform`, `-view` `^1.0.0`; `@manuscripts/track-changes-plugin` 2.4.0 (2026-06-20), Apache-2.0, exact pins of older modules (`prosemirror-view` 1.41.0, `prosemirror-model` 1.25.0) plus `debug` 4.4.3; `prosemirror-suggestion-mode` 1.0.79 (2025-03-31, 39 versions in about a month); `prosemirror-track-changes` does not exist.
- **`prosemirror-changeset` 2.4.6 README** (`unpkg.com/prosemirror-changeset@2.4.6/README.md`): `ChangeSet.create(doc, combine?, tokenEncoder?, changes?)`, `addSteps(newDoc, maps, data)` (does not mutate), `changes: readonly Change[]` with `fromA`, `toA`, `fromB`, `toB`, `deleted`, `inserted`; `simplifyChanges(changes, doc)` widens mixed changes to whole words; the default encoder compares nodes by name and text by character, ignoring marks and attributes.
- **`@handlewithcare/prosemirror-suggest-changes` 0.1.8 README**: needs `insertion`, `deletion` and `modification` marks in the schema (`addSuggestionMarks`), and these marks allowed on `doc`; `withSuggestChanges` rewrites transactions into marks; `applySuggestion(id)`, `revertSuggestion(id)` and range variants.
- **lugos** at `10cc7f6` (2026-11-30 16:42): ten packages, all `0.0.0` and `private`; `@lugos/core` is not on npm; milestones M0 to M4 accepted. `ModelPort` (`packages/core/src/ports/model.ts:9-13`) always streams; `TranscriptionPort` (`packages/core/src/ports/transcription.ts:4-28`) takes `{ audio, mediaType, language?, signal }` and returns `{ text, segments, language? }`, with no interim results; an agent's `output` schema gives typed structured output (`packages/core/src/runtime/agent.ts:29-54`); `@lugos/hitl` approves tool calls, not document edits.
- **MDN `SpeechRecognition`** (page modified 2026-11-16): "On some browsers, speech recognition uses a server-based recognition engine by default. Your audio is sent to a web service for recognition processing"; `processLocally` asks for on-device recognition; not Baseline. Safari support not verified.
- **Not verified:** the licence of `debug`; why the `suggest-changes` package document was modified on 2026-10-14 without a release; Safari's support of `SpeechRecognition`.

## 1l. GitHub organisations and npm names, checked for the repository's location (2026-12-01, 19:56–20:02 CET)

- `gh api users/belenos`, `users/belisama` and `users/lugos` return existing personal accounts (created in 2012, 2021 and 2012): these names cannot be organisations. `belenos-dev`, `belenosjs`, `belenos-oss`, `belenos-org` and `belenoshq` answered 404 at 19:56.
- At 20:02, `gh api orgs/belenos-org`, `orgs/belisama-org` and `orgs/lugos-org` return organisations created on 2026-12-01 between 18:59 and 19:01 UTC, on the free plan, with no repository and two-factor authentication not required; `gh api user/memberships/orgs/<org>` gives `active admin` for `bioinfornatics` on each.
- npm: `https://registry.npmjs.org/-/org/belisama/package` answers 200 (`{}`) since 2026-12-01 (it was 404 on 2026-11-30): the scope exists. `npm whoami` and `npm org ls belisama` fail with E401 (the session's token is no longer valid), so membership is not verified. `@belenos` answered 404 (free) at 19:56.
- Separate GitHub and npm names are common: `@vue/runtime-core` 3.5.46 points to `github.com/vuejs/core`; `@tanstack/query-core` and `@tanstack/react-query` 5.108.4 (prefixed names under one scope) point to `github.com/TanStack/query` (npm registry, 2026-12-01).

## 1m. First runs on GitHub (2026-12-01, 21:16–21:18 CET)

- `gh repo create belenos-org/belisama --public` created the repository; `main` was pushed at 21:16; `PUT repos/belenos-org/belisama/private-vulnerability-reporting` then `GET` gave `enabled: true`. GitHub reports the licence as `NOASSERTION`: its licence detection does not recognise CeCILL-C.
- `.github/workflows/ci.yml` ran for the first time (run `46735816701`): `dco` passed; `gates` failed in `test-bun` on `scanNetwork > checks the sources of core, blocks and vue, and the demo, only`, whose expected list followed the directory order of the local file system. The violations are now sorted by path and line; run `46736075399` passed every stage (`dco`, `install`, `check`, `test-bun` 511 pass, `test-node` 511 passed, coverage table printed).

## 1n. lugos in the umbrella organisation (2026-12-01, 21:54 CET)

- `gh api repos/belenos-org/lugos` returns the public repository `belenos-org/lugos`, and `repos/bioinfornatics/lugos` now redirects to it. The lugos working copy's remote is `https://github.com/belenos-org/lugos.git`; its commit `24ab91c` (21:41) points its links there, and its README has a section *lugos and belisama*. belisama's README link to lugos is updated accordingly.

## 1o. npm publication, Bun and Changesets, checked for ADR 0006 (2026-12-01, 21:55–22:10 CET)

Delegated read-only research (subagent `20261201_12`), with sources checked on 2026-12-01, plus the agent's own checks.

- **npm trusted publishing** is generally available since 2025-07-31 ([changelog](https://github.blog/changelog/2025-07-31-npm-trusted-publishing-with-oidc-is-generally-available/)): npm CLI 11.5.1 or later, Node 22.14.0 or later, `id-token: write`, GitHub-hosted runners only. Provenance is generated automatically when the repository and the package are public. A configuration names the owner, the repository, the workflow file name and optionally an environment; it expires if no publication succeeds within two days. **It can only be configured for a package that exists** ([docs](https://docs.npmjs.com/trusted-publishers); `npm trust`: "Package must exist"; [npm/documentation#1926](https://github.com/npm/documentation/issues/1926) still open). The two npm pages disagree on the number of configurations per package (ten or one). Open bugs: npm/cli#10265, #9969, #9088.
- **Staged publishing** (npm 11.15.0 or later): `npm stage publish` queues a version for the maintainer's 2FA approval; for a package that does not exist it publishes a public `0.0.0-stage` placeholder ([docs](https://docs.npmjs.com/staged-publishing)).
- **`npm publish ./x.tgz`** publishes a tarball made by another tool, reads its manifest, honours its `publishConfig`, runs the OIDC and provenance steps, and runs no lifecycle script ([docs](https://docs.npmjs.com/cli/v11/commands/npm-publish), [source](https://github.com/npm/cli/blob/latest/lib/commands/publish.js)). Provenance requires `repository.url` to match the GitHub repository ([docs](https://docs.npmjs.com/generating-provenance-statements)). Not tested end to end: a Bun-packed tarball published by npm with OIDC.
- **Bun 1.4.5** (tested offline in the pinned image): `bun pm pack` rewrites `workspace:^` to `^<version>`, `workspace:~` to `~<version>` and `workspace:*` to `<version>` in `dependencies`, `peerDependencies`, `optionalDependencies` and `devDependencies` ([docs](https://bun.com/docs/pm/workspaces)). `bun publish` has no provenance (the options that turn it on are errors) and no OIDC (oven-sh/bun#15601 open; PRs #30522 and #29374 closed unmerged). On this repository `bun pm pack` also shipped `dist/.tsbuildinfo` until `files` excluded it (`b0f230a`).
- **Changesets 3.1.0**: issue [#1468](https://github.com/changesets/changesets/issues/1468) (workspace ranges under Bun) still open; v3 recognises npm, pnpm and yarn and falls back to npm otherwise. `changeset version` leaves `workspace:*`, `workspace:^` and `workspace:~` as they are. In v3 a bump of a peer dependency bumps its dependents by a patch version ([announcement](https://github.com/changesets/changesets/blob/main/docs/blog/announcing-changesets-v3.md)).
- **Dist-tags**: observed on the registry (no written rule found), the first publication sets `latest` whatever `--tag` says; npm 11 refuses to publish a pre-release without `--tag`; a caret range does not match pre-releases.
- **ProseMirror practice** (`npm view`, 2026-12-01): `@tiptap/pm` 3.35.1, `prosemirror-markdown` 1.14.0, `@milkdown/prose` 7.23.1, `@remirror/pm` 3.0.1 and `prosemirror-tables` 1.8.5 all use caret ranges on `prosemirror-*`. `prosemirror-model` 1.25.13 throws "…looks like multiple versions of prosemirror-model were loaded"; `prosemirror-state` 1.4.4 throws "Adding different instances of a keyed plugin". Reports: [tiptap#577](https://github.com/ueberdosis/tiptap/issues/577), [tiptap#6762](https://github.com/ueberdosis/tiptap/issues/6762), [tiptap#7969](https://github.com/ueberdosis/tiptap/issues/7969), [prosemirror#1471](https://github.com/ProseMirror/prosemirror/issues/1471). `@tiptap/extension-image` 3.35.1 declares `@tiptap/core` `3.35.1` as a peer dependency and has no dependency.
- **GitHub environments**: required reviewers are available to public repositories on the free plan (up to six reviewers; self-review allowed unless prevented) ([docs](https://docs.github.com/en/actions/reference/workflows-and-actions/deployments-and-environments)).
- **npm tokens** (checked by the agent at 22:08 on [docs.npmjs.com](https://docs.npmjs.com/about-access-tokens)): "Legacy access tokens have been removed"; granular tokens take an expiration date and a "Bypass 2FA" option, false by default, which overrides account and package 2FA for publishing; "The ability to publish new package versions directly with a granular access token will be removed in January 2027" (re-read at 22:15). The trusted-publishers page confirms that a new configuration "must complete its first successful publish within 2 days" or expires.
- **Images** (22:15): the pinned `node:22.23.5` image ships npm 10.9.9 (reviewer's check); `docker.io/library/node:24-slim` runs Node 24.23.0 with npm 11.21.3.

## 1p. A browser engine for end-to-end tests (2026-12-02, 06:53–06:57 CET)

Measured by the agent for [ADR 0007](../decisions/0007-end-to-end-tests.md), with a throw-away CDP client of about forty lines (`node:child_process` only, `--remote-debugging-pipe`, messages separated by NUL bytes):

- **Compositions.** On a `contenteditable` with the caret after `ab`, `Input.imeSetComposition` (`´`, then `é`) then `Input.insertText` (`é`) gave, in order: `compositionstart`, `compositionupdate:´`, `beforeinput:´` and `input:´` with `isComposing`, `compositionupdate:é`, `beforeinput:é`, `input:é` (twice: update then commit), `compositionend:é`; the text became `abé`. Same result in Chromium 157.0.8103.78 (Fedora 44, host) and in Chromium 156.0.8078.114 (Debian 12) in a container run with `--network=none`.
- **Paste.** `data:` pages have no `navigator.clipboard` (not a secure context). A page served by `Fetch.enable` and `Fetch.fulfillRequest` under `https://belisama.test/` (no socket, no network) has it; after `Browser.grantPermissions` (`clipboardReadWrite`, `clipboardSanitizedWrite`) and `Emulation.setFocusEmulationEnabled`, `navigator.clipboard.write` of `text/html` and `text/plain` succeeded, and `Input.dispatchKeyEvent` (`rawKeyDown`, Ctrl, `commands: ['paste']`) fired a native `paste` event with `clipboardData.types` `text/plain,text/html` and the written HTML (`<script>` included, wrapped in `<html><body>`), and the browser inserted `<b>X</b>` (no script). Observed on the host and in the container, offline.
- **Image.** `FROM docker.io/library/node:22.23.5-bookworm-slim@sha256:be979e5523c76fa4d5ca4ebd3099078f220aa47ec39c48ad5b5df9314debd6eb`, `apt` sources `http://snapshot.debian.org/archive/debian/20261201T000000Z bookworm main` and `…/debian-security/20261201T000000Z bookworm-security main` (`check-valid-until=no`), `apt-get install --no-install-recommends chromium fonts-dejavu-core`: Chromium **156.0.8078.114** "built on Debian GNU/Linux 12 (bookworm)"; image size 925,464,996 bytes.
- **Licence.** Debian's `/usr/share/doc/chromium/copyright` and `chromium-common/copyright` (in the image above; `License:` fields counted): BSD-3-clause 728, Apache-2.0 146, public domain 52, `MPL-1.1 or GPL-2+ or LGPL-2.1+` 18, MIT 18, LGPL-2.0+ 10, `MPL-1.1 or GPL-2.0 or LGPL-2.1` 8, GPL-2+ 6, then Unicode, Ms-PL, MPL-2.0, LGPL-2.1, ICU, zlib, MPL-1.1, LGPL-2+, LGPL-2, ISC, GPL-3+, GPL-2.0, BSL-1, BSD-2-clause and Apple-license. Debian ships `chromium` in `main` (free software by the DFSG). Fedora's package declares `BSD-3-Clause AND LGPL-2.1-or-later AND Apache-2.0 AND IJG AND MIT AND GPL-2.0-or-later AND ISC AND OpenSSL AND (MPL-1.1 OR GPL-2.0-only OR LGPL-2.0-only)`.
- **Verified by the independent reviewer** (07:00): neither Playwright (`keyboard.insertText` only) nor Puppeteer (`sendCharacter` only) has a public composition method; Bun's `LICENSE.md` says "Bun statically links JavaScriptCore (and WebKit) which is LGPL-2 licensed".
- **Measured at M4-T2** (2026-12-02, 11:08–11:23 CET, workstation, podman 5.8.9):
  - **Image.** `scripts/e2e.Containerfile` (the Containerfile above, with `ARG NODE_IMAGE`/`FROM ${NODE_IMAGE}`, apt `Acquire::Retries "5"` and `Acquire::http::Timeout "60"`, and `USER node`) built in **20 s**: the indexes (9.4 MB) in 1 s, then 208 MB of packages in 9 s (22.1 MB/s from `snapshot.debian.org`). Chromium **156.0.8078.114** (unchanged); tag `localhost/belisama-e2e:544d7a09b67f`, image ID `5e0cbf4c62f61e51f2d79d868a191dcbc89cba9c0fb3e476f3bf609b2d51b98c`, **925,466,836 bytes**. A local build's ID is not reproducible across machines (layer timestamps); its package versions are, by the snapshot. `install` with the image present: 3 s, the image skipped.
  - **Stage.** `scripts/ci-local.sh e2e`, warm: **0.9 s** wall-clock (the packages and pages built in the Bun image, then 9 tests in 2 files, each file launching its own Chromium; Vitest reported 487 ms). GitHub's runners build the image on every run; measured after the push (run 46885285570 on `742c03b`, 2026-12-02 13:51 CET: `install` with the image build 29 s, `check` 4 s, `test-bun` 7 s, `test-node` 17 s, `e2e` 7 s; the `gates` job 68 s).
  - **Debian's wrapper.** `/usr/bin/chromium` sources `/etc/chromium.d/*`, which exports `GOOGLE_API_KEY`, `GOOGLE_DEFAULT_CLIENT_ID` and `GOOGLE_DEFAULT_CLIENT_SECRET` and adds `--enable-remote-extensions`, `--load-extension=…`, `--enable-gpu-rasterization`, `--disable-pings` and `--show-component-extension-options`; the driver runs `/usr/lib/chromium/chromium` directly.
  - **Workers.** A dedicated worker's target has no Fetch domain (`'Fetch.enable' wasn't found`); its request to `https://example.org/` was paused on its page's session and refused. A shared worker is not a child of the page: with the browser-level `Target.setAutoAttach` filtered to `service_worker` and `shared_worker` removed, its request was not seen within 10 s; with it, the request was paused and refused (the page's session does not see it, so the worker's own session did).
  - **Other findings.** Chromium requests `/favicon.ico` on each page (the pages declare `<link rel="icon" href="data:,">`); Vite's default configuration loader writes a bundle into `node_modules/.vite-temp`, which fails (`EROFS`) on the read-only mount, and `--configLoader runner` does not; a page's `img-src` policy refuses `https://example.org/x.png` before any request, reported by the `securitypolicyviolation` event.

## 1q. Vue 3 tooling under TypeScript 7 (2026-12-02, 15:41–16:10 CET)

Read by a delegated research agent with `curl` on `registry.npmjs.org` and `api.github.com`; dependency trees walked through the registry; no file of the repository changed. For [ADR 0008](../decisions/0008-vue-adapter.md).

- **Versions and licences.** `vue` 3.5.46 (2026-11-20; 3.6.0-rc.17 out), MIT, 23 packages in its tree: MIT ×20, BSD-3-Clause (`source-map-js`), BSD-2-Clause (`entities`), ISC (`picocolors`). `@vue/compiler-sfc` 3.5.46 is already in `vue`'s tree. `vue-tsc` 3.3.14 (2026-10-29), MIT, 25 packages (MIT, BSD-2, BSD-3), peer `typescript >=5.0.0`. `@vitejs/plugin-vue` 6.1.1 (2026-12-02), MIT, 2 packages, peers `vue` and `vite ^5–^8` (the repository has 7.3.8). No install scripts in these trees; no telemetry nor network call.
- **Refused trees.** `@vue/test-utils` 2.6.0 pulls, through `js-beautify`, `glob` 13, `minimatch` 10, `minipass` 7, `path-scurry` 2 and `lru-cache` 11, all `BlueOak-1.0.0`; `@testing-library/vue` 8.1.0 depends on it. `unplugin-vue` 8.0.1 needs `vite ^8.3.5`, which pulls `lightningcss` (`MPL-2.0`).
- **`vue-tsc` and TypeScript 7.** `typescript@7.0.2` exports only `./package.json`, `./lib/version.cjs` and `./unstable/*` (`./package.json` added after the review of 16:40); its `lib/tsc.js` launches the Go binary. `vue-tsc` 3.3.14 resolves `typescript/lib/tsc` and patches its JavaScript source (`@volar/typescript` `runTsc`); `@volar/typescript` 2.4.30 and 2.4.31 declare the peer `typescript: "<7"`. Issues vuejs/language-tools#6124 (`ERR_PACKAGE_PATH_NOT_EXPORTED`, closed as not planned, 2026-07-12) and #6156 (closed 2026-08-11, pointing to `typescript-native-bridge`); #5381 (2026-07-12 and 07-23): the published packages "still require the TypeScript 6 JS API, because TS 7.0 ships no programmatic API". Ways that work today: `@typescript/typescript6` 6.0.2 (Apache-2.0) beside TypeScript 7, detected by `vue-tsc` 3.3.14 (PR #6123), or `typescript-native-bridge`. Vue Language Tools v4 (`@vue/language-core` 4.0.0-alpha.5, `@vue/content-mapper` 4.0.0-alpha.7, peer `typescript >=7.1.0-beta`) is alpha; TypeScript 7.1.0-beta came out on 2026-10-20.
- **Content mappers, read on 2026-12-02 at 16:20** (at the maintainer's request): Alexander Opalic, [*Goodbye vue-tsc? Moving a Vue Project to TypeScript 7.1 Content Mappers*](https://alexop.dev/posts/goodbye-vue-tsc-typescript-7-content-mappers/), 2026-10-24. TypeScript 7.1's `tsc` type-checks `.vue` files through `@vue/content-mapper`, registered under a top-level `contentMappers` key of `tsconfig.json`; it needs TypeScript **7.1** (7.0 is not enough) and the flag **`--runExternalCode`** (`tsc` executes the mapper package; without it, `TS18068`); `tsc -b --runExternalCode` works with project references. Its errors matched `vue-tsc` 3.3.13 on a demo; on Directus it was 3.9–4.6 times faster but reported more errors (unknown attributes and global directives always checked, `v-model` checked strictly) and two mapper bugs (an empty handler `@x.stop=""` gives `TS1003` and stops the check; `allowUnreachableCode: false` gives false `TS7027`). **Editor support is not ready**: the Vue language server still needs classic TypeScript (go-to-definition and rename in templates regress). The author's advice: not on a team project yet; on a side project, yes. The article runs `noEmit`; it does not say whether declarations are emitted for `.vue` files, and JavaScript for them still comes from `@vue/compiler-sfc` or Vite. Registry at 16:20: `typescript` `latest` 7.0.2, `beta` 7.1.0-beta (2026-10-20), nightly 7.1.0-dev.20261202.1; `@vue/content-mapper` `alpha` 4.0.0-alpha.7 (2026-12-02; MIT; peer `typescript >=7.1.0-beta`; dependencies `picomatch`, `@vue/shared`, `alien-signals`, `muggle-string`, `path-browserify`, `@vue/compiler-dom`), `latest` 4.0.0-alpha.0.
- **Measured at 16:35** (after the maintainer chose option A; a throw-away test under `dist/`, removed): `vue` 3.5.46 added to the root development dependencies passes the licence check (127 installed packages, 0 violations). A render-function component (`defineComponent`, `h`, `ref`) mounted with `createApp().mount()` on happy-dom, clicked, re-rendered after `nextTick` and unmounted: **passes under Vitest** with `test/support/dom.ts` imported first. **Under Bun it fails**: `ReferenceError: SVGElement is not defined` (Vue's `resolveRootNamespace`), then, with `SVGElement` and `MathMLElement` registered, `TypeError: null is not an object (evaluating 'doc.createElement')`: Bun resolves `vue` through the `node` condition (`index.mjs`, re-exporting the CommonJS `runtime-dom.cjs.js`), evaluated before the test file's body, so Vue captured no `document`. With `[test] preload = ["./packages/core/test/support/dom.ts"]` in `bunfig.toml`, the test passes under Bun and the whole suite stays green (791 tests). `tsc` 7.0.2 with `skipLibCheck: false` reports nothing in Vue's declarations (one error came from happy-dom's, `node:stream/web` without Node's types, as in any such probe).
- **Skeleton of `packages/vue`** (16:50, branch `m3-vue`): happy-dom 21 has **no `MathMLElement`** (the test DOM registers a stub class; Vue tests `typeof MathMLElement === 'function'` before `instanceof`); preloading either `core`'s or `vue`'s test DOM makes Vue's tests pass under Bun (3 of 3), none fails as above; a render-function placeholder measured 212 B minified and gzip -9 with `vue` and `@belisama/core` left out.
- **Runtime.** In a bundler, `vue` resolves to `vue.runtime.esm-bundler.js` (no template compiler); compiling templates in the browser uses `new Function`, which a `script-src 'self'` policy forbids. `@vue/runtime-dom` reads `document` on import (`runtime-dom.esm-bundler.js:24`), so happy-dom must be registered before `vue` is imported. The bundler build expects `__VUE_OPTIONS_API__`, `__VUE_PROD_DEVTOOLS__` and `__VUE_PROD_HYDRATION_MISMATCH_DETAILS__` to be defined. `vue/jsx-runtime` exists (not tried).
- **The repository's checks.** SPDX (`scripts/lib/spdx.ts`) already handles `.vue`; the network check (`scripts/lib/network.ts`) lists `vue` and reads only the `<script>` blocks of a `.vue` file; `dependency-graph.json` already has `@belisama/vue` with `belisama: [@belisama/core]`, `external: []`, `peer: [vue]`; `check-size.ts` has no `vue` entry yet; DOC-1 applies to any `packages/*` with a `package.json`.

## 2. From report E (sources consulted on 2026-11-29, not re-checked here)

- **Tiptap's paid parts** are distributed through a private registry (`@tiptap-pro`, `registry.tiptap.dev`, `TIPTAP_PRO_TOKEN`): AI Toolkit, Review/Track Changes, Comments, Snapshots, Compare, Conversion, Pages and others [1][2][4]. Track Changes costs about 2,988 USD a year; the AI Toolkit is "talk to sales" [1].
- **GrapesJS**: core under BSD-3-Clause; the Studio SDK is proprietary, with a licence key and a watermark [5][6][7]. It builds HTML/CSS pages, not structured articles.
- **ProseMirror's GitHub repositories were archived on 2026-04-01**; the README points to `code.haverbeke.berlin` [8]. npm releases continue.
- **Wordgard**, a new editor by ProseMirror's author (MIT, 0.7.0), has **no ProseMirror-compatible interface** [19][20][21].
- **No mature free "AI diff" library** was found; equivalent features are paid in Tiptap and BlockNote (`xl-*` under GPL-3.0 or commercial licence) [11][24][29].
- **Speech recognition** (`SpeechRecognition`) has limited availability and may run on a server, per MDN [28].
- **Effort** (a judgement, not measured), for one developer who knows TypeScript but not ProseMirror: about **6 to 9 weeks for an MVP** and **12 to 16 weeks for a robust version** (accessibility, mobile, IME, tests). Starting from Tiptap's MIT core would probably save 2 to 4 weeks on the MVP, but nothing on the AI diff.
- **Risks** named by the report: accessibility of menus, popups and diff decorations; Android `beforeinput` behaviour and iOS selection in node views; IME compositions; dependency on one maintainer; code hosted outside GitHub.

## Unverified (check before relying on it)

- ~~The licence of a second installed version of a package: the licence check reads one entry per name (section 1c).~~ Fixed on 2026-11-30 (M1-T2, FR-G4): `scripts/check-licences.ts` now reads every `name@version` directory of Bun's store (`node_modules/.bun`, peer variants `+<hash>` included) instead of `bun pm licenses`; it checks 132 installed packages, including both versions of `entities`.
- ~~Whether a recent `markdown-it` drops `argparse`, and that `argparse` is used only by its command-line `bin`.~~ Checked on 2026-11-29 at 23:01 (section 1c): 15.0.3 still depends on it, only its `bin` uses it.
- The behaviour of `prosemirror-changeset` on real suggestion payloads, and of composition events on Android and iOS. happy-dom ran the spike's suite but is not a browser (it lacked `CSSStyleSheet.rules`).
- ~~Whether `@tiptap/core` alone reaches the spike criteria with less code.~~ Measured by the spike: 23.9 % less code than ProseMirror directly, below the 30 % of the decision rule ([spike report](../spikes/m0-spike-report.md)).
- Bundle sizes of the final packages. The spike measured its own bundles (119.5 KB and 144.9 KB minified + gzip -9); report E cites Bundlephobia for some packages [30].
- The activity of `code.haverbeke.berlin` itself; only npm publication dates were checked.
- ~~The CeCILL-C texts~~ (re-verified over HTTPS on 2026-11-30 at 16:43, section 1j): copied byte for byte from lugos (sha256 `6d042f4f…` for `LICENSE`, `e328dda9…` for `LICENSE.fr`). lugos's notes say `LICENSE` matches the SPDX reference text, while `LICENSE.fr` was downloaded over plain HTTP and must be re-verified before the first public release.
