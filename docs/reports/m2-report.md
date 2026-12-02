# M2 report — `@belisama/blocks`

Written by the agent on 2026-11-30 (M2-T9) for the maintainer. M2 is **done on the agent's side**: every automated criterion of the [M2 specification](../context/plan.md#m2--specification) has a green test under Bun and under Node, and NFR-B1 and NFR-B2 hold. M2 **exits** only when the maintainer has run and recorded the manual check MC-3 (M2-T10, below), which also closes NFR-B3, and accepted this report. M2 started on 2026-11-30 at 11:27, before M1's exit, while the maintainer runs M1-T13 (decision of 11:27); M1's own exit is unchanged.

> **Report accepted by the maintainer on 2026-12-02 at 15:40** ("les rapports sont acceptés"). The milestone exits once its manual checks are recorded.

## Outcome

- **`@belisama/blocks`** (private, not published): the generic blocks of an article on `core`'s public extension API only.
  - **Figure.** An image with required alternative text, a caption, a credit and dimensions. Its node view has labelled alternative-text and credit fields beside the figure (Tab from the caption, Escape back), and the *Image* slash entry asks the host's image picker.
  - **Gallery.** A named group of figures (`figure*`), with the *Gallery* entry for several images.
  - **Quote with attribution.** On the WHATWG pattern (`figure > blockquote[cite] + figcaption`).
  - **Embed.** Always a link; in the editor only, a host's embed policy may show its own element above it.
  - **`blocks()`** returns all four.
- **`core` additions** (ADR 0004):
  - resource attributes of kind `'image'` (the image check, `imageProtocols`) and `'link'` (the link check);
  - isolating textblocks that core's keys, the slash menu, insertions and paste never split;
  - `nodeRefusal`, `insertBlock`, `runCommand` and `NodeViewContext.run`;
  - the Markdown `rewrite` hook, the port types (`ImageChoice`, `ImagePicker`, `EmbedChoice`, `EmbedPicker`, `EmbedPolicy`) and `editor.can`.
- **The demo** moved to `demo/`, a host of `core` and `blocks` through their public entries. It has fake pickers (native modal dialogs, pictures drawn on a canvas as `data:` URLs) and a placeholder embed policy, and it still holds the M1 content for MC-1 and MC-2. Build it with `scripts/ci-local.sh demo`.

## Gates (final values, at `6baa734`)

| Gate | Value | Target |
|---|---|---|
| Tests | 508 under Bun, 508 under Node (Vitest) | all green |
| Coverage of `blocks/src` | 98.04 % lines, 87.27 % branches | ≥ 90 % / ≥ 85 % (NFR-B1) |
| Coverage of `core/src` | 98.00 % lines, 91.57 % branches | ≥ 90 % / ≥ 85 % |
| Size of `blocks` (own code, minified, gzip -9) | 5,673 B | ≤ 15,000 B (NFR-B2) |
| Size of `core` `.` / `.` + `./markdown` / `./html` | 79,848 / 127,104 / 32,006 B | ≤ 90 KB / ≤ 140 KB |
| `core` code lines | 2,294 | ≤ 3,000 |
| Licences | 113 installed packages, 0 violations | allow-list and the `argparse` exception |
| SPDX, dependency graph, network, DCO, workflow, API snapshots | 0 violations | 0 |

`blocks` depends on `prosemirror-model` 1.25.13 and `prosemirror-state` 1.4.4, the versions `core` pins (checked). No new third-party package entered the tree.

## Functional criteria and their tests

The number of tests whose name starts with the criterion's ID. Tests generated per case (one per hostile value, for example) count once.

| Criterion | Tests | Files |
|---|---|---|
| FR-R1 to FR-R4 (resource and link attributes, `imageProtocols`) | 3, 3, 2, 3 | `core/test/resources` |
| FR-V1 (`nodeRefusal`) | 1 | `resources` |
| FR-A1, FR-A2, FR-A3 (`runCommand`, asynchronous entries, `editor.can`) | 5, 3, 1 | `ports`, `figure`, `commands` |
| FR-K1 (Markdown rewrite) | 2 | `ports` |
| FR-C5 (isolating nodes: keys, menu, insertion, paste) | 12 (+ 8 generated) | `core/test/isolating` |
| FR-F1 to FR-F6 (figure) | 6, 2 (+ 8 generated), 5, 4, 4, 2 | `blocks/test/figure` |
| FR-GL1 to FR-GL3 (gallery) | 3 (+ 1 generated), 3, 4 | `gallery` |
| FR-Q1, FR-Q2 (quote) | 4, 8 | `quote` |
| FR-E1 to FR-E3 (embed) | 5, 4, 2 (+ 13 generated) | `embed` |
| FR-B1 to FR-B5 (package, composition, strings, stylesheet, host validation) | 5, 4, 5, 3, 4 | `all`, `deps`, `style`, each block |
| NFR-B2 (size) | 1 | `scripts/test/size` |

The mutations the agent ran (removing a key binding, a parse scope, a check, a destroy) each made at least one test fail. The two judges ran their own mutations too; the cases that no test caught were then covered, except the one in the residual limits below.

## Non-functional requirements

