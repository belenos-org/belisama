// SPDX-License-Identifier: CECILL-C
// Assembles the editor: state, view, the editable area's accessibility and the public surface.
import type { Node, Schema } from 'prosemirror-model'
import { type Command, EditorState, Plugin, TextSelection } from 'prosemirror-state'
import { EditorView, type NodeViewConstructor } from 'prosemirror-view'
import { guardComposition, type Outcome } from './composition.ts'
import type { CommandFactory, Definition, NodeViewFactory } from './definitions.ts'
import { ConfigurationError } from './errors.ts'
import { documentFromJSON, documentToJSON, type NodeJSON } from './json.ts'
import { type MenuState, slashMenu } from './menu.ts'
import { outline } from './outline.ts'
import { isEmptyDocument, placeholderPlugin } from './placeholder.ts'
import { featureKeymaps, hostKeys, hostOwns, type KeyBinding, pluginsOf } from './plugins.ts'
import { register } from './registry.ts'
import { type Runner, runAlone, runCommand, runnerPlugin } from './runner.ts'
import { defaultStrings, type Strings } from './strings.ts'

/** What an editor gives a feature's plugins when it is created. */
export type FeatureContext = {
  readonly schema: Schema
  readonly strings: Readonly<Strings>
  /** The editor's id prefix, for the ids the feature creates. */
  readonly idPrefix: string
  /** Announces a text through the editor's polite live region, or the host's `onAnnounce`. */
  readonly announce: (text: string) => void
  /** The editor's `run` and `can`, for a feature that runs commands by name. */
  readonly run: (name: string, ...args: unknown[]) => Outcome
  readonly can: (name: string, ...args: unknown[]) => boolean
  /** Whether the host's `keymap` binds or frees a key, in prosemirror-keymap's notation. */
  readonly hostKey: (key: string) => boolean
}

/**
 * What an entry point such as `@belisama/core/suggestions` adds to an editor: ProseMirror plugins,
 * made once when the editor is created and kept by `setJSON`, and commands run by `editor.run`.
 */
export type Feature = {
  /** Names the feature in configuration errors. */
  readonly name: string
  readonly plugins?: (context: FeatureContext) => readonly Plugin[]
  /** Commands that `editor.run(name, ...args)` runs; names are unique in the editor. */
  readonly commands?: Readonly<Record<string, CommandFactory>>
  /**
   * Called when `editor.run` queues one of these commands during a composition, with its
   * arguments and the state it was checked on, so that the feature can report that it waits.
   */
  readonly onQueued?: (name: string, args: readonly unknown[], state: EditorState) => void
  /**
   * Keys bound to ProseMirror commands, in prosemirror-keymap's notation. They come after the
   * host's `keymap`, which rebinds or frees them, and before core's own keys; none runs during a
   * composition. When several features bind a key, their commands are tried in `features` order.
   */
  readonly keymap?: Readonly<Record<string, Command>>
}

