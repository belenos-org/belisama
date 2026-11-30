// SPDX-License-Identifier: CECILL-C
// The strings port (ADR 0003, section 9): every user-facing text, replaceable by the host.
// Texts that contain a number are functions, so that a host can handle plural forms.

export type Strings = {
  /** Accessible name of the editable area. */
  editorLabel: string
  /** Accessible name of the slash menu's listbox. */
  menuLabel: string
  /** Announced when the menu opens. */
  menuOpened: (count: number) => string
  /** Announced when the number of results changes. */
  menuResults: (count: number) => string
  /** Announced when the menu closes. */
  menuClosed: string
  /** Labels of the built-in slash entries. */
  slashParagraph: string
  slashHeading: (level: number) => string
  slashBlockquote: string
  slashBulletList: string
  slashOrderedList: string
  slashHorizontalRule: string
}

const results = (count: number) =>
  count === 0 ? 'No result' : count === 1 ? '1 result' : `${count} results`

/** English defaults; the host supplies its own language. */
export const defaultStrings: Readonly<Strings> = Object.freeze({
  editorLabel: 'Rich-text editor',
  menuLabel: 'Insert menu',
  menuOpened: (count: number) => `Insert menu, ${results(count)}`,
  menuResults: results,
  menuClosed: 'Menu closed',
  slashParagraph: 'Paragraph',
  slashHeading: (level: number) => `Heading ${level}`,
  slashBlockquote: 'Quote',
  slashBulletList: 'Bulleted list',
  slashOrderedList: 'Numbered list',
  slashHorizontalRule: 'Divider',
})
