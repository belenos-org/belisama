// SPDX-License-Identifier: CECILL-C
// The strings port (ADR 0003, section 9): every user-facing text, replaceable by the host.

export type Strings = {
  /** Accessible name of the editable area. */
  editorLabel: string
}

/** English defaults; the host supplies its own language. */
export const defaultStrings: Readonly<Strings> = Object.freeze({
  editorLabel: 'Rich-text editor',
})
