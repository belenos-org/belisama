// SPDX-License-Identifier: CECILL-C
// The embed (ADR 0004, section 9): a page shown as a link, everywhere belisama renders. belisama
// never creates a frame or a player; in the editor only, a host's embed policy may give its own
// element for a checked address, shown above the link and destroyed when it goes.
import {
  type Attrs,
  defineNode,
  type EmbedPicker,
  type EmbedPolicy,
  insertBlock,
  type NodeDefinition,
  type NodeViewContext,
  nodeRefusal,
  type Validator,
} from '@belisama/core'
import type { Node, Schema } from 'prosemirror-model'
import { type Command, NodeSelection } from 'prosemirror-state'
import { askHost } from './ask.ts'
import { type BlockStrings, stringsOf } from './strings.ts'

export type EmbedOptions = {
  /** The slash entry's label; English default. */
  readonly strings?: Partial<BlockStrings>
  /** The host's picker of a page; without it, the embed has no slash entry. */
  readonly pickEmbed?: EmbedPicker
  /** The host's element for a checked address, in the editor only; the link alone without it. */
  readonly embedPolicy?: EmbedPolicy
  /** The host's rule, run after the link check and the embed's own: `null` when valid. */
  readonly validate?: Validator
}

/** The embed's own checks; core checks the address first (`resources`). */
function ownRefusal(attrs: Attrs): string | null {
  if (typeof attrs.url !== 'string') return 'url must be a link'
  if (typeof attrs.title !== 'string') return 'title must be a text'
  return null
}

/** The embed of a host's choice, or `null` when it cannot be made or is refused. */
function embedNode(schema: Schema, choice: unknown): Node | null {
  const type = schema.nodes.embed
  if (!type || typeof choice !== 'object' || choice === null) return null
  const { url, title } = choice as { url?: unknown; title?: unknown }
  let node: Node
  try {
    node = type.create({ url, title: title ?? '' })
  } catch {
    return null
  }
  return nodeRefusal(node) === null ? node : null
}

/** Inserts the embed of `{ url, title? }` at the selection, never inside a caption. */
export const insertEmbed = (choice: unknown): Command =>
  insertBlock((schema) => embedNode(schema, choice))

/** Replaces the address and title of the selected embed; refused when the result is invalid. */
export const setEmbed =
  (choice: unknown): Command =>
  (state, dispatch) => {
    const { selection } = state
    if (!(selection instanceof NodeSelection) || selection.node.type.name !== 'embed') return false
    const next = embedNode(state.schema, choice)
    if (!next) return false
    dispatch?.(state.tr.setNodeMarkup(selection.from, null, next.attrs).scrollIntoView())
    return true
  }

/** The link's text: the title, or else the address. */
const labelOf = (node: Node) => String(node.attrs.title || node.attrs.url)

/** The attributes of a pasted embed: the address and text of its link. */
function attrsFromDOM(dom: HTMLElement): Attrs | false {
  const link = dom.querySelector('a[href]')
  const url = link?.getAttribute('href')
  if (!link || url === null || url === undefined) return false
  const text = (link.textContent ?? '').trim()
  return { url, title: text === url ? '' : text }
}

type Hosted = { dom: HTMLElement; destroy?(): void }

/** The node view: the host's element, if its policy gives one, above the link. */
function embedView(context: NodeViewContext, policy: EmbedPolicy | undefined) {
  let { node } = context
  const document = context.view.dom.ownerDocument
  const dom = document.createElement('figure')
  dom.className = 'belisama-embed'
  const link = document.createElement('a')
  link.className = 'belisama-embed-link'
  dom.append(link)
  // A plain click edits, it does not leave the page; a modified or middle click opens the link.
  const controller = new AbortController()
  link.addEventListener(
    'click',
    (event) => {
      const modified = event.ctrlKey || event.metaKey || event.shiftKey || event.altKey
      if (event.button === 0 && !modified) event.preventDefault()
    },
    { signal: controller.signal },
  )
  let frame: HTMLElement | null = null
  let hosted: Hosted | null = null

  const release = () => {
    try {
      hosted?.destroy?.()
    } catch {
      // The host's failure to clean up must not break the editor.
    }
    hosted = null
    frame?.remove()
    frame = null
  }
  const host = (url: string) => {
    release()
    if (!policy) return
    let given: Hosted | null = null
    try {
      given = policy(url)
    } catch {
      given = null
    }
    if (!given || typeof given.dom !== 'object' || given.dom === null) return
    hosted = given
    frame = document.createElement('div')
    frame.className = 'belisama-embed-frame'
    frame.append(given.dom)
    dom.prepend(frame)
  }
  const label = (current: Node) => {
    link.setAttribute('href', String(current.attrs.url))
    link.textContent = labelOf(current)
  }
  label(node)
  host(String(node.attrs.url))

  return {
    dom,
    update(next: Node) {
      if (next.type !== node.type) return false
      if (next.attrs.url !== node.attrs.url) host(String(next.attrs.url))
      label(next)
      node = next
      return true
    },
    stopEvent: (event: Event) => frame?.contains(event.target as globalThis.Node | null) ?? false,
    ignoreMutation: () => true,
    destroy: () => {
      controller.abort()
      release()
    },
  }
}

/** The embed's node definition (ADR 0004, section 9). */
export function embed(options: EmbedOptions = {}): NodeDefinition {
  const strings = stringsOf(options.strings)
  const { embedPolicy, pickEmbed, validate: host } = options
  return defineNode({
    name: 'embed',
    spec: {
      group: 'block',
      atom: true,
      draggable: false,
      attrs: { url: {}, title: { default: '' } },
      // The text a refused embed leaves on paste, as a refused link leaves its text.
      leafText: labelOf,
      parseDOM: [{ tag: 'figure.belisama-embed', priority: 60, getAttrs: attrsFromDOM }],
      toDOM: (node) => [
        'figure',
        { class: 'belisama-embed' },
        ['a', { class: 'belisama-embed-link', href: node.attrs.url }, labelOf(node)],
      ],
    },
    resources: { url: 'link' },
    validate: (attrs) => ownRefusal(attrs) ?? host?.(attrs) ?? null,
    markdown: 'fenced',
    nodeView: (context) => embedView(context, embedPolicy),
    commands: {
      insertEmbed: (choice: unknown) => insertEmbed(choice),
      setEmbed: (choice: unknown) => setEmbed(choice),
    },
    ...(pickEmbed && {
      slash: [
        {
          id: 'embed',
          label: strings.slashEmbed,
          keywords: ['embed', 'video', 'link', 'media'],
          icon: 'embed',
          command: askHost(
            () => pickEmbed(),
            (choice) => (choice ? insertEmbed(choice) : null),
            'insertEmbed',
          ),
        },
      ],
    }),
  })
}
