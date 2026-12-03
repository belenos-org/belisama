// SPDX-License-Identifier: CECILL-C
// The strings port (ADR 0003, section 9): every user-facing text, replaceable by the host.
// Texts that contain a number or other values are functions, so that a host can handle plural
// forms and word order.

/** What the announcement of a suggestion says; each text is cut to 80 characters. */
export type SuggestionText = {
  /** The host's label, or an empty string. */
  readonly label: string
  /** The text it deletes and the text it inserts, either of them possibly empty. */
  readonly deletes: string
  readonly inserts: string
  /** Whether the text it was made for has changed since: it can no longer be applied. */
  readonly stale: boolean
}

export type Strings = {
  /** Accessible name of the editable area. */
  editorLabel: string
  /**
   * Shown in an empty document, and given to assistive technologies as `aria-placeholder`; empty
   * by default, so that nothing shows unless the host gives a text in its language.
   */
  placeholder: string
  /** Accessible name of the slash menu's listbox. */
  menuLabel: string
  /** Announced when the menu opens. */
  menuOpened: (count: number) => string
  /** Announced when the number of results changes. */
  menuResults: (count: number) => string
  /** Announced when the menu closes. */
  menuClosed: string
  /** Announced when `editor.focusHeading` moves the caret to a heading. */
  headingFocused: (level: number, text: string) => string
  /** Labels of the built-in slash entries. */
  slashParagraph: string
  slashHeading: (level: number) => string
  slashBlockquote: string
  slashBulletList: string
  slashOrderedList: string
  slashHorizontalRule: string
  /** Announced when the caret enters a suggestion (`@belisama/core/suggestions`). */
  suggestionEntered: (suggestion: SuggestionText) => string
  /** Announced when suggestions are applied, ignored, or become stale. */
  suggestionsApplied: (count: number) => string
  suggestionsIgnored: (count: number) => string
  suggestionsStale: (count: number) => string
  /** Announced by the block commands (`@belisama/core/block-actions`); positions count from 1. */
  blockMoved: (position: number, count: number) => string
  /** Announced when a move is refused at the first (`up`) or the last (`down`) block. */
  blockNotMoved: (direction: 'up' | 'down') => string
  /** Announced when a block key acts on a block that the host's `movable` protects. */
  blockProtected: () => string
  blockDuplicated: (position: number, count: number) => string
  /** `count`: the blocks left. */
  blockDeleted: (count: number) => string
  blockSelected: (position: number, count: number) => string
  /** Announced when block mode ends. */
  blockReleased: () => string
  /** The name of a host's block handle (`@belisama/core/block-actions`): "Block 3 of 7: actions". */
  blockHandle: (position: number, count: number) => string
  /** The block actions menu's name when no handle names it: "Actions for block 3 of 7". */
  blockActionsLabel: (position: number, count: number) => string
  /** The labels of the block actions menu's items. */
  blockMoveUp: string
  blockMoveDown: string
  blockDuplicate: string
  blockDelete: string
  blockSelect: string
  /** The placeholder of files handed to the host (`@belisama/core/files`), also announced. */
  filesPending: (count: number) => string
  /** Announced when the blocks made from files are inserted. */
  filesInserted: (count: number) => string
  /** Announced for files the feature refuses (type, size, read-only) and blocks the schema refuses. */
  filesRefused: (count: number) => string
}

const results = (count: number) =>
  count === 0 ? 'No result' : count === 1 ? '1 result' : `${count} results`

const counted = (count: number, what: string) =>
  count === 1 ? `Suggestion ${what}.` : `${count} suggestions ${what}.`

/** English defaults; the host supplies its own language. */
export const defaultStrings: Readonly<Strings> = Object.freeze({
  editorLabel: 'Rich-text editor',
  placeholder: '',
  menuLabel: 'Insert menu',
  menuOpened: (count: number) => `Insert menu, ${results(count)}`,
  menuResults: results,
  menuClosed: 'Menu closed',
  headingFocused: (level: number, text: string) => `Heading ${level}: ${text}`,
  slashParagraph: 'Paragraph',
  slashHeading: (level: number) => `Heading ${level}`,
  slashBlockquote: 'Quote',
  slashBulletList: 'Bulleted list',
  slashOrderedList: 'Numbered list',
  slashHorizontalRule: 'Divider',
  suggestionEntered: ({ label, deletes, inserts, stale }: SuggestionText) =>
    [
      `${stale ? 'Out-of-date suggestion' : 'Suggestion'}${label === '' ? '' : `: ${label}`}.`,
      deletes === '' ? '' : `Deletes: ${deletes}.`,
      inserts === '' ? '' : `Inserts: ${inserts}.`,
    ]
      .filter((part) => part !== '')
      .join(' '),
  suggestionsApplied: (count: number) => counted(count, 'applied'),
  suggestionsIgnored: (count: number) => counted(count, 'ignored'),
  suggestionsStale: (count: number) => counted(count, 'out of date'),
  blockMoved: (position: number, count: number) => `Moved to position ${position} of ${count}`,
  blockNotMoved: (direction: 'up' | 'down') =>
    `Already the ${direction === 'up' ? 'first' : 'last'} block`,
  blockProtected: () => 'This block cannot be changed',
  blockDuplicated: (position: number, count: number) => `Copy at position ${position} of ${count}`,
  blockDeleted: (count: number) => `Block deleted, ${count} block${count === 1 ? '' : 's'} left`,
  blockSelected: (position: number, count: number) => `Block ${position} of ${count} selected`,
  blockReleased: () => 'Block released',
  blockHandle: (position: number, count: number) => `Block ${position} of ${count}: actions`,
  blockActionsLabel: (position: number, count: number) =>
    `Actions for block ${position} of ${count}`,
  blockMoveUp: 'Move up',
  blockMoveDown: 'Move down',
  blockDuplicate: 'Duplicate',
  blockDelete: 'Delete',
  blockSelect: 'Select block',
  filesPending: (count: number) => `Adding ${count} file${count === 1 ? '' : 's'}`,
  filesInserted: (count: number) => `${count} block${count === 1 ? '' : 's'} inserted`,
  filesRefused: (count: number) =>
    `${count} file${count === 1 ? ' or block' : 's or blocks'} refused`,
})
