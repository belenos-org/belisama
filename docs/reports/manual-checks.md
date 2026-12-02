# Manual checks MC-1 to MC-5 — one session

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
# open http://127.0.0.1:8000/  (reload the page between parts)
```

The page has a Content-Security-Policy that blocks every remote request. Use a French AZERTY layout. Orca starts and stops with Super+Alt+S on GNOME.

## Automated pre-check

Since 2026-12-02 (18:30 CET), `e2e/demo.e2e.ts` runs the machine-checkable part of MC-1 to MC-5 on the built demo (`dist/demo/`, built by the `e2e` stage) in headless Chromium, offline, with the end-to-end driver of ADR 0007; each test names the step it pre-checks. It covers the three viewports with touch emulation (no horizontal scroll after a long URL, taps on the editor, the toolbar, the link panel, the menu options and the pickers), the keyboard path (toolbar roving focus, every shortcut of the tooltips, lists, link panel, pickers, figure fields, suggestion and dictation keys and buttons), compositions through CDP's input-method path (dead-key style `´ é` and `^ ê`, **Bold in 3 s** and a streamed phrase during a composition), native paste of Google Docs-like and hostile HTML, the contrast of text, active option and focus ring for each brand and scheme, and the accessibility tree's names, states and roles.

What it found, both fixed at 19:05 test-first and now passing: Google Docs' bold and italic, which are `font-weight: 700` and `font-style: italic` span styles, were lost when pasted into a page whose Content-Security-Policy forbids inline styles (the demo's), because Chromium keeps a blocked `style` attribute out of the CSSOM — `core` now also reads them from the attribute (a unit test that empties the CSSOM, and the demo's `MC-5 C1`); and the demo asked for `/favicon.ico`, which it does not ship — it now declares a `data:` icon.

## What Orca says, recorded without a screen (2026-12-02, 20:37)

`scripts/manual/orca.sh` (after `scripts/ci-local.sh demo`) runs Orca 50.3 and Chromium 157 (Fedora 44) on private buses, in a headless mutter compositor and a namespace without network, presses the screen-reader steps' keys over CDP, and writes what Orca sent to its speech synthesiser in `dist/orca/transcript.txt` (nothing is heard). Orca speaks French, the workstation's language; the page's strings are English. Results of the run at 20:37 (215 utterances):

- **Focus (MC-1.5, MC-5 A1):** each Tab stop is spoken with its name, role and state, for example *Brand, liste déroulante, belisama (defaults)*; *Undo, bouton grisé, Ctrl+Z*; *Article body, zone de saisie*; *Paragraph, bouton à deux états pressé*; *Dictate, bouton à deux états non pressé*; groups are announced on entry and exit (*History*, *Text style*, *sortie du panneau*). Orca does not say "multi-line" for the editor (it says *zone de saisie*).
- **Defect found and fixed (20:35):** the review buttons were spoken *Previous Previous (Alt-Shift-ArrowUp)*: the demo's tooltip, generated content shown on `:focus-visible`, joined the name of buttons named by their text. The tooltip's alternative text is now empty (`content: attr(data-tooltip) / ""`), and `e2e/demo.e2e.ts` checks the focused button's name; the run then says *Previous, bouton grisé, <Alt><Shift>ArrowUp* (Orca reads `aria-keyshortcuts` as written).
- **Slash menu (MC-2):** on `/`, *Insert menu, liste à 13 éléments, Paragraph*, then the polite *Insert menu, 13 results*; each filter or arrow says the list again with its size and the active option (*Insert menu, liste à 5 éléments, Heading 2*), and the polite count follows; Escape: *Menu closed*. The count is said twice (Orca's list size and belisama's live region): left as it is, since other screen readers may not say the list size; open to the maintainer's ear.
- **Figure fields (MC-3):** *Alternative text, zone de saisie, A green forest in morning light, requis*; emptied and Enter: *Describe the image: the alternative text cannot be empty, saisie non valable*, then *Entrée valide* when restored.
- **Suggestions (MC-4 A):** *Fake model: 4 suggestions added, 1 refused (anchor)*; *Suggestion: Plainer. Deletes: utilises. Inserts: uses*; *Suggestion applied*; *Suggestion ignored*.
- **Dictation (MC-4 C):** *Dictation started: phrases go where the caret is now*; *Dictated: The exhibition opens on Friday*; *Dictation ended*.
- **Not covered by this run:** what a person hears (voice, interruptions), Orca's own commands (browse-mode reading with the arrows, its key echo), Firefox, operating-system dead keys and IMEs.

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

## Evidence

Fill one row per check and part; "notes" holds any finding (it is fixed in `core`, `blocks`, `ai` or the demo first, test-first, then the step is run again). A message to the agent with the same information is enough: the agent records it here.

Workstation: OS and version ______, Chromium version ______, Firefox version ______, Orca version ______, IME (if any) ______.

| Date | Check, part, steps | Browser | Viewport | Input method / screen reader | Result (pass / fail per step) | Notes |
|---|---|---|---|---|---|---|
| | MC-1 steps 1–5 | | | | | |
| | MC-1 AZERTY heading keys | | | | | |
| | MC-2 | | | | | |
| | MC-3 steps 1–6 | | | | | |
| | MC-4 A | | | | | |
| | MC-4 B | | | | | |
| | MC-4 C | | | | | |
| | MC-5 A | | | | | |
| | MC-5 B | | | | | |
| | MC-5 C | | | | | |
