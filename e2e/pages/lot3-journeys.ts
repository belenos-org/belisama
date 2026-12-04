// SPDX-License-Identifier: CECILL-C
// The end-to-end page of lot 3's journeys (M6-T20): a host of core and blocks, through their
// public entries, with every block of ADR 0010 a host can register — `blocks()` (which holds
// `codeBlock` once M6-T23 lands), `tasksFeature()` from `@belisama/core/tasks`, `tables()` from
// `@belisama/core/tables`, `blockActionsFeature()` for block mode, and the Markdown codec of
// `@belisama/core/markdown`. `e2e.mount(setup)` recreates the editor with a journey's document;
// `e2e.missing()` names the parts of lot 3 (M6-T21 to M6-T27) that the packages do not provide
// yet, so that a journey that needs one fails for that reason and no other.
//
// The entries `@belisama/core/tasks` and `@belisama/core/tables` do not exist before M6-T25 and
// M6-T26. Until then, e2e/pages/tsconfig.json maps each of them to its file in
// packages/core/dist/ and, when that file does not exist, to lib/absent-entry.ts, an empty module:
// TypeScript and Bun's bundler both take the first path of the list that exists. So the page
// builds and type-checks before and after each entry lands, and is never changed for it; it
// reads the entries through the types of ADR 0010 below, and a part that is absent is left out
// of the editor.
import { blocks } from '@belisama/blocks'
import type { Definition, Editor, EditorOptions, Feature, NodeJSON } from '@belisama/core'
import * as core from '@belisama/core'
import * as blockActionsModule from '@belisama/core/block-actions'
import { getMarkdown, setMarkdown } from '@belisama/core/markdown'
import * as tablesModule from '@belisama/core/tables'
import * as tasksModule from '@belisama/core/tasks'
import { helpers, recordAnnouncements } from './lib/host.ts'

type State = Editor['view']['state']

/** ADR 0010, section 4. */
type TasksEntry = {
  tasksFeature(options?: {
    readonly onReadOnlyToggle?: (index: number, checked: boolean) => void
  }): Feature
}
/** ADR 0010, section 6. */
type TablesEntry = {
  tables(options?: Record<string, unknown>): {
    readonly definitions: readonly Definition[]
    readonly feature: Feature
  }
}
/** ADR 0009, section 1 (only the feature: block mode lets Tab through, ADR 0010 section 2.5). */
type BlockActionsEntry = { blockActionsFeature(options?: Record<string, unknown>): Feature }

const tasksEntry = { ...tasksModule } as unknown as Partial<TasksEntry>
const tablesEntry = { ...tablesModule } as unknown as Partial<TablesEntry>
const blockActionsEntry = { ...blockActionsModule } as unknown as Partial<BlockActionsEntry>
/** ADR 0010, section 2.5: core's main entry tells whether block mode is on. */
const isBlockMode = ({ ...core } as unknown as Record<string, unknown>).isBlockMode as
  | ((state: State) => boolean)
  | undefined

/** What a journey sets up: JSON-serialisable, so that the tests can send it. */
type Setup = {
  /** The document as JSON; one empty paragraph by default. */
  readonly content?: NodeJSON
  /** The document as Markdown, loaded with `setMarkdown` after the editor is made. */
  readonly markdown?: string
  /** Gives `tasksFeature` the host's `onReadOnlyToggle`, which records its calls. */
  readonly readOnlyHook?: boolean
}

const mountPoint = document.getElementById('article') as HTMLElement
let editor: Editor | undefined
/** The calls of the host's `onReadOnlyToggle`, as `[index, checked]`. */
const readOnlyToggles: [number, boolean][] = []

