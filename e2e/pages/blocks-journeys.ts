// SPDX-License-Identifier: CECILL-C
// The end-to-end page of the block journeys (M6-T8): a host of core and blocks, through their
// public entries, with what a newsroom's host would add around the editor to act on blocks
// (ADR 0009): buttons that run the block commands, a block handle and an actions menu rendered
// from core's headless states, a selection toolbar, and a fake file port that uploads nothing.
// `e2e.mount(setup)` recreates the editor with a journey's options; `e2e.missing()` names the parts
// of M6's second lot (M6-T9 to M6-T15) that core does not provide yet, so that a journey that needs
// one fails for that reason and no other.
//
// The entries `@belisama/core/block-actions` and `@belisama/core/files` do not exist before
// M6-T11 and M6-T15. Until then, e2e/pages/tsconfig.json maps each of them to its file in
// packages/core/dist/ and, when that file does not exist, to lib/absent-entry.ts, an empty module:
// TypeScript and Bun's bundler both take the first path of the list that exists. So the page
// builds and type-checks before and after each entry lands, and is never changed for it; it
// reads both entries through the types of ADR 0009 below, and detects what they provide.
import { blocks } from '@belisama/blocks'
import type { Editor, EditorOptions, Feature, KeyBinding, NodeJSON } from '@belisama/core'
import * as core from '@belisama/core'
import * as blockActionsModule from '@belisama/core/block-actions'
import * as filesModule from '@belisama/core/files'
import { helpers, recordAnnouncements } from './lib/host.ts'

type State = Editor['view']['state']
type Transaction = State['tr']
/** A ProseMirror command, as a feature's `keymap` takes it (ADR 0009, section 3). */
type Command = (state: State, dispatch?: (tr: Transaction) => void) => boolean
/** Attributes that core computes for a host's element: a value of `null`, `undefined` or `false` removes one. */
type Attributes = Readonly<Record<string, unknown>>
type Box = {
  readonly top: number
  readonly left: number
  readonly bottom: number
  readonly right: number
}

/** ADR 0009, section 5. */
type HandleState = {
  readonly index: number
  readonly count: number
  readonly rect: Box
  readonly canMoveUp: boolean
  readonly canMoveDown: boolean
  readonly attributes: Attributes
}
/** ADR 0009, section 4. */
type MenuItemState = {
  readonly id: string
  readonly label: string
  readonly disabled: boolean
  readonly attributes: Attributes
}
type MenuState = {
  readonly open: boolean
  readonly index: number
  readonly count: number
  readonly items: readonly MenuItemState[]
  readonly attributes: Attributes
}
type Controller = {
  open(index?: number): unknown
  state(): MenuState
  select(id?: string): unknown
  close(): void
  keydown(event: KeyboardEvent): boolean
  startDrag(event: DragEvent): void
  endDrag(): void
}
type BlockActionsEntry = {
  blockActionsFeature(options?: {
    readonly onHandle?: (state: HandleState | null) => void
    readonly onMenu?: (state: MenuState) => void
    readonly schedule?: (run: () => void) => void
  }): Feature
  blockActions(editor: Editor): Controller
}
/** ADR 0009, section 7. */
type FilesEntry = {
  filesFeature(options: {
    readonly accept: readonly string[]
    readonly maxSize?: number
    readonly onFiles: (
      files: readonly File[],
      context: { readonly source: 'drop' | 'paste'; readonly signal: AbortSignal },
    ) => Promise<NodeJSON[]>
  }): Feature
}
/** ADR 0009, section 6. */
type SelectionInfo = {
  readonly empty: boolean
  readonly from: number
  readonly to: number
  readonly rect: Box | null
  readonly marks: readonly unknown[]
  readonly link: string | null
}

const blockActionsEntry = { ...blockActionsModule } as unknown as Partial<BlockActionsEntry>
const filesEntry = { ...filesModule } as unknown as Partial<FilesEntry>
const selectionInfo = ({ ...core } as unknown as Record<string, unknown>).selectionInfo as
  | ((editor: Editor) => SelectionInfo)
  | undefined

/** What a journey sets up: JSON-serialisable, so that the tests can send it. */
type Setup = {
  readonly content?: NodeJSON
  readonly editable?: boolean
  readonly keymap?: Readonly<Record<string, KeyBinding>>
  /** The page's own feature, which binds Mod-Shift-y to type a star (M6-T9). */
  readonly stamp?: boolean
  /** `blockActionsFeature` with the host's handle and menu (M6-T11 to M6-T14). */
  readonly blockActions?: boolean
  /** `filesFeature` with the fake port (M6-T15). */
  readonly files?: boolean
}

