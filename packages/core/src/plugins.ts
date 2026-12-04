// SPDX-License-Identifier: CECILL-C
// The editing plugins (ADR 0003, sections 3 and 5): input rules, key bindings filtered during a
// composition, cleaned paste, history and gap cursor. Not imported by the HTML entry.
import { baseKeymap, chainCommands } from 'prosemirror-commands'
import { gapCursor } from 'prosemirror-gapcursor'
import { history, redo, undo } from 'prosemirror-history'
import { type InputRule, inputRules, undoInputRule } from 'prosemirror-inputrules'
import { keydownHandler } from 'prosemirror-keymap'
import type { Schema } from 'prosemirror-model'
import { type Command, type EditorState, Plugin, PluginKey } from 'prosemirror-state'
import type { EditorView } from 'prosemirror-view'
import type { CommandFactory, Definition } from './definitions.ts'
import { ConfigurationError } from './errors.ts'
import { outsideIsolating } from './isolating.ts'
import { cleanPaste } from './paste.ts'

const FRAME_KEYS: Readonly<Record<string, Command>> = {
  'Mod-z': undo,
  'Shift-Mod-z': redo,
  'Mod-y': redo,
  Backspace: undoInputRule,
}

/**
 * The key of block mode's state, owned by `./block-actions` (ADR 0009, section 3): its block's
 * position, or `null` when off. Here so that core's keys can read it (ADR 0010, section 2).
 */
export const BLOCK_MODE = new PluginKey<number | null>('belisama-block-actions')

/** Whether block mode (`./block-actions`) is on in `state`. */
export const isBlockMode = (state: EditorState) => (BLOCK_MODE.getState(state) ?? null) !== null

/** What a host binds a key to: a command name, a name with its arguments, or `false`. */
export type KeyBinding = string | readonly [string, ...unknown[]] | false

/** The host's keymap, checked: commands made from their names, and the keys it frees. */
export type HostKeys = {
  readonly bindings: Readonly<Record<string, Command>>
  readonly freed: readonly string[]
}

/** Checks a key name as prosemirror-keymap reads it. */
function checkKey(where: string, key: string): void {
  try {
    keydownHandler({ [key]: () => true })
  } catch (error) {
    throw new ConfigurationError(`${where}: ${(error as Error).message}`)
  }
}

/**
 * Checks the features' keymaps (ADR 0009, section 3): key names as prosemirror-keymap reads them,
 * and commands; the errors name the feature.
 */
export function featureKeymaps(
  features: readonly {
    readonly name: string
    readonly keymap?: Readonly<Record<string, Command>>
  }[],
): readonly Readonly<Record<string, Command>>[] {
  return features.flatMap(({ name, keymap }) => {
    for (const [key, command] of Object.entries(keymap ?? {})) {
      const where = `${name}: keymap[${JSON.stringify(key)}]`
      checkKey(where, key)
      if (typeof command !== 'function') throw new ConfigurationError(`${where}: give a command`)
    }
    return keymap ? [keymap] : []
  })
}

/** Checks the `keymap` option against the editor's commands and prosemirror-keymap's key names. */
export function hostKeys(
  keymap: Readonly<Record<string, KeyBinding>> | undefined,
  commands: ReadonlyMap<string, CommandFactory>,
): HostKeys {
  const bindings: Record<string, Command> = {}
  const freed: string[] = []
  for (const [key, binding] of Object.entries(keymap ?? {})) {
    const where = `keymap[${JSON.stringify(key)}]`
    checkKey(where, key)
    if (binding === false) {
      freed.push(key)
      continue
    }
    const [name, ...args]: readonly unknown[] =
      typeof binding === 'string' ? [binding] : Array.isArray(binding) ? binding : []
    if (typeof name !== 'string') {
      throw new ConfigurationError(`${where}: give a command name, [name, ...args] or false`)
    }
    const factory = commands.get(name) as ((...args: unknown[]) => Command) | undefined
    if (!factory)
      throw new ConfigurationError(`${where}: no command is named ${JSON.stringify(name)}`)
    bindings[key] = factory(...args)
  }
  return { bindings, freed }
}

