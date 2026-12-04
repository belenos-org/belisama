# Load and interaction baseline

Written by the agent on 2026-12-04 (beads `belisama-epe`) for the maintainer. It **measures and does not optimise**: no library code changed. It gives the numbers that later optimisation work will be compared with.

## Why

The maintainer's decision of 2026-12-04 at 10:12: *"la mesure importante est le temps de chargement, le ttfb, core web metric, avant d'optimiser"* — what matters is load time, TTFB and the Core Web Vitals, measured **before** optimising.

## Method

`scripts/ci-local.sh perf` (not part of `all`: timings depend on the host, so the stage never gates) does the following.

1. **Build** (Bun image, offline). It builds the packages, the demo (`scripts/build-demo.ts`) and four minimal hosts from `perf/` (`scripts/build-perf.ts`). Each page is one IIFE bundle made by `bun build --minify --target=browser`, the same setup as the demo's. The four hosts share one article (a heading, 12 paragraphs, a list, then an empty paragraph) and a bare slash-menu renderer (`perf/lib/host.ts`), so the difference between two pages is the cost of one entry:
   - `core`: `@belisama/core` alone;
   - `core+blocks`: adds `blocks()`, with a quote and a code block in the article;
   - `core+tables`: adds `@belisama/core/tables`, with a 4 × 3 table;
   - `core+markdown`: the editor starts empty and loads the same article with `setMarkdown`, so the parser runs during the load.

   The `demo` page is the full demo: every entry, the code highlighter, the toolbars, the panels and the JSON, Markdown and HTML outputs.
