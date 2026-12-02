// SPDX-License-Identifier: CECILL-C
// Helpers of ai's tests: documents in canonical JSON, and editors with the suggestion and
// dictation features of core, built as a host builds them.
import './dom.ts' // first: the DOM globals exist before ProseMirror is evaluated
import { createEditor, defineNode, type Editor, type NodeJSON } from '@belisama/core'
import { dictationFeature } from '@belisama/core/dictation'
import { type SuggestionEvent, suggestions } from '@belisama/core/suggestions'

export const text = (value: string, ...marks: Array<{ type: string }>): NodeJSON => ({
  type: 'text',
  text: value,
  ...(marks.length > 0 && { marks }),
})
const node =
  (type: string) =>
  (...content: Array<NodeJSON | string>): NodeJSON => ({
    type,
    ...(content.length > 0 && {
      content: content.map((child) => (typeof child === 'string' ? text(child) : child)),
    }),
  })
export const doc = node('doc')
export const p = node('paragraph')
export const blockquote = node('blockquote')
export const br: NodeJSON = { type: 'hard_break' }
export const strong = { type: 'strong' }

/** An inline leaf, as an emoji or a mention. */
const testIcon = defineNode({
  name: 'test_icon',
  spec: {
    inline: true,
    group: 'inline',
    atom: true,
    parseDOM: [{ tag: 'span.test-icon' }],
    toDOM: () => ['span', { class: 'test-icon' }, '*'],
  },
  markdown: { loss: 'text' },
})
export const icon: NodeJSON = { type: 'test_icon' }

const opened: Editor[] = []

/** An editor with core's suggestions and dictation; its suggestion events are collected. */
export function open(content: NodeJSON): { editor: Editor; events: SuggestionEvent[] } {
  const mount = document.createElement('div')
  mount.id = 'article'
  document.body.append(mount)
  const events: SuggestionEvent[] = []
  const editor = createEditor({
    mount,
    content,
    extensions: [testIcon],
    features: [suggestions({ onEvent: (event) => events.push(event) }), dictationFeature()],
  })
  opened.push(editor)
  return { editor, events }
}

export function closeAll(): void {
  for (const editor of opened.splice(0)) {
    const mount = editor.view.dom.parentElement
    editor.destroy()
    mount?.remove()
  }
}

/** The state of a document, as a host reads it from `editor.view.state`. */
export const stateOf = (content: NodeJSON) => open(content).editor.view.state
