// SPDX-License-Identifier: CECILL-C
// The built-in definitions (ADR 0003, sections 2 and 3), made with the public API only. `doc` and
// `text` are the fixed frame of every schema, not definitions: their names are reserved.
import { setBlockType, toggleMark, wrapIn } from 'prosemirror-commands'
import { InputRule, textblockTypeInputRule, wrappingInputRule } from 'prosemirror-inputrules'
import { Fragment, type MarkType, type NodeType } from 'prosemirror-model'
import {
  bulletList as bulletListSpec,
  liftListItem,
  orderedList as orderedListSpec,
  sinkListItem,
  splitListItem,
  wrapInList,
} from 'prosemirror-schema-list'
import { type Command, type EditorState, TextSelection } from 'prosemirror-state'
import { liftTarget } from 'prosemirror-transform'
import {
  type Definition,
  defineMark,
  defineNode,
  insertNode,
  type MarkDefinition,
  type NodeDefinition,
} from './definitions.ts'
import { ConfigurationError } from './errors.ts'
import { inList, outsideIsolating } from './isolating.ts'
import { type LinkCheck, linkCheck } from './urls.ts'

/** The schema options of `createEditor` that shape the built-in definitions. */
export type SchemaOptions = {
  /** Allowed heading levels: strictly increasing whole numbers from 1 to 6; default `[1, 2, 3]`. */
  readonly headingLevels?: readonly number[]
  /** Schemes that links may use besides http, https and mailto, for example `['tel']`. */
  readonly linkProtocols?: readonly string[]
  /** Schemes that images may use besides http, https and raster `data:`, for example `['blob']`. */
  readonly imageProtocols?: readonly string[]
}

/** The names that no extension may take besides the built-in definitions: the frame. */
export const RESERVED = ['doc', 'text']

/** Runs `make` on a node type of the state's schema, or refuses when the schema lacks it. */
const onNode =
  (name: string, make: (type: NodeType) => Command): Command =>
  (state, dispatch, view) => {
    const type = state.schema.nodes[name]
    return type ? make(type)(state, dispatch, view) : false
  }

const onMark =
  (name: string, make: (type: MarkType) => Command): Command =>
  (state, dispatch, view) => {
    const type = state.schema.marks[name]
    return type ? make(type)(state, dispatch, view) : false
  }

/** `setBlockType`, refused when the selection touches an isolating textblock (ADR 0004, §5). */
const setTextblock = (type: NodeType, attrs?: Record<string, unknown>): Command =>
  outsideIsolating(setBlockType(type, attrs))

/**
 * For a slash entry: `command`, or done with no change when the selected textblocks already have
 * this type and these attributes, so that choosing it only removes `/query` (MC-2, 2026-12-04).
 */
const orAlready =
  (name: string, attrs: Record<string, unknown> | undefined, command: Command): Command =>
  (state, dispatch, view) => {
    const type = state.schema.nodes[name]
    const { $from, $to } = state.selection
    if (!type || !$from.parent.hasMarkup(type, attrs) || !$to.parent.hasMarkup(type, attrs))
      return command(state, dispatch, view)
    dispatch?.(state.tr)
    return true
  }

/** The closest ancestor of the selection whose type is one of `names`, with its position. */
function ancestor(state: EditorState, names: readonly string[]) {
  const { $from } = state.selection
  for (let depth = $from.depth; depth > 0; depth--) {
    const node = $from.node(depth)
    if (names.includes(node.type.name)) return { node, pos: $from.before(depth) }
  }
  return null
}

const paragraph = defineNode({
  name: 'paragraph',
  spec: { content: 'inline*', group: 'block', parseDOM: [{ tag: 'p' }], toDOM: () => ['p', 0] },
  markdown: { commonmark: 'paragraph' },
  commands: { setParagraph: () => onNode('paragraph', (type) => setTextblock(type)) },
  keymap: { 'Mod-Alt-0': onNode('paragraph', (type) => setTextblock(type)) },
  slash: [
    {
      id: 'paragraph',
      label: (strings) => strings.slashParagraph,
      keywords: ['paragraph', 'text'],
      icon: 'paragraph',
      command: orAlready(
        'paragraph',
        undefined,
        onNode('paragraph', (type) => setBlockType(type)),
      ),
    },
  ],
})

