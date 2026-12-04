// SPDX-License-Identifier: CECILL-C
// The code block (ADR 0010, section 3): plain text with a checked language, its Markdown fences,
// its paste, the ways to make one and leave one, and a node view that names it for assistive
// technologies. Highlighting is the host's (a later port); belisama only keeps the text.
import {
  defineNode,
  isBlockMode,
  type NodeDefinition,
  type NodeViewContext,
  nodeRefusal,
  type Validator,
} from '@belisama/core'
import { InputRule } from 'prosemirror-inputrules'
import { Fragment, type Node, type NodeType, type Schema } from 'prosemirror-model'
import { type Command, type EditorState, Selection, TextSelection } from 'prosemirror-state'
import { type BlockStrings, stringsOf } from './strings.ts'

export type CodeBlockOptions = {
  /** The slash entry's label and the group's name; English defaults. */
  readonly strings?: Partial<BlockStrings>
  /**
   * The host's rule for the language, run after the block's own pattern: it receives
   * `{ language }`. JSON and suggestions it refuses are refused; foreign formats get `''`.
   */
  readonly validate?: Validator
  /** Tab and Shift-Tab indent and outdent in a code block; off by default (WCAG 2.1.2). */
  readonly indentWithTab?: boolean
}

/** A language: no space, backtick, colon or line break, so that it cannot break a fence. */
const LANGUAGE = /^[A-Za-z0-9][A-Za-z0-9_+#.-]{0,31}$/
const FENCE = /^```([A-Za-z0-9_+#.-]*)$/
const NAME = 'code_block'

const ownRefusal = (language: unknown) =>
  language === '' || (typeof language === 'string' && LANGUAGE.test(language))
    ? null
    : 'language must be empty or a word of letters, digits and _+#.- (at most 32)'

/** `raw` when the schema's code block accepts it, else `''`: commands and the input rule. */
const languageIn = (type: NodeType, raw: unknown): string => {
  if (typeof raw !== 'string' || ownRefusal(raw) !== null) return ''
  return nodeRefusal(type.create({ language: raw })) === null ? raw : ''
}

/** The text of a textblock up to `to`, a hard break as a newline and other leaves as nothing. */
const textOf = (block: Node, to = block.content.size) =>
  block.textBetween(0, to, '\n', (leaf) => (leaf.type.name === 'hard_break' ? '\n' : ''))

/** The code block holding the whole selection, by its resolved start; else `null`. */
function codeAt(state: EditorState) {
  const { $from, $to } = state.selection
  return $from.parent.type.name === NAME && $from.sameParent($to) ? $from : null
}

const codeType = (state: EditorState) => state.schema.nodes[NAME]

/**
 * Turns the selected textblocks into one code block, their lines joined by newlines; the
 * language is checked and becomes `''` when invalid. Refused where a code block cannot go and in
 * isolating textblocks such as captions. One undo step.
 */
export const setCodeBlock =
  (language?: unknown): Command =>
  (state, dispatch) => {
    const type = codeType(state)
    const { $from, $to } = state.selection
    const range = $from.blockRange($to)
    if (!type || !range) return false
    const blocks: Node[] = []
    for (let index = range.startIndex; index < range.endIndex; index++) {
      blocks.push(range.parent.child(index))
    }
    const plain = (block: Node) => block.isTextblock && !block.type.spec.isolating
    if (!blocks.every(plain)) return false
    if (!range.parent.canReplaceWith(range.startIndex, range.endIndex, type)) return false
    const first = blocks[0]
    const kept = language === undefined && first?.type === type ? first.attrs.language : language
    const value = blocks.map((block) => textOf(block)).join('\n')
    const node = type.create(
      { language: languageIn(type, kept) },
      value ? state.schema.text(value) : null,
    )
    if (nodeRefusal(node) !== null) return false
    if (dispatch) {
      // Each position keeps its place in the text: hard breaks and block ends become newlines.
      const offsetOf = (pos: number) => {
        let start = range.start
        let offset = 0
        for (const block of blocks) {
          if (pos < start + block.nodeSize) {
            return offset + textOf(block, Math.max(0, pos - start - 1)).length
          }
          offset += textOf(block).length + 1
          start += block.nodeSize
        }
        return value.length
      }
      const at = range.start + 1
      const tr = state.tr.replaceWith(range.start, range.end, node)
      const { from, to } = state.selection
      tr.setSelection(TextSelection.create(tr.doc, at + offsetOf(from), at + offsetOf(to)))
      dispatch(tr.scrollIntoView())
    }
    return true
  }

/** Sets the language of the code block holding the selection; an invalid one becomes `''`. */
export const setCodeLanguage =
  (language: unknown): Command =>
  (state, dispatch) => {
    const $from = codeAt(state)
    const type = codeType(state)
    if (!$from || !type) return false
    dispatch?.(
      state.tr.setNodeMarkup($from.before(), null, { language: languageIn(type, language) }),
    )
    return true
  }

/** Turns the code block holding the selection into paragraphs, one per line; one undo step. */
export const codeToParagraphs = (): Command => (state, dispatch) => {
  const $from = codeAt(state)
  const paragraph = state.schema.nodes.paragraph
  if (!$from || !paragraph) return false
  const { schema } = state
  const value = $from.parent.textContent
  const lines = value
    .split('\n')
    .map((line) => paragraph.create(null, line ? schema.text(line) : null))
  if (!$from.node(-1).canReplace($from.index(-1), $from.indexAfter(-1), Fragment.from(lines))) {
    return false
  }
  if (dispatch) {
    const start = $from.before()
    const before = value.slice(0, $from.parentOffset).split('\n')
    const line = before.length - 1
    let pos = start + 1 + (before[line]?.length ?? 0)
    for (let index = 0; index < line; index++) pos += lines[index]?.nodeSize ?? 0
    const tr = state.tr.replaceWith(start, $from.after(), lines)
    dispatch(tr.setSelection(TextSelection.create(tr.doc, pos)).scrollIntoView())
  }
  return true
}

/** A newline in code (Enter, Shift-Enter): never a hard break, never a split. */
const newline: Command = (state, dispatch) => {
  if (!codeAt(state)) return false
  dispatch?.(state.tr.insertText('\n').scrollIntoView())
  return true
}

/** The empty caret in a code block, with whether it is at the start or the end; else `null`. */
function caretInCode(state: EditorState) {
  const { $from, empty } = state.selection
  if (!empty || $from.parent.type.name !== NAME) return null
  return {
    $from,
    start: $from.parentOffset === 0,
    end: $from.parentOffset === $from.parent.content.size,
  }
}

/** Inserts an empty paragraph at `pos`, a place in the parent of `$from`'s block, caret in it. */
const paragraphAt =
  (pos: (state: EditorState) => number | null): Command =>
  (state, dispatch) => {
    const paragraph = state.schema.nodes.paragraph
    const at = pos(state)
    if (!paragraph || at === null) return false
    const $at = state.doc.resolve(at)
    if (!$at.parent.canReplaceWith($at.index(), $at.index(), paragraph)) return false
    if (dispatch) {
      const tr = state.tr.insert(at, paragraph.create())
      dispatch(tr.setSelection(TextSelection.create(tr.doc, at + 1)).scrollIntoView())
    }
    return true
  }

/** Enter at the end of a block ending with two newlines: they go, and a paragraph follows. */
const tripleEnter: Command = (state, dispatch) => {
  const caret = caretInCode(state)
  if (!caret?.end || !caret.$from.parent.textContent.endsWith('\n\n')) return false
  const paragraph = state.schema.nodes.paragraph
  const { $from } = caret
  if (
    !paragraph ||
    !$from.node(-1).canReplaceWith($from.indexAfter(-1), $from.indexAfter(-1), paragraph)
  ) {
    return false
  }
  if (dispatch) {
    const at = $from.after() - 2
    const tr = state.tr.delete($from.pos - 2, $from.pos).insert(at, paragraph.create())
    dispatch(tr.setSelection(TextSelection.create(tr.doc, at + 1)).scrollIntoView())
  }
  return true
}

/** ArrowDown at the end of a code block that no textblock follows: a paragraph after it. */
const paragraphAfter = paragraphAt((state) => {
  const caret = caretInCode(state)
  if (!caret?.end) return null
  const after = caret.$from.after()
  return Selection.findFrom(state.doc.resolve(after), 1, true) ? null : after
})

/** ArrowUp at the start of a code block that no textblock precedes: a paragraph before it. */
const paragraphBefore = paragraphAt((state) => {
  const caret = caretInCode(state)
  if (!caret?.start) return null
  const before = caret.$from.before()
  return Selection.findFrom(state.doc.resolve(before), -1, true) ? null : before
})

/** Backspace at the start of a code block: its lines become paragraphs. */
const backspace: Command = (state, dispatch, view) =>
  caretInCode(state)?.start === true && codeToParagraphs()(state, dispatch, view)

/** Enter at the end of a plain paragraph holding only "```lang": it becomes a code block. */
const fenceEnter: Command = (state, dispatch) => {
  const { $from, empty } = state.selection
  const type = codeType(state)
  const block = $from.parent
  const match = FENCE.exec(block.textContent)
  if (!type || !empty || !match || block.type.name !== 'paragraph') return false
  // Only text, and the caret after it: a hard break or an image is not a fence.
  if (block.content.size !== match[0].length || $from.parentOffset !== match[0].length) return false
  if (!$from.node(-1).canReplaceWith($from.index(-1), $from.indexAfter(-1), type)) return false
  if (dispatch) {
    const node = type.create({ language: languageIn(type, match[1]) })
    const tr = state.tr.replaceWith($from.before(), $from.after(), node)
    dispatch(tr.setSelection(TextSelection.create(tr.doc, $from.before() + 1)).scrollIntoView())
  }
  return true
}

/**
 * "```lang " at the start of a paragraph: the paragraph becomes a code block; in a list item's
 * first paragraph, which must stay a paragraph, the code block goes after it in the item.
 */
const fenceRule = (type: NodeType) =>
  new InputRule(/^```([A-Za-z0-9_+#.-]*)\s$/, (state, match, start, end) => {
    const $start = state.doc.resolve(start)
    if ($start.parent.type.name !== 'paragraph') return null
    const language = languageIn(type, match[1])
    const parent = $start.node(-1)
    const index = $start.index(-1)
    const tr = state.tr.delete(start, end)
    const paragraph = tr.doc.nodeAt($start.before())
    if (!paragraph) return null
    if (parent.canReplaceWith(index, index + 1, type)) {
      const value = textOf(paragraph)
      const node = type.create({ language }, value ? state.schema.text(value) : null)
      tr.replaceWith($start.before(), $start.before() + paragraph.nodeSize, node)
      return tr.setSelection(TextSelection.create(tr.doc, $start.before() + 1))
    }
    if (!parent.canReplaceWith(index + 1, index + 1, type)) return null
    const after = $start.before() + paragraph.nodeSize
    tr.insert(after, type.create({ language }))
    return tr.setSelection(TextSelection.create(tr.doc, after + 1))
  })

/** Tab (`more`) or Shift-Tab with `indentWithTab`: two spaces at the caret, or on each touched line. */
const indent =
  (more: boolean): Command =>
  (state, dispatch) => {
    const $from = codeAt(state)
    if (!$from || isBlockMode(state)) return false
    const { $to, empty } = state.selection
    if (more && empty) {
      dispatch?.(state.tr.insertText('  ').scrollIntoView())
      return true
    }
    if (dispatch) {
      const value = $from.parent.textContent
      const start = $from.start()
      const first =
        $from.parentOffset === 0 ? 0 : value.lastIndexOf('\n', $from.parentOffset - 1) + 1
      const lines = [first]
      for (let at = value.indexOf('\n', first); at !== -1 && at < $to.parentOffset; ) {
        lines.push(at + 1)
        at = value.indexOf('\n', at + 1)
      }
      const tr = state.tr
      for (const line of lines.reverse()) {
        if (more) tr.insertText('  ', start + line)
        else {
          const spaces = /^ {1,2}/.exec(value.slice(line))?.[0].length ?? 0
          if (spaces > 0) tr.delete(start + line, start + line + spaces)
        }
      }
      if (tr.docChanged) dispatch(tr.scrollIntoView())
    }
    return true
  }

const CLASS = /(?:^|\s)language-(\S+)/
/** The language a pasted `pre` names: `data-language`, else a `language-*` class on it or its `code`. */
function languageFromDOM(dom: HTMLElement): string {
  const data = dom.getAttribute('data-language')
  if (data !== null) return data
  const code = dom.querySelector('code')
  return (
    CLASS.exec(dom.getAttribute('class') ?? '')?.[1] ??
    CLASS.exec(code?.getAttribute('class') ?? '')?.[1] ??
    ''
  )
}

const LINE_BLOCKS = new Set(['DIV', 'P', 'LI', 'TR', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6'])
const SKIPPED = new Set(['SCRIPT', 'STYLE', 'TEMPLATE'])

/** The text of a pasted `pre`: its text nodes, `br` and block elements as line breaks, no marks. */
function preText(dom: globalThis.Node): string {
  let out = ''
  const walk = (node: globalThis.Node) => {
    if (node.nodeType === 3) out += node.nodeValue ?? ''
    else if (node.nodeName === 'BR') out += '\n'
    else if (node.nodeType === 1 && !SKIPPED.has(node.nodeName)) {
      if (LINE_BLOCKS.has(node.nodeName) && out !== '' && !out.endsWith('\n')) out += '\n'
      node.childNodes.forEach(walk)
    }
  }
  dom.childNodes.forEach(walk)
  return out.replace(/\r\n?/g, '\n')
}

type Writer = {
  write(content?: string): void
  text(value: string, escaped?: boolean): void
  closeBlock(node: Node): void
}

/** A backtick fence one longer than the longest run of three or more inside, the language as info. */
function writeCode(state: Writer, node: Node): void {
  const value = node.textContent
  const runs = (value.match(/`{3,}/g) ?? []).map((run) => run.length + 1)
  const fence = '`'.repeat(Math.max(3, ...runs))
  const language = ownRefusal(node.attrs.language) === null ? String(node.attrs.language) : ''
  state.write(`${fence}${language}\n`)
  state.text(value, false)
  state.write('\n')
  state.write(fence)
  state.closeBlock(node)
}