export type EditorOptions = {
  /** The element that receives the editable area. */
  mount: HTMLElement
  /** Canonical JSON to start from; one empty paragraph when absent. */
  content?: unknown
  /**
   * Whether the writer may change the document; `true` by default. While `false`, nothing that
   * the writer or a command does changes it (`setJSON` still loads a document), and the textbox
   * has `aria-readonly="true"` and stays reachable by Tab.
   */
  editable?: boolean
  /** User-facing texts; English defaults for the missing ones. */
  strings?: Partial<Strings>
  /** Prefix of every id the editor creates; defaults to the mount element's `id`. */
  idPrefix?: string
  /** Called after each transaction that changes the document (not after `setJSON`). */
  onChange?: (editor: Editor) => void
  /**
   * Called once for each state the view takes: after each dispatched transaction (after
   * `onChange`), and after `setJSON` sets its document (an open slash menu's closing is reported
   * first). Not for the initial state, nor after `destroy`. For reading the state (ADR 0008, section 4): a change requested from it is
   * guarded like any other and reported by a nested call.
   */
  onUpdate?: (editor: Editor) => void
  /** Called with the final outcome of each change that was queued (during a composition or its replay). */
  onSettled?: (settled: { name: string; outcome: Outcome }) => void
  /** Node and mark definitions to add after the built-ins, in this order. */
  extensions?: readonly Definition[]
  /** Allowed heading levels: strictly increasing whole numbers from 1 to 6; default `[1, 2, 3]`. */
  headingLevels?: readonly number[]
  /** Schemes that links may use besides http, https and mailto, for example `['tel']`. */
  linkProtocols?: readonly string[]
  /** Schemes that images may use besides http, https and raster `data:`, for example `['blob']`. */
  imageProtocols?: readonly string[]
  /** Node views that replace the definitions' own, by node name. */
  nodeViews?: Readonly<Record<string, NodeViewFactory>>
  /**
   * Called with the slash menu's state each time it changes, for the renderer. It runs while the
   * view updates its state and must not change the editor.
   */
  onMenu?: (state: MenuState) => void
  /** Announces a text politely; without it, the editor creates its own live region. */
  onAnnounce?: (text: string) => void
  /** Plugins and commands of entry points, such as `suggestions()`, in this order. */
  features?: readonly Feature[]
  /**
   * The host's keys, in prosemirror-keymap's notation (`Mod-u`): a command name, a name with its
   * arguments (`['setHeading', 2]`), or `false` to remove core's binding of that key and leave it
   * to the browser and the host. They run before core's keys, after an open slash menu's.
   */
  keymap?: Readonly<Record<string, KeyBinding>>
}

export type Editor = {
  /** The ProseMirror view, for advanced hosts. */
  readonly view: EditorView
  readonly idPrefix: string
  /** A deep copy of the document as canonical JSON. */
  getJSON(): NodeJSON
  /** Replaces the document; not an undoable step. Throws a `DocumentError` for invalid input. */
  setJSON(json: unknown): Outcome
  /**
   * Makes the document editable or read-only (see `EditorOptions.editable`); queued during a
   * composition. Throws a `ConfigurationError` for a value that is not a boolean.
   */
  setEditable(editable: boolean): Outcome
  /**
   * Runs a definition's command with `args`. Refused at once when it does not apply now; queued
   * during a composition. Throws a `ConfigurationError` for an unknown command.
   */
  run(name: string, ...args: unknown[]): Outcome
  /**
   * Whether `run(name, ...args)` would apply now, without changing anything: for the enabled
   * state of a toolbar button. Throws a `ConfigurationError` for an unknown command.
   */
  can(name: string, ...args: unknown[]): boolean
  /**
   * Moves the caret to the start of the heading at `pos` (an `OutlineEntry`'s), focuses the
   * editor and announces the heading politely; also in read-only mode. `refused` when no heading
   * starts at `pos`; queued during a composition, then the same heading by its rank is chosen.
   */
  focusHeading(pos: number): Outcome
  /** The headless slash menu. */
  readonly menu: {
    state(): MenuState
    /** Runs a listed entry in place of `/query`; queued during a composition. */
    select(id: string): Outcome
    /** Closes the menu and leaves the text as it is. */
    close(): void
  }
  /**
   * Removes everything the editor added to the mount element. Afterwards `run`, `setJSON`,
   * `setEditable` and `menu.select` are `refused`, `can` is false and a transaction dispatched to the view is ignored.
   */
  destroy(): void
}

