# ADR 0009 — Block manipulation: commands, keys, actions menu, handle, drop cursor and files (M6, lot 2)

- **Status:** **accepted by the maintainer on 2026-12-03 at 16:08** ("accepté"), after the agent's explanation with diagrams; the default keys of section 3 approved by him at 16:07 ("ok"). Proposed on 2026-12-03 at 08:55 CET by the agent (beads `belisama-2r4.1`), revised at 09:20 after an independent review (accept with findings: 0 blocker, 6 major, 6 minor, 1 nit; all answered, see [Review](#review)).
- **Decider:** Jonathan Mercier (maintainer)
- **Applies to:** `@belisama/core` (two new entry points, one function of the main entry and one field of `Feature`), the size check; `@belisama/blocks` only through its existing node specs; `@belisama/vue` only as a consumer (its components are the maintainer's).
- **Sources:** [plan, M6](../context/plan.md#m6--block-editing-approved) (scope by GrapesJS module, priorities 4, 6, 7 and 10, *ADRs to write*, *Later lots*); [ADR 0003](0003-core-design.md) (extension API, composition guard, headless slash menu and its ARIA mapping, touch targets); [ADR 0004](0004-blocks-design.md) (ports, `runCommand`, `draggable: false`); [ADR 0005](0005-suggestions-dictation-ai.md) (features through `createEditor({ features })`, entries with their own size budget, no default review keys); [ADR 0008](0008-vue-adapter.md) section 5 (what the Vue adapter may read); [requirements E8](../context/requirements.md#e8-mobile-first-and-how-it-is-verified); `core` at `22bf78b` (unchanged in `core` and `blocks` since `0a8fd6e`). Research of 2026-12-03, 08:20 to 08:45, by three read-only agents: the code of `core` and `blocks`; key conventions and clashes; drag handles, drop cursor and files. External sources, read on 2026-12-03: [Notion shortcuts](https://www.notion.com/help/keyboard-shortcuts); Gutenberg [block-editor shortcuts](https://github.com/WordPress/gutenberg/blob/trunk/packages/block-editor/src/components/keyboard-shortcuts/index.ts) and [block mover descriptions](https://github.com/WordPress/gutenberg/tree/trunk/packages/block-editor/src/components/block-mover); [Google Docs shortcuts](https://support.google.com/docs/answer/179738); [Word shortcuts](https://support.microsoft.com/en-us/office/keyboard-shortcuts-in-word-95ef89dd-7142-4b50-afb2-f762f663ceb2); BlockNote's [KeyboardShortcutsExtension](https://github.com/TypeCellOS/BlockNote/blob/main/packages/core/src/extensions/tiptap-extensions/KeyboardShortcuts/KeyboardShortcutsExtension.ts) (MPL-2.0, read for ideas only); [prosemirror-example-setup keymap](https://github.com/ProseMirror/prosemirror-example-setup/blob/master/src/keymap.ts); Chromium's [editing_behavior.cc](https://chromium.googlesource.com/chromium/src/+/main/third_party/blink/renderer/core/editing/editing_behavior.cc); [macOS shortcuts](https://support.apple.com/en-us/102650); [GNOME window-manager keys](https://gitlab.gnome.org/GNOME/gsettings-desktop-schemas/-/raw/master/schemas/org.gnome.desktop.wm.keybindings.gschema.xml.in); [Chrome shortcuts](https://support.google.com/chrome/answer/157179); [NVDA user guide](https://github.com/nvaccess/nvda/blob/master/user_docs/en/userGuide.md) and [changes](https://github.com/nvaccess/nvda/blob/master/user_docs/en/changes.md); [Orca table navigation](https://github.com/GNOME/orca/blob/main/help/C/features_reading_documents_table_navigation.page); [WCAG 2.2, Understanding 2.5.7 Dragging Movements](https://www.w3.org/WAI/WCAG22/Understanding/dragging-movements.html); [APG menu button pattern](https://www.w3.org/WAI/ARIA/apg/patterns/menu-button/); `prosemirror-dropcursor` 1.8.4 and `prosemirror-view` 1.44.0 (sources read); `@tiptap/extension-drag-handle` 3.35.1 and `@tiptap/extension-file-handler` 3.35.1 (MIT), `@milkdown/plugin-block` 7.23.1 (MIT), `@lexical/react` 0.54.0's draggable block plugin (MIT); the [ProseMirror upload example](https://prosemirror.net/examples/upload/).

## Context

M6 closes the gaps between belisama and the block editors its users compare it with, without becoming a page builder. Lot 1 (read-only, placeholder, counts, outline, HTML import, host keymap) is closed. Lot 2 is about acting on blocks: move, duplicate and delete them, from the keyboard first and then with the mouse, from a menu of actions, and hand files dropped or pasted to the host. The plan lists the questions for this ADR: the shortcuts, the headless handle state in `core`, `prosemirror-dropcursor` and the file port.

What the research found, and what binds the decision:

1. **No block command exists**, in `core` or in `prosemirror-commands` 1.7.2 (`joinUp`, `lift` and `selectParentNode` join, lift or select; none moves). No arrow key with a modifier is bound anywhere in belisama; the slash menu uses the bare arrows only while it is open.
2. **`editor.run` does not close the history group**; `runCommand` does (before and after). A block command must be its own undo step, so it closes the group itself.
3. **Announcements** come from a feature (its `FeatureContext.announce`) or a plugin view; a bare command has no access to the live region. Strings that depend on numbers are functions in `Strings`.
4. **Keys.** The conventions users know: Notion moves the selected block with Cmd/Ctrl+Shift+arrows, duplicates with Cmd/Ctrl+D, selects the block with Escape and opens its menu with Cmd/Ctrl+/; BlockNote binds Shift-Mod-ArrowUp/Down; Google Docs moves a paragraph with Ctrl+Shift+Up/Down; Word with Alt+Shift+Up/Down (Windows) and Control+Shift+Up/Down (macOS); Gutenberg with Ctrl+Shift+Alt+T/Y, duplicates with Ctrl/Cmd+Shift+D and focuses the block toolbar with Alt+F10. The clashes: Orca takes Alt+Shift+arrows, Home and End in focus mode too (measured by belisama on 2026-12-02, which moved the review keys); NVDA and JAWS take Ctrl+Alt+arrows (tables), NVDA 2026.3 takes Alt+Up/Down in edit controls (sentences); GNOME takes Ctrl+Alt+Up/Down (workspaces); on Windows, Alt+Shift switches the input language; VoiceOver's modifier is Ctrl+Option; on Windows Ctrl+Alt+letter is AltGr+letter, which types characters on AZERTY (AltGr+E gives €). Cmd/Ctrl+Shift+Up/Down select to the start or end of the paragraph (Windows, Linux) or document (macOS) in a text field.
5. **WCAG 2.2, 2.5.7 (AA)**: everything done by dragging must also be possible with a single pointer without dragging, and a keyboard alternative alone does not pass. Requirement E8 already forbids drag-only actions.
6. **Drag handles in free editors** (Tiptap's drag handle, Milkdown's block plugin, Lexical's draggable block, BlockNote's side menu) share one pattern: find the top-level block under the pointer (`elementsFromPoint` or `posAtCoords`), give the host its position, node and rectangle, and on the handle's `dragstart` select the block, put the serialised slice in `dataTransfer` and set `view.dragging = { slice, move: true, node }`. The `node` field is not in `prosemirror-view`'s public type (1.44.0, `input.ts`, class `Dragging`); without it, the drop deletes the current selection instead. None of the five offers a keyboard or single-pointer alternative.
7. **`prosemirror-dropcursor` 1.8.4** is MIT, depends only on `prosemirror-state`, `-view` and `-transform`, measures **1,386 B** minified and gzip -9 with those external, and draws a `div` with `pointer-events: none` in the editor's `offsetParent`, removed 20 ms after the drop (5 s without `dragover`). It is visual only; its default colour (`black`) ignores the theme, and `color: false` leaves styling to a class.
8. **Files.** `core` handles no file today: no `handleDrop`, and `handlePaste` cleans HTML only. ProseMirror's upload example keeps a placeholder widget, mapped through every transaction, and inserts the result where the placeholder ended up, or drops it if its surroundings were deleted. Tiptap's file handler (MIT) hands the files to the host with `onDrop(files, pos)` and `onPaste(files, html)` and leaves insertion to it; it skips drops that are internal moves.
9. **Budgets.** `core`'s main entry measured 81,678 B (budget 90,000) and 2,650 code lines (target 3,000) at `0a8fd6e`: about 8 KB and 350 lines remain, not enough for lot 2 in the main entry. Entries with their own budget (`./suggestions`, `./dictation`) are measured apart. The Vue adapter may not import `prosemirror-*` (ADR 0008), so every state it shows must come from a `core` function or callback.

## Decisions

### 1. Where it lives

- **`@belisama/core/block-actions`**: `blockActionsFeature(options?)` for `createEditor({ features })`, and `blockActions(editor)`, which returns the controller of an editor created with it (the pattern of `dictationFeature()` and `dictation(editor)`). It holds the block commands (section 2), the block mode and its keys (section 3), the actions menu (section 4), the handle state and the drag and drop of blocks (section 5). Its own budgets: **10,000 B** minified and gzip -9 (`.` and the ProseMirror modules external) and **900 code lines**, in `scripts/lib/size.ts` beside `./suggestions` and `./dictation`.
- **`@belisama/core/files`**: `filesFeature(options)`, the file port (section 7). Budgets: **4,000 B** and **300 code lines**.
- **The main entry** gains `selectionInfo` (section 6) and one optional field of `Feature`, `keymap` (section 3), within its existing budgets.
- Budgets are ceilings set before measurement; the first measurement is recorded and each budget lowered to it plus 20 % at lot 2's exit.
- *Note of 2026-12-03 (M6-T16), measurements at lot 2's exit (`96d7c42`, `scripts/check-size.ts`, minified and gzip -9 as above):* `./block-actions` 5,033 B and 797 code lines, `./files` 2,258 B and 240 code lines. The budgets in `scripts/lib/size.ts` are lowered to the measurement plus 20 %, rounded up to the next 100 bytes or 10 lines: `./block-actions` **6,100 B**, `./files` **2,800 B** and **290 lines**. For `./block-actions`'s lines, plus 20 % (960) is above the ceiling of 900, which a budget never exceeds: it stays at **900**. The main entry measured 82,423 B and 2,785 code lines (budgets 90,000 and 3,000, unchanged). This note records a measurement; the decisions above are unchanged.
- **No new dependency.** The drop indicator is a decoration of belisama's own (section 5); `prosemirror-dropcursor` is not added, and ADR 0002 section 2 is unchanged.
- `blocks` gains nothing in this lot. Its blocks move through the same commands; `figure` and `embed` keep `draggable: false` (ADR 0004), since a drag starts from the handle only.
- Rejected: everything in the main entry (about 8 KB and 350 lines remain; read-only hosts would load it); a new package (an entry point serves the same purpose without an ADR for a package).

### 2. Block commands

- **The block** is a top-level node (a child of the document). Without block mode (section 3), it is the top-level node that holds the selection's head; in block mode, the block mode's block. List items, table cells and blocks inside a quote move with their top-level block in this lot.
- **Commands**, registered by the feature, so usable through `editor.run`, `editor.can`, the host `keymap` option and the actions menu:
  - `selectBlock`: enters block mode on the block (section 3);
  - `moveBlockUp`, `moveBlockDown`: swap the block with its previous or next sibling; refused at the first or last position;
  - `moveBlockTo(boundary)`: move the block to a **boundary**, an integer from `0` (before the first block) to `count` (after the last), counted in the document **before** the block is removed; refused when the boundary is the block's own (`index` or `index + 1`);
  - `duplicateBlock(boundary?)`: insert a copy after the block, or at `boundary`; the copy is checked with `nodeRefusal` and refused if invalid;
  - `deleteBlock`: delete the block; when it is the only one, replace it with an empty paragraph (the document stays valid).
- **One undo step each**, never merged with typing before or after: each command dispatches its transaction with `closeHistory`, then an empty transaction with `closeHistory`, as `runCommand`'s internal `runAlone` does. A test types after a move and undoes twice.
- **Selection after a command**: in block mode, block mode follows the block to its new place; otherwise the caret keeps its offset inside the moved block. After a duplicate, the copy is the block (block mode moves to it, or the caret goes to the same offset in it); after a delete, the caret goes to the start of the next block, or of the previous one at the end, and block mode ends.
- **Composition** (AGENTS.md principle 9): the commands go through the guard like every other command, and keys never run during a composition (`plugins.ts`). A command queued during a composition acts, when it is replayed, on the block as defined above **at replay**: the block mode's block if block mode is on (its position is mapped through every transaction), otherwise the top-level node that holds the selection then. Composed text never changes top-level indices, so this is the block of the request. A test queues a move during a composition and checks the block moved after `compositionend`.
- **Read-only**: every command is refused, and `can` is false.
- **A host may protect a block**: `blockActionsFeature({ movable })`, a predicate `(node) => boolean` (default: every block), refuses moving, duplicating and deleting a node it rejects, and dropping another block across it is still allowed. A mechanism (principle 12): which blocks are fixed is the host's policy.
- **Announcements**, through the feature's `announce` and new `Strings` entries, functions with English defaults: `blockMoved(position, count)` ("Moved to position 3 of 7"), `blockNotMoved(direction)` ("Already the first block"), `blockDuplicated(position, count)`, `blockDeleted(count)`, `blockSelected(position, count)` ("Block 3 of 7 selected"), `blockReleased()`. They name no node type, since `core` has no localised name for host blocks; a host can override them.

### 3. Block mode and keys

**Block mode** replaces a `NodeSelection` on textblocks. It is plugin state (the block's position, mapped through every transaction), shown by a node decoration (class `belisama-block-selected`, styled with a semantic token) and announced (`blockSelected`). **The selection is not changed**: the caret stays where it was, so typing, pasting or composing never replaces the block. Block mode ends on any input, composition, paste, click, selection change not made by the feature, blur, or Escape; the key or input that ends it then does what it does without block mode. On an atom block (a figure, an embed), block mode also holds; ProseMirror's own `NodeSelection` of atoms is left as it is today.

**Feature keys.** `Feature` gains an optional `keymap: Record<string, Command>`. The editor merges a feature's keymap into its keyboard plugin **after** the host's bindings and freed keys, and before `core`'s frame, definitions and base keys (`plugins.ts`). So a host rebinds or frees a feature's key through `keymap`, and the composition filter applies to it. This amends ADR 0003's extension API and is used by this feature only for now.

| Action | Default key | When | Conventions and clashes |
|---|---|---|---|
| Enter block mode | Escape | no slash menu open (the menu's Escape comes first) | Notion; ProseMirror's example setup selects the parent node on Escape. NVDA may take Escape to leave an automatic focus mode: checked in MC-7 |
| Move up, down | Mod-Shift-ArrowUp, Mod-Shift-ArrowDown | **in block mode only** | Notion, BlockNote, Google Docs. Outside block mode the keys keep their text-selection meaning |
| Duplicate | Mod-Shift-d | always | Gutenberg. Ctrl+Shift+D is also "bookmark all tabs" in Chrome and Firefox, Ctrl+D "bookmark": both can be taken by the page while the editor has focus; Mod-Shift-d is kept because users know it from Gutenberg and it needs no block mode |
| Delete | Delete, Backspace | **in block mode only** | Notion, Gutenberg. No dedicated combination is free (Mod-Shift-Delete opens Chrome's history dialog) |
| Open the actions menu | Shift-F10, ContextMenu | always | The keys for "the context menu of the focused item" on Windows and Linux; the editor prevents the browser's menu. Alt-F10 (Gutenberg) is **not** bound: GNOME uses it to maximise a window. On macOS, F-keys need Fn: Mac users reach the menu with Fn+Shift+F10 or the handle, and a host may bind another key (the README suggests Mod-Alt-m) |

- **Rejected defaults**: Alt-Shift-arrows (Orca's table navigation in focus mode, Windows input language), Alt-arrows (NVDA 2026.3 in edit controls), Ctrl-Alt-arrows (NVDA and JAWS tables, GNOME workspaces), Ctrl-Alt-letters (AltGr on AZERTY under Windows), Alt-F10 (GNOME), Mod-/ (Shift on AZERTY; Cmd-Shift-/ is macOS's Help menu).
- **In block mode**, Enter and the arrows end block mode and then do what they do on the caret; there is no special "after an atom" case. Inside a gallery, Delete and Backspace in block mode delete the gallery block; `blocks`' `deleteLastFigure`, bound to a selected figure, is unchanged (a test checks both).
- **Moving a block from the keyboard** is therefore Escape, then Mod-Shift-arrows, then any key back to the text; or the menu (Shift-F10, then Move up or Move down), which does not depend on Escape.

### 4. Actions menu (headless, ARIA menu button)

- **Controller**: `blockActions(editor)` returns `{ open(index?), state(), move(to), select(id?), close(), keydown(event), startDrag(event), endDrag() }`; `blockActionsFeature({ onMenu })` pushes the menu state on every change. `open(index)` first enters block mode on that block (a click on the handle targets the block under the pointer); `open()` uses the current block. Ids derive from `idPrefix`.
- **State**: `{ open, index, count, active, items, attributes }`. Each item: `{ id, label, disabled, shortcut, attributes }`, where `attributes` holds `role="menuitem"`, `id`, `tabindex` (`0` for the active item, `-1` for the others), `aria-disabled` and `aria-keyshortcuts` **resolved for the platform** (`Control+Shift+D` or `Meta+Shift+D`, never `Mod`). The menu's `attributes` hold `role="menu"`, `id`, and `aria-labelledby` (the handle's id) when a handle exists, otherwise `aria-label` from `Strings.blockActionsLabel(position, count)`. The trigger's attributes (section 5) hold `aria-haspopup="menu"`, `aria-expanded` and `aria-controls`.
- **Keys inside the menu**: the menu has focus outside the editor, so no editor plugin sees its keys. The host forwards `keydown` events to `controller.keydown(event)`, which handles ArrowDown, ArrowUp, Home, End (`move('next' | 'prev' | 'first' | 'last')`, wrapping, skipping nothing: disabled items are focusable and announced as such, as APG recommends), Enter and Space (`select()` on the active item), Escape and Tab (close), and returns `true` when it handled the key. The host moves focus to the item whose `tabindex` is `0` after each state.
- **Items**: Move up, Move down, Duplicate, Delete, Select block, each with a label from `Strings`, `disabled` from `editor.can`, and its shortcut; a host adds its own items with a label and a command name (`blockActionsFeature({ items })`), so product actions (convert, comment) stay in the host.
- **Focus is never lost**: choosing an item, Escape, Tab and a click outside close the menu and return focus to the editor, with block mode kept on the block (or on its new place). This departs from APG, which returns focus to the menu button: the handle is a pointer affordance that may not be in the tab order, and the writer's place is the editor. The result is announced (section 2).
- **Touch targets**: items and handle use the `--belisama-target-size` token (44 px by default, at least 24 px).

### 5. Handle, drag and drop, drop indicator

- **Handle state** (headless): `blockActionsFeature({ onHandle })` is called with `{ index, count, rect, canMoveUp, canMoveDown, attributes }` or `null`.
  - **Pointer**: the feature listens to `pointermove` on the editor's root document and keeps the top-level block whose vertical band contains the pointer while the pointer is inside the editor's rectangle widened by `gutter` CSS pixels on the inline-start side (`blockActionsFeature({ gutter })`, default 48), so moving onto a handle placed in the gutter keeps the state. Updates go through an injected scheduler (`schedule`, default `requestAnimationFrame`) so that unit tests run without frames (principle 6).
  - **Selection**: when the pointer is outside that area, the state follows the block of the selection (or of block mode), so keyboard and touch users have it too. The pointer wins while it is inside.
  - `rect` comes from the block's DOM (`getBoundingClientRect`) and is recomputed on scroll and resize (passive listeners) and on every state update.
  - `attributes` give the handle's `id`, its name (`Strings.blockHandle(position, count)`, "Block 3 of 7: actions"), `draggable="true"` and the menu-button attributes.
- **The handle is rendered by the host** (in Vue, by the maintainer): a click or a tap calls `open(index)`. That is the single-pointer alternative WCAG 2.5.7 requires, and the only path on touch devices. Firefox does not start a drag from a `<button>`; the README says so, and dragging stays an enhancement: the menu is the guaranteed path.
- **Dragging** starts from the handle only: the host's `dragstart` listener calls `controller.startDrag(event)`. It enters block mode on the block, writes `view.serializeForClipboard(slice)` into `dataTransfer` (`text/html`, `text/plain`), uses the block's DOM as drag image and sets `view.dragging` to an object it keeps. `endDrag()`, from the handle's `dragend`, clears it 50 ms later, as ProseMirror does for drags that start inside the editor.
- **One function decides the target**: `dropBoundary(view, coords)` takes the top-level block under `posAtCoords` and returns its boundary before or after it, by half its height. The indicator and the drop both use it.
- **Drop indicator**: during a drag over the editor, a node decoration marks the block next to the boundary (`belisama-drop-before` or `belisama-drop-after`), drawn by `style.css` as a bar with a semantic token (`--belisama-drop-indicator`, contrast 3:1 at least, WCAG 1.4.11), light and dark. Decorations are view state (a meta transaction, not added to history, not a document change); nothing is written in the host's DOM.
- **The drop**: the feature's `handleDrop` runs before ProseMirror clears `view.dragging` (`prosemirror-view` 1.44.0), recognises its own drag by the identity of the object `startDrag` set, and returns `true` after running `moveBlockTo(boundary)`, or `duplicateBlock(boundary)` when the drop is a copy (Ctrl, or Alt on macOS, ProseMirror's `dragCopies` rule). It never relies on `Dragging.node`, which `prosemirror-view` does not expose. Each is one undo step and announced. Drops of other content keep ProseMirror's behaviour and the paste cleaning.
- *Amendment of 2026-12-03, at the maintainer's request of 19:06 (M6-T19): `preview(on)` outlines the handle's block; purely visual.* The controller gains `preview(on: boolean)`, which the host calls from its handle's `pointerenter` and `focus` (`true`) and `pointerleave` and `blur` (`false`). While on, the handle's block carries the class `belisama-block-targeted`, a node decoration (a meta transaction not added to history, like the drop indicator) that follows the handle's block; it ends when the handle state becomes `null` and on destroy, and nothing is dispatched during a composition (the request applies after `compositionend`). `style.css` draws a dashed outline with `--belisama-block-targeted-outline` (the accent by default, 3:1 at least light and dark; `Highlight` in forced colours), apart from block mode's solid outline. Nothing is announced and no command changes. *Judge (2026-12-03): accepted with findings, answered:* a test deletes the previewed last block (7d34144); the preview stores its block's position, mapped through each change (the same node found where a move put it, dropped when the block is gone), so the outline moves with its block at once (fb8d98a); the `compositionend` listener stays, proven by M6-T19-3, which fails without it because ProseMirror updates nothing after a composition that changes nothing (b6310e1).
- Rejected: `prosemirror-dropcursor` (it places its bar with `dropPoint`, which can point inside a quote, a list or a gallery, where the block would not go; turning it off there needs `disableDropCursor` on every container, the host's included); copying a drag-handle implementation (Tiptap's needs `@floating-ui/dom` and Yjs peers; BlockNote's is MPL-2.0); pointer-event dragging of our own.

### 6. Selection-toolbar state

- `selectionInfo(editor)`, in the main entry, read-only: `{ empty, from, to, rect, marks, link }`.
  - `marks`: for an empty selection, the stored marks or the marks at the caret; for a range, the marks present on **all** its text (as a toggle button shows "on"). For a `NodeSelection`, `[]`.
  - `link`: the `href` of the link that covers the whole selection, otherwise `null`.
  - `rect`: for a text range, the bounding rectangle of a DOM `Range` from `from` to `to` (`domAtPos`), so a multi-line selection gives its real box; for a `NodeSelection`, the node's DOM rectangle; for an empty selection, `null`.
- Focus is not part of it: `onUpdate` does not fire on blur, so the host hides its toolbar on its own `focusout`. The README shows it.
- During a composition the function only reads, so it is safe; the rectangle may change as text is composed.
- Rejected: a push callback (the host has `onUpdate`); positioning in `core` (`@floating-ui/dom` is the host's choice).

### 7. Files dropped or pasted

- `filesFeature({ accept, maxSize, onFiles, preferFiles })`, in `./files`:
  - `accept`: MIME types or `type/*` patterns the host takes (required; an empty list refuses every file); `maxSize` in bytes. They filter what reaches the port; neither is a security check, since a file's type comes from its name: content checks are the host's and its server's.
  - `onFiles(files, { source, signal })` is the **port**: the host uploads or reads the files and resolves to `NodeJSON[]`, the blocks to insert (for example a `figure` with the uploaded `src`), or to `[]` to insert nothing. `signal` aborts when the editor is destroyed or the document is replaced (`setJSON`).
  - `preferFiles`: when a paste or a drop carries both HTML and files, the HTML is pasted by default (a copied image often comes with its HTML); with `preferFiles: true` the files win.
- **Every drop or paste that carries files over the editor is taken by the feature** (`preventDefault`), unless the HTML wins as above: accepted files go to the port; refused ones (type, size, read-only) are announced with `filesRefused(count)`. A file never falls through to the browser, which would open it in place of the page.
- **Where blocks go**: always at a **top-level boundary**, so nothing is split. For a drop, `dropBoundary` (section 5) and the same drop indicator; for a paste, the boundary after the block of the selection, or the place of that block if it is an empty paragraph (which is then replaced).
- **Placeholder**: a widget decoration at that boundary, mapped through every transaction (the pattern of ProseMirror's upload example), with a status text from `Strings` (`filesPending(count)`) and an announcement when files are taken and when their blocks are inserted (`filesInserted(count)`) or refused. Several placeholders may be pending; each is independent and inserts at its own mapped boundary.
- **Insertion** goes through `runCommand` (one undo step), after `compositionend` if a composition is open. The returned JSON is untrusted (principle 11): it is parsed through the schema and node validators, so an image source still passes the image allow-list (`http`, `https`, raster `data:`, and the schemes the host adds). Blocks the schema refuses are dropped and counted in `filesRefused`. If the editor was destroyed or the document replaced, the result is dropped.
- **`core` never fetches, reads or stores a file** (principle 4) and never creates an object URL. A host that shows a `blob:` preview adds `blob` to the image schemes and revokes its URLs itself; the README says so.
- **Internal moves** never reach the port: the drop handler first checks whether `view.dragging` is set.

### 8. Read-only, network and side effects

- With `editable: false`, the handle state is `null`, block mode and the menu do not open, file drops and pastes are refused (and taken, so the browser does not open them), and every command is refused.
- No network API in either entry (the network check covers them); importing an entry touches no DOM and starts nothing (the pack check's probe).

### 9. Tests and checks

- **Unit tests** under Bun and Node: each command on documents (first, last and only block; boundaries; isolating and atom blocks; `movable`; gallery's `deleteLastFigure` beside block-mode Delete), one undo step each and typing after it undone apart, selection and block mode after each, refusal in read-only, a command queued during a composition and replayed on the right block, each announcement; block mode ending on input, composition, paste, click and blur; the feature keymap's precedence (a host rebinds and frees a feature key); the menu's state, attributes, platform shortcuts and `keydown`; the handle state with an injected scheduler; `dropBoundary`; `selectionInfo` on empty, range, multi-line and node selections; the file port with fake files (accept, size, abort, replaced document, refused JSON, two pending placeholders).
- **End-to-end tests** (ADR 0007's driver, Chromium), as M6 journeys, keyboard only where possible: Escape then Mod-Shift-arrows; Shift-F10 then the menu with real focus moves and roles in the accessibility tree; a composition started in block mode (`Input.imeSetComposition`) that types at the caret and replaces nothing; a drag from the handle (`Input.dispatchDragEvent`) with the indicator at the drop boundary; a file dropped and pasted through CDP, with no request leaving the page.
- **MC-7** (maintainer): Escape and the default keys with Orca (and NVDA if available) in Chromium and Firefox; Shift-F10 and ContextMenu in both browsers; the handle and the menu by touch in Chrome's device mode; a handle drag in Firefox; the menu by ear.

## Options not chosen

- **No default keys** (as for suggestions in ADR 0005): rejected because moving blocks is a must-have of lot 2 (priority 4) and keyboard-first users need keys that work without host code; the defaults avoid every screen-reader combination found, and a host frees them through `keymap` or `blockActionsFeature({ keys: false })`.
- **Mod-Shift-arrows with a caret too** (Notion's behaviour): rejected because it removes the text-selection keys that keyboard and screen-reader users rely on.
- **A `NodeSelection` for a selected textblock**: rejected after review, because a composition started on it lets the browser replace the block before belisama can move the caret (principle 9); block mode leaves the selection alone.
- **A `listbox` with `aria-activedescendant`** for the actions menu, as the slash menu: rejected because there is no text field to keep focus in; the APG menu button is the pattern screen readers know for a list of actions.

## Consequences

- Lot 2's code lives in two new entries with their own budgets; the main entry grows by one small function and one optional `Feature` field.
- No new dependency; `dependency-graph.json` and ADR 0002 are unchanged.
- `core` gains new `Strings` entries, filled by the defaults when a host overrides only some.
- The handle, the menu and the toolbar are headless: their look and placement are the host's, and in Vue the maintainer's; the host forwards the menu's keys and moves its focus.
- Some keyboard behaviour depends on screen readers passing Escape; the menu is the fallback, and MC-7 records the result.

## Follow-ups

- Moving list items among their siblings, and nested blocks inside a quote.
- Several blocks at once (Shift with the handles, Shift-arrows in block mode).
- `@belisama/vue`: components for the handle, the actions menu and the selection toolbar (the maintainer's).
- Lot 3 (code block, task list, tables) waits for ADR 0010.

## Questions for the maintainer

1. ~~**Acceptance.**~~ **Answered on 2026-12-03 at 16:08: accepted as written.**
2. ~~**Default keys** (section 3).~~ **Answered on 2026-12-03 at 16:07: approved as written** (Escape for block mode, Mod-Shift-arrows to move in block mode, Mod-Shift-d to duplicate, Delete in block mode, Shift-F10 and ContextMenu for the menu).

## Review

An independent reviewer in a fresh context (same model family, read-only; it read AGENTS.md, ADRs 0003 to 0008, the plan, `core`'s sources and `prosemirror-view` 1.44.0) reviewed the version of 08:55 on 2026-12-03: **accept with findings**, 0 blocker, 6 major, 6 minor, 1 nit. Answers, in the version of 09:20:

| # | Finding | Answer |
|---|---|---|
| 1 (major) | A feature's keys, bound in its own plugin, come before the host's `keymap`, which could not change them | `Feature.keymap`, merged after the host's bindings (section 3) |
| 2 (major) | Alt-F10 maximises windows in GNOME; F-keys need Fn on macOS | Shift-F10 and ContextMenu instead; Mac path and README suggestion stated (section 3) |
| 3 (major) | Typing on a `NodeSelection` during a composition cannot be made safe | Block mode: plugin state and a decoration, the selection unchanged (section 3; option rejected in *Options not chosen*) |
| 4 (major) | The menu's keys, target block, label without handle and shortcut format were undefined | `open(index?)`, `active`, `move`, `keydown`, `tabindex`, `aria-label` fallback, platform shortcuts (section 4) |
| 5 (major) | The drop cursor's place (`dropPoint`) and the drop's top-level target disagree; copy drops and boundary counting undefined | One `dropBoundary`, an indicator decoration of belisama's own, no `prosemirror-dropcursor`; boundaries counted before removal; copy drops duplicate (sections 2 and 5) |
| 6 (major) | Refused files fall to the browser; insertion place, deleted surroundings, `preferFiles` on drops, concurrent placeholders undefined | Every file drop or paste taken; insertion at a top-level boundary; replaced document drops the result; `preferFiles` for both; independent placeholders (section 7) |
| 7 (minor) | `editor.run` does not close history and `runAlone` is internal | Each command closes the group before and after; a test types after a move (section 2) |
| 8 (minor) | "Index at the time of the request" is not available to a replayed command | Replay acts on the block mode's mapped block or the selection's block at replay (section 2) |
| 9 (minor) | NVDA and Escape; wrong reason for Mod-Shift-d; arrows from a selected block; Enter after an atom; gallery's Delete | Each stated in section 3 and tested (section 9); MC-7 checks Escape with NVDA |
| 10 (minor) | Handle listeners outside `view.dom`, scroll and resize, pointer against selection, frames in unit tests, Firefox and `<button>` drags | `gutter`, document listener, scheduler injection, rect updates, pointer wins inside, Firefox stated (section 5) |
| 11 (minor) | `selectionInfo`'s rectangle, marks on a range, blur and node selections | DOM `Range` box, marks on all the text, no focus condition, node rectangle (section 6) |
| 12 (minor) | No line targets; size map and graph comment | 900 and 300 lines; no new module, so no graph change (section 1) |
| 13 (nit) | Third naming pattern; stylesheet cannot position the host's element; APG focus return | `blockActionsFeature` and `blockActions(editor)` as for dictation; no stylesheet claim (no drop cursor); the APG departure stated (section 4) |

### Lot 2 implementation judge (2026-12-03)

An independent judge reviewed lot 2's implementation (block mode, actions menu, handle, at commit `092ef40`): **accepted with findings**, 0 blocker, 0 major, 6 minor, 3 nit. Each answer has a test written first and seen failing, except where stated:

| # | Finding | Answer |
|---|---|---|
| 1 (minor) | An open actions menu stays open when block mode ends, then acts on another block | The menu's state closes when block mode is off, focus back in the editor as `close()` does; `select` and `keydown` then do nothing (`5f3a9ec`, README `9beb8b4`) |
| 2 (minor) | `startDrag` throws `RangeError` on a stale handle index | An index past the last block falls back to the block of block mode or the selection (`cbef4c4`) |
| 3 (minor) | Block mode survives `setEditable(false)` | Read-only ends block mode, announced, and so closes the menu (`6965b86`) |
| 4 (minor) | Escape is always consumed, so a `<dialog>` never gets it | Already not consumed when refused: in read-only prosemirror-view runs no key handler, and a block always exists; a regression test (it passed at once) and the README and guide tell a host in a dialog to free or rebind Escape (`2eff01c`) |
| 5 (minor) | The browser's context menu may open over the actions menu | A capturing `contextmenu` listener on the editor's document while the menu is open, removed on close and destroy (`945d681`) |
| 6 (minor) | Mutations M3, M7, M19, M22 survived | One test each, each seen failing with its mutation planted (M22 for scroll and resize), then restored (`08c54bf`) |
| 7 (nit) | `aria-keyshortcuts` advertises a key the host freed or rebound | `FeatureContext.hostKey(key)` tells whether the host's `keymap` binds or frees a key, in any modifier order; the item then has no shortcut (`a800969`) |
| 8 (nit) | Delete or Backspace on a protected block is silent | A block key on a block `movable` rejects announces `Strings.blockProtected()` (`d9aa185`) |
| 9 (nit) | README Drag bullet and guide's list of what ends block mode | Focus after a drop stays on the handle, the host moves it; the guide lists blur, a selection change made elsewhere and read-only (`eb6ab1f`) |

**Second round** (2026-12-03): the judge reviewed these answers, **accepted with 2 nits**, each answered by a test written first and seen failing:

- a stale handle index that is still in range dragged the wrong block (the handle on Charlie, the first block deleted, `startDrag` before the next frame dragged Delta): the handle's index is cleared whenever the document changes, so `startDrag` falls back to the block of block mode or the selection (`46f8d8d`);
- `onMenu` received the closed state twice after `setEditable(false)` with the menu open, because block mode's view dispatches inside its own update: the menu's view pushes a state only when it changed (open, index, count, active item, or an item's `disabled` or `shortcut`) (`7f9613a`).