/** The node view: a group named by the language around the `pre`, whose `code` holds the text. */
function codeView(context: NodeViewContext, strings: Readonly<BlockStrings>) {
  let { node } = context
  const { view } = context
  const document = view.dom.ownerDocument
  const dom = document.createElement('div')
  dom.className = 'belisama-code-view'
  dom.setAttribute('role', 'group')
  const pre = document.createElement('pre')
  pre.className = 'belisama-code'
  pre.setAttribute('spellcheck', 'false')
  pre.setAttribute('translate', 'no')
  const code = document.createElement('code')
  pre.append(code)
  dom.append(pre)
  const show = () => {
    const language = String(node.attrs.language)
    dom.setAttribute('aria-label', strings.codeBlock(language))
    if (language) {
      pre.setAttribute('data-language', language)
      code.className = `language-${language}`
    } else {
      pre.removeAttribute('data-language')
      code.removeAttribute('class')
    }
  }
  // Read-only, a block that scrolls instead of wrapping is a tab stop, so that a keyboard can scroll it.
  const focusable = () => {
    const whiteSpace = document.defaultView?.getComputedStyle(pre).whiteSpace ?? ''
    if (!view.editable && (whiteSpace === 'pre' || whiteSpace === 'nowrap')) {
      pre.setAttribute('tabindex', '0')
    } else pre.removeAttribute('tabindex')
  }
  const observer = new MutationObserver(focusable)
  observer.observe(view.dom, { attributes: true, attributeFilter: ['contenteditable'] })
  queueMicrotask(focusable) // once the view is in the page and styled
  show()
  return {
    dom,
    contentDOM: code,
    update(next: Node) {
      if (next.type !== node.type) return false
      node = next
      show()
      focusable()
      return true
    },
    ignoreMutation: (mutation: { type: string; target: globalThis.Node }) =>
      mutation.type !== 'selection' && !code.contains(mutation.target),
    destroy: () => observer.disconnect(),
  }
}

