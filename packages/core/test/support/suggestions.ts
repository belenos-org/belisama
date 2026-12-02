// SPDX-License-Identifier: CECILL-C
// Helpers for the suggestion tests (M5-T2, M5-T3): test leaves, an editor with the suggestion
// feature and its events, payloads on a text, and the texts of shown elements.
import { defineNode, type Editor, type EditorOptions, type NodeJSON } from '../../src/index.ts'
import { type SuggestionEvent, suggestions, suggestionsOf } from '../../src/suggestions.ts'
import { testWindow } from './dom.ts'
import { find, open, text } from './editing.ts'
import { testBox, testCaption, testImage, testSource } from './test-image.ts'

/** An inline image, as an emoji or an icon in the text. */
export const testIcon = defineNode({
  name: 'test_icon',
  spec: {
    inline: true,
    group: 'inline',
    atom: true,
    attrs: { src: {}, alt: { default: '' } },
    parseDOM: [{ tag: 'img.test-icon' }],
    toDOM: (node) => ['img', { class: 'test-icon', src: node.attrs.src, alt: node.attrs.alt }],
  },
  resources: { src: 'image' },
  markdown: { loss: 'text' },
})
/** An inline leaf with its own text. */
export const testMention = defineNode({
  name: 'test_mention',
  spec: {
    inline: true,
    group: 'inline',
    atom: true,
    attrs: { name: { default: '' } },
    leafText: (node) => `@${node.attrs.name}`,
    parseDOM: [{ tag: 'span.test-mention' }],
    toDOM: (node) => ['span', { class: 'test-mention' }, `@${node.attrs.name}`],
  },
  markdown: { loss: 'text' },
})
export const extensions = [testImage, testCaption, testSource, testBox, testIcon, testMention]

export const icon = (alt: string): NodeJSON => ({
  type: 'test_icon',
  attrs: { src: 'https://example.org/icon.png', alt },
})
export const image = (src: string, alt = 'A cat'): NodeJSON => ({
  type: 'test_image',
  attrs: { src, alt },
})
export const caption = (value: string): NodeJSON => ({
  type: 'test_caption',
  content: [text(value)],
})

export type Opened = { editor: Editor; events: SuggestionEvent[] }

/** An editor with the suggestion feature; its events are collected. */
export function editorWith(content: NodeJSON, options: Partial<EditorOptions> = {}): Opened {
  const events: SuggestionEvent[] = []
  const editor = open(content, {
    extensions,
    features: [suggestions({ onEvent: (event) => events.push(event) })],
    ...options,
  })
  return { editor, events }
}

export const add = (editor: Editor, ...list: unknown[]) => editor.run('addSuggestions', list)
export const state = (editor: Editor) => editor.view.state
export const heldIds = (editor: Editor) => suggestionsOf(state(editor)).map((s) => s.id)

/** A text suggestion on the first occurrence of `needle`. */
export function onText(
  editor: Editor,
  id: string,
  needle: string,
  replacement: object,
  label?: string,
) {
  const from = find(editor, needle)
  return {
    id,
    range: { from, to: from + needle.length },
    expected: needle,
    replacement,
    ...(label !== undefined && { label }),
  }
}

export const all = (editor: Editor, selector: string) =>
  [...editor.view.dom.querySelectorAll(selector)].map((element) => element.textContent)

export function compose(editor: Editor, phase: 'compositionstart' | 'compositionend'): void {
  const event = new testWindow.CompositionEvent(phase, { bubbles: true })
  editor.view.dom.dispatchEvent(event as unknown as Event)
}

/** Lets the composition guard replay what it queued. */
export const settle = async () => {
  for (let i = 0; i < 3; i++) await Promise.resolve()
}