function checkLevels(levels: readonly number[]) {
  const valid =
    Array.isArray(levels) &&
    levels.length > 0 &&
    levels.every(
      (level, index) =>
        Number.isInteger(level) &&
        level >= 1 &&
        level <= 6 &&
        (index === 0 || level > (levels[index - 1] ?? 0)),
    )
  if (!valid) {
    throw new ConfigurationError(
      `headingLevels: give strictly increasing whole numbers from 1 to 6, not ${JSON.stringify(levels)}`,
    )
  }
}

function heading(levels: readonly number[]): NodeDefinition {
  const deepest = levels[levels.length - 1] ?? 1
  /** Pasted levels go to the nearest allowed level that is not shallower, else to the deepest. */
  const allowed = (level: number) => levels.find((l) => l >= level) ?? deepest
  const setHeading = (level: unknown): Command =>
    onNode('heading', (type) =>
      typeof level === 'number' && levels.includes(level)
        ? setTextblock(type, { level })
        : () => false,
    )
  return defineNode({
    name: 'heading',
    spec: {
      attrs: { level: { default: levels[0] } },
      content: 'inline*',
      group: 'block',
      defining: true,
      parseDOM: [1, 2, 3, 4, 5, 6].map((level) => ({
        tag: `h${level}`,
        attrs: { level: allowed(level) },
      })),
      toDOM: (node) => [`h${node.attrs.level}`, 0],
    },
    markdown: { commonmark: 'heading' },
    validate: ({ level }) =>
      typeof level === 'number' && levels.includes(level)
        ? null
        : `level must be one of ${levels.join(', ')}`,
    commands: { setHeading: (level: number) => setHeading(level) },
    keymap: Object.fromEntries(levels.map((level) => [`Mod-Alt-${level}`, setHeading(level)])),
    slash: levels.map((level) => ({
      id: `heading-${level}`,
      label: (strings) => strings.slashHeading(level),
      keywords: ['heading', 'title', `h${level}`],
      icon: `heading-${level}`,
      command: orAlready('heading', { level }, setHeading(level)),
    })),
    inputRules: (type) =>
      levels.map((level) =>
        textblockTypeInputRule(new RegExp(`^#{${level}}\\s$`), type, { level }),
      ),
  })
}

/** Lifts the selected blocks out of their closest quote, or wraps them in a new one. */
const toggleBlockquote: Command = (state, dispatch) => {
  const type = state.schema.nodes.blockquote
  if (!type) return false
  const { $from, $to } = state.selection
  const range = $from.blockRange($to, (node) => node.type === type)
  if (!range) return wrapIn(type)(state, dispatch)
  const target = liftTarget(range)
  if (target === null) return false
  dispatch?.(state.tr.lift(range, target).scrollIntoView())
  return true
}

const blockquote = defineNode({
  name: 'blockquote',
  spec: {
    content: 'block+',
    group: 'block',
    defining: true,
    parseDOM: [{ tag: 'blockquote' }],
    toDOM: () => ['blockquote', 0],
  },
  markdown: { commonmark: 'blockquote' },
  commands: { toggleBlockquote: () => toggleBlockquote },
  keymap: { 'Mod-Shift-b': toggleBlockquote },
  slash: [
    {
      id: 'blockquote',
      label: (strings) => strings.slashBlockquote,
      keywords: ['quote', 'blockquote', 'citation'],
      icon: 'blockquote',
      command: toggleBlockquote,
    },
  ],
  inputRules: (type) => [wrappingInputRule(/^\s*>\s$/, type)],
})

const LISTS = ['bullet_list', 'ordered_list']

/** Wraps in the list `name`, lifts out of it, or turns the other kind of list into it. */
const toggleList = (name: string): Command =>
  inList((state, dispatch) => {
    const list = ancestor(state, LISTS)
    const type = state.schema.nodes[name]
    const item = state.schema.nodes.list_item
    if (!type || !item) return false
    if (!list) return wrapInList(type)(state, dispatch)
    if (list.node.type === type) return liftListItem(item)(state, dispatch)
    dispatch?.(state.tr.setNodeMarkup(list.pos, type))
    return true
  })

const bulletList = defineNode({
  name: 'bullet_list',
  spec: { ...bulletListSpec, content: 'list_item+', group: 'block' },
  markdown: { commonmark: 'bullet_list' },
  commands: { toggleBulletList: () => toggleList('bullet_list') },
  keymap: { 'Mod-Shift-8': toggleList('bullet_list') },
  slash: [
    {
      id: 'bullet-list',
      label: (strings) => strings.slashBulletList,
      keywords: ['bullet', 'list', 'unordered'],
      icon: 'bullet-list',
      command: toggleList('bullet_list'),
    },
  ],
  inputRules: (type) => [wrappingInputRule(/^\s*[-+*]\s$/, type)],
})