/** The code block's node definition (ADR 0010, section 3). */
export function codeBlock(options: CodeBlockOptions = {}): NodeDefinition {
  const strings = stringsOf(options.strings)
  const host = options.validate
  /** A foreign language, checked by the pattern and the host; `''` when either refuses it. */
  const languageOf = (raw: unknown): string => {
    if (typeof raw !== 'string' || ownRefusal(raw) !== null) return ''
    try {
      return host?.({ language: raw }) ? '' : raw
    } catch {
      return ''
    }
  }
  const fromToken = {
    block: NAME,
    noCloseToken: true,
    getAttrs: (token: { info?: string }) => ({
      language: languageOf((token.info ?? '').trim().split(/\s+/)[0]),
    }),
  }
  return defineNode({
    name: NAME,
    spec: {
      group: 'block',
      content: 'text*',
      marks: '',
      code: true,
      defining: true,
      attrs: { language: { default: '' } },
      parseDOM: [
        {
          tag: 'pre',
          preserveWhitespace: 'full',
          getAttrs: (dom) => ({ language: languageOf(languageFromDOM(dom)) }),
          getContent: (dom, schema: Schema) => {
            const value = preText(dom)
            return value ? Fragment.from(schema.text(value)) : Fragment.empty
          },
        },
      ],
      toDOM: (node) => {
        const language = String(node.attrs.language)
        return [
          'pre',
          {
            class: 'belisama-code',
            ...(language && { 'data-language': language }),
            spellcheck: 'false',
            translate: 'no',
          },
          ['code', language ? { class: `language-${language}` } : {}, 0],
        ]
      },
    },
    validate: (attrs) => ownRefusal(attrs.language) ?? host?.(attrs) ?? null,
    markdown: { parse: { fence: fromToken, code_block: fromToken }, serialize: writeCode },
    nodeView: (context) => codeView(context, strings),
    inputRules: (type) => [fenceRule(type)],
    commands: {
      setCodeBlock: (language?: unknown) => setCodeBlock(language),
      setCodeLanguage: (language: unknown) => setCodeLanguage(language),
      codeToParagraphs: () => codeToParagraphs(),
    },
    keymap: {
      Enter: (state, dispatch, view) =>
        fenceEnter(state, dispatch, view) ||
        tripleEnter(state, dispatch, view) ||
        newline(state, dispatch, view),
      'Shift-Enter': newline,
      ArrowDown: paragraphAfter,
      ArrowUp: paragraphBefore,
      Backspace: backspace,
      ...(options.indentWithTab && { Tab: indent(true), 'Shift-Tab': indent(false) }),
    },
    slash: [
      {
        id: 'code-block',
        label: strings.slashCodeBlock,
        keywords: ['code', 'pre', 'snippet', 'fence', 'program'],
        icon: 'code',
        command: setCodeBlock(),
        when: (state) => setCodeBlock()(state),
      },
    ],
  })
}
