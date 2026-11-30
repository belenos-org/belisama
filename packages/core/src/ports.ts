// SPDX-License-Identifier: CECILL-C
// The ports of the blocks (ADR 0004, section 1; AGENTS.md principle 6): types owned by core,
// implemented by the host, and used by @belisama/blocks. Types only: nothing runs here.

/** An image the host chose: an address that passes the image check, and its alternative text. */
export type ImageChoice = {
  readonly src: string
  readonly alt: string
  /** Plain text for the caption. */
  readonly caption?: string
  readonly credit?: string
  /** Intrinsic size in pixels, to reserve the space before the image loads. */
  readonly width?: number
  readonly height?: number
}

/** Asks the host for one image, or several; an empty list when the user cancels. */
export type ImagePicker = (request: {
  readonly multiple: boolean
}) => Promise<readonly ImageChoice[]>

/** A page the host chose to embed: a link target and an optional title. */
export type EmbedChoice = { readonly url: string; readonly title?: string }

/** Asks the host for a page to embed; `null` when the user cancels. */
export type EmbedPicker = () => Promise<EmbedChoice | null>

/**
 * Gives, for a checked address, an element the host created (a player, a card) for the editor to
 * show above the embed's link, with what to call when it goes; `null` to show the link alone.
 */
export type EmbedPolicy = (url: string) => { dom: HTMLElement; destroy?(): void } | null