export function createEditor(options: EditorOptions): Editor {
  const idPrefix = options.idPrefix ?? options.mount.id
  if (idPrefix === '') {
    throw new ConfigurationError('give the mount element an id, or pass the idPrefix option')
  }
  checkEditable(options.editable, 'editable')
  let editable = options.editable ?? true
  const strings: Readonly<Strings> = Object.freeze({ ...defaultStrings, ...options.strings })
  for (const [key, value] of Object.entries(defaultStrings)) {
    const given: unknown = strings[key as keyof Strings]
    if (typeof given !== typeof value) {
      throw new ConfigurationError(`strings.${key}: give a ${typeof value}, not ${typeof given}`)
    }
  }
  const registry = register(options.extensions ?? [], options.nodeViews, {
    ...(options.headingLevels && { headingLevels: options.headingLevels }),
    ...(options.linkProtocols && { linkProtocols: options.linkProtocols }),
    ...(options.imageProtocols && { imageProtocols: options.imageProtocols }),
  })
  const { schema, nodeViews, definitions } = registry
  const features = options.features ?? []
  const commands = new Map(registry.commands)
  const owners = new Map<string, Feature>()
  for (const feature of features) {
    for (const [name, factory] of Object.entries(feature.commands ?? {})) {
      if (commands.has(name)) {
        throw new ConfigurationError(`${feature.name}: the command "${name}" is declared twice`)
      }
      commands.set(name, factory)
      owners.set(name, feature)
    }
  }
  const keys = hostKeys(options.keymap, commands)
  const featureKeys = featureKeymaps(features)
  // The live region is made once the content is checked and the view exists (FR-J3).
  let region: HTMLElement | undefined
  const announce = (text: string) => {
    if (options.onAnnounce) options.onAnnounce(text)
    else if (region) region.textContent = text
  }
  const menu = slashMenu({ definitions, strings, idPrefix, onMenu: options.onMenu, announce })
  const runner: Runner = {}
  const context: FeatureContext = {
    schema,
    strings,
    idPrefix,
    announce,
    run: (name, ...args) => editor.run(name, ...args),
    can: (name, ...args) => editor.can(name, ...args),
    hostKey: hostOwns(keys),
  }
  const extra = features.flatMap((feature) => feature.plugins?.(context) ?? [])
  // While read-only, a transaction that changes the document is dropped, whatever dispatched it.
  const readOnly = new Plugin({ filterTransaction: (tr) => editable || !tr.docChanged })
  const plugins = [
    readOnly,
    ...(strings.placeholder === '' ? [] : [placeholderPlugin(strings.placeholder)]),
    ...pluginsOf(schema, definitions, [menu.plugin, ...extra], keys, featureKeys),
    runnerPlugin(runner),
  ]
  const stateFor = (doc?: Node) => EditorState.create({ schema, plugins, ...(doc ? { doc } : {}) })
  const initial = stateFor(
    options.content === undefined ? undefined : documentFromJSON(schema, options.content),
  )

  let destroyed = false
  const view: EditorView = new EditorView(options.mount, {
    state: initial,
    nodeViews: Object.fromEntries(
      Object.entries(nodeViews).map(([name, factory]): [string, NodeViewConstructor] => [
        name,
        (node, view, getPos) =>
          factory({
            node,
            getPos: () => getPos(),
            view,
            strings,
            idPrefix,
            run: (name, command) => runCommand(view, name, command),
          }),
      ]),
    ),
    editable: () => editable,
    attributes: (state) => ({
      class: 'belisama-editor',
      role: 'textbox',
      'aria-multiline': 'true',
      'aria-label': strings.editorLabel,
      // An element that is not contenteditable is no tab stop: a read-only textbox stays one.
      ...(!editable && { 'aria-readonly': 'true', tabindex: '0' }),
      ...(strings.placeholder !== '' &&
        isEmptyDocument(state.doc) && { 'aria-placeholder': strings.placeholder }),
    }),
    dispatchTransaction(transaction) {
      if (destroyed) return
      const { state, transactions } = view.state.applyTransaction(transaction)
      if (transactions.length === 0) return // dropped by a filter, such as the read-only one
      view.updateState(state)
      if (transaction.docChanged) options.onChange?.(editor)
      options.onUpdate?.(editor)
    },
  })

  if (!options.onAnnounce) region = liveRegion(options.mount)
  const guard = guardComposition(view, options.onSettled)
  runner.run = (name, command) => {
    if (!editable || !command(view.state, undefined, view)) return 'refused' // checked again if it waits
    return guard.run(name, () => runAlone(view, command))
  }

  const commandOf = (name: string, args: unknown[]): Command => {
    const factory = commands.get(name) as ((...args: unknown[]) => Command) | undefined
    if (!factory) throw new ConfigurationError(`no command is named ${JSON.stringify(name)}`)
    return factory(...args)
  }

  const editor: Editor = {
    view,
    idPrefix,
    menu: {
      state: () => menu.state(view),
      select(id) {
        if (destroyed || !editable || !menu.state(view).items.some((item) => item.id === id)) {
          return 'refused'
        }
        return guard.run('menu', () => menu.select(view, id)) // the range is mapped meanwhile
      },
      close: () => menu.close(view),
    },
    run(name, ...args) {
      const command = commandOf(name, args)
      if (destroyed || !editable || !command(view.state, undefined, view)) return 'refused' // checked again when a queued change runs
      const outcome = guard.run(name, () => command(view.state, view.dispatch, view))
      if (outcome === 'queued') owners.get(name)?.onQueued?.(name, args, view.state)
      return outcome
    },
    can(name, ...args) {
      const command = commandOf(name, args)
      return !destroyed && editable && command(view.state, undefined, view)
    },
    getJSON: () => documentToJSON(view.state.doc),
    setJSON(json) {
      const doc = documentFromJSON(schema, json) // invalid input is refused at once
      if (destroyed) return 'refused'
      return guard.run('setJSON', () => {
        menu.close(view) // the new state's plugin views never see the old one: close it first
        view.updateState(stateFor(doc))
        options.onUpdate?.(editor)
        return true
      })
    },
    focusHeading(pos) {
      const rank = outline(view.state).findIndex((entry) => entry.pos === pos)
      if (destroyed || rank < 0) return 'refused'
      // A composition may move the heading: it is found again by its rank among the headings.
      return guard.run('focusHeading', () => {
        const entry = outline(view.state)[rank]
        if (!entry) return false
        const selection = TextSelection.create(view.state.doc, entry.pos + 1)
        view.dispatch(view.state.tr.setSelection(selection).scrollIntoView())
        view.focus()
        announce(strings.headingFocused(entry.level, entry.text))
        return true
      })
    },
    setEditable(value) {
      checkEditable(value, 'setEditable')
      if (destroyed) return 'refused'
      return guard.run('setEditable', () => {
        if (value === editable) return true
        if (!value) menu.close(view)
        editable = value
        view.setProps({}) // reads `editable` and the attributes again
        options.onUpdate?.(editor)
        return true
      })
    },
    destroy() {
      destroyed = true
      runner.run = undefined
      guard.destroy()
      view.destroy()
      region?.remove()
    },
  }
  return editor
}

function checkEditable(value: unknown, where: string): void {
  if (value !== undefined && typeof value !== 'boolean') {
    throw new ConfigurationError(`${where}: give a boolean, not ${typeof value}`)
  }
}

/** A visually hidden polite live region after the editable area (ADR 0003, section 6). */
function liveRegion(mount: HTMLElement): HTMLElement {
  const region = mount.ownerDocument.createElement('div')
  region.setAttribute('aria-live', 'polite')
  region.className = 'belisama-live'
  // Set through the CSSOM, which a Content-Security-Policy without 'unsafe-inline' allows.
  Object.assign(region.style, {
    position: 'absolute',
    width: '1px',
    height: '1px',
    margin: '-1px',
    padding: '0',
    border: '0',
    overflow: 'hidden',
    clipPath: 'inset(50%)',
    whiteSpace: 'nowrap',
  })
  mount.append(region)
  return region
}