const mountPoint = document.getElementById('article') as HTMLElement
const handle = document.querySelector('.host-handle') as HTMLButtonElement
const menu = document.querySelector('.host-menu') as HTMLElement
const toolbar = document.querySelector('.host-toolbar') as HTMLElement
const bold = document.getElementById('bold') as HTMLButtonElement
const italic = document.getElementById('italic') as HTMLButtonElement
// The gutter where the host puts its handle, at the inline start of the article.
mountPoint.style.marginInlineStart = '64px'
mountPoint.style.maxWidth = '480px'

let editor: Editor | undefined
let controller: Controller | undefined
let handleState: HandleState | null = null
let menuStates: MenuState[] = []
let lastInfo: SelectionInfo | undefined

/** Sets the attributes core computed on a host's element. */
function apply(element: HTMLElement, attributes: Attributes): void {
  for (const [name, value] of Object.entries(attributes)) {
    if (value === null || value === undefined || value === false) element.removeAttribute(name)
    else element.setAttribute(name, String(value))
  }
}
/** Places a host's element at a point of the page. */
function place(element: HTMLElement, left: number, top: number): void {
  element.style.position = 'absolute'
  element.style.left = `${left + scrollX}px`
  element.style.top = `${top + scrollY}px`
}

/** The handle, in the gutter beside its block; a click opens the actions menu on that block. */
function renderHandle(state: HandleState | null): void {
  handleState = state
  handle.hidden = state === null
  if (state === null) return
  apply(handle, state.attributes)
  place(handle, state.rect.left - 40, state.rect.top)
}
handle.addEventListener('click', () => controller?.open(handleState?.index))
handle.addEventListener('dragstart', (event) => controller?.startDrag(event))
handle.addEventListener('dragend', () => controller?.endDrag())

/** The actions menu: its items, then the focus on the active one, as the APG menu button does. */
function renderMenu(state: MenuState): void {
  menuStates.push(state)
  if (!state.open) {
    menu.hidden = true
    menu.replaceChildren()
    return
  }
  apply(menu, state.attributes)
  const items = state.items.map((item) => {
    const element = document.createElement('div')
    apply(element, item.attributes)
    element.textContent = item.label
    element.addEventListener('click', () => controller?.select(item.id))
    return element
  })
  menu.replaceChildren(...items)
  menu.hidden = false
  const box = handleState?.rect ?? mountPoint.getBoundingClientRect()
  place(menu, box.left, box.bottom)
  // After the view's update, as a framework's next tick would.
  queueMicrotask(() => (menu.querySelector('[tabindex="0"]') as HTMLElement | null)?.focus())
}
menu.addEventListener('keydown', (event) => {
  if (controller?.keydown(event)) event.preventDefault()
})

/** The selection toolbar: shown on a range, with the state of its marks. */
function renderToolbar(): void {
  if (!editor || !selectionInfo) return
  const info = selectionInfo(editor)
  lastInfo = info
  toolbar.hidden = info.empty || info.rect === null
  if (toolbar.hidden || info.rect === null) return
  const names = markNames(info.marks)
  bold.setAttribute('aria-pressed', String(names.includes('strong')))
  italic.setAttribute('aria-pressed', String(names.includes('em')))
  place(toolbar, info.rect.left, info.rect.top - 40)
}
/** The names of marks, given as names, as JSON or as ProseMirror marks. */
function markNames(marks: readonly unknown[]): string[] {
  return marks.map((mark) => {
    if (typeof mark === 'string') return mark
    const type = (mark as { type?: unknown }).type
    return typeof type === 'string' ? type : String((type as { name?: unknown })?.name)
  })
}
// The host hides its toolbar when the focus leaves the editor (ADR 0009, section 6).
mountPoint.addEventListener('focusout', (event) => {
  if (!toolbar.contains(event.relatedTarget as Node | null)) toolbar.hidden = true
})
bold.addEventListener('click', () => editor?.run('toggleStrong'))
italic.addEventListener('click', () => editor?.run('toggleEm'))

const BUTTONS: Record<string, string> = {
  'move-up': 'moveBlockUp',
  'move-down': 'moveBlockDown',
  duplicate: 'duplicateBlock',
  delete: 'deleteBlock',
}
const outcomes: string[] = []
for (const [id, command] of Object.entries(BUTTONS)) {
  document.getElementById(id)?.addEventListener('click', () => {
    outcomes.push(`${command}:${editor?.run(command)}`)
  })
}

/** The page's own feature (M6-T9): its key types a star, unless the host rebinds or frees it. */
const star: Command = (state, dispatch) => {
  dispatch?.(state.tr.insertText('★'))
  return true
}
const stampFeature = (): Feature => {
  const feature = { name: 'stamp', keymap: { 'Mod-Shift-y': star } }
  return feature
}

