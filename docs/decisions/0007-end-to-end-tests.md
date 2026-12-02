# ADR 0007 — End-to-end tests in a real browser engine (M4)

- **Status:** **Accepted** on 2026-12-02 at 07:30 CET: section 7 by the maintainer (option **A**, "ADR 0007: A"), the other sections by the agent under the rule of 10:36, open to his veto. Proposed at 06:57 (plan task M4-T1); revised at 07:02 after an independent review (accept with findings, no blocker, 7 major; see [Review](#review)).
- **Decider:** Jonathan Mercier (maintainer)
- **Applies to:** the end-to-end tests of `@belisama/core` and `@belisama/blocks` (and of `@belisama/vue` and the M5 entry points when they exist), the `e2e` stage of `scripts/ci-local.sh` and the `gates` job of `ci.yml`.
- **Sources:** [ADR 0001](0001-foundations.md) sections 5 and 9 ("the tool is chosen in M0 or M4 after a licence check"); [ADR 0002](0002-editing-foundation.md) section 4 (happy-dom for DOM tests, the end-to-end tool left to M4); [requirements E8](../context/requirements.md#e8-mobile-first-and-how-it-is-verified); the [M4 specification](../context/plan.md#m4--specification); the measurements of [facts §1p](../context/facts.md#1p-a-browser-engine-for-end-to-end-tests-2026-12-02-0653-0657-cet); AGENTS.md principles 2, 3, 9 to 11.

## Context

happy-dom runs the unit tests of every package under Bun and Node. It parses HTML and dispatches events, but it has no layout, no input-method layer, no clipboard and no accessibility tree: `compositionstart`, `compositionupdate` and `compositionend` are dispatched by hand, the pasted HTML is a hand-written `DataTransfer`, and sizes are zero. The M1 and M2 reports list these as "not measured by the agent". M4's exit asks for end-to-end tests of paste and composition, and the M1 and M2 criteria on narrow screens, touch targets and roles are checked by hand only.

The constraints are those of the repository: every gate after `install` runs **offline** in a pinned container; the whole dependency tree is free software within the allow-list; no telemetry; deterministic tests; tooling runs under Bun and Node where it can.

What the measurements of 2026-12-02 show (facts §1p):

1. The Chrome DevTools Protocol (CDP) drives **real compositions** in headless Chromium: `Input.imeSetComposition` then `Input.insertText` give `compositionstart`, `compositionupdate` and `beforeinput`/`input` with `isComposing`, then `compositionend`, through Blink's own input-method path, as a platform IME would; a dead-key sequence `´` then `é` was observed exactly so, in Chromium 157 on the host and in Chromium 156 in a container without network.
2. CDP drives a **real paste**: with `Browser.grantPermissions` (`clipboardReadWrite`), a page in a secure context writes `text/html` and `text/plain` with the async Clipboard API, and `Input.dispatchKeyEvent` with the `paste` editing command makes Chromium fire a native `paste` event whose `clipboardData` holds both types (observed, offline, in the container). Writing on the clipboard needs a secure context: `data:` pages have no `navigator.clipboard`; a page served by `Fetch.fulfillRequest` under `https://belisama.test/` has it, and no socket is opened.
3. A CDP client needs no package: `--remote-debugging-pipe` gives two pipes (file descriptors 3 and 4) carrying JSON messages separated by NUL bytes; a client of about forty lines over `node:child_process` was enough for the measurements.
4. Debian 12 (`bookworm`) ships Chromium 156.0.8078.114 in `main` (security updates); with `snapshot.debian.org` at a fixed timestamp, an image built `FROM` the pinned Node 22 image installs the same Chromium every time (about 925 MB in all). Fedora's package declares its licence as `BSD-3-Clause AND LGPL-2.1-or-later AND Apache-2.0 AND … (MPL-1.1 OR GPL-2.0-only OR LGPL-2.0-only)`: a browser is a large free program under several free licences, not a package of the allow-list.
5. Playwright (`playwright-core`, Apache-2.0) and Puppeteer (`puppeteer-core`, Apache-2.0) wrap the same CDP. Neither exposes compositions in its high-level API (both reach `Input.imeSetComposition` through a raw CDP session); both download browsers from their vendors' servers by default, and Playwright's images bundle Firefox and WebKit builds.

## Decisions

### 1. The engine: Chromium from Debian, in an image pinned by snapshot

- **Chromium only**, from Debian `main`, installed in `scripts/e2e.Containerfile`: `FROM` the pinned Node 22 image, passed as `--build-arg NODE_IMAGE` from `ci-local.sh` so that the digest lives in one place (the Containerfile has `ARG NODE_IMAGE` and `FROM ${NODE_IMAGE}`, and the workflow check refuses any other `FROM`), `apt` sources pointing to `snapshot.debian.org` at one fixed timestamp (`bookworm` and `bookworm-security`), `chromium` and `fonts-dejavu-core` only, no `contrib` or `non-free`. Changing the Chromium version is a one-line change of the timestamp, recorded in facts.
- The image is **built by the `install` stage** (the only stage with network besides `lock`), with `apt` retries and timeouts (`Acquire::Retries=5`, `Acquire::http::Timeout=60`; `snapshot.debian.org` can be slow), tagged `localhost/belisama-e2e:<first 12 hex of the sha256 of the Containerfile and of NODE_IMAGE>`, and reused while neither changes. The `e2e` stage runs it with `--network=none`. The image-pin check accepts this one unpinned name, `localhost/belisama-e2e:` followed by 12 hexadecimal digits computed by the script, and nothing else without `@sha256:`.
- **Debian 12 is out of regular security support** (LTS until 2028); if Chromium updates stop in `bookworm-security`, the image moves to Debian 13 (`trixie`) with a Node 22 `trixie` image pinned by digest, as an amendment. The tests do not depend on Chromium's security fixes (offline, trusted pages), only on its behaviour.
- **Process settings**: Chromium runs as the image's unprivileged `node` user with `--no-sandbox` (the container is the boundary: no network, a read-only mount of the pages, a throw-away profile; Chromium's own sandbox needs user namespaces that rootless podman and Ubuntu 24.04's AppArmor rules may refuse) and `--disable-dev-shm-usage` (the containers' `/dev/shm` is 64 MB).
- **Not covered**: Firefox (Gecko) and Safari (WebKit). Gecko's and WebKit's composition and paste paths differ; they stay in the manual checks (MC), as Safari already does. A second engine may be added later by the same means (Debian's `firefox-esr` with WebDriver BiDi) through an amendment.

### 2. The driver: a CDP client in the repository, no dependency

- `scripts/lib/cdp.ts`: launches the browser with `--headless --remote-debugging-pipe` and a fresh profile under `/tmp`, sends commands, waits for events, and closes the browser on every exit path. Only `node:*` APIs, so that it runs under Node and Bun; unit-tested against a fake pipe.
- `scripts/lib/page.ts`: the few helpers the tests need — `open(page)`, `compose(steps)`, `type(text)`, `press(key, modifiers)`, `paste({ html, text })`, `viewport(width, height, { mobile, touch })`, `evaluate(expression)`, `axTree()`, `waitFor(predicate)` — each one a thin layer over the CDP methods of section 3. `compose()` behaves as a platform IME does: before each update and before the commit it sends a `rawKeyDown` with `keyCode` 229 and `key` `"Process"` (which ProseMirror reads on some paths), and a key pressed during a composition is sent as that 229 key down, consumed by the IME, never as a key with its own default action — otherwise a test would check Blink's handling of Enter, not belisama's.
- **No Playwright or Puppeteer**: they would add a dependency tree heavier than the feature (AGENTS.md, scope guard), a browser download from a vendor's server, and still a raw CDP session for compositions.

### 3. The CDP methods used, and only those

`Target.*` (attach to the page), `Page.enable`, `Page.navigate`, `Fetch.enable` and `Fetch.fulfillRequest` (serve the pages), `Runtime.evaluate`, `Input.imeSetComposition`, `Input.insertText`, `Input.dispatchKeyEvent`, `Input.dispatchTouchEvent`, `Browser.grantPermissions`, `Emulation.setDeviceMetricsOverride`, `Emulation.setTouchEmulationEnabled`, `Emulation.setFocusEmulationEnabled`, `Accessibility.getFullAXTree`. Several are marked experimental (`Input.imeSetComposition`, `Input.insertText`, the `commands` field of `Input.dispatchKeyEvent`, `Accessibility.getFullAXTree`, `Emulation.setFocusEmulationEnabled`); the pinned Chromium makes them stable for the repository, and a **smoke file** (`e2e/cdp.e2e.ts`) checks each one on a bare page, so that a change of version that breaks one fails there first, with its name. `Target.setAutoAttach` (flattened) attaches workers and frames so that the origin guard of section 4 sees their requests too.

### 4. Pages, served without a socket

- The pages under test are built by the `e2e` stage, in the pinned Bun image and offline, from `e2e/pages/*.ts` into `dist/e2e/`: hosts of `@belisama/core` and `@belisama/blocks` through their public entries only, with fake pickers and no remote resource, plus the two stylesheets.
- The driver serves `dist/e2e/` by `Fetch.fulfillRequest` under `https://belisama.test/` (a secure context, so the Clipboard API exists), and records then fails any request outside that origin, for the page and for every target attached automatically (workers, frames); `--network=none` stops WebSockets, which Fetch does not see. A test that would load a remote resource fails, which is also an end-to-end check of principle 4, with its own planted proof (a page that loads `https://example.org/x.png`).
- The demo (`demo/`) stays the page of the manual checks; the end-to-end pages are smaller and made for assertions. *Note of 2026-12-02, 18:30 (agent, open to veto):* the `e2e` stage also builds the demo, and `e2e/demo.e2e.ts` pre-checks on it, with the same driver and rules (no foreign request, no exception, no policy violation), what the manual checks MC-1 to MC-5 can have a machine check; the manual session keeps what only a person can do ([manual-checks.md](../reports/manual-checks.md#automated-pre-check)).

### 5. The tests and their runner

- **Vitest on Node**, in the end-to-end image, with its own configuration (`vitest.e2e.config.ts`, files `e2e/**/*.e2e.ts`, one browser per file, tests in sequence): the `expect` API and the reports of the other suites, and no second runner. The end-to-end files do not run under `bun test` (a real browser is the engine under test; a second runner adds nothing), and they do not count in coverage.
- **What they cover** (the [M4 specification](../context/plan.md#m4--specification) gives the criteria): compositions (dead keys, multi-step compositions, Enter, Backspace, marks, the slash menu and the blocks' fields during a composition, and the programmatic changes queued until `compositionend`); paste (the native paste of `text/html` and `text/plain`, hostile and office-suite HTML, into paragraphs, lists, captions and quotes; each test first checks that the native `paste` event really carried the markup it pastes, so that a browser that cleaned it on the way could not make the test pass); narrow screens (no horizontal scroll at 320 CSS pixels wide, the size of the elements that belisama's stylesheets style, 44 × 44 by default and 24 × 24 at the smallest, under touch emulation); the keyboard path through every feature, with real key events; the roles, names and states in Chromium's accessibility tree, and the announcements in the polite live region.
- **Determinism**: a fixed viewport, the fonts of the image only, no wall-clock waits — `waitFor` polls a condition every animation frame and fails after a bound (5 s) — and no randomness. A failing test prints the page's document as JSON and the last CDP events.

### 6. Stages and CI

- `scripts/ci-local.sh e2e`: builds the packages and the pages in the Bun image, then runs `vitest --config vitest.e2e.config.ts` in the end-to-end image, both with `--network=none`. `install` also builds the image (section 1). `all` runs `e2e` after `test-node`.
- `ci.yml`: the `gates` job runs `scripts/ci-local.sh e2e` after `test-node`; its timeout is set from the image build time and the stage time measured at M4-T2, both counted (the image is built on every run: no Actions cache, ADR 0001). Nothing else changes: no new action, no cache, no secret. With `CONTAINER=docker`, the same Containerfile builds with `docker build`.
- Planted proofs, as for every gate: a page that changes the document during a composition, and a page that requests another origin, each make the `e2e` stage fail.

### 7. Licences: a browser is a system tool, not a dependency (the maintainer's decision)

**Decided on 2026-12-02 at 07:30: option A.** AGENTS.md principle 2 now says so.

**Question for the maintainer.** Debian's `chromium` (in `main`, so free software) declares, besides BSD-3-Clause for most files, files under `MPL-1.1 or GPL-2+ or LGPL-2.1+`, `LGPL-2.0+`, `GPL-2+`, `GPL-3+`, `MPL-2.0`, `Ms-PL` and others (facts §1p). AGENTS.md principle 2 names MPL and GPL among the refused licences "for the whole tree including development tools". Three readings are possible; only he can choose:

- **A — system tool (proposed).** The allow-list binds the dependency tree that the package manager resolves; container images need free software only (Debian `main`), pinned, without telemetry. That is already how the Bun image (which statically links JavaScriptCore under LGPL-2, per Bun's `LICENSE.md`) and the Debian-based Node image are treated. AGENTS.md principle 2 gains one sentence saying so.
- **B — named exception**, like `argparse`: the package `chromium` from Debian `main`, in the end-to-end image only, for tests only; no other browser and no other image package.
- **C — no browser.** End-to-end tests are dropped; the M4 criteria below become manual checks.

The arguments for A:

- The allow-list (AGENTS.md principle 2) governs the **dependency tree** that the package manager resolves, development tools included; this ADR adds **nothing** to that tree and nothing to the allow-list.
- The browser comes with the **container image**, like the runtimes already do: the pinned Bun image embeds JavaScriptCore (LGPL-2.0), and the Node and Bun images are Debian systems with GPL tools. The rule for images stays the one in force: free software only (here, Debian `main`, no `contrib` or `non-free`, no Google Chrome), pinned (by digest, or by snapshot timestamp for the packages added on top), and no telemetry.
- With A or B, the promise "entirely free software, with no toll" holds: everything in the images is free software. With C, it holds too, at the cost of tests. No browser that the allow-list alone would accept exists.

### 8. No telemetry, no network

The `e2e` stage runs with `--network=none`, so no request can leave. Chromium is launched with `--disable-background-networking`, `--disable-component-update`, `--disable-sync`, `--disable-breakpad`, `--disable-domain-reliability`, `--no-first-run` and `--metrics-recording-only` (Chromium's switch that keeps usage metrics local and never uploads them; with a throw-away profile they are deleted after the run), and the Fetch interception refuses every origin other than `https://belisama.test`.

## Options not chosen

- **Playwright or Puppeteer** (section 2): a dependency tree and a browser download for features the tests do not use, and still raw CDP for compositions.
- **Playwright's container images**: they bundle Firefox and WebKit builds and pull from Microsoft's registry; one engine, from Debian, is enough for now.
- **WebDriver (chromedriver)**: a second binary and HTTP on a socket; WebDriver has no composition command.
- **A headless-shell image** (`chromedp/headless-shell`): Chrome's old headless mode in a separate image without Node, so a pod or a shared network namespace between two containers.
- **Synthetic events in the real browser only** (dispatching `CompositionEvent` and `ClipboardEvent` from the page): no gain over happy-dom, since the browser's input-method and clipboard paths are skipped.
- **Manual checks only**: they stay for what CDP cannot reach (operating-system IMEs, screen readers, Safari, real phones), but each change to the input paths would wait for a person.

## Consequences

- One more image (about 925 MB, built once per Containerfile change) and one more stage, about one to two minutes on GitHub's runners (to be measured at M4-T2).
- The end-to-end tests check Chromium only. A defect specific to Gecko or WebKit is found by the manual checks or by users.
- CDP compositions go through Blink's input-method path but not through an operating-system IME; the manual checks with a desktop IME and dead keys stay in M4's exit.
- When `@belisama/vue` (M3) and the M5 entry points exist, their end-to-end tests use the same driver.

## Review

Independent review of the proposal (delegated, read-only, 2026-12-02 at 07:00): **accept with findings**, no blocker, 7 major, 7 minor, 3 nits. Answers (07:02):

- **M1** (the licence stance cannot be settled under the rule of 10:36; a named exception is a third option): section 7 is now a question for the maintainer with options A, B and C, and the status line says the ADR waits for his answer. Facts §1p cites Debian's `copyright` file.
- **M2** (the image-pin check would refuse the local tag and does not read the Containerfile): section 1 passes `NODE_IMAGE` as a build argument, the check reads the `FROM` line and accepts only the computed local tag.
- **M3** (a CDP Enter during a composition runs Blink's default action, not an IME's): section 2, `compose()` sends 229 key downs; the M4 criteria assert belisama's part only.
- **M4** (criteria naming features that do not exist: embed fields, a refusal announcement, the blocks' buttons, Word lists): the M4 criteria were rewritten against the READMEs and sources.
- **M5** (a queued `setJSON` replaces the composed text; the fields commit on `change` or Enter): E2E-C3 and E2E-C4 rewritten.
- **M6** (a hostile-paste test could pass if the browser cleaned the markup first): section 5, each paste test checks the native event's data first.
- **M7** (CI cost: the image is built on every run, from a slow server): sections 1 and 6, retries, timeouts, and a timeout set from measurements at M4-T2.
- **Minor**: sandbox and `/dev/shm` (section 1); the origin guard covers workers and frames, with its own planted proof (sections 3 and 4); E2E-C1 starts from a fresh history; the exit and MC-5 wording (the plan); the message of 06:49 recorded word for word ([decisions](../context/decisions.md)); Debian's `copyright` cited; a smoke test per experimental CDP method (section 3).
- **Nits**: facts §1p marks the Playwright, Puppeteer and Bun claims as verified by the reviewer; Debian 12's support (section 1); `--metrics-recording-only` explained (section 8).
