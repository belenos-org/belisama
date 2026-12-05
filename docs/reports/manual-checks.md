# Manual checks MC-1 to MC-5 and MC-8 — one session

Written by the agent on 2026-12-02 at 15:55 CET, when the maintainer started the manual checks ("go MC-1 à MC-5"). Each check keeps its own checklist and milestone; this page only orders them into **one session** that switches browser, viewport and screen reader as few times as possible, writes out **MC-5**, which had no steps yet, and gives **one evidence form**.

| Check | Milestone | Its steps |
|---|---|---|
| MC-1 (the spike's workstation checklist, and the AZERTY heading keys) | M1 | [M1 report](m1-report.md#manual-checks-for-the-maintainer) |
| MC-2 (slash menu and styles) | M1 | [M1 report](m1-report.md#manual-checks-for-the-maintainer) |
| MC-3 (blocks) | M2 | [M2 report](m2-report.md#manual-check-for-the-maintainer-m2-t10) |
| MC-4 (suggestions, demo keys, dictation) | M5 | [M5 report](m5-report.md#manual-check-for-the-maintainer-m5-t8) |
| MC-5 (screen reader, operating-system input method in Firefox and Chromium, features since M2) | M4 | [below](#mc-5) |

Nothing here needs a phone: "mobile" is checked in Chrome DevTools device mode (decision of 2026-11-30, 00:03).

## Setup

```sh
scripts/ci-local.sh demo                                    # builds dist/demo/, offline
python3 -m http.server 8000 --bind 127.0.0.1 --directory dist/demo
# open http://127.0.0.1:8000/  (reload the page between parts; not file://: the demo is ES modules)
```

The page has a Content-Security-Policy that blocks every remote request. Use a French AZERTY layout. Orca starts and stops with Super+Alt+S on GNOME.

**Chromium and Orca.** Chromium exposes its accessibility tree to Orca only if it starts after Orca, or with `--force-renderer-accessibility` (or with `gsettings set org.gnome.desktop.interface toolkit-accessibility true`). Otherwise Orca echoes the keys but says nothing of the page. Observed on 2026-12-03 at 22:18: with Chromium started before Orca, Chromium was absent from the AT-SPI registry while Firefox listed its windows, and the maintainer heard only *maj*, *F10* and *entrée* in the block-actions menu. Quit Chromium completely, start Orca, then start Chromium.

**Orca's own speech.** Part of what is heard is Orca's, not belisama's, and depends on Orca's settings (Orca 50.3 defaults, read from its debug log and its source):

- *Key echo* (Preferences, Echo; `typing-echo/key-echo` with `modifier-keys`, `action-keys`, `alphabetic-keys`, `punctuation-keys`, all on by default): *maj gauche*, *t*, *échap*, *retour arrière*. With key echo off, a typed letter is not said.
- *Verbosity* (Speech, `speech/verbosity-level`, *verbose* by default): when the focus enters a list, Orca says the list's name and, in verbose only, its size, *Insert menu, Liste à 15 éléments*; in *brief* it says *Insert menu, liste* without the size (`_generate_number_of_children` in Orca's `speech_generator.py`).
- *Speak position* (Speech, `speech/speak-position-in-set`, off by default): with it on, each option adds *x sur y*.
- *Misspelled indicator* (`speech/speak-misspelled-indicator`, on): *mal orthographié* in Firefox, from its spell checker.
- When the menu closes, Orca says the editable area again (*Article body, zone de saisie*), as the focus moves back from the active option to it.
- Orca interrupts what it is saying at each key press, so a count announced while one types fast is cut off by the next key; the last one is said whole.

belisama's own speech is its polite live region only: *Insert menu, N results* on opening, *N results* or *No result* when the count changes, *Menu closed* on closing (ADR 0003, section 6); the option names come from the page through `aria-activedescendant`.

## Automated pre-check

Since 2026-12-02 (18:30 CET), `e2e/demo.e2e.ts` runs the machine-checkable part of MC-1 to MC-5 on the built demo (`dist/demo/`, built by the `e2e` stage) in headless Chromium, offline, with the end-to-end driver of ADR 0007; each test names the step it pre-checks. It covers the three viewports with touch emulation (no horizontal scroll after a long URL, taps on the editor, the toolbar, the link panel, the menu options and the pickers), the keyboard path (toolbar roving focus, every shortcut of the tooltips, lists, link panel, pickers, figure fields, suggestion and dictation keys and buttons), compositions through CDP's input-method path (dead-key style `´ é` and `^ ê`, **Bold in 3 s** and a streamed phrase during a composition), native paste of Google Docs-like and hostile HTML, the contrast of text, active option and focus ring for each brand and scheme, and the accessibility tree's names, states and roles.

What it found, both fixed at 19:05 test-first and now passing: Google Docs' bold and italic, which are `font-weight: 700` and `font-style: italic` span styles, were lost when pasted into a page whose Content-Security-Policy forbids inline styles (the demo's), because Chromium keeps a blocked `style` attribute out of the CSSOM — `core` now also reads them from the attribute (a unit test that empties the CSSOM, and the demo's `MC-5 C1`); and the demo asked for `/favicon.ico`, which it does not ship — it now declares a `data:` icon.

## What Orca says, recorded without a screen (2026-12-02, 20:37)

`scripts/manual/orca.sh` (after `scripts/ci-local.sh demo`) runs Orca 50.3 and Chromium 157 (Fedora 44) on private buses, in a headless mutter compositor and a namespace without network, presses the screen-reader steps' keys over CDP, and writes what Orca sent to its speech synthesiser in `dist/orca/transcript.txt` (nothing is heard). Orca speaks French, the workstation's language; the page's strings are English. Results of the run at 20:37 (215 utterances):

- **Focus (MC-1.5, MC-5 A1):** each Tab stop is spoken with its name, role and state, for example *Brand, liste déroulante, belisama (defaults)*; *Undo, bouton grisé, Ctrl+Z*; *Article body, zone de saisie*; *Paragraph, bouton à deux états pressé*; *Dictate, bouton à deux états non pressé*; groups are announced on entry and exit (*History*, *Text style*, *sortie du panneau*). Orca does not say "multi-line" for the editor (it says *zone de saisie*).
- **Defect found and fixed (20:35):** the review buttons were spoken *Previous Previous (Alt-Shift-ArrowUp)*: the demo's tooltip, generated content shown on `:focus-visible`, joined the name of buttons named by their text. The tooltip's alternative text is now empty (`content: attr(data-tooltip) / ""`), and `e2e/demo.e2e.ts` checks the focused button's name; the run then says *Previous, bouton grisé, <Alt><Shift>ArrowUp* (Orca reads `aria-keyshortcuts` as written).
- **Slash menu (MC-2):** on `/`, *Insert menu, liste à 13 éléments, Paragraph*, then the polite *Insert menu, 13 results*; each filter or arrow says the list again with its size and the active option (*Insert menu, liste à 5 éléments, Heading 2*), and the polite count follows; Escape: *Menu closed*. The count is said twice (Orca's list size and belisama's live region): left as it is, since other screen readers may not say the list size; open to the maintainer's ear. Since 2026-12-04 the list size is said on opening only (see *MC-2 by ear: the menu's speech*).
- **Figure fields (MC-3):** *Alternative text, zone de saisie, A green forest in morning light, requis*; emptied and Enter: *Describe the image: the alternative text cannot be empty, saisie non valable*, then *Entrée valide* when restored.
- **Suggestions (MC-4 A):** *Fake model: 4 suggestions added, 1 refused (anchor)*; *Suggestion: Plainer. Deletes: utilises. Inserts: uses*; *Suggestion applied*; *Suggestion ignored*.
- **Dictation (MC-4 C):** *Dictation started: phrases go where the caret is now*; *Dictated: The exhibition opens on Friday*; *Dictation ended*.
- **Not covered by this run:** what a person hears (voice, interruptions), Orca's own commands (browse-mode reading with the arrows, its key echo), Firefox, operating-system dead keys and IMEs.

## Real keys with Orca in Chromium and Firefox (2026-12-02, 21:30)

`scripts/manual/orca.sh chromium` and `scripts/manual/orca.sh firefox` now press the keys through the compositor (`scripts/manual/orca-keys.py`, mutter's `org.gnome.Mutter.RemoteDesktop`, keycodes on a French AZERTY keymap), as a physical keyboard does, so Orca sees them and its own commands run; the page is only read, not typed into. Chromium 157, Firefox 160, Orca 50.3; transcripts in `dist/orca/chromium/transcript.txt` (292 utterances) and `dist/orca/firefox/transcript.txt` (234), run of 21:40.

- **Defect found and fixed (21:40):** Orca takes Alt+Shift with the arrows, Home and End (table navigation, in focus mode too): at 21:29 each Alt+Shift+↓ or ↑ said *Pas dans un tableau.* and the current suggestion did not move. The demo, the e2e page and `core`'s README example now use **Alt+Shift+Page Down / Page Up** (Orca binds only the keypad's Page keys), and `e2e/demo.e2e.ts` checks that no review button's `aria-keyshortcuts` uses Orca's, NVDA's or JAWS's table keys. In Chromium each press now moves and is announced: *Suggestion: Plainer …*, *Suggestion: Shorter …*, *Suggestion: Plainer …*; nothing is typed.
- **Orca's commands:** browse mode reads the page with Down and moves by heading with H (*Suggestions, en-tête 2*; *Held suggestions (0), en-tête 3*; *Dictation, en-tête 2*); Orca+A switches to *Mode navigation* and back to *Mode focus* in both browsers; keys are echoed (*entrée*, *échap*, *retour arrière*, *alt gauche*; letters too in Firefox).
- **Changed text (MC-4 A10):** reading a line with a suggestion says *début de suppression … fin de suppression* and *début d'insertion … fin d'insertion*, in both browsers.
- **AZERTY (MC-1, MC-5 B1):** dead keys give *Une fête naïf ê*; Ctrl+Alt+& and Ctrl+Alt+é make a heading 1 then 2 (Firefox says *en-tête 1*, *en-tête 2*; Chromium says nothing, the document has the `h2`).
- **Slash menu (MC-2):** the same in both browsers as at 20:37.
- **Apply and ignore (MC-4 A4, A5):** Chromium says *Suggestion applied.*, *annuler* on Ctrl+Z, then *Suggestion ignored.* Firefox says *Suggestion ignored.*, and Ctrl+Z after Alt+Shift+Enter gives back *belisama demo, en-tête 1*, so the heading suggestion was applied, but *Suggestion applied.* is not said: Orca reads the following line instead.
- **Open, Firefox only:** only the first Alt+Shift+Page Down says *Suggestion: …*; on the next two presses Orca reads the line the caret enters (*Liste à 2 éléments …*, *sortie de la liste …*) and the polite announcement is not said. As with *Suggestion applied.*, the caret line seems to take its place. Listen for this in the Firefox session before changing anything.
- **Other notes:** Firefox says the *Brand* and *Colour scheme* labels in browse mode as *cliquable* (they are `<label>` elements, not controls; MC-5 A1 asks that no control is said *clickable*: maintainer to judge). Both browsers read an embedded object (*￼*) after Enter in an empty paragraph and around suggestions (low priority, open). In Firefox the link *A talk* is not a Tab stop, so the script's second Tab reaches *Add hand-written suggestions* and MC-4 runs on those four suggestions rather than the fake model's.
- **Still for a person:** the voice and interruptions, real IMEs, real paste from Word, LibreOffice Writer and Google Docs, and touch.

## MC-2 by ear: the menu's speech (2026-12-04)

The maintainer heard "beaucoup d'information sans temps de pause" in the slash menu at 15:01 (Orca 50.3, Chromium 157) and asked whether it came from Orca or from belisama. Runs of `scripts/manual/orca.sh chromium` and `firefox` (Chromium 157, Firefox 160, Orca 50.3 at its defaults), before and after the fix; the drive now marks each key of MC-2 (`KEY` lines in the transcript) and leaves 1.2 s after each. Keys: `/`, `t`, `i`, ↓, Escape in an empty paragraph.

**Cause.** The demo's renderer (`demo/organisms.ts`, `slashMenu`) emptied its layer and built a new panel, listbox and options at every `MenuState`, on each filter key and each arrow. Orca's debug log shows the previous active option's listbox detached (*has 0 children*), so the common ancestor of the old and new active options was the page's section, and Orca spoke the "new ancestors", *Insert menu, Liste à N éléments*, before the option, at every key. That was the renderer's; the size itself is Orca's verbose setting, and the key echo is Orca's.

**Fix.** The renderer keeps the panel and the listbox while the menu stays open, updates their attributes in place, and updates the options in place keyed by item id (`updateMenuOption` in `demo/molecules.ts`), adding or removing only those that enter or leave the list; only opening the menu makes new elements. `e2e/demo.e2e.ts` (*MC-2 by ear*) checks that a filter key and an arrow keep the listbox and the unchanged options, that a click on a reused option still selects it, and that reopening makes a new listbox (it failed on the old renderer). An adapter or a host that renders the menu should do the same: keep the listbox element while the menu is open.

**What Orca says, per key** (Chromium and Firefox identical; Orca's speech in italics, belisama's live region in bold):

| Key | Before: utterances, characters | Before | After: utterances, characters | After |
| --- | --- | --- | --- | --- |
| `/` | 6, 74 | *maj gauche*, */*, *Insert menu*, *Liste à 15 éléments*, *Paragraph.*, **Insert menu, 15 results** | 6, 74 | unchanged |
| `t` | 5, 51 | *t*, *Insert menu*, *Liste à 14 éléments*, *Paragraph.*, **14 results** | 2, 11 | *t*, **14 results** (the active option did not change, so it is not said again) |
| `i` | 5, 49 | *i*, *Insert menu*, *Liste à 5 éléments*, *Heading 1.*, **5 results** | 3, 20 | *i*, *Heading 1.*, **5 results** |
| ↓ | 3, 39 | *Insert menu*, *Liste à 5 éléments*, *Heading 2.* | 1, 10 | *Heading 2.* |
| Escape | 4, 43 | *échap*, *Article body*, *zone de saisie.*, **Menu closed** | 4, 43 | unchanged |
| Total | 23, 256 | | 16, 158 | |

**belisama's announcements: kept as they are** (decision of 2026-12-04 under the rule of 10:36, open to the maintainer's veto; `docs/context/decisions.md`). After the fix the polite *N results* is the only count said while filtering, and the only feedback when a key changes the list without changing the active option (`t` above). Options weighed:

- *Count only on opening and on reaching or leaving zero*: removes nothing that is still duplicated while filtering, and silences the filter for Orca at its defaults (no position in set), and for any reader when the active option stays. WCAG 2.2's *Understanding 4.1.3* gives "18 results returned" and "No results returned" as status messages.
- *Debounce the count until typing pauses* (as GOV.UK's accessible-autocomplete does, 1,400 ms): Orca already cuts a stale count at the next key press, a slash query is one to four letters and Enter often follows before a long pause; it would need an injectable scheduler in `core`, against a line budget of 3,000 with about 2,963 used.
- *Drop the opening announcement*: the only remaining duplication (*Insert menu, Liste à 15 éléments* by Orca, *Insert menu, 15 results* by belisama), but with no `aria-expanded` on a `textbox` the opening is told through the live region (ADR 0003, section 6), Orca says no size in *brief* verbosity, and a reader that does not follow `aria-activedescendant` in an editable area would hear nothing.

Transcripts: `dist/orca/chromium/transcript.txt` and `dist/orca/firefox/transcript.txt` (regenerated by the commands above).

## Order of the session (about 45 minutes, since the pre-check)

Only what a machine cannot check is left. Steps the pre-check covers may be skipped; run them if something looks wrong.

1. **Chromium, no screen reader** (about 15 min).
   1. In device mode at 360 × 800 with touch: a **long press** selects a word, and nothing needs a drag (MC-1 step 1).
   2. **Your AZERTY layout:** `Ctrl-Alt-1` to `Ctrl-Alt-3` set headings 1 to 3 (MC-1), and MC-4 part B in Chromium.
   3. **Operating-system dead keys** and, if installed, a desktop IME: MC-1 step 3, including **Bold in 3 s**.
   4. **Real paste** from Word or LibreOffice Writer, from Google Docs and from a web page (MC-1 step 4).
2. **Chromium with Orca** (about 10 min, since the recorded run above): listen once to MC-2 and MC-4 A (is the double count annoying? does an announcement cut off speech?), read changed text with Orca's arrows (MC-4 A10: *deletion*, *insertion*); MC-4 part C step 5 (*Commit now* pressed with the **mouse** during a dead key).
3. **Firefox with Orca** (about 15 min): MC-4 part B and part C step 7, then MC-5 (below).

## MC-5

MC-5 covers only what MC-1 to MC-4 do not ([plan, M4](../context/plan.md#m4--specification)): an operating-system input method in **Firefox** as well as Chromium, a screen reader over the whole page, and what changed after M2 outside the suggestions and dictation (MC-4): pasting from Google Docs into a page with a Content-Security-Policy, and the composition guard's handling of commands queued during a composition.

Run it in Firefox, on a freshly loaded page, with the AZERTY layout. Parts B and C also run in Chromium if MC-1 step 3 found anything there.

**A. Screen reader over the whole page** (Orca, Firefox)

1. From the top of the page, read with Orca's browse mode (Down arrow), then move with Tab only, to the end of the page.
   - Expected: every control has a name; toolbar buttons say *pressed* or *not pressed*; the editable area is announced as *Article body*, editable, multi-line; no control is announced as unnamed or *clickable*; Tab reaches no hidden or invisible control.
2. In the editor, use Orca's focus mode and move through a heading, a list, the quote, a figure and the gallery with the arrow keys.
   - Expected: the heading level, *list* with its item count, the quote, the image's alternative text and *Image gallery* are announced; the caret does not jump.
3. Type `/`, then `ti`, then Escape.
   - Expected: the menu's opening and the number of results are announced once each, politely (what Orca was saying is not cut off); Escape leaves `/ti` in the text.

**B. Operating-system input method in Firefox**

1. With dead keys, type `ê`, `ë`, `â`, `ô`, `ü` (`^` or `¨` then the vowel) in a paragraph, a heading, a list item, a figure caption and the slash-menu query; also `^` then Space (a lone `^`), and `^` then `z` (two characters, `^z`).
   - Expected: no lost, doubled or misplaced character; the query filters on the composed text.
2. If a desktop IME is installed (IBus with a pinyin engine, for example), compose `ni hao`, choose a candidate, and once press Escape during the composition.
   - Expected: the chosen text is inserted once; Escape leaves no stray Latin letters and no doubled text.
3. Press **Bold in 3 s**, put the caret in a paragraph and start a dead key (or an IME composition) before the three seconds end; finish it after.
   - Expected: the status shows `queued`, then the composed character stays intact and bold applies after the composition. Record if the status stays `queued`.

**C. Paste in Firefox**

1. Copy a paragraph with a bold word, an italic word, a link and a two-item list from **Google Docs**; paste it into the editor.
   - Expected: only the bold word is bold (Google Docs wraps everything in `<b style="font-weight: normal">`, which must not make the whole paste bold); the link, the italic and the list are kept.
2. Paste the same from LibreOffice Writer and from a web page with a `javascript:` link if you have one at hand.
   - Expected: the structure is kept; no script, no event handler; the `javascript:` link is removed, its text kept.

## MC-8

MC-8 checks lot 3 of M6 ([ADR 0010](../decisions/0010-new-blocks.md), section 8): the code block, task lists and tables, by keyboard alone and by ear. Run it in Chromium (started after Orca), then repeat the starred steps in Firefox, on a freshly loaded demo, with the French AZERTY layout. The demo has a code block, a task list and a table near the end of the article. On AZERTY the backtick is a dead key (AltGr+7 then Space gives one `` ` ``), and Ctrl+Shift+9 is Ctrl+Shift with the `ç` key.

**A. Code block**

1. \* In an empty paragraph, type three backticks (AltGr+7 then Space, three times), then `js`, then Space.
   - Expected: a code block with the language js; Orca says *Code, js* when the caret is in it.
2. Type `let a = 1`, Enter, `b()`.
   - Expected: two lines in the same block, no new paragraph, no character lost or doubled by the dead key.
3. Ctrl+Enter.
   - Expected: a new paragraph after the block, the caret in it.
4. Put the caret at the end of the block and press Enter three times.
   - Expected: the third Enter leaves the block; the two empty lines are not kept.
5. \* In the block, press Tab.
   - Expected: the focus leaves the editor for the next control (no indentation, no trap).
6. In the block, Shift+Tab until the demo's *Language* field, type `ts`, Enter.
   - Expected: the focus is back in the block, and Orca now says *Code, ts*.
7. At the very start of the block, Backspace; then Ctrl+Z.
   - Expected: the block becomes one paragraph per line; Ctrl+Z restores it in one step.

**B. Task list**

1. \* In a list item, type `[ ] ` (with the space) at its start.
   - Expected: a checkbox appears; Orca says a checkbox, not checked.
2. \* Ctrl+Enter, then Ctrl+Z.
   - Expected: *Task done* is said and the box is ticked; Ctrl+Z unticks it in one step.
3. On a plain list item, Ctrl+Shift+9 (the `ç` key); press it again.
   - Expected: the item becomes a task, then a plain item again.
4. \* Click the checkbox with the mouse.
   - Expected: it toggles; the caret does not jump.
5. \* With Orca's browse mode (Orca+A), read the task list with Down.
   - Expected: each task is said as *Done: ‹its text›*, checkbox, checked or not checked; Firefox says it too.
6. From the editor, press Tab.
   - Expected: the focus leaves the editor; the checkboxes are not Tab stops.

**C. Table**

1. \* In an empty paragraph, type `/table`, Enter.
   - Expected: a table with a header row and body rows; the caret in the first header cell; Orca says the table and the column header.
2. \* Type a word, Tab, type, Tab… to the last cell, then Tab once more.
   - Expected: Tab moves cell by cell; in the last cell it adds a row and Orca says *Row ‹n› added*.
3. Shift+Tab back to the first cell, then Shift+Tab once more.
   - Expected: the focus leaves the editor backwards.
4. In a cell, Enter.
   - Expected: the caret goes to the cell below (from the last row, a new row is added).
5. \* In the last row, Down; in the first row, Up.
   - Expected: the caret leaves the table, below or above it.
6. In a cell, Ctrl+Enter.
   - Expected: a new paragraph after the table, the caret in it.
7. \* In a cell, Escape then Tab.
   - Expected: the focus leaves the editor.
8. In a cell, type `/`.
   - Expected: the menu lists only the table's entries (*Add row below*, *Add column after*, *Delete row*, *Align center*…); choose *Align center*: the column is centred.
9. \* In focus mode, use Orca's table keys (Alt+Shift+arrows).
   - Expected: Orca moves cell by cell and says the column header and the position; belisama does nothing with these keys.
10. In Chrome DevTools device mode at 360 × 800: scroll the page.
    - Expected: the page does not scroll sideways; a wide table scrolls inside its frame.

## MC-6

MC-6 is MC-2's slash-menu steps and MC-3's block steps once more, on the **Vue demo**, by keyboard and with Orca, in Chromium ([plan, M3](../context/plan.md#m3--specification)). It checks that `@belisama/vue` keeps what the DOM demo already passed: the menu's ARIA mapping and speech, the focus, and the blocks' fields, now rendered by Vue (the slash menu by `BelisamaSlashMenu`, the test block by a Vue node view). Anything that differs from the DOM demo is a finding against the adapter.

Build and serve as in [Setup](#setup), then open **http://127.0.0.1:8000/vue/**. Start Orca before Chromium. Use the AZERTY layout. About 15 minutes. `e2e/demo-vue.e2e.ts` pre-checks what a machine can: the v-model, a dead-key composition, the menu's mapping and placement at 360 × 800, the toolbar's Tab stop and focus, the test block's field and its error.

**A. Slash menu** (MC-2's steps; Chromium, keyboard only, then again with Orca)

1. Put the caret at the end of the last paragraph and type `/`.
   - Expected: the menu opens beside the `/` (below it, or above it near the bottom of the window), inside the window; Orca says *Insert menu, N results* once.
2. Type `head`, then ArrowDown twice, then ArrowUp.
   - Expected: the list filters to the headings; each arrow announces the option alone (not the list's name and size again); the highlighted option follows the keys.
3. Press Enter.
   - Expected: the block becomes a heading; the menu closes (*Menu closed*); the caret stays in the text; Ctrl+Z brings `/head` back.
4. Type `/`, then `ti`, then Escape; then type `/` with dead keys in the query (`/tê`).
   - Expected: Escape closes the menu and leaves `/ti`; the composed character filters the list, with no doubled or lost character.
5. In DevTools device mode at 360 × 800 with touch: type `/` at the end of a long line, then tap an option.
   - Expected: the menu stays inside the screen, no sideways scroll; the tap inserts the block and the keyboard focus stays in the editor.

**B. Blocks** (MC-3's steps; Chromium, keyboard only, then with Orca)

1. Type `/image`, Enter, choose a picture in the fake picker with the keyboard, insert it; then `/gallery` with two pictures.
   - Expected: the picker opens with the focus inside it; the figure and the gallery are inserted; Orca announces the image's alternative text and *Image gallery*.
2. Reach a figure's alternative-text and credit fields with the keyboard, change them, leave them; press Enter at the end of a caption.
   - Expected: as in the DOM demo (MC-3 steps 2 and 3); the fields are announced with their labels.
3. Reach the **Test block (Vue)** with the arrow keys, then its Title field with Tab; type, then Tab to Tone and change it; empty the title and press Tab.
   - Expected: Orca announces the group *Test block (Vue)*, then *Title*, edit, and *Tone*, combo box; Enter in the title does not split the document; a changed title or tone is kept (the JSON panel shows it); an empty title is refused with *A title is required.*, announced with the field, and the previous title stays saved.
4. From the Test block's fields, go back to the text (Shift+Tab to the toolbar, then Tab into the editor).
   - Expected: the focus is never lost (never on the page itself); the toolbar is one Tab stop, its arrows move between buttons, an unavailable button says *dimmed* or *unavailable* and keeps the focus.
5. With the caret in a paragraph just above the Test block, type `/test`, Enter (a new Test block is inserted where the caret is).
   - Expected: the caret is not lost when the new block appears (the adapter moves the block's content element once, on creation: bead `belisama-tn4.12`).

## Evidence

Fill one row per check and part; "notes" holds any finding (it is fixed in `core`, `blocks`, `ai` or the demo first, test-first, then the step is run again). A message to the agent with the same information is enough: the agent records it here.

Workstation: OS and version Fedora 44 (GNOME, Wayland), Chromium version 157, Firefox version 160, Orca version 50.3, IME (if any) ______.

| Date | Check, part, steps | Browser | Viewport | Input method / screen reader | Result (pass / fail per step) | Notes |
|---|---|---|---|---|---|---|
| 2026-12-02 | MC-1 step 1 (touch: tap, long press, no horizontal scroll, toolbar, link panel and menu by touch) | Chromium 157 | 360 × 800, 768 × 1024, 1280 × 800 (DevTools device mode, touch) | — | pass | Reported by the maintainer at 23:17 ("je valide"); recorded by the agent |
| 2026-12-02 | MC-1 step 3 (operating-system dead keys: fête, naïf, ê in a paragraph, a heading, a list item and the slash-menu query; Bold in 3 s queued during a dead key, then applied after it) | Chromium 157 | desktop window | French AZERTY, dead keys; no desktop IME | pass | Reported by the maintainer at 23:22 ("validé"); recorded by the agent |
| 2026-12-02 | MC-1 step 4 (real paste) from LibreOffice Writer, Google Docs and a web page | Chromium 157 | desktop window | — | pass: bold, italic, links, ordered and bulleted lists kept; from Google Docs only the bold word stays bold; underline dropped (known issue) | Reported by the maintainer at 23:25 and 23:31. The underline is dropped by design (no `underline` mark in the schema): known issue [#1](https://github.com/belenos-org/belisama/issues/1), backlog (his decision of 23:27). Sources: LibreOffice Writer (23:33), Google Docs and a web page ("tout est ok", 23:36) |
| 2026-12-02 | MC-1 step 5, MC-2 and MC-4 A with a screen reader; MC-5 A | Chromium 157, Firefox 160 | — | Orca 50.3 | deferred | Orca did not work on the workstation (23:40); listening checks moved to the backlog by the maintainer: [#2](https://github.com/belenos-org/belisama/issues/2). What Orca says is recorded without a screen (sections above) |
| | MC-1 step 2 (keyboard only; covered by the pre-check) | | | | | |
| 2026-12-02 | MC-1 AZERTY heading keys (Ctrl+Alt+&, é, " give headings 1 to 3) | Chromium 157 | desktop window | French AZERTY | pass | Reported by the maintainer at 23:19 ("validé"); recorded by the agent |
| 2026-12-04 | MC-1 step 5 (screen reader: the editor and the toolbar by ear) | Chromium, started after Orca | desktop window | Orca 50.3 | pass | Reported by the maintainer at 14:41 ("MC1: ok"); recorded by the agent |
| 2026-12-04 | MC-2 (slash menu): `/`, *Heading 1*, Enter in an empty line; `/ti` in an empty line | Chromium, started after Orca | desktop window | Orca 50.3 | pass | Reported by the maintainer at 14:41 |
| 2026-12-04 | MC-2: `/`, *Heading 1*, Enter in a line that is already a heading 1; `/ti` at the start of the heading *Mon titre* | Chromium, started after Orca | desktop window | Orca 50.3 | fail, fixed, pass | Reported at 14:41: nothing happened and `/ti` stayed. Checked again by the maintainer at 15:01 ("MC 2 corrections validé"). Cause: choosing the type a block already has ran `setBlockType`, which refuses a no-op, so the menu did nothing (reproduced in a unit test: a paragraph *Mon titre* became a heading, a heading 1 stayed `/tiMon titre`). Fixed test-first on 2026-12-04: the entry removes `/query` and closes the menu, the block unchanged. To check again |
| 2026-12-04 | MC-2 by ear: the menu's announcements | Chromium, started after Orca | desktop window | Orca 50.3 | finding | Reported at 15:01: "beaucoup d'information sans temps de pause". Analysed from the recorded transcript (`scripts/manual/orca.sh chromium`): at each key Orca says the key, then *Insert menu, Liste à N éléments, ‹option›*, then belisama's polite *N results*; the demo's renderer rebuilds the listbox at every change, so Orca announces a new list each time. Fixed in the demo's renderer on 2026-12-04 (listbox and options kept while the menu is open): per key Orca now says the key, the option when it changes and belisama's count, no longer the list again; 23 utterances and 256 characters become 16 and 158 for `/ti`, ↓, Escape, in Chromium and Firefox ([MC-2 by ear: the menu's speech](#mc-2-by-ear-the-menus-speech-2026-12-04)). belisama's announcements kept. Checked again by the maintainer at 15:40 ("mc-2 et 3 validé") |
| 2026-12-04 | MC-2 by ear, after the fix of the menu's speech | Chromium, started after Orca | desktop window | Orca 50.3 | pass | Reported by the maintainer at 15:40 ("mc-2 et 3 validé"); recorded by the agent. MC-2 complete |
| 2026-12-04 | MC-3 steps 1–6 | Chromium, started after Orca | desktop window | Orca 50.3 | pass | Reported by the maintainer at 15:40 ("mc-2 et 3 validé"); recorded by the agent. MC-3 complete |
| 2026-12-04 | MC-4 A (suggestions by keyboard and by ear) | Chromium, started after Orca | desktop window | French AZERTY; Orca 50.3 | pass | Reported by the maintainer on 2026-12-04 at 16:33 ("MC4, MC5, MC8 ok"); recorded by the agent |
| 2026-12-02 | MC-4 B step 1 (Alt+Shift+Page Down, Page Up, Enter, Backspace: each runs its command and nothing else), without a screen reader | Chromium 157 | desktop window | French AZERTY | pass | Reported by the maintainer at 23:19 ("validé"); recorded by the agent |
| 2026-12-04 | MC-4 B (with Orca; Firefox; step 2) | Chromium and Firefox | desktop window | French AZERTY; Orca 50.3 | pass | Reported by the maintainer on 2026-12-04 at 16:33 ("MC4, MC5, MC8 ok"); recorded by the agent |
| 2026-12-04 | MC-4 C (dictation, including during a dead key) | Chromium and Firefox | desktop window | French AZERTY, dead keys; Orca 50.3 | pass | Reported by the maintainer on 2026-12-04 at 16:33 ("MC4, MC5, MC8 ok"); recorded by the agent. MC-4 complete |
| 2026-12-04 | MC-5 A (screen reader over the whole page) | Firefox | desktop window | Orca 50.3 | pass | Reported by the maintainer on 2026-12-04 at 16:33 ("MC4, MC5, MC8 ok"); recorded by the agent |
| 2026-12-04 | MC-5 B (operating-system input method) | Firefox | desktop window | French AZERTY, dead keys | pass | Reported by the maintainer on 2026-12-04 at 16:33 ("MC4, MC5, MC8 ok"); recorded by the agent |
| 2026-12-04 | MC-5 C (paste) | Firefox | desktop window | — | pass | Reported by the maintainer on 2026-12-04 at 16:33 ("MC4, MC5, MC8 ok"); recorded by the agent. MC-5 complete |
| 2026-12-03 | MC-7 (partial): the block handle by mouse in the demo | not stated | desktop window | mouse | pass | Reported by the maintainer at 19:06 ("pour la poignée c'est fonctionnel"); browser not stated; recorded by the agent |
| 2026-12-03 | MC-7 (partial): Escape enters block mode in the demo | not stated | desktop window | keyboard; screen reader not stated | pass | Reported by the maintainer at 21:18 ("échap fonctionne"); browser and screen reader not stated, so whether Orca or NVDA lets Escape reach the editor in focus mode stays open; recorded by the agent |
| 2026-12-03 | MC-7: Escape enters block mode with Orca running (focus mode) | not stated | desktop window | Orca | pass | Reported by the maintainer at 21:28 ("Échap avec Orca: ok"); recorded by the agent |
| 2026-12-03 | MC-7: Shift-F10 and the ContextMenu key open the actions menu, no browser menu over it | not stated | desktop window | — | pass | Reported by the maintainer at 21:28 ("Maj-F10 et la touche Menu: ok"); recorded by the agent |
| 2026-12-03 | MC-7: the handle and the actions menu by touch | not stated | Chrome DevTools device mode | touch (device mode) | pass | Reported by the maintainer at 21:28 ("Poignée et menu au toucher: ok"); recorded by the agent |
| 2026-12-03 | MC-7: dragging a block from the handle | not stated | desktop window | mouse | pass | Reported by the maintainer at 21:28 ("Glisser depuis la poignée: ok"); recorded by the agent |
| 2026-12-03 | MC-7: the actions menu by ear | not stated | desktop window | Orca | not heard | Reported by the maintainer at 21:40 ("j'entends rien"). The headless Orca run of 21:45 (`scripts/manual/orca.sh chromium blocks` and `firefox blocks`, commit `8c85b77`) shows Orca saying the menu correctly in Chromium 157 and Firefox 160: *Block 1 of 13: actions, menu, Move up, grisé, <Control><Shift>ArrowUp*, each item with its shortcut, then *Moved to position 2 of 13* and *Block released*. On the workstation at 21:42 no Orca process was running, speech-dispatcher with espeak-ng answered, and the default output was the monitor's HDMI sink: an audio-output problem, not a belisama one. To run again by ear once speech is heard |
| 2026-12-03 | MC-7: the actions menu by ear (Escape, Shift-F10, arrows, Enter on Move down) | Chromium, restarted after Orca | desktop window | Orca | pass | Reported by the maintainer at 22:23 ("je confirme ça fonctionne") after restarting Chromium once Orca was running (see *Chromium and Orca* in Setup); recorded by the agent. MC-7 complete |
| 2026-12-04 | MC-8 A (code block) | Chromium; Firefox for the starred steps | desktop window | French AZERTY; Orca | pass | Reported by the maintainer on 2026-12-04 at 16:33 ("MC4, MC5, MC8 ok"); recorded by the agent |
| 2026-12-04 | MC-8 B (task list) | Chromium; Firefox for the starred steps | desktop window | French AZERTY; Orca | pass | Reported by the maintainer on 2026-12-04 at 16:33 ("MC4, MC5, MC8 ok"); recorded by the agent |
| 2026-12-04 | MC-8 C (table) | Chromium; Firefox for the starred steps | desktop window, 360 × 800 for step 10 | French AZERTY; Orca | pass | Reported by the maintainer on 2026-12-04 at 16:33 ("MC4, MC5, MC8 ok"); recorded by the agent. MC-8 complete |
| 2026-12-05 | MC-6 A (slash menu on the Vue demo) | Chromium | desktop window, 360 × 800 | AZERTY, dead keys; Orca | pass | Reported by the maintainer on 2026-12-05 at 23:55 ("check manuel fait tout es ok"); recorded by the agent |
| 2026-12-05 | MC-6 B (blocks on the Vue demo) | Chromium | desktop window, 360 × 800 | AZERTY, dead keys; Orca | pass | Reported by the maintainer on 2026-12-05 at 23:55 ("check manuel fait tout es ok"); recorded by the agent. MC-6 complete |