2. **Serve.** `scripts/perf.ts` runs in the end-to-end image (ADR 0007), offline (`--network=none`), as the user `node`, with the tree mounted read-only. It serves `dist/` from a `node:http` server on `127.0.0.1`. The server gzips each file (level 9, as a production static host would) and sends `Cache-Control: no-store`. Navigation timing is therefore real HTTP/1.1, not CDP interception.
3. **Run.** Each run starts a fresh headless Chromium on a fresh profile (`scripts/lib/cdp.ts`), with the cache disabled (`Network.setCacheDisabled`). It applies a profile, opens the page and waits for the load event, then for 5 s without a long task (Lighthouse's quiet window; bounded at 30 s, never reached). It reads the load metrics, plays the scripted interactions, waits 500 ms and reads the interaction entries. Each page and profile gets 5 runs by default (`--runs`). The tables give the **median (min–max)**.
4. **Collect.** An init script (`Page.addScriptToEvaluateOnNewDocument`) buffers the raw entries: `largest-contentful-paint`, `layout-shift`, `longtask`, `paint`, and `event` with `durationThreshold: 16`. The computations are pure functions in `scripts/lib/perf.ts`, unit-tested on fixtures in `scripts/test/perf.test.ts` (21 tests, Bun and Node). There is no new dependency: no Lighthouse and no `web-vitals`.

| Metric | Definition used here |
| --- | --- |
| TTFB | `PerformanceNavigationTiming.responseStart − startTime` |
| HTML | `responseEnd − startTime`: the last byte of the HTML (see *Limits*: this is where the emulated latency shows) |
| FCP | the `first-contentful-paint` paint entry |
| LCP | the last `largest-contentful-paint` entry before the first input (read after the quiet window) |
| CLS | the largest session window (shifts < 1 s apart, window ≤ 5 s), shifts with `hadRecentInput` left out, over the whole run, interactions included |
| TBT | the sum, over the long tasks between FCP and TTI≈, of (clipped duration − 50 ms) |
| TTI≈ | the end of the last long task before the first 5 s quiet window after FCP, and not before DOMContentLoaded (Lighthouse's rule without its network-quiet condition) |
| Longest task | the longest `longtask` entry of the load, before or after FCP (0 means none over 50 ms) |
| INP | the longest interaction (over the longest entry of each `interactionId`). With fewer than 50 interactions, this is the maximum |
| JS gzip / JS | the bytes of the page's scripts on the wire (`Network.loadingFinished.encodedDataLength`) and decoded (`Network.dataReceived.dataLength`) |
| Script / Tasks | `Performance.getMetrics` `ScriptDuration` and `TaskDuration` at the end of the load (main thread, throttled) |

**Scripted interactions** use real CDP input events (`Input.dispatchKeyEvent`, `Input.dispatchMouseEvent`, and `Input.dispatchTouchEvent` on mobile), so that Event Timing sees them. The caret is placed through the DOM selection, which is not an input.

- **type**: typing `word ` in the last, empty paragraph. The latency is that of the slowest key.
- **slash**: pressing `/` after the space, which opens the slash menu. The run checks that options appeared, then presses Escape.
- **tab**: pressing Tab in the first body cell of a table. Only the pages with a table play it: `core+tables` and `demo`.
- **checkbox**: clicking, or tapping on mobile, the first task checkbox. Only `demo` has one. The run checks that the box changed.

A step that a page cannot play shows as `—`.

## Environment

| Item | Value |
| --- | --- |
| Browser | Chromium 156.0.8078.114 (Debian `bookworm` main, snapshot `20261201T000000Z`), headless, `--disable-gpu`, driven over `--remote-debugging-pipe` |
| Image | `localhost/belisama-e2e:544d7a09b67f` (image id `5e0cbf4c62f6`), `FROM docker.io/library/node:22.23.5-bookworm-slim@sha256:be979e5523c76fa4d5ca4ebd3099078f220aa47ec39c48ad5b5df9314debd6eb` |
| Build | `docker.io/oven/bun:1.4.5-slim@sha256:b780593f…` (`bun build --minify`) |
| Host (**not controlled**) | AMD Ryzen 9 9950X, 16 cores and 32 threads, frequency scaling on; Fedora, kernel 7.3.4; podman 5.8.9; other work running on the machine was not stopped |
| Commit measured | `9b282f4` (branch `perf-baseline`, from `main` `6ba70fc`) |

## Profiles

| Profile | CPU | Network | Screen |
| --- | --- | --- | --- |
| mobile | `Emulation.setCPUThrottlingRate` 4 | latency 150 ms, 1.6 Mbit/s down, 750 kbit/s up (Lighthouse's slow 4G) | 412 × 823 CSS px, DPR 2.625, `mobile`, touch |
| desktop | no slowdown | latency 40 ms, 10 Mbit/s down and up | 1350 × 940, DPR 1 |

## Baseline: load (median, min–max of 5 runs)

Second pass. The first pass is within the variation stated below.

| Page | Profile | TTFB | HTML | FCP | LCP | CLS | TBT | TTI≈ | Longest task | JS gzip | JS | Script | Tasks |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| demo | mobile | 3 ms (3–5 ms) | 157 ms (156–158 ms) | 1.57 s (1.57–1.60 s) | 1.57 s (1.57–1.60 s) | 0.006 | 0 ms | 1.58 s (1.58–1.61 s) | 266 ms (261–290 ms) | 177.8 KiB | 516.0 KiB | 259 ms (255–284 ms) | 354 ms (350–376 ms) |
| demo | desktop | 3 ms (2–3 ms) | 45 ms (44–46 ms) | 340 ms (332–344 ms) | 340 ms (332–344 ms) | 0.002 | 0 ms | 340 ms (332–344 ms) | 75 ms (70–80 ms) | 177.8 KiB | 516.0 KiB | 75 ms (69–80 ms) | 105 ms (97–108 ms) |
| core | mobile | 3 ms (2–4 ms) | 157 ms (155–158 ms) | 832 ms (832–840 ms) | 832 ms (832–840 ms) | 0.000 | 0 ms | 832 ms (832–840 ms) | 64 ms (63–65 ms) | 81.2 KiB | 256.3 KiB | 67 ms (65–68 ms) | 112 ms (108–113 ms) |
| core | desktop | 3 ms (3–4 ms) | 45 ms (44–46 ms) | 188 ms (184–192 ms) | 188 ms (184–192 ms) | 0.000 | 0 ms | 188 ms (184–192 ms) | 0 ms | 81.2 KiB | 256.3 KiB | 20 ms (17–21 ms) | 33 ms (30–34 ms) |
| core+blocks | mobile | 3 ms (2–3 ms) | 157 ms (156–158 ms) | 896 ms (892–900 ms) | 896 ms (892–900 ms) | 0.000 | 0 ms | 896 ms (892–900 ms) | 73 ms (72–75 ms) | 88.4 KiB | 278.4 KiB | 74 ms (73–78 ms) | 123 ms (121–127 ms) |
| core+blocks | desktop | 3 ms | 44 ms (44–46 ms) | 200 ms (200–204 ms) | 200 ms (200–204 ms) | 0.000 | 0 ms | 200 ms (200–204 ms) | 0 ms | 88.4 KiB | 278.4 KiB | 24 ms (20–24 ms) | 38 ms (33–41 ms) |
| core+tables | mobile | 2 ms (2–3 ms) | 158 ms (155–159 ms) | 900 ms (900–904 ms) | 900 ms (900–904 ms) | 0.000 | 0 ms | 900 ms (900–904 ms) | 72 ms (72–75 ms) | 93.7 KiB | 293.9 KiB | 75 ms (74–77 ms) | 119 ms (117–124 ms) |
| core+tables | desktop | 3 ms | 44 ms (44–46 ms) | 200 ms (196–208 ms) | 200 ms (196–208 ms) | 0.000 | 0 ms | 200 ms (196–208 ms) | 0 ms | 93.7 KiB | 293.9 KiB | 24 ms (20–26 ms) | 38 ms (32–42 ms) |
| core+markdown | mobile | 2 ms (2–4 ms) | 157 ms (156–158 ms) | 1.10 s (1.09–1.12 s) | 1.10 s (1.09–1.12 s) | 0.000 | 0 ms | 1.10 s (1.09–1.12 s) | 104 ms (101–128 ms) | 128.4 KiB | 372.9 KiB | 98 ms (96–123 ms) | 143 ms (141–166 ms) |
| core+markdown | desktop | 3 ms (2–3 ms) | 45 ms (44–45 ms) | 236 ms (228–240 ms) | 236 ms (228–240 ms) | 0.000 | 0 ms | 236 ms (228–240 ms) | 0 ms | 128.4 KiB | 372.9 KiB | 31 ms (24–32 ms) | 44 ms (36–45 ms) |

The LCP element is a `p` on every page and in every run.

## Baseline: interactions (median, min–max of 5 runs)

`< 16 ms` means that no Event Timing entry reached the API's threshold of 16 ms. Durations come in steps of 8 ms.

| Page | Profile | INP | type | slash | tab | checkbox |
| --- | --- | --- | --- | --- | --- | --- |
| demo | mobile | 128 ms (104–168 ms) | 128 ms (104–168 ms) | 72 ms (48–80 ms) | 16 ms (< 16 ms–24 ms) | 56 ms (56–96 ms) |
| demo | desktop | 24 ms (24–32 ms) | 24 ms (24–32 ms) | 16 ms (16–24 ms) | 16 ms (16–32 ms) | 16 ms (16–32 ms) |
| core | mobile | 24 ms (24–32 ms) | 24 ms (24–32 ms) | < 16 ms (< 16 ms–16 ms) | — | — |
| core | desktop | 16 ms | 16 ms | < 16 ms (< 16 ms–16 ms) | — | — |
| core+blocks | mobile | 32 ms (24–40 ms) | 32 ms (24–40 ms) | 16 ms (< 16 ms–16 ms) | — | — |
| core+blocks | desktop | 16 ms | 16 ms | < 16 ms (< 16 ms–16 ms) | — | — |
| core+tables | mobile | 32 ms (24–48 ms) | 32 ms (24–48 ms) | 16 ms (16–24 ms) | < 16 ms | — |
| core+tables | desktop | 16 ms (16–24 ms) | 16 ms (< 16 ms–24 ms) | 16 ms (< 16 ms–16 ms) | < 16 ms | — |
| core+markdown | mobile | 24 ms (24–48 ms) | 24 ms (24–48 ms) | < 16 ms (< 16 ms–32 ms) | — | — |
| core+markdown | desktop | 16 ms | 16 ms | 16 ms (< 16 ms–16 ms) | — | — |

## Reference: the Core Web Vitals "good" thresholds

Google defines these at the 75th percentile of real page loads. TTFB is not a Core Web Vital, but it has the same kind of guidance.

| Metric | Good | Poor |
| --- | --- | --- |
| LCP | ≤ 2.5 s | > 4 s |
| INP | ≤ 200 ms | > 500 ms |
| CLS | ≤ 0.1 | > 0.25 |
| TTFB | ≤ 0.8 s | > 1.8 s |

Against these thresholds, **every page is "good" in both profiles**. The worst values are on the demo on mobile: LCP 1.57 s, INP 128 ms (168 ms at most) and CLS 0.006.

## Run-to-run variation

The stage was run twice in a row on the same commit, 5 runs per page and profile, about 5 min 30 s per pass.

- Between the two passes, the FCP and LCP medians differ by at most 4 ms (at most 2 %). Over the 10 runs of a page and profile, the LCP spread (max − min) is 1–3 % of the median on mobile and 2–6 % on desktop.
- The medians of Script, Longest task and HTML differ by at most 4 ms. The Tasks medians differ by at most 9 ms (7 %, core+tables on mobile).
- The INP and per-interaction medians differ by at most one Event Timing step (8 ms). A change in interaction latency under about 16 ms is noise at this sample size.
- First pass, load medians: demo mobile LCP 1.58 s, desktop 340 ms; core 828 / 192 ms; core+blocks 892 / 200 ms; core+tables 904 / 204 ms; core+markdown 1.09 s / 240 ms.

## Observations

1. **On mobile, the load is bound by the script download.** FCP equals LCP on every page, because the HTML has no content of its own: the editor and its article are rendered by the script, which is a classic `<script>` at the end of `<body>`. Nothing contentful can paint before the whole bundle is downloaded and run. At 1.6 Mbit/s, the gzipped JS alone takes about 0.40 s for `core` (of an LCP of 0.83 s) and about 0.87 s for `demo` (of 1.57 s). The rest is the latency of the HTML and the CSS, and the script run itself (67 ms and 259 ms of throttled script time).
2. **What each entry costs, compared with `core` on mobile:**

   | Added to core | JS gzip | JS | LCP (mobile) | Script (mobile) |
   | --- | --- | --- | --- | --- |
   | `blocks()` | +7.2 KiB | +22.1 KiB | +64 ms | +7 ms |
   | `./tables` | +12.5 KiB | +37.6 KiB | +68 ms | +8 ms |
   | `./markdown` | +47.2 KiB | +116.6 KiB | +268 ms | +31 ms |
   | the whole demo | +96.6 KiB | +259.7 KiB | +738 ms | +192 ms |

   `./markdown` is the heaviest optional entry. By `bun build --metafile`, it brings `markdown-it` (51.8 KiB minified), `entities` (23.4 KiB, the HTML entity table), `prosemirror-markdown` (13.1 KiB), `linkify-it` (11.3 KiB), `uc.micro` and `mdurl` (10 KiB together), and core's `markdown.js` (4.6 KiB). `./tables` is `prosemirror-tables` (25.6 KiB) plus core's `tables.js` (11.4 KiB).
3. **`core` alone is mostly ProseMirror.** Of its 256 KiB of minified JS, ProseMirror and its helpers take about 220 KiB: `prosemirror-view` 98.3 KiB, `-model` 44.4 KiB, `-transform` 31.5 KiB, `-state` 11.6 KiB, and the rest. belisama's own code in core's main entry is 35.6 KiB (14 %).
4. **TBT is 0 ms everywhere, and that is not a sign that nothing blocks.** The one long task of each load, the evaluation of the bundle, runs before FCP, and TBT counts only after FCP. Its cost shows in FCP and LCP and in the *Longest task* column: on mobile, 64 ms for `core` and 266 ms for `demo`. With the processor slowed 4×, the main thread is otherwise idle after the first paint.
5. **Typing in the demo is about 4–5 times slower than in the minimal hosts** (mobile, type: 128 ms against 24–32 ms). This is the most surprising number. The same keystrokes in the same editor core cost 24–32 ms without the demo's host code. The likely cause is the demo's own work on every change: its `onChange` rebuilds the JSON, Markdown and HTML outputs of the whole document, and its `onUpdate` refreshes the toolbar, the selection toolbar, the language field and the review panels. This was a hypothesis when the baseline was written; *Attribution* below confirms it, and finds the reason: the outputs are about 1.15 MB each. Typing is still under the 200 ms threshold, but a host that does the same work on a larger document would approach it.
6. **CLS is near zero**: 0.006 on the demo on mobile, 0 on the minimal hosts. The demo's small shift is not attributed here.
7. **TTFB is 2–5 ms on every page**, because the server is local (see *Limits*).

## Attribution

Written by the agent on 2026-12-04 (beads `belisama-bpg`). It explains the two costs that the baseline found: typing in the demo, and the bytes of `./markdown`. It **measures only**: no library code and no demo code changed. The fixes are listed as options, for later tickets.

### Method

`scripts/perf.ts` takes three more flags. Each one replaces the baseline tables with its own, and runs on the same pages, profiles, server and browser setup as the baseline.

- **`--trace`** records a Chromium trace (`Tracing.start`: `devtools.timeline`, `disabled-by-default-devtools.timeline`, `v8`, `v8.execute`) while the word is typed, with no profiler running. The renderer's main thread is cut into one segment per key: from the top-level task that dispatches `keydown` to the next one. For each key, it gives the exclusive time of each event, grouped into *script*, *style*, *layout*, *paint*, *gc* and *other*. *busy* is their sum, and *span* runs from the key down to the end of the key's last task, the frame's commit included. *microtasks* is the inclusive time of `RunMicrotasks`, where ProseMirror's `MutationObserver` reads the typed character and dispatches. The run also splits the longest key into the Event Timing phases (input delay, processing, presentation delay), the way web-vitals' attribution build does.
- **`--profile`** records CPU profiles (`Profiler`, sampled every 100 µs): one of the load, until the quiet window, and one of the typing. Each sample's frames are mapped back to their original module and line through the bundle's source map. The tables give the *self* time per package or module, and the time *on the stack*, counted once per sample, per package and per function. Typing times are divided by the 5 keys.
- **`--coverage`** records V8 block coverage (`Profiler.startPreciseCoverage`, detailed) from the navigation until the quiet window. For each package, it gives the minified bytes, the gzip size of its code alone, the **marginal** gzip size (the gzip size of the bundle minus that of the bundle without the package's code), and the bytes that ran at load. One run is enough: bytes do not vary between runs.

The bundles are now built with an external source map beside them (`--sourcemap=external`). The page does not link the map, and the build removes the `//# debugId` comment that Bun appends, so the bundles are byte for byte those that the baseline measured (`demo.js` is 528,419 bytes either way). The pure part is in `scripts/lib/attribution.ts`: source-map decoding, byte and coverage attribution, profile and trace aggregation, Event Timing phases. It is unit-tested in `scripts/test/attribution.test.ts` (17 tests, run under Bun and Node). The flags parse in `scripts/lib/perf.ts`.

Same host and commit-to-commit caveats as the baseline. The trace and profile tables give the median (min–max) of 5 runs on the mobile profile unless stated otherwise. Every run uses a fresh browser.

### 1. Typing in the demo: where the 104–128 ms go

**The Event Timing phases are misleading here.** Typing a character in Chromium runs `keydown`, `keypress`, `textInput` and `input`. ProseMirror does not handle the character in any of them: its `MutationObserver` reads the change in a **microtask at the end of the `keypress` task**, after the `input` event has been dispatched. Event Timing counts that microtask as processing when the entry for `keyup` lands in the same frame, and as presentation delay otherwise. That is why the demo's longest key splits into 0.4 ms (0.1–0.7) of input delay, 60.8 ms (57.6–63.2) of processing and 44.8 ms (2.5–48.7) of presentation delay. The trace gives the reliable split.

The heaviest key on the main thread (trace, no profiler):

| Page | Profile | span | busy | microtasks | script | style | layout | paint | gc | other |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| demo | mobile | 72.0 ms (70.2–84.0) | 72.0 ms (70.2–84.0) | 49.0 ms (47.2–49.6) | 52.2 ms (50.8–52.4) | 3.1 ms (2.4–3.3) | 1.7 ms (1.4–2.5) | 8.9 ms (1.9–15.4) | 1.9 ms (1.7–2.0) | 9.1 ms (3.3–12.2) |
| demo | desktop | 18.7 ms (16.0–20.6) | 18.7 ms (16.0–20.5) | 16.2 ms (12.5–17.8) | 13.3 ms (10.2–14.4) | 0.3 ms | 0.2 ms | 0.8 ms (0.7–0.8) | 3.8 ms (3.1–4.2) | 0.5 ms (0.4–0.7) |
| core | mobile | 24.9 ms (20.5–57.8) | 24.9 ms (20.5–57.7) | 14.4 ms (12.5–29.0) | 20.2 ms (16.0–45.2) | 1.1 ms (0.5–1.4) | 1.2 ms (0.9–1.8) | 1.9 ms (0.6–3.2) | 0.0 ms | 1.4 ms (1.1–7.0) |
| core+tables | mobile | 25.4 ms (23.1–50.5) | 25.4 ms (23.1–50.4) | 14.5 ms (13.4–29.9) | 19.2 ms (18.1–39.0) | 0.7 ms | 1.4 ms (0.9–2.7) | 1.9 ms (1.3–4.6) | 0.0 ms | 1.7 ms (1.7–3.8) |
| core+markdown | mobile | 21.4 ms (17.6–22.3) | 21.4 ms (17.5–22.2) | 11.4 ms (9.6–11.8) | 16.3 ms (14.3–17.3) | 0.1 ms | 0.4 ms (0.1–1.0) | 1.9 ms (0.4–2.5) | 0.0 ms | 2.1 ms (1.4–2.5) |

The mean per key on mobile: demo 52.5 ms busy, of which 37.8 ms are microtasks, 4.6 ms paint and 3.6 ms GC. core: 9.3 ms busy and 4.7 ms of microtasks. On mobile the main thread works without a pause from the key down to the commit: *span* equals *busy*. The rest of the Event Timing duration, about 30 ms in the demo (104 ms against 72 ms), comes after the commit: the compositor, software raster without a GPU, and presentation. Main-thread tracing does not see it.

**Who runs in the microtask.** From the CPU profile, per key on mobile (the profiler adds about 15 %: 60.7 ms sampled per key, idle left out, against 52.5 ms busy in the trace):

| On the stack, per key (demo, mobile) | ms |
| --- | --- |
| ProseMirror's `MutationObserver` → `flush` → `readDOMChange` | 41.9 (37.4–99.7) |
| core `dispatchTransaction` → ProseMirror `dispatch` | 38.4 (34.8–90.5) |
| **the demo's `showOutputs`** (its `onChange`) | **34.9 (31.4–80.7)** |
| … `getMarkdown` (prosemirror-markdown's serializer) | 13.4 (11.5–32.7) |
| … … of which core/tables' `writeTable` | 9.7 (8.4–24.9) |
| … `renderHTML` | 7.2 (6.3–22.6) |
| … `getJSON` (`documentToJSON`: `toJSON`, `structuredClone`, canonical order) | 2.8 (2.4–3.2) |
| … the rest: `JSON.stringify(json, null, 2)` and three `textContent` writes (the demo's self time) | ≈ 11.5 |
| everything else in the dispatch: ProseMirror's view update, the plugins, the demo's `onUpdate` (toolbar, selection toolbar, language field, review panels) | ≈ 3.5 |
| `(program)`: native work outside JavaScript | 13.7 (11.1–35.3) |
| garbage collector | 3.8 (3.3–11.2) |

The toolbars (`demo/organisms`), the code highlighter, the task and table plugins and the suggestion plugins each take less than 1 ms per key, below the 14 groups that the table lists. On the `core+tables` page, the whole `MutationObserver` flush takes 3.8 ms per key on the stack, and `dispatchTransaction` 1.5 ms.

**Why `showOutputs` is so heavy.** The demo's document has 1,360 characters of text, but it also holds the three sample pictures as PNG `data:` URLs of 382, 363 and 397 kB (`demo/media.ts` draws them on a 640 × 400 canvas). Each output panel therefore holds about 1.15 MB: 1,158,401, 1,144,358 and 1,146,090 characters for JSON, Markdown and HTML. On every change, the demo copies 1.1 MB more than ten times: `toJSON`, `structuredClone`, `JSON.stringify`, the Markdown serializer, the HTML renderer and its URL checks (`core/urls`, 1.9 ms self), and three `textContent` writes. The panels are closed `<details>`, so the text is never laid out, but it is still built.

**A library finding, in `core/tables`.** `writeTable` renders each cell into the serializer's output, then cuts it back out with `state.out.slice(start)` and `state.out = state.out.slice(0, start)`. Each cell segment therefore copies the whole Markdown written so far, twice. The cost is (number of cells) × (length of the Markdown before the table). In the demo, the table comes after the 1.1 MB of pictures, so its 12 cells cost 9.7 ms per key on mobile: 70 % of `getMarkdown`. On a 10 kB document the cost is negligible: about 0.03 ms on this host with Node, outside the browser, for 120 paragraphs and the 4 × 3 table. Any host that serialises Markdown on each change of a large document pays it.

**The other interactions in the demo** (slash 72 ms, checkbox 56 ms on mobile in the baseline) change the document too, so they go through the same `onChange`.

**At load** (demo, mobile, CPU profile, 301 ms sampled with idle left out):

- `demo/media`'s `samples()`, which draws and PNG-encodes the three pictures: 61.0 ms (59.6–64.2);
- `showOutputs` at start: 46.0 ms;
- `createEditor`: 44.0 ms;
- core's `block-handle` `update`: 25.7 ms. This is the page's first style and layout, forced by `getBoundingClientRect` in `pointed()`. The work is moved earlier, not added: the first paint needs it anyway.

The demo's 192 ms of extra script at load (baseline, observation 2) is mostly its own pictures and outputs, not the library.

### 2. `./markdown`: where the 47 KiB and the 268 ms go

Bytes by package, measured with `--coverage` on the `core+markdown` page (mobile; its bundle is 372.9 KiB minified, 128.2 KiB gzip). *Slow 4G* is the marginal gzip size at the mobile profile's 1.6 Mbit/s, about 4.9 ms per KiB. *Ran at load* is the block coverage up to the quiet window. That page parses its article with `setMarkdown` during the load. The demo does not parse at load; it only serialises.

| Package | Minified | gzip alone | gzip marginal | Slow 4G | Ran at load (core+markdown) | Ran at load (demo) |
| --- | --- | --- | --- | --- | --- | --- |
| `markdown-it` | 51.8 KiB | 16.5 KiB | 15.9 KiB | 78 ms | 16.9 KiB (33 %) | 7.4 KiB (14 %) |
| `entities` (HTML entity decoding table) | 23.4 KiB | 15.4 KiB | 16.4 KiB | 80 ms | 20.4 KiB (88 %) | 20.4 KiB (87 %) |
| `prosemirror-markdown` | 13.1 KiB | 4.5 KiB | 4.0 KiB | 20 ms | 4.1 KiB (31 %) | 7.2 KiB (55 %) |
| `linkify-it` | 11.3 KiB | 3.3 KiB | 3.1 KiB | 15 ms | 1.3 KiB (12 %) | 1.3 KiB (12 %) |
| `uc.micro` (Unicode regular expressions) | 5.1 KiB | 2.1 KiB | 2.5 KiB | 12 ms | 5.1 KiB (100 %) | 5.1 KiB (100 %) |
| `mdurl` | 4.7 KiB | 2.0 KiB | 1.7 KiB | 8 ms | 657 B (14 %) | 657 B (14 %) |
| `punycode.js` | 2.4 KiB | 1.2 KiB | 1.0 KiB | 5 ms | 398 B (16 %) | 398 B (16 %) |
| core's `markdown.js` | 4.6 KiB | 2.3 KiB | 1.9 KiB | 9 ms | 2.7 KiB (59 %) | 2.4 KiB (51 %) |
| **total** | **116.4 KiB** | | **46.5 KiB** | **227 ms** | 51.5 KiB (44 %) | |

The marginal sizes add up to 46.5 KiB, against the 47.2 KiB difference measured on the wire between the `core+markdown` and `core` bundles (128.2 − 81.0 KiB). The minified sizes match the baseline's `bun build --metafile` figures. Bun's metafile is the equivalent of esbuild's. No esbuild was added: Bun's `bytesInOutput` and the source-map attribution agree to 0.1 KiB.

- **The +268 ms of mobile LCP is about 85 % download.** About 227 ms is the transfer of 46.5 KiB at 1.6 Mbit/s. The rest is script: +31 ms of `ScriptDuration` in the baseline. The profile of the load shows `setMarkdown` with 24.9 ms on the stack: markdown-it 8.0 ms self, prosemirror-markdown 9.1 ms on the stack, and `entities`' module set-up 2.6 ms.
- **`entities` and `markdown-it` weigh the same on the wire**, about 16 KiB each. `entities` "runs" at 88 % because its decoding table is a string literal evaluated when the module loads. It is data, not code.
- **`linkify-it` and `punycode.js` are bundled but almost unused.** The `commonmark` preset turns `linkify` off, so only `linkify-it`'s module set-up and its constructor run (12 %). `punycode.js` serves only to normalise international domain names in links (16 %). Neither can be dropped through markdown-it's options. markdown-it 15's constructor always runs `new LinkifyIt()`, and its modules import `entities` (`decodeHTMLStrict`), `linkify-it`, `punycode.js`, `mdurl` and `uc.micro` statically. Tree shaking cannot remove them.

### 3. Options

The gains are estimated from the measurements above (mobile profile, same host). They are not measured after the change.

| # | Option | Expected gain | Cost | Risks against AGENTS.md | Who decides |
| --- | --- | --- | --- | --- | --- |
| 1 | **Demo: build an output panel only while it is open** (on `toggle`), and refresh it after typing pauses (a timer or `requestIdleCallback`), not inside `onChange` | Typing: −35 ms of script and most of the 3.6 ms of GC per key on mobile, and −13 ms of 19 ms on desktop. Demo INP, mobile: from 104–128 ms to about 40–60 ms, against 24–32 ms on the minimal hosts. Load: −46 ms of script | about 20 lines in `demo/main.ts` | None for the library. The panels show their content only once opened; the end-to-end pre-checks of the demo that read them must open them first | agent (the demo is not `packages/vue`), maintainer's veto |
| 2 | **Demo: lighter sample pictures** (JPEG, or a smaller canvas), or `blob:` URLs with `imageProtocols: ['blob']`, instead of 1.14 MB of PNG `data:` URLs | Without option 1: most of the 35 ms per key, because every copy shrinks from 1.1 MB to a few kB. Load: part of the 61 ms of `samples()` (PNG encoding). A `blob:` URL cannot be exported, which suits the demo | 5–10 lines in `demo/media.ts` | None. `blob:` stays opt-in through the existing port (`imageProtocols`) | agent, maintainer's veto (it changes what the outputs show) |
| 3 | **core/tables: write table cells without copying `state.out`.** Render each cell on a scratch serializer state, or remember the cell's start and cut once per row | Up to 9.7 ms per serialisation in the demo. Removes a cost of (cells × output length) for every host that calls `getMarkdown` on large documents. Negligible on small ones | 10–20 lines in `packages/core/src/tables.ts`, plus a test that the output stays byte-identical. The existing GFM round-trip tests cover the format | None: same output, no new state. IME, ports and network are not involved | agent through a ticket (a reversible library fix inside ADR 0010's design) |
| 4 | **Hosts load `./markdown` on demand** with `import()`, documented in core's README (for example, "Loading Markdown on demand"). No code | For a host that does not need Markdown before its first paint: −46.5 KiB gzip off the critical path, so about −230 ms of mobile LCP and −31 ms of script. The cost moves to the first use: about 230 ms to download and 25 ms to parse on mobile | a README paragraph and an example (type-checked by DOC-1) | None: the `import()` is the host's code-split chunk, from its own origin, never a remote import in `core` (principle 4). `./markdown` is already a separate entry | agent (documentation), maintainer's veto |
| 5 | **Demo: load `./markdown` on demand** (on opening the Markdown panel, or on a Markdown import) | Demo LCP, mobile: about −230 ms of 1.57 s, and the Markdown share of the 46 ms of outputs at load. Needs option 1, because the panels call `getMarkdown` at start | Medium. `scripts/build-demo.ts` moves from one IIFE to `--format=esm --splitting` with a module script. The CSP (`'self'`) still holds. The end-to-end pre-checks of the demo follow | None for the library | maintainer (the shape of the demo's build) |
| 6 | **Drop `linkify-it`, `punycode.js` or `entities`** from the Markdown bundle | `linkify-it`: −3.1 KiB / −15 ms. `punycode.js`: −1.0 KiB / −5 ms. `entities`: −16.4 KiB / −80 ms | Not possible through markdown-it's options (see above). Only a host's bundler alias to a stub, or replacing markdown-it, which is a dependency change and needs an ADR | **High.** Without `entities`, named character references (`&copy;`, `&nbsp;`) no longer decode, which breaks CommonMark. Without `punycode.js`, link normalisation changes, and link URLs are untrusted input, which the allow-list checks (principle 11). A `linkify-it` stub is safe only while `linkify` stays off | maintainer (dependencies, ADR). Not recommended; at most a documented host-side alias for `linkify-it` |
| 7 | **Nothing to do in core for the load**: `block-handle`'s 25.7 ms at load is the page's first layout, moved earlier, not added | — | — | — | — |

### 4. Guarding regressions in CI without flakiness

Proposed, not implemented:

1. **Keep the byte budgets gating.** `scripts/check-size.ts` already bundles each entry of core, gzips it at level 9 and fails above its target (`. + ./markdown` among them). It is deterministic, and it is the proxy that matters most on mobile, where the load is bound by the download (about 4.9 ms per KiB of gzip at 1.6 Mbit/s).
2. **Add deterministic proxies to `check` only if a regression slips through:**
   - a test that serialising a document whose Markdown is *n* times longer costs at most *n* times more string work. Count the characters that `state.out` copies, through a wrapper of the serializer state; never measure time. It would have caught the `writeTable` cost;
   - the number of transactions and `onChange` calls per typed character in a happy-dom test: one each.
3. **Keep `perf` (and `--trace`, `--profile`, `--coverage`) non-gating.** Its timings depend on the host: the INP medians move by one Event Timing step (8 ms) between passes, and the LCP spread is 1–6 %. Run it before a release, or when a change touches typing or loading, on the same machine. Compare it with the committed report through `--json`. Flag LCP changes above 5 % and INP changes above 16 ms (two Event Timing steps) for a human to look at. A gating check on time in a shared container would be flaky. A gating check on coverage bytes (*ran at load*) would be deterministic, but it is tied to the minifier and to Chromium's version, and it adds little over the byte budgets.
4. **No new dependency.** `size-limit` (MIT) would bring nothing that `check-size.ts` lacks: bundling, gzip and budgets per entry are already there, in pinned containers and without a dependency. Its `@size-limit/time` plugin estimates run time in a headless Chrome that it downloads, which breaks the offline gates and gives less than the `perf` stage. Lighthouse CI likewise needs its own Chrome and a server, for numbers that `perf` already gives.

### After the demo changes (2026-12-04)

Written by the agent on 2026-12-04 (beads `belisama-i43`, branch `opt-demo`). Options 1, 2 and 4 of the table above are done; the library's code did not change.

- **Option 1.** The demo builds an output panel only while it is open (`demo/outputs.ts`). While a panel is open, it is refreshed once the changes pause for 300 ms, and at once when a panel opens or the editor loses focus. Until then the panel keeps its old text with `aria-busy="true"`. The pause comes from an injected schedule, so the unit tests (`scripts/test/demo-outputs.test.ts`) need no clock. The demo's end-to-end checks open the JSON panel, as a person does, and wait until it has caught up before they read it.
- **Option 2.** The sample pictures are 480 × 300 JPEG `data:` URLs at quality 0.7: 3,867, 4,659 and 4,595 characters, against 382, 363 and 397 kB of PNG. They stay `data:` URLs rather than `blob:` ones because a `blob:` URL dies with the page: the JSON and Markdown that the demo shows could not be loaded back. The page's Content-Security-Policy also allows only `data:` images.
- **Option 4.** Core's README shows a host loading `@belisama/core/markdown` with `import()` on a user's action (section *Markdown*), with the cost measured above.

Measured with `scripts/ci-local.sh perf --pages demo --runs 5`, both profiles, on the same host as the baseline but in a busier session. To separate the change from the host's state, `main` (`ed16c25`, the baseline's demo) was measured again in the same session, between the passes of the branch. The table gives the median (min–max) of 5 runs. *After* is the first pass of the branch; the other passes are below it.

| Metric | Profile | Baseline (`9b282f4`, morning) | `main` again (same session) | After (`opt-demo`) |
| --- | --- | --- | --- | --- |
| LCP | mobile | 1.57 s (1.57–1.60 s) | 1.60 s (1.60–1.66 s) | **1.52 s (1.47–1.52 s)** |
| LCP | desktop | 340 ms (332–344 ms) | 336 ms (332–344 ms) | **308 ms (304–312 ms)** |
| INP | mobile | 128 ms (104–168 ms) | 176 ms (104–192 ms) | **72 ms (64–96 ms)** |
| INP | desktop | 24 ms (24–32 ms) | 32 ms (24–32 ms) | **16 ms (16–32 ms)** |
| type | mobile | 128 ms (104–168 ms) | 176 ms (104–192 ms) | **64 ms (56–72 ms)** |
| type | desktop | 24 ms (24–32 ms) | 32 ms (24–32 ms) | **16 ms (16–32 ms)** |
| Longest task | mobile | 266 ms (261–290 ms) | 294 ms (282–328 ms) | **199 ms (166–210 ms)** |
| Longest task | desktop | 75 ms (70–80 ms) | 73 ms (71–81 ms) | **0 ms** (none over 50 ms) |
| Script | mobile | 259 ms (255–284 ms) | 289 ms (276–326 ms) | **198 ms (159–205 ms)** |
| Script | desktop | 75 ms (69–80 ms) | 72 ms (70–79 ms) | **45 ms (42–47 ms)** |
| JS gzip / JS | both | 177.8 / 516.0 KiB | 177.8 / 516.0 KiB | 178.1 / 516.6 KiB |

The other passes of the branch: mobile LCP 1.48 s (1.46–1.51 s) and 1.52 s (1.50–1.54 s); type 64 ms (48–64 ms) and 72 ms (48–80 ms); longest task 172 ms (158–192 ms) and 200 ms (177–204 ms). Desktop, second pass: LCP 312 ms (300–324 ms), type 16 ms (16–24 ms), longest task 0 ms (0–56 ms).

The trace of the typing (`--trace`, branch, 5 runs), against the trace in section 1:

| Main thread, demo, mobile | Before (section 1) | After |
| --- | --- | --- |
| mean busy per key | 52.5 ms | 15.9 ms (13.0–24.0 ms) |
| mean microtasks per key | 37.8 ms | 5.8 ms (4.9–6.3 ms) |
| heaviest key, busy | 72.0 ms (70.2–84.0 ms) | 39.7 ms (31.6–41.2 ms) |
| GC in the heaviest key | 1.9 ms (1.7–2.0 ms) | 0.0 ms |

On desktop, the heaviest key went from 18.7 ms (16.0–20.5 ms) busy to 7.0 ms (5.7–14.7 ms), and the mean per key is 2.5 ms (2.4–5.5 ms).

What this shows:

1. **Typing is 2 to 3 times faster in the demo.** On mobile, the slowest key went from 128–176 ms to 64–72 ms (medians over the passes), a step above the 40–60 ms that the option table estimated. The main thread's mean work per key fell from 52.5 to 15.9 ms, against 9.3 ms for the `core` page: the panels are no longer built while they are closed, and the copies of 1.1 MB per key are gone. What remains above `core` is the demo's `onUpdate` (toolbars, language field, review panels) and its plugins, and the heaviest key is the first, while the code is still cold. About 30 ms of each key's Event Timing duration is still the compositor's software raster and presentation, after the main thread is done (see section 1).
2. **The load lost 90–120 ms of script on mobile** (289 → 166–198 ms, same session) and about 25 ms on desktop. The demo no longer builds the outputs at load (46 ms in the profile of section 1), and encoding three small JPEGs costs less than three large PNGs (61 ms). The longest task follows (294 → 172–200 ms on mobile); on desktop, no task of the load reaches 50 ms any more.
3. **LCP moved less: 80–120 ms on mobile against `main` measured again (50–90 ms against the morning's baseline), and 25–30 ms on desktop**, because the mobile load is bound by the download of the script (observation 1), and the bytes did not change: +0.3 KiB gzip for `demo/outputs.ts`. Only loading `./markdown` on demand (option 5) would shorten the download.
4. **The other interactions.** Slash went from 80 ms to 40–64 ms on mobile. The checkbox stayed at 56–64 ms: a click's latency is mostly presentation here, not the outputs. Tab in a table moved between 16 and 48 ms (medians of the three passes; 16 ms on `main`). Tab changes no document, so the outputs play no part in it; this spread is not attributed and is within what the busier host shows.
5. **The Markdown panel still pays `writeTable` when it is open.** When the Markdown panel is open, it calls `getMarkdown` once per pause, not once per key. The table's cells now copy the Markdown written before the table, under 20 kB, instead of 1.1 MB. Option 3 (another branch) removes that copy from core's `writeTable`, so the panel's refresh will cost less still once it is merged.

The same session's host was slower than the morning's (`main`'s typing: 176 against 128 ms), so the comparison that counts is the one against `main` measured again, on the same machine and in the same session.

### Limits of the attribution

- **The profiler adds about 15 %** (60.7 ms sampled per key against 52.5 ms busy in the trace). The tables use its times to share the cost out, not as absolute figures; the trace, without a profiler, gives the totals.
- **Cold code.** Five keys are typed after a fresh load, so most functions still run in V8's interpreter or baseline compiler. Long typing sessions run faster once V8 has optimised the hot functions. The first keys, which are measured here, are what a user meets first.
- **Native work is charged to its caller.** `JSON.stringify`, string copies and `textContent` writes count as the self time of the JavaScript function that calls them. A layout that `getBoundingClientRect` forces counts as that function's self time (`block-handle` at load). `(program)` is native work outside any JavaScript frame.
- **Source maps** come from Bun and have no `names`. A function is named by the first line of its original source; minified names are not used.
- **Coverage counts data as code.** A large string literal, such as `entities`' table, counts as executed when its module loads. Marginal gzip sizes are not strictly additive: they add up to 46.5 KiB against 47.2 KiB measured.
- **Headless, software raster, one host**: the same limits as the baseline. The roughly 30 ms between the commit and the presentation of the frame belong to the compositor and raster threads, which this method does not attribute.

## Demo: Markdown on demand (2026-12-04)

Written by the agent on 2026-12-04 (branch `demo-lazy-md`), after the maintainer chose option 5 of the table above at 15:40 ("option A": the demo loads `./markdown` on demand; the library does not change).

**What changed.** The demo no longer imports `@belisama/core/markdown` at start-up. Its Markdown panel imports it with `import()` when it first opens. Meanwhile the panel keeps `aria-busy="true"` and shows *Loading the Markdown output…*, which the editor's polite live region also says. If the chunk cannot load, the panel shows *The Markdown output could not be loaded.* and says it, without throwing, and the focus stays on the panel's summary. The JSON and HTML panels do not load the chunk. `scripts/build-demo.ts` now builds ES modules with code splitting (`--format=esm --splitting`): the entry keeps its name, `demo.js`, loaded by `<script type="module">`; each chunk is named after its module and its content's hash (`[name]-[hash].js`, deterministic); every script keeps its unlinked source map and loses Bun's debug id. The build reads Bun's metafile and links the chunks that `demo.js` imports statically with `<link rel="modulepreload">`. Without that link, the shared chunk was found only after `demo.js` had downloaded: one more round trip, and the first measurement gave only −124 ms of mobile LCP instead of −272 ms. The Content-Security-Policy is unchanged (`script-src 'self'`). Module scripts do not run from `file://`; the demo is served over HTTP, as the setup of the manual checks already said.

**Chunks** (gzip level 9, as the `perf` server sends them):

| Script | Minified | gzip | When |
| --- | --- | --- | --- |
| `demo.js` (entry) | 313.7 KiB | 106.2 KiB | start-up |
| `main-[hash].js` (shared with the Markdown chunk: ProseMirror's model and what both use) | 98.9 KiB | 29.5 KiB | start-up, preloaded |
| `markdown-[hash].js` (`entities`, `markdown-it`, `prosemirror-markdown`, `linkify-it`, `uc.micro`, `mdurl`, `punycode.js`, core's `markdown.js`) | 116.5 KiB | 46.9 KiB | when the Markdown panel first opens |

Start-up now downloads 136.7 KiB of gzipped JavaScript instead of 178.3 KiB (−41.6 KiB). The three scripts together weigh 182.6 KiB gzip, about 4.5 KiB more than the single bundle of before (177.8 KiB without the HTTP headers that the 178.3 KiB on the wire include): the chunk runtime and the compression lost at the split.

**Measured** with `scripts/ci-local.sh perf --runs 10 --pages demo --profiles mobile,desktop --json`, on the same host and in the same session, before (`main` at `21273fc`, with the perf script of `121f01f`, which only adds the measurements below) and after (`a68d7f6`). Median and interquartile range (IQR, Q1–Q3, linear interpolation) of 10 runs, computed from `--json`. *JS gzip at start-up* is what the scripts loaded by the end of the load weighed on the wire; *Markdown panel* is the time from the click on its summary (the event's time) to its content replacing the loading state, measured in the page after the other interactions.

| Metric | Profile | Before | After | Change | Gain beyond the IQR? |
| --- | --- | --- | --- | --- | --- |
| LCP | mobile | 1,484 ms (IQR 1,481–1,484, 3 ms) | **1,212 ms** (IQR 1,204–1,235, 31 ms) | **−272 ms (−18 %)** | yes: the ranges do not overlap |
| LCP | desktop | 306 ms (IQR 304–308, 4 ms) | **258 ms** (IQR 253–297, 44 ms) | **−48 ms (−16 %)** | yes, barely: 48 ms against an IQR of 44 ms, and the ranges do not overlap |
| FCP | mobile | 1,484 ms (IQR 1,481–1,484) | 1,212 ms (IQR 1,204–1,235) | −272 ms | yes (FCP equals LCP: the script paints the page) |
| FCP | desktop | 306 ms (IQR 304–308) | 258 ms (IQR 253–297) | −48 ms | yes, barely |
| TBT | both | 0 ms (IQR 0–0) | 0 ms (IQR 0–0) | — | — |
| JS gzip at start-up | both | 178.3 KiB (182,590 B, every run) | 136.7 KiB (139,932 B, every run) | −41.6 KiB (−23 %) | deterministic |
| JS decoded at start-up | both | 517.4 KiB | 412.6 KiB | −104.8 KiB | deterministic |
| Script at load | mobile | 169 ms (IQR 166–173) | 91 ms (IQR 88–97) | −78 ms | yes |
| Longest task of the load | mobile | 174 ms (IQR 171–176) | 119 ms (IQR 115–124) | −55 ms | yes |
| INP | mobile | 80 ms (IQR 64–96) | 76 ms (IQR 66–96) | — | no: unchanged |
| Markdown panel, click to content | mobile | 43 ms (IQR 43–44) | **438 ms** (IQR 436–442) | +395 ms | the cost moved to the first opening |
| Markdown panel, click to content | desktop | 18 ms (IQR 18–18) | **102 ms** (IQR 101–109) | +84 ms | idem |

What this shows:

1. **The mobile LCP gain is the one option 5 estimated** (about −230 ms): −272 ms, with no overlap between the runs. On top of the 41.6 KiB that no longer download at start-up (about 205 ms at 1.6 Mbit/s), the load runs 78 ms less script: `entities`' table and `markdown-it`'s set-up no longer run when the page loads.
2. **Desktop gains 48 ms**, about the size of its IQR: the spread grew because two scripts now download in parallel.
3. **The first opening of the Markdown panel pays the download**: 438 ms on mobile (one round trip of 150 ms, 46.9 KiB at 1.6 Mbit/s, and the chunk's set-up), 102 ms on desktop. Later openings and refreshes are synchronous again. In the end-to-end check (headless, unthrottled, files served by the driver), the first opening takes about 22–25 ms.
4. **The output is unchanged**: `e2e/demo.e2e.ts` (`demo-lazy-md-6`) compares the Markdown panel of the sample document, byte for byte, with the output recorded on `main` before the change.

## Limits

- **TTFB reflects the local server only, not the emulated latency.** With Chromium 156's DevTools network emulation, `responseStart` is not delayed: TTFB is 2–5 ms in both profiles, while the HTML's `responseEnd` comes at about 157 ms on mobile and 45 ms on desktop, which is the emulated latency. A real TTFB adds the round trips of DNS, TCP and TLS and the server's own time. Those belong to whoever hosts the page, not to the library. The library's part of the load starts after the HTML.
- **Applied throttling, at the values asked for.** Lighthouse's own mobile run *simulates* 150 ms and 1.6 Mbit/s. When Lighthouse *applies* throttling, it uses 562.5 ms and 1.47 Mbit/s to come closer to its simulation. These numbers use 150 ms and 1.6 Mbit/s applied, so they are more optimistic than PageSpeed Insights would be.
- **The host's processor is not controlled.** The 4× slowdown is relative to a Ryzen 9 9950X, which is far faster than a median phone. Lighthouse calibrates its slowdown with a benchmark index; this stage does not. Frequency scaling and other work on the host were not controlled. The numbers compare well **on the same machine, from one commit to the next**, not across machines.
- **Headless and without a GPU.** Painting uses software compositing. Paint and presentation times may differ from a headed browser with a GPU.
- **A cold load each time.** The browser is fresh, and the cache is disabled. A repeat visit with a warm HTTP cache and V8 code cache would be faster; it is not measured.
- **HTTP/1.1, gzip, one bundle per page.** There is no Brotli, no HTTP/2 and no code splitting, except in the demo since 2026-12-04 (its Markdown output is a chunk loaded on demand, see above). These choices belong to the host.
- **Few, scripted interactions.** INP here is the maximum over 7 to 9 interactions (5 keys, `/`, Escape, and Tab or a click where the page has them), not the 98th percentile of a real session. Event Timing reports nothing under 16 ms and rounds to 8 ms.
- **The TTI approximation leaves out Lighthouse's network-quiet condition.** It does not matter here: every page finishes loading in one round of requests.

## How to rerun

```sh
scripts/ci-local.sh install          # once: dependencies and the end-to-end image (network)
scripts/ci-local.sh perf             # offline: 5 runs per page and profile, about 5 min 30 s
scripts/ci-local.sh perf --runs 3 --pages demo,core --profiles mobile --json
scripts/ci-local.sh perf --pages demo,core,core+tables,core+markdown --profiles mobile --trace --profile   # about 5 min
scripts/ci-local.sh perf --pages demo,core,core+markdown --profiles mobile --coverage                     # one run per page
```

The stage prints the two tables above as Markdown on its standard output. Its progress, one line per run, goes to the error output. `--json` adds every run's raw values. Compare a new result with this baseline on the same machine, and run the stage at least twice.