| Requirement | Status | Evidence |
|---|---|---|
| NFR-B1 coverage | holds | see the gates |
| NFR-B2 size | holds | 5,673 B of 15,000 B |
| NFR-B3 WCAG 2.2 AA | **automated part holds; manual part pending (MC-3)** | FR-F3 (labels, `aria-required` said once, polite error status, tab stops, Escape), FR-GL1 (`role="group"` with a name), FR-B4 (44 px targets, no width above 320 px), the embed's link text; the agent probed the demo in headless Chromium at 360 × 800 and 1280 × 800 (keyboard pickers, Tab to the fields and back, no horizontal scroll). This is not MC-3. |

## Documented losses and limits

- **Alternative text is required.** An image without alternative text is dropped on paste and on Markdown import, its surrounding text kept. Images from word processors often have none.
- **Images inside a line of text.** A pasted image inside a line of text (an emoji, an icon, a tracking pixel) is dropped without its alternative text. A parse rule of a block cannot turn an element into text.
- **Figure in Markdown.** Losses: the caption's marks, the credit and the dimensions. Line breaks become spaces. markdown-it percent-encodes what an address may not hold. The gallery, the quote and the embed use fenced blocks of canonical JSON: lossless, but not readable as Markdown.
- **Pasting into captions and isolating blocks.** Blocks pasted into a caption or an attribution become its text, joined by spaces. A paste that would split a quote gives its text in place. A paste over a selection that crosses into a figure or a quote replaces only the part outside it.
- **Insertion over a range.** An insertion over a text range replaces it, as typing does; a selected node is kept.
- **Residual:** the `finally` that returns focus when an insertion throws has no test. Through the public API, only a host validator that throws can make an insertion throw, and the test runners report the resulting unhandled rejection as a failure. The path is three lines and was reviewed (decision of 12:50).
- **Not measured by the agent:** real pickers (the host's), screen readers, touch, real input methods inside the fields, and Safari.

## Independent reviews

- **Design review of ADR 0004** (`0f57325`): reject as written, with 2 blockers (`figure+` impossible; `cite` unreachable on core's blockquote), 9 major and 10 minor findings. All were answered before the ADR was settled at 11:27.
- **First judge, `706eb71^..6fcd3e2`:** accept with findings, 2 major, 9 minor and 5 nits, all fixed at 12:31 (`7c8f181`).
  - The 2 major findings: an insertion from a quote's body split the quote, and a paste into a caption split it.
  - The minor findings included Markdown escaping, inline images, the node-view structure, the error announcement, tap targets and embed clicks.
- **Second judge, `6fcd3e2..bc75d9f`:** accept with findings, 2 minor and 5 nits, answered at 12:50 (`6baa734`).
  - The 2 minor findings: a paste over a selection crossing into a figure, and empty wrappers beside an image.

## Decisions taken by the agent, open to veto

All are in the [decisions log](../context/decisions.md) with their reasoning:

- 11:27, M2-T1:
  - M2 started before M1's exit;
  - alternative text is required;
  - `blocks` may import `prosemirror-*` at `core`'s exact versions (an amendment of ADR 0001, section 8);
  - embeds stay links.
- 11:54, M2-T5: `insertBlock`, the fields' keyboard model.
- 12:06, M2-T7: link attributes in `core`, the quote's structure.
- 12:11, M2-T8: the embed policy's failures, `blocks()`.
- 12:31, the first judge.
- 12:40, M2-T9:
  - the demo moved to `demo/`;
  - `editor.can`.
- 12:50, the second judge.

## Commits

On `main`, local only:

| Commits | Task |
|---|---|
| `e9b6cee`, `730f623` | M2-T1 |
| `52fb74b` | T2 |
| `fd0e865`, `b7a1c2f` | T3 |
| `706eb71` | T4 |
| `004bf26` | T5 |
| `f1001cb` | T6 |
| `64e8d14`, `433127b`, `7b2cf4c` | T7 |
| `6fcd3e2` | T8 |
| `7c8f181`, `bc75d9f`, `6baa734` | T9, before this report |

## Manual check for the maintainer (M2-T10)

Build and serve the demo without outgoing network:

```sh
scripts/ci-local.sh demo
python3 -m http.server 8000 --bind 127.0.0.1 --directory dist/demo
```

**MC-3**, in Chrome DevTools device mode at 360 × 800 and 1280 × 800:

1. In an empty paragraph, type `/image`, press Enter. In the dialog, choose a picture and Insert. Do it once by keyboard and once by tap.
2. Do the same with `/gallery`, choosing several pictures.
3. From a caption, press Tab: the alternative-text field has focus. Edit it, press Enter. Tab to the credit, edit it. Press Escape: the caret is back at the end of the caption. Empty the alternative text and press Enter: the old text comes back and the message says why.
4. In a caption, press Enter: a paragraph appears after the figure (after the gallery for a figure in a gallery).
5. If a screen reader is available, check what it announces:
   - the inputs inside the editable area, with their labels, and *required* once;
   - the image's alternative text;
   - the gallery's name (*Image gallery*);
   - the error message when the alternative text is emptied.
6. Optionally: `/quote` and `/embed`. A plain click on the embed's link does not leave the page.

### Evidence

To be filled by the maintainer: date, browser, results, and any finding (fixed in `blocks` or `core` first).