/**
 * Whether the host's keymap binds or frees a key given in prosemirror-keymap's notation, matched
 * as a key press would be: `Shift-Mod-d` is `Mod-Shift-d`.
 */
export function hostOwns(host: HostKeys): (key: string) => boolean {
  const owned = [...host.freed, ...Object.keys(host.bindings)]
  const handler = keydownHandler(Object.fromEntries(owned.map((key) => [key, () => true])))
  return (key) => {
    const mac = typeof navigator !== 'undefined' && /Mac|iP(hone|[oa]d)/.test(navigator.platform)
    const parts = key.split(/-(?!$)/)
    const name = parts.pop() ?? ''
    const has = (...names: string[]) => parts.some((part) => names.includes(part))
    const modifiers = {
      altKey: has('Alt', 'a'),
      ctrlKey: has('Ctrl', 'Control', 'c') || (!mac && has('Mod')),
      metaKey: has('Meta', 'Cmd', 'm') || (mac && has('Mod')),
      shiftKey: has('Shift', 's'),
    }
    const press = (code: string) => ({ key: code, ...modifiers }) as unknown as KeyboardEvent
    return [name, name.toUpperCase()].some((code) => handler({} as EditorView, press(code)))
  }
}

/**
 * Input rules first, then the `inner` plugins (the slash menu, whose keys come before the others),
 * the host's keys, the features' keys (in their order), the frame's keys, the definitions' keys and
 * ProseMirror's base keys; a key the host binds or frees skips the last four, and a freed key goes
 * on to the browser, as Tab and Shift-Tab the host does not bind go in block mode.
 */
export function pluginsOf(
  schema: Schema,
  definitions: readonly Definition[],
  inner: readonly Plugin[] = [],
  host: HostKeys = { bindings: {}, freed: [] },
  features: readonly Readonly<Record<string, Command>>[] = [],
): Plugin[] {
  const rules: InputRule[] = []
  const bindings = new Map<string, Command[]>()
  for (const definition of definitions) {
    if (definition.kind === 'node') {
      const type = schema.nodes[definition.name]
      if (type && definition.inputRules) rules.push(...definition.inputRules(type))
    } else {
      const type = schema.marks[definition.name]
      if (type && definition.inputRules) rules.push(...definition.inputRules(type))
    }
    for (const [key, command] of Object.entries(definition.keymap ?? {})) {
      bindings.set(key, [...(bindings.get(key) ?? []), command])
    }
  }
  const keys = Object.fromEntries([...bindings].map(([key, list]) => [key, chainCommands(...list)]))
  // ProseMirror's Enter would split or lift an isolating textblock, such as a caption.
  const base = { ...baseKeymap, Enter: outsideIsolating(baseKeymap.Enter as Command) }
  const handlers = [...features, FRAME_KEYS, keys, base].map((map) => keydownHandler(map))
  const hosted = keydownHandler(host.bindings)
  // A key the host binds is the host's: when its command does not apply, core's does not run.
  const owned = [...host.freed, ...Object.keys(host.bindings)]
  const freed = keydownHandler(Object.fromEntries(owned.map((key) => [key, () => true])))
  // Keys that belong to a composition are left to the input method (FR-I2): prosemirror-view only
  // filters them once it has seen compositionstart.
  const keyboard = new Plugin({
    props: {
      handleKeyDown: (view, event) => {
        if (event.isComposing || event.keyCode === 229 || view.composing) return false
        if (hosted(view, event)) return true
        // In block mode, Tab and Shift-Tab go to the browser: Escape then Tab leaves the editor.
        if (event.key === 'Tab' && isBlockMode(view.state)) return false
        return !freed(view, event) && handlers.some((handler) => handler(view, event))
      },
    },
  })
  return [inputRules({ rules }), ...inner, keyboard, cleanPaste(schema), history(), gapCursor()]
}