const orderedList = defineNode({
  name: 'ordered_list',
  spec: {
    ...orderedListSpec,
    parseDOM: [
      {
        tag: 'ol',
        getAttrs: (dom) => {
          // Browsers count from 1 when start is missing, empty or not a whole number.
          const start = dom.getAttribute('start')?.trim() ?? ''
          return { order: /^\d+$/.test(start) ? Number(start) : 1 }
        },
      },
    ],
    content: 'list_item+',
    group: 'block',
  },
  markdown: { commonmark: 'ordered_list' },
  validate: ({ order }) =>
    Number.isInteger(order) && (order as number) >= 0
      ? null
      : 'order must be a whole number from 0',
  commands: { toggleOrderedList: () => toggleList('ordered_list') },
  keymap: { 'Mod-Shift-7': toggleList('ordered_list') },
  slash: [
    {
      id: 'ordered-list',
      label: (strings) => strings.slashOrderedList,
      keywords: ['numbered', 'ordered', 'list'],
      icon: 'ordered-list',
      command: toggleList('ordered_list'),
    },
  ],
  inputRules: (type) => [
    wrappingInputRule(
      /^(\d+)\.\s$/,
      type,
      (match) => ({ order: Number(match[1]) }),
      (match, node) => node.childCount + node.attrs.order === Number(match[1]),
    ),
  ],
})

/**
 * The state of a task item, from `data-checked` or from a leading checkbox, as GitHub writes it
 * (ADR 0010, section 4); `false` for a plain item.
 */
const taskState = (dom: HTMLElement) => {
  const box = dom.firstElementChild
  if (dom.hasAttribute('data-checked')) return { checked: dom.dataset.checked === 'true' }
  return box?.matches('input[type=checkbox]') ? { checked: box.hasAttribute('checked') } : false
}

const listItem = defineNode({
  name: 'list_item',
  spec: {
    // `checked`: null for a plain item, a boolean for a task (ADR 0010, section 2 point 6).
    attrs: { checked: { default: null } },
    content: 'paragraph block*',
    defining: true,
    parseDOM: [{ tag: 'li', getAttrs: taskState, priority: 51 }, { tag: 'li' }],
    toDOM: ({ attrs: { checked }, firstChild }) =>
      checked === null
        ? ['li', 0]
        : [
            'li',
            { 'data-checked': String(checked) },
            [
              'span',
              { contenteditable: 'false', class: 'belisama-task' },
              [
                'input',
                // Named by its first paragraph where ./tasks does not name it (WCAG 4.1.2).
                {
                  type: 'checkbox',
                  disabled: '',
                  ...(checked && { checked: '' }),
                  ...(firstChild?.textContent && { 'aria-label': firstChild.textContent }),
                },
              ],
            ],
            ['div', 0],
          ],
  },
  markdown: { commonmark: 'list_item' },
  validate: ({ checked }) =>
    checked === null || typeof checked === 'boolean' ? null : 'checked must be null or a boolean',
  commands: {
    sinkListItem: () => inList(onNode('list_item', sinkListItem)),
    liftListItem: () => inList(onNode('list_item', liftListItem)),
  },
  keymap: {
    // A task splits into an unchecked task, a plain item into a plain item.
    Enter: inList(
      onNode('list_item', (type) => (state, dispatch) => {
        const checked = state.selection.$from.node(-1)?.attrs.checked
        return splitListItem(type, { checked: checked == null ? null : false })(state, dispatch)
      }),
    ),
    Tab: inList(onNode('list_item', sinkListItem)),
    'Shift-Tab': inList(onNode('list_item', liftListItem)),
  },
})

/** `---` alone in a paragraph becomes a rule followed by an empty paragraph. */
const ruleInput = (type: NodeType) =>
  new InputRule(/^---$/, (state, _match, start, end) => {
    const $start = state.doc.resolve(start)
    const block = $start.parent
    if (block.type.name !== 'paragraph' || block.content.size !== end - start) return null
    const replacement = Fragment.from([type.create(), block.type.create()])
    const index = $start.index(-1)
    if (!$start.node(-1).canReplace(index, index + 1, replacement)) return null
    const tr = state.tr.replaceWith($start.before(), $start.after(), replacement)
    return tr.setSelection(TextSelection.create(tr.doc, $start.before() + 2))
  })