/** The definitions and features of every part of lot 3 that exists, for one editor. */
function parts(setup: Setup): Pick<EditorOptions, 'extensions' | 'features'> {
  const extensions: Definition[] = [...blocks()]
  const features: Feature[] = []
  if (tasksEntry.tasksFeature) {
    const onReadOnlyToggle = (index: number, checked: boolean) => {
      readOnlyToggles.push([index, checked])
    }
    features.push(tasksEntry.tasksFeature(setup.readOnlyHook ? { onReadOnlyToggle } : {}))
  }
  if (tablesEntry.tables) {
    const made = tablesEntry.tables()
    extensions.push(...made.definitions)
    features.push(made.feature)
  }
  if (blockActionsEntry.blockActionsFeature) {
    features.push(blockActionsEntry.blockActionsFeature())
  }
  return { extensions, features }
}

/** Recreates the editor with a journey's document; the message of the error it throws, if any. */
function mount(setup: Setup = {}): string {
  editor?.destroy()
  editor = undefined
  readOnlyToggles.length = 0
  try {
    editor = core.createEditor({
      mount: mountPoint,
      ...parts(setup),
      ...(setup.content && { content: setup.content }),
    })
    if (setup.markdown !== undefined) {
      const outcome = setMarkdown(editor, setup.markdown)
      if (outcome !== 'done') return `setMarkdown: ${outcome}`
    }
  } catch (error) {
    return error instanceof Error ? `${error.name}: ${error.message}` : String(error)
  }
  const made = editor
  const announced = recordAnnouncements(mountPoint)
  Object.assign(e2e, {
    editor: made,
    view: made.view,
    announced,
    getJSON: () => made.getJSON(),
    getMarkdown: () => getMarkdown(made),
    setMarkdown: (markdown: string) => setMarkdown(made, markdown),
    run: (name: string, ...args: unknown[]) => made.run(name, ...args),
    ...helpers(made),
  })
  return 'ok'
}

/** Whether `check` holds on a probe editor made with `options`; false when anything throws. */
function probe(
  options: () => Pick<EditorOptions, 'extensions' | 'features'>,
  check: (probed: Editor) => boolean,
): boolean {
  const aside = document.createElement('div')
  aside.id = 'probe' // createEditor needs an id or an idPrefix
  aside.style.position = 'fixed'
  aside.style.left = '-10000px'
  aside.style.top = '0'
  aside.style.width = '400px'
  document.body.append(aside)
  let probed: Editor | undefined
  try {
    probed = core.createEditor({ mount: aside, ...options() })
    return check(probed)
  } catch {
    return false
  } finally {
    probed?.destroy()
    aside.remove()
  }
}
/** `can` throws a ConfigurationError for a command that no definition or feature declares. */
const knows =
  (...commands: [string, ...unknown[]][]) =>
  (probed: Editor): boolean => {
    for (const [name, ...args] of commands) probed.can(name, ...args)
    return true
  }

/** The parts of lot 3 that the packages do not provide yet, each named after its task's part. */
function missing(): string[] {
  const absent: string[] = []
  // M6-T23: `blocks()` registers the code block.
  const withBlocks = () => ({ extensions: blocks() })
  if (!probe(withBlocks, (probed) => probed.view.state.schema.nodes.code_block !== undefined)) {
    absent.push('codeBlock')
  }
  // M6-T25 (with M6-T21's `checked` on `list_item`).
  const { tasksFeature } = tasksEntry
  const taskState = (probed: Editor) =>
    'checked' in (probed.view.state.schema.nodes.list_item?.spec.attrs ?? {}) &&
    knows(['toggleTask'], ['setTask'], ['unsetTask'])(probed)
  if (
    typeof tasksFeature !== 'function' ||
    !probe(() => ({ features: [tasksFeature()] }), taskState)
  ) {
    absent.push('tasks')
  }
  // M6-T26 (schema, Markdown, paste) and M6-T27 (editing: commands, keys, slash entries).
  const { tables } = tablesEntry
  if (typeof tables !== 'function') {
    absent.push('tables', 'tableEditing')
  } else {
    const withTables = () => {
      const made = tables()
      return { extensions: made.definitions, features: [made.feature] }
    }
    if (!probe(withTables, (probed) => probed.view.state.schema.nodes.table !== undefined)) {
      absent.push('tables')
    }
    const editing = knows(['insertTable'], ['addRowAfter'], ['goToCell', 1], ['deleteTable'])
    if (!probe(withTables, editing)) absent.push('tableEditing')
  }
  // M6-T21: block mode in core's main entry, which lets Tab through.
  if (typeof isBlockMode !== 'function' || !blockActionsEntry.blockActionsFeature) {
    absent.push('blockModeTab')
  }
  return absent
}