/** The fake file port: records each call and answers when the test releases it. */
const PIXEL =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='
type PortCall = {
  readonly source: string
  readonly files: { readonly name: string; readonly type: string; readonly size: number }[]
  readonly aborted: () => boolean
}
const portCalls: PortCall[] = []
let pending: (() => void)[] = []
const onFiles = (
  files: readonly File[],
  { source, signal }: { readonly source: string; readonly signal: AbortSignal },
): Promise<NodeJSON[]> => {
  portCalls.push({
    source,
    files: files.map(({ name, type, size }) => ({ name, type, size })),
    aborted: () => signal.aborted,
  })
  const figures = files.map((file) => ({
    type: 'figure',
    attrs: { src: PIXEL, alt: file.name, credit: '', width: 1, height: 1 },
  }))
  return new Promise((resolve) => pending.push(() => resolve(figures)))
}
/** Answers the port's pending calls. */
function release(): number {
  const answered = pending.length
  for (const answer of pending.splice(0)) answer()
  return answered
}

/** Recreates the editor with a journey's options; the message of the error it throws, if any. */
function mount(setup: Setup = {}): string {
  // Optional: the controller has no menu before M6-T13.
  ;(controller as Partial<Controller> | undefined)?.close?.()
  editor?.destroy()
  editor = undefined
  controller = undefined
  renderHandle(null)
  menuStates = []
  menu.hidden = true
  toolbar.hidden = true
  lastInfo = undefined
  portCalls.length = 0
  pending = []
  outcomes.length = 0
  const features: Feature[] = []
  if (setup.stamp) features.push(stampFeature())
  if (setup.blockActions && blockActionsEntry.blockActionsFeature) {
    features.push(
      blockActionsEntry.blockActionsFeature({ onHandle: renderHandle, onMenu: renderMenu }),
    )
  }
  if (setup.files && filesEntry.filesFeature) {
    features.push(filesEntry.filesFeature({ accept: ['image/*'], maxSize: 1_000_000, onFiles }))
  }
  const options: EditorOptions = {
    mount: mountPoint,
    extensions: blocks(),
    features,
    ...(setup.content && { content: setup.content }),
    ...(setup.editable !== undefined && { editable: setup.editable }),
    ...(setup.keymap && { keymap: setup.keymap }),
    onUpdate: renderToolbar,
  }
  try {
    editor = core.createEditor(options)
    if (setup.blockActions && blockActionsEntry.blockActions) {
      controller = blockActionsEntry.blockActions(editor)
    }
  } catch (error) {
    return error instanceof Error ? `${error.name}: ${error.message}` : String(error)
  }
  const announced = recordAnnouncements(mountPoint)
  renderToolbar()
  Object.assign(e2e, { editor, view: editor.view, controller, announced, ...helpers(editor) })
  return 'ok'
}

// What `missing()` probes with: an editor outside the viewport, focused while it is probed.
const MOD = /Mac|iP(hone|[oa]d)/.test(navigator.platform) ? { metaKey: true } : { ctrlKey: true }
const paragraphs = (...texts: string[]): NodeJSON => ({
  type: 'doc',
  content: texts.map((text) => ({ type: 'paragraph', content: [{ type: 'text', text }] })),
})
const press = (target: Editor, key: string, modifiers: KeyboardEventInit = {}): void => {
  target.view.dom.dispatchEvent(
    new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...modifiers }),
  )
}
/** Whether `check` holds on a probe editor made with `features`; false when anything throws. */
function probe(features: readonly Feature[], check: (probed: Editor) => boolean): boolean {
  const aside = document.createElement('div')
  aside.id = 'probe' // createEditor needs an id prefix
  aside.style.position = 'fixed'
  aside.style.left = '-10000px'
  aside.style.top = '0'
  aside.style.width = '400px'
  document.body.append(aside)
  let probed: Editor | undefined
  try {
    probed = core.createEditor({ mount: aside, content: paragraphs('b', 'a'), features })
    probed.view.focus()
    return check(probed)
  } catch {
    return false
  } finally {
    probed?.destroy()
    aside.remove()
  }
}
const textOf = (probed: Editor): string =>
  probed.view.state.doc.textBetween(0, probed.view.state.doc.content.size, '|')