const horizontalRule = defineNode({
  name: 'horizontal_rule',
  spec: { group: 'block', parseDOM: [{ tag: 'hr' }], toDOM: () => ['hr'] },
  markdown: { commonmark: 'horizontal_rule' },
  commands: { insertHorizontalRule: () => insertNode('horizontal_rule') },
  slash: [
    {
      id: 'horizontal-rule',
      label: (strings) => strings.slashHorizontalRule,
      keywords: ['divider', 'horizontal rule', 'separator'],
      icon: 'horizontal-rule',
      command: insertNode('horizontal_rule'),
    },
  ],
  inputRules: (type) => [ruleInput(type)],
})

/** Inserts a hard break where the selection holds inline content, outside code (ADR 0010, §2). */
const insertHardBreak: Command = (state, dispatch) => {
  const type = state.schema.nodes.hard_break
  const { $from } = state.selection
  if (!type || !$from.parent.inlineContent || $from.parent.type.spec.code) return false
  dispatch?.(state.tr.replaceSelectionWith(type.create()).scrollIntoView())
  return true
}

const hardBreak = defineNode({
  name: 'hard_break',
  spec: {
    inline: true,
    group: 'inline',
    selectable: false,
    parseDOM: [{ tag: 'br' }],
    toDOM: () => ['br'],
  },
  markdown: { commonmark: 'hard_break' },
  commands: { insertHardBreak: () => insertHardBreak },
  keymap: { 'Shift-Enter': insertHardBreak, 'Mod-Enter': insertHardBreak },
})

/**
 * The last value a style attribute declares for `property`, lower-cased, without `!important`.
 * Pasted styles are read from the attribute: a Content-Security-Policy without 'unsafe-inline'
 * for styles keeps them out of the CSSOM, where ProseMirror's style rules look (E2E-P2).
 */
const declared = (style: string, property: string): string | undefined => {
  let found: string | undefined
  for (const declaration of style.split(';')) {
    const [name = '', value = ''] = declaration.split(':')
    if (name.trim().toLowerCase() !== property) continue
    found = value
      .replace(/!\s*important\s*$/i, '')
      .trim()
      .toLowerCase()
  }
  return found
}

/**
 * Whether a style attribute sets a weight that is not bold: `normal`, `lighter` or a number below
 * 500 (the `font-weight` style rule reads 500 and above as bold), `!important` or not.
 */
const normalWeight = (style: string): boolean => {
  const weight = declared(style, 'font-weight')
  return (
    weight === 'normal' ||
    weight === 'lighter' ||
    (/^\d+$/.test(weight ?? '') && Number(weight) < 500)
  )
}

/** Whether a style attribute sets a bold weight, as the `font-weight` style rule reads it. */
const boldWeight = (style: string): boolean =>
  /^(bold(er)?|[5-9]\d{2,})$/.test(declared(style, 'font-weight') ?? '')

/** `**text**`-style rule: replaces the delimited text with the same text under the mark. */
function markRule(delimiter: string, type: MarkType): InputRule {
  const d = delimiter.replace(/[*]/g, '\\$&')
  const c = `[^${delimiter[0]}\\s]`
  const pattern = new RegExp(`(?:^|\\s)(${d}(${c}(?:[^${delimiter[0]}]*${c})?)${d})$`)
  const size = delimiter.length
  // Deletes the delimiters and marks what lies between, keeping its inline nodes and marks. The
  // last character of the closing delimiter is being typed: it is not in the document yet.
  return new InputRule(pattern, (state, match, start, end) => {
    const [full, delimited = '', inner = ''] = match
    const from = start + full.indexOf(delimited)
    return state.tr
      .delete(from + size + inner.length, end)
      .delete(from, from + size)
      .addMark(from, from + inner.length, type.create())
      .removeStoredMark(type)
  })
}

/** Whether a mark of `type` may go somewhere between `from` and `to`. */
function markFits(state: EditorState, from: number, to: number, type: MarkType): boolean {
  let fits = false
  state.doc.nodesBetween(from, to, (node) => {
    fits ||= node.inlineContent && node.type.allowsMarkType(type)
    return !fits
  })
  return fits
}