/** The end of the last textblock's text. */
function end(): number {
  let position = 0
  editor?.view.state.doc.descendants((node, pos) => {
    if (node.isTextblock) position = pos + 1 + node.content.size
    return true
  })
  return position
}

/** The names of the top-level blocks. */
const blockTypes = (): string[] => {
  const types: string[] = []
  editor?.view.state.doc.forEach((node) => {
    types.push(node.type.name)
  })
  return types
}

type CellJSON = { readonly type: string; readonly text: string; readonly align: unknown }
/** The first table of the document: each row's type and its cells, or null without a table. */
function table(): { rows: string[]; cells: CellJSON[][] } | null {
  let found: State['doc'] | undefined
  editor?.view.state.doc.descendants((node) => {
    if (found) return false
    if (node.type.name === 'table') found = node
    return !found
  })
  if (!found) return null
  const rows: string[] = []
  const cells: CellJSON[][] = []
  found.forEach((row) => {
    rows.push(row.type.name)
    const line: CellJSON[] = []
    row.forEach((cell) => {
      line.push({ type: cell.type.name, text: cell.textContent, align: cell.attrs.align ?? null })
    })
    cells.push(line)
  })
  return { rows, cells }
}

/** The cell that holds the selection's head, as its row and column in its table; else null. */
function cell(): { row: number; column: number } | null {
  if (!editor) return null
  const { $head } = editor.view.state.selection
  for (let depth = $head.depth; depth > 0; depth--) {
    const name = $head.node(depth).type.name
    if (name === 'table_cell' || name === 'table_header') {
      return { row: $head.index(depth - 2), column: $head.index(depth - 1) }
    }
    // A cell selection's head is before a cell, in its row.
    if (name === 'table_head' || name === 'table_row') {
      return { row: $head.index(depth - 1), column: $head.index(depth) }
    }
  }
  return null
}

/** The text of the textblock that holds the selection's head. */
const caretBlock = (): string | null =>
  editor?.view.state.selection.$head.parent.textContent ?? null

/** The editor's checkboxes, as the writer and assistive technologies meet them. */
const checkboxes = () =>
  [...(editor?.view.dom.querySelectorAll('input[type="checkbox"]') ?? [])].map((element) => {
    const input = element as HTMLInputElement
    return {
      checked: input.checked,
      disabled: input.disabled,
      tabIndex: input.tabIndex,
      label: input.getAttribute('aria-label'),
    }
  })
/** The centre of the checkbox at `index`, in the viewport. */
function checkboxPoint(index: number): { x: number; y: number } {
  const input = editor?.view.dom.querySelectorAll('input[type="checkbox"]')[index]
  if (!input) throw new Error(`no checkbox ${index}`)
  const box = input.getBoundingClientRect()
  return { x: box.left + box.width / 2, y: box.top + box.height / 2 }
}

/** Whether the document is valid: it reloads through `setJSON`'s checks (a new history). */
function valid(): string {
  if (!editor) return 'no editor'
  try {
    editor.view.state.doc.check()
    return String(editor.setJSON(editor.getJSON()))
  } catch (error) {
    return error instanceof Error ? `${error.name}: ${error.message}` : String(error)
  }
}

/** The text of the editor's polite live region. */
const live = (): string => mountPoint.querySelector('.belisama-live')?.textContent ?? ''

const e2e: Record<string, unknown> = {
  mount,
  missing,
  end,
  blockTypes,
  table,
  cell,
  caretBlock,
  checkboxes,
  checkboxPoint,
  valid,
  live,
  readOnlyToggles,
  blockMode: () => (editor && isBlockMode ? isBlockMode(editor.view.state) : false),
}
Object.assign(window, { e2e })
mount()