/** The parts of M6's second lot that core does not provide yet, each named after its task's part. */
function missing(): string[] {
  const absent: string[] = []
  // M6-T9: a feature's `keymap` is bound.
  let hit = false
  const keyed = { name: 'probe-keys', keymap: { F7: () => (hit = true) } }
  const bound = (probed: Editor) => {
    press(probed, 'F7')
    return hit
  }
  if (!probe([keyed], bound)) absent.push('featureKeymap')
  // M6-T10.
  if (typeof selectionInfo !== 'function') absent.push('selectionInfo')
  // M6-T11 to M6-T14, in the block-actions entry.
  const { blockActionsFeature, blockActions } = blockActionsEntry
  if (typeof blockActionsFeature !== 'function' || typeof blockActions !== 'function') {
    absent.push('blockCommands', 'blockKeys', 'actionsMenu', 'blockDrag')
  } else {
    // `can` throws a ConfigurationError for a command that no definition or feature declares.
    const commands: [string, ...unknown[]][] = [
      ['selectBlock'],
      ['moveBlockUp'],
      ['moveBlockDown'],
      ['moveBlockTo', 0],
      ['duplicateBlock'],
      ['deleteBlock'],
    ]
    const known = (probed: Editor) => {
      for (const [name, ...args] of commands) probed.can(name, ...args)
      return true
    }
    if (!probe([blockActionsFeature()], known)) absent.push('blockCommands')
    // M6-T12: Escape enters block mode on the first block, then Mod-Shift-ArrowDown moves it.
    const moves = (probed: Editor) => {
      press(probed, 'Escape')
      press(probed, 'ArrowDown', { ...MOD, shiftKey: true })
      return textOf(probed) === 'a|b'
    }
    if (!probe([blockActionsFeature()], moves)) absent.push('blockKeys')
    // M6-T13: Shift-F10 opens the actions menu.
    let opened = false
    const onMenu = (state: MenuState) => {
      opened ||= state.open
    }
    const opens = (probed: Editor) => {
      press(probed, 'F10', { shiftKey: true })
      blockActions(probed).close()
      return opened
    }
    if (!probe([blockActionsFeature({ onMenu })], opens)) absent.push('actionsMenu')
    // M6-T14: a drag started from the handle is the view's drag.
    const schedule = (run: () => void) => run()
    const drags = (probed: Editor) => {
      const actions = blockActions(probed)
      probed.view.dispatch(probed.view.state.tr)
      actions.startDrag(
        new DragEvent('dragstart', { dataTransfer: new DataTransfer(), cancelable: true }),
      )
      const started = probed.view.dragging !== null
      actions.endDrag()
      return started
    }
    if (!probe([blockActionsFeature({ schedule })], drags)) absent.push('blockDrag')
  }
  // M6-T15.
  if (typeof filesEntry.filesFeature !== 'function') absent.push('filesPort')
  return absent
}

/** The DOM of the top-level block at `index`. */
function blockElement(index: number): HTMLElement {
  if (!editor) throw new Error('no editor')
  const { doc } = editor.view.state
  if (index < 0 || index >= doc.childCount) throw new Error(`no block ${index}`)
  let pos = 0
  for (let i = 0; i < index; i++) pos += doc.child(i).nodeSize
  return editor.view.nodeDOM(pos) as HTMLElement
}
/** A box as plain JSON. */
const boxOf = ({ top, left, bottom, right }: Box) => ({ top, left, bottom, right })
/** The box of the top-level block at `index`, in the viewport. */
const blockBox = (index: number) => boxOf(blockElement(index).getBoundingClientRect())
/** The box of the browser's selection, in the viewport. */
const selectionBox = () => boxOf(getSelection()?.getRangeAt(0).getBoundingClientRect() as Box)
/** The indices of the blocks that carry a class. */
const blocksWith = (name: string): number[] => {
  const count = editor?.view.state.doc.childCount ?? 0
  return [...Array(count).keys()].filter((index) => blockElement(index).classList.contains(name))
}
/** How many resources the page has requested so far; `data:` URLs are read in the page. */
const requests = () =>
  performance.getEntriesByType('resource').filter(({ name }) => !name.startsWith('data:')).length

/** The end of the last textblock's text. */
function end(): number {
  let position = 0
  editor?.view.state.doc.descendants((node, pos) => {
    if (node.isTextblock) position = pos + 1 + node.content.size
    return true
  })
  return position
}

const e2e: Record<string, unknown> = {
  mount,
  missing,
  end,
  release,
  portCalls,
  outcomes,
  blockElement,
  blockBox,
  selectionBox,
  blocksWith,
  requests,
  menu,
  toolbar,
  handle,
  menuStates: () => menuStates,
  info: () =>
    lastInfo === undefined
      ? null
      : {
          ...lastInfo,
          rect: lastInfo.rect && boxOf(lastInfo.rect),
          marks: markNames(lastInfo.marks),
        },
  handleState: () => handleState,
}
Object.assign(window, { e2e })
mount()