function link(check: LinkCheck): MarkDefinition {
  /** Links the selected text to `href`, replacing any link it had; refused for a disallowed address. */
  const setLink = (href: unknown, title: unknown = null): Command =>
    onMark('link', (type) => (state, dispatch) => {
      const { from, to, empty } = state.selection
      if (empty || !check(href) || !(title === null || typeof title === 'string')) return false
      if (!markFits(state, from, to, type)) return false
      dispatch?.(
        state.tr
          .removeMark(from, to, type)
          .addMark(from, to, type.create({ href, title }))
          .scrollIntoView(),
      )
      return true
    })
  /** Removes the links from the selected text; refused when it holds none. */
  const unsetLink = onMark('link', (type) => (state, dispatch) => {
    const { from, to } = state.selection
    if (!state.doc.rangeHasMark(from, to, type)) return false
    dispatch?.(state.tr.removeMark(from, to, type).scrollIntoView())
    return true
  })
  return defineMark({
    name: 'link',
    spec: {
      attrs: { href: {}, title: { default: null } },
      inclusive: false,
      parseDOM: [
        {
          tag: 'a[href]',
          getAttrs: (dom) => {
            const href = dom.getAttribute('href')
            return check(href) ? { href, title: dom.getAttribute('title') } : false
          },
        },
      ],
      toDOM: (mark) => ['a', { href: mark.attrs.href, title: mark.attrs.title }, 0],
    },
    markdown: { commonmark: 'link' },
    validate: ({ href, title }) => {
      if (!check(href)) return 'href is not an allowed address'
      return title === null || typeof title === 'string' ? null : 'title must be a string or null'
    },
    commands: {
      setLink: (href: string, title?: string | null) => setLink(href, title),
      unsetLink: () => unsetLink,
    },
  })
}

const em = defineMark({
  name: 'em',
  spec: {
    parseDOM: [
      { tag: 'i' },
      { tag: 'em' },
      { style: 'font-style=italic' },
      { style: 'font-style=normal', clearMark: (mark) => mark.type.name === 'em' },
      // The same, read from the attribute when the CSSOM is empty (see `declared`); not consuming,
      // so the element's other rules still apply.
      {
        tag: 'span[style]',
        consuming: false,
        getAttrs: (dom) =>
          declared(dom.getAttribute('style') ?? '', 'font-style') === 'italic' && null,
      },
    ],
    toDOM: () => ['em', 0],
  },
  markdown: { commonmark: 'em' },
  commands: { toggleEm: () => onMark('em', (type) => toggleMark(type)) },
  keymap: { 'Mod-i': onMark('em', (type) => toggleMark(type)) },
  inputRules: (type) => [markRule('*', type), markRule('_', type)],
})

const strong = defineMark({
  name: 'strong',
  spec: {
    parseDOM: [
      { tag: 'strong' },
      // Google Docs wraps a whole paste in <b style="font-weight: normal">: not strong. Read from
      // the attribute: a Content-Security-Policy without 'unsafe-inline' for styles keeps it out of
      // the CSSOM, and `dom.style` is then empty (E2E-P2).
      { tag: 'b', getAttrs: (dom) => !normalWeight(dom.getAttribute('style') ?? '') && null },
      { style: 'font-weight=400', clearMark: (mark) => mark.type.name === 'strong' },
      {
        style: 'font-weight',
        getAttrs: (value) => /^(bold(er)?|[5-9]\d{2,})$/.test(value) && null,
      },
      {
        tag: 'span[style]',
        consuming: false,
        getAttrs: (dom) => boldWeight(dom.getAttribute('style') ?? '') && null,
      },
    ],
    toDOM: () => ['strong', 0],
  },
  markdown: { commonmark: 'strong' },
  commands: { toggleStrong: () => onMark('strong', (type) => toggleMark(type)) },
  keymap: { 'Mod-b': onMark('strong', (type) => toggleMark(type)) },
  inputRules: (type) => [markRule('**', type), markRule('__', type)],
})

const code = defineMark({
  name: 'code',
  spec: { code: true, parseDOM: [{ tag: 'code' }], toDOM: () => ['code', 0] },
  markdown: { commonmark: 'code' },
  commands: { toggleCode: () => onMark('code', (type) => toggleMark(type)) },
  keymap: { 'Mod-e': onMark('code', (type) => toggleMark(type)) },
  inputRules: (type) => [markRule('`', type)],
})

/**
 * The built-in definitions for these schema options, in registration order. Mark order sets how
 * marks nest: a link holds emphasis, which holds strong, which holds code.
 */
export function baseDefinitions(options: SchemaOptions = {}): readonly Definition[] {
  const levels = options.headingLevels ?? [1, 2, 3]
  checkLevels(levels)
  const nodes = [
    paragraph,
    heading(levels),
    blockquote,
    bulletList,
    orderedList,
    listItem,
    horizontalRule,
    hardBreak,
  ]
  const marks: MarkDefinition[] = [link(linkCheck(options.linkProtocols)), em, strong, code]
  return Object.freeze([...nodes, ...marks])
}
