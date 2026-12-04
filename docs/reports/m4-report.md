# M4 report — hardening: end-to-end tests and documentation (automated part)

Written by the agent on 2026-12-02 (M4-T6) for the maintainer. M4's **automated part is done**: every end-to-end criterion of the [M4 specification](../context/plan.md#m4--specification) (E2E-C1 to E2E-A2) has green tests in headless Chromium, offline, in the `e2e` stage; DOC-1 has a green check and DOC-2 is written and judged. The independent judge of this part answered **accept with findings**; every finding is answered below. Three things remain before M4 **exits**: M4-T7's Vue part (after M3, which is the maintainer's), his manual check **MC-5** (M4-T8), and his acceptance of this report.

> **Report accepted by the maintainer on 2026-12-02 at 15:40** ("les rapports sont acceptés"). The milestone exits once its manual checks are recorded and M4-T7 is done for what exists.

M4 started on its automated part when the maintainer accepted [ADR 0007](../decisions/0007-end-to-end-tests.md) on 2026-12-02 at 07:30 (section 7: option A). DOC-1 and DOC-2 ran from 07:05 to 07:16, the end-to-end work from 11:00 to 11:56, and the answers to the judge from 12:06 to 12:22.

## Outcome

- **End-to-end tests in a real browser engine** (ADR 0007): Chromium 156 from Debian main, in a local image built `FROM` the pinned Node image, its apt sources on `snapshot.debian.org` at one timestamp; driven by a CDP client of the repository (`scripts/lib/cdp.ts`, no dependency) over Chromium's debugging pipe; pages served through Fetch interception under `https://belisama.test`, without a socket; Vitest on Node runs `e2e/*.e2e.ts`, offline (`--network=none`), as the image's unprivileged user, with the tree mounted read-only.
- **What they show that happy-dom cannot**: compositions through Chromium's input-method path (`Input.imeSetComposition`, `Input.insertText`, 229 key downs), the native paste command, layout at 320 × 640 with touch, real key events, and Chromium's accessibility tree.
- **Guards that fail a test** (`e2e/support/setup.ts`): a request to another origin (from the page, its workers or frames), a page exception, a Content-Security-Policy violation or a missing file. The smoke file now asserts that this setup is wired.
- **One finding in `core`, fixed** (M4-T4): under a Content-Security-Policy that forbids inline styles, Chromium leaves `element.style` empty, so the Google Docs wrapper `<b style="font-weight:normal">` made a whole paste strong. The strong mark's rule reads the `style` attribute (patch changeset `paste-google-docs-csp`); since the judge, it also reads `normal !important`, `lighter` and numbers below 500 as not bold (patch changeset `paste-normal-weights`).
- **DOC-1**: `scripts/check-readmes.ts`, in `check`, checks the five sections of each package README and type-checks every `ts` example of the READMEs and guides against the built packages. **DOC-2**: [`docs/guides/`](../guides/) — defining a block, ports and policies, theming, composition safety.
- **Tighter supply-chain checks** (`scripts/check-workflow.ts`): the image-pin rule, a new offline-stage rule over `ci-local.sh`, and the apt-source rule of the Containerfile (section *The judge of M4's automated part*, findings 4 and 5).

## Gates (final values, at this report's commit)

| Gate | Value | Target |
|---|---|---|
| Unit tests | 778 under Bun, 778 under Node (Vitest, 52 files) | all green |
| End-to-end tests | 66 in 7 files (`composition` 15, `keyboard` 15, `paste` 10, `cdp` 9, `suggestions` 8, `accessibility` 5, `narrow` 4), in Chromium 156 | all green |
| Coverage of `core/src` / `blocks/src` / `ai/src` (lines, branches) | 98.53 % / 93.48 %; 98.04 % / 87.27 %; 100 % / 97.5 % | ≥ 90 % / ≥ 85 % (NFR-1, NFR-B1, NFR-S5) |
| Size of `core` `.` / `.` + `./markdown` / `./html` | 80,308 / 127,508 / 32,090 B | ≤ 90 KB / ≤ 140 KB (NFR-2) |
| Size of `blocks` / `./suggestions` / `./dictation` | 6,286 / 8,531 / 1,338 B | within NFR-B2, NFR-S1, NFR-S2 |
| READMEs and guides (DOC-1) | 8 files, 20 examples type-checked | 0 problems |
| Licences, SPDX, dependency graph, network, API snapshots, packed tarballs, changesets | 0 violations | 0 |
| Workflow, image pins, offline stages, Containerfile | 2 workflows, 32 scripts, 4 manifests, 0 problems | 0 |
| DCO | every commit signed off | 0 violations |

`biome ci` reports 2 warnings (`noTemplateCurlyInString`) in `scripts/test/workflow.test.ts`, outside the ignored regions; they were there before this work and are not errors.

## Criteria and their tests

Each test name starts with its criterion. All run in the `e2e` stage.

| Criterion | Tests | Evidence |
|---|---|---|
| E2E-C1 | `e2e/composition.e2e.ts`, 3 | `´`→`é`, `^`→`ê`, three updates then `漢`: the committed text once, one undo step from an empty history. Planted proof (M4-T2): a `compositionupdate` listener inserting `!` failed it |
| E2E-C2 | `e2e/composition.e2e.ts`, 9 | A paragraph, a list item, a heading, a caption and the quote's attribution, with Enter, Tab and Backspace as 229 `"Process"` key downs and composed text starting with `/` or matching an input rule: nothing runs before `compositionend`; after it the input rules run once, as typing does. Since the judge, 4 tests send keys in Safari's form (the key's own name, key code 229) during and just after a composition: Enter and `/`, Backspace after an input rule, Ctrl+B, and the slash menu's arrows, Enter and Escape. Removing the keyboard plugin's guard failed 4 of them, the menu's guard 1 |
| E2E-C3 | `e2e/composition.e2e.ts`, 2 | `setHeading`, a host command, `setLink` and both picker answers queued during one composition, settled `done` in order after it; a queued `setJSON` replaces the document only after `compositionend` |
| E2E-C4 | `e2e/composition.e2e.ts`, 1 | The alternative text and the credit each change once, after the composition and the field's commit (Enter, `change`), each one undo step. Since the judge, Enter and Escape in Safari's form during and after the composition do not commit the field; removing the fields' guard failed it |
| E2E-P1 | `e2e/paste.e2e.ts`, 6 | The native `paste` event carried the hostile markup (checked first); into a paragraph, a list item, a caption, a quote's body and core's blockquote, the DOM and JSON hold no `script`, `style`, `iframe`, `object`, `embed`, `on*` or disallowed address |
| E2E-P2 | `e2e/paste.e2e.ts`, 3 | A word processor's headings, strong and emphasis; an online editor's lists and links without the wrapper's strong (the finding above); Markdown-looking plain text inserted as text; no style, class or comment left |
| E2E-P3 | `e2e/paste.e2e.ts`, 1; `e2e/cdp.e2e.ts` | A planted page loading `https://example.org/x.png`, from an image and a worker: the setup's `takeProblems` returns the CSP violation and the refused request. Planted proofs at M4-T2: the same request from the editor page and from its worker failed the stage |
| E2E-N1 | `e2e/narrow.e2e.ts`, 1 | No horizontal scroll at 320 × 640 with touch, with a long address, a figure, a gallery and two embeds; a planted `overflow-wrap: normal` failed it |
| E2E-N2 | `e2e/narrow.e2e.ts`, 2 | Every target the stylesheets size (menu options, the figure's fields, the caption, the attribution, the embed's link) is at least 44 CSS pixels high, then 24 with `--belisama-target-size: 24px` |
| E2E-N3 | `e2e/narrow.e2e.ts`, 1 | A tapped menu option runs its entry, the focus kept |
| E2E-K1 | `e2e/keyboard.e2e.ts`, 15 | Every documented key of core and the blocks, the slash menu's keys, the pickers' entries, the figure's fields; after each test the focus is in the page, and Tab and Shift-Tab leave every field |
| E2E-A1 | `e2e/accessibility.e2e.ts`, 3 | The multi-line textbox with the host's label and its relations; the listbox, its options and active descendant; the fields' names, `required` and `invalid` |
| E2E-A2 | `e2e/accessibility.e2e.ts`, 2 | `menuOpened`, `menuResults(0)`, `menuClosed` once each in the host's strings; the figure's message in its status region |
| M5 entries (M4-T7) | `e2e/suggestions.e2e.ts`, 8 | Named after the M5 criterion each shows (`E2E FR-SU8`, …, `E2E FR-D6`): the diff, real Alt+Shift keys, queuing during a real composition, no loading element, dictation as one undo step |
| DOC-1 | `scripts/test/readmes.test.ts`, 13; `check` | Five sections per package README; every `ts` example of the READMEs and guides type-checked (20). Planted proof: `editor.runn` in blocks' README failed it |
| DOC-2 | [`docs/guides/`](../guides/) | Four guides; their 6 examples are type-checked by DOC-1; judged independently |

## Infrastructure and timings

Measured on the workstation (podman, rootless), warm:

| Stage | Time |
|---|---|
| `check` | 1.5 s |
| `test-bun` (build and 778 tests) | 3.2 s |
| `test-node` (build, 778 tests with coverage) | 4.2 s |
| `e2e` (build, the pages, 66 tests) | 3.0 s, of which 2.5 s of tests |
| Building the end-to-end image (`install`, once per change of the Containerfile or of `NODE_IMAGE`) | 20 s (208 MB at 22 MB/s; image 925 MB) |

- **Reliability**: Chromium's helper processes outlived the browser and wrote in its profile while it was removed (`ENOTEMPTY` in 2 runs of 5); the client kills Chromium's process group, and none was seen in 22 runs since.
- **The image name**: the local image has no digest; its tag is the first 12 hexadecimal digits of the sha256 of the Containerfile and of `NODE_IMAGE`, computed by one line of `ci-local.sh` that the workflow check requires (`localhost/belisama-e2e:544d7a09b67f` today).
- **CI**: `ci.yml` runs the `e2e` stage; its `gates` timeout went from 20 to 30 minutes because the image is built on every run from `snapshot.debian.org`, which can be slow. GitHub's times, measured after the push (run 46885285570 on `742c03b`, 2026-12-02 13:51 CET: `install` with the image build 29 s, `check` 4 s, `test-bun` 7 s, `test-node` 17 s, `e2e` 7 s; the `gates` job 68 s), leave the 30-minute bound wide; it stays for a slow `snapshot.debian.org`.

## Known limits

- **Chromium only.** No Firefox or WebKit runs in the suite (ADR 0007 chose one engine, from Debian main, offline). Safari's key form is *simulated* in Chromium (key code 229 under the key's own name); Safari itself is not run.
- **CDP's input method is not an operating-system input method.** `Input.imeSetComposition` drives Blink's composition path, not IBus, a dead-key layout or a mobile keyboard; Chromium sends keys during a composition as `"Process"`, and prosemirror-view stops every key down while it composes, so belisama's own key guards are reached only by keys in Safari's form, just after `compositionend` (the tests above). MC-5 covers a real IME and dead keys in Chromium and Firefox.
- **No screen reader** runs: the accessibility tree is Chromium's, not what Orca or NVDA say. MC-5 covers it.
- **`CONTAINER=docker`** was never run (no docker on the workstation); podman only.
- **Inline-policy reports in the paste tests.** Chromium reports a CSP violation whenever markup with inline handlers or styles is parsed in the page, in an inert document too; the paste tests take those reports, and only those, and an `afterEach` now requires their DOM checks after every HTML paste. A host whose policy has a `report-uri` would receive such reports when someone pastes.
- **The supply-chain checks read text, not a shell.** They read words as the shell does and refuse every binding form they know; an indirect binding they do not know (for example through a name reference built at run time) would escape them. A bare variable other than `*_IMAGE` in a container command is read as options (the `run` helper's `$options` and `"$image"`), its callers being checked.
- **The Vue adapter** (`@belisama/vue`) has no end-to-end test: it waits for M3, which the maintainer writes (M4-T7).
- **Real phones, touch keyboards, Windows and macOS** are not covered (requirements E8: workstation checks only).

## Independent reviews

- **Review of ADR 0007 and the M4 specification** (06:57 proposal, review at 07:00): **accept with findings**, no blocker, 7 major, 7 minor, 3 nits, all answered at 07:02 (`c0fed46`): the licence stance became the maintainer's question (he chose option A at 07:30); the local tag and the Containerfile are read by the pin check; `compose()` sends 229 key downs; criteria rewritten against the READMEs; E2E-C3 and E2E-C4 rewritten; each paste test checks the native event first; CI cost measured at M4-T2 ([ADR 0007, *Review*](../decisions/0007-end-to-end-tests.md#review)).
- **Judge of DOC-1 and DOC-2** (07:15): **accept with findings**, 2 major (a package README whose only example is indicative, or a package without a README, passed), 6 minor, 4 nits, answered at 07:16 (`8841a23`): `checkDocs` requires a README per package folder and a checked example under *Minimal example*, refuses indented `ts` fences and malformed prelude comments; the guides were corrected.
- **Judge of M4's automated part** (at `d014436`): **accept with findings**, 0 blockers, 0 major, 5 minor, 3 nits, all answered (last section).

## Decisions taken by the agent, open to veto

Each is in the [decisions log](../context/decisions.md), dated, with its reasoning and fields, under the rule of 10:36:

- 07:02: the answers to the review of ADR 0007.
- 11:23, M4-T2: the image-pin rule for the local image, unprivileged and read-only runs, the Chromium binary rather than Debian's wrapper and the flags, the origin guard and what fails a test, the pages, the files, and the CI timeout.
- 11:53, M4-T3 to M4-T5 and M4-T7: the M5 tests named after M5 criteria, a selected clause for E2E-C3's `setLink`, the expected documents after a commit (item 3 corrected at 12:20: the second-composition risk was not real), the inline-policy reports in the paste tests, the E2E-P2 finding, the pages, E2E-N2's measured targets, and Chromium's process group.
- 12:22: the answers to the judge of M4's automated part.

## Commits

On `main`, local, not pushed:

| Commits | Task |
|---|---|
| `6fe2cba`, `c0fed46` | M4-T1 (ADR 0007, the specification, the review) |
| `bb597ac`, `0d38709`, `8841a23` | M4-T6: DOC-1, DOC-2, their judge |
| `efecc2f`, `d33053b`, `c96048d`, `80ad91a`, `c491691` | M4-T2 |
| `ccebfe5`, `a431fca`, `cb3a626`, `cd3d002` | M4-T3 (and the paste finding) |
| `5bd7687` | M4-T4 |
| `f7804e6` | M4-T5 |
| `f655c03`, `d014436` | M4-T7 (M5 part), and their record |
| `abf1c60`, `1d435ba`, `72b435f`, `a85723d`, `3b5bfcb`, `edc2d98`, `86dc08b`, and this report's commit | M4-T6: the judge's findings, this report |

## What remains for the maintainer

1. ~~**MC-5**~~ — passed, reported by the maintainer on 2026-12-04 at 16:33; recorded in [manual-checks.md](manual-checks.md#evidence). (M4-T8; its steps, and one session for MC-1 to MC-5, in [manual-checks.md](manual-checks.md), 2026-12-02 15:55): a screen reader (Orca or NVDA) on the demo, an operating-system IME or French dead keys in Firefox as well as Chromium, and the features added since M2. MC-1 to MC-3 keep their milestones; MC-4 covers the M5 entries.
2. **M3, the Vue adapter**, his code; then M4-T7's Vue part, end-to-end tests of `@belisama/vue`, which an agent may write against his adapter.
3. ~~**Acceptance of this report**~~ — accepted on 2026-12-02 at 15:40; his veto on any decision above. M4 exits when M4-T7 is done for what exists, MC-5 is recorded and he accepts this report.

## The judge of M4's automated part

**Accept with findings** (at `d014436`): 0 blockers, 0 major findings, 5 minor findings and 3 nits. Each was answered, test-first where there was logic. After the answers: 778 tests under Bun and 778 under Node, 66 end-to-end, every gate of `check` green, DCO clean.

Minor findings:

1. **A risk recorded that is not real.** The decisions row of 11:53 (3) said that a second composition starting before prosemirror-inputrules' post-`compositionend` task would let the rules change the document during it. That task's `run` returns `false` while `view.composing`, and prosemirror-view sets `composing` synchronously on `compositionstart`. The row is corrected (dated 12:20), and a deterministic FR-I2 unit test shows it, with a control: compose `# `, end, start a second composition before the task, and the text stays `# `; after the second end the rule makes a heading. Removing that check from prosemirror-inputrules once failed it (`1d435ba`).
2. **E2E-C2's and E2E-C4's keys never reached belisama's guards.** Chromium sends them as `"Process"`, and prosemirror-view stops them while it composes. `page.compose` now also sends a key in Safari's form (`{ key, keyCode: 229, modifiers? }`, unit-tested); new steps send it during the composition and just after `compositionend`, where Safari sends its Enter, `view.composing` is false and prosemirror-view's own Safari check (by user agent) does not run in Chromium. Removing each guard once made the tests fail: the keyboard plugin's (`isComposing || 229 || view.composing`) 4 tests, the menu's `handleKeyDown` 1, the figure fields' `keydown` 1; all restored (`72b435f`). Keys sent *during* the composition still stop at prosemirror-view: that is recorded in *Known limits*.
3. **Nothing checked that the setup was wired.** `setup.ts` sets `globalThis.belisamaE2eSetup`, and the smoke file asserts it; removing `setupFiles` failed it (`a85723d`).
4. **Ways around the image-pin rule.** The rule now reads each line as shell words, so quotes and backslashes cannot split a name; every binding of `E2E_TAG` counts (an assignment anywhere, `export`, `readonly`, `local`, `declare`, `typeset`, `read`, `for`, `select`, `unset`, `getopts`, `mapfile`, `printf -v`, `${E2E_TAG:=…}`, `eval`); the image of each container `run`, `create`, `pull` and `build -t`, and of the `run` helper, is read, so `alpine:latest` and `quay.io/x/y:latest` in a command are refused; and every image must name its registry. A new rule, `checkOfflineStages`, reads `ci-local.sh`: outside the bodies of `install` and `lock`, each container `run` or `create`, direct or through the helper, names `--network=none` literally; no other container command but `image inspect` runs; no stage calls `install` or `lock`; no other variable names the container command; and no network option but `--network=none` appears anywhere. Planted on the real script: `run ''` in `check`, and a `for E2E_TAG in` loop, each failed the workflow check (`3b5bfcb`).
5. **The Containerfile check read only http(s) addresses.** It now reads every `deb` and `deb-src` line and every deb822 `URIs` field and requires each on `http(s)://snapshot.debian.org/archive/debian(-security)/` at the one timestamp; any other address of any scheme (`ftp://`, `file:`, `mirror+…`, `tor+…`, `cdrom:`) is refused; it also refuses `trusted=yes` and apt's options that skip signatures, and requires the base image's `/etc/apt/sources.list.d/*` (Debian's `debian.sources`, on `deb.debian.org`) to be removed before `apt-get update`; removing that line from the real Containerfile failed the workflow check (`3b5bfcb`).

Nits:

6. The plan's heading is *M4 — specification*, and the links to it follow; M4-T1 records ADR 0007's acceptance at 07:30, option A (`abf1c60`).
7. A pasted `<b>` with `font-weight: normal !important`, `400` or `lighter` (any number below 500) is not strong (FR-P1 unit test, patch changeset, `edc2d98`).
8. The paste tests keep their DOM checks next to the CSP-report filter: `paste` marks the DOM unchecked, `expectClean` and `expectNoOfficeTraces` clear it, and an `afterEach` fails a test that pasted HTML without either; removing one `expectNoOfficeTraces` failed its test. E2E-P1's first test now runs `expectClean` too (`86dc08b`).

Nothing was left unanswered.
