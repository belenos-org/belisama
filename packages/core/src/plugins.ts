// SPDX-License-Identifier: CECILL-C
// The editing plugins (ADR 0003, sections 3 and 5): input rules, key bindings filtered during a
// composition, cleaned paste, history and gap cursor. Not imported by the HTML entry.
import { baseKeymap, chainCommands } from 'prosemirror-commands'
import { gapCursor } from 'prosemirror-gapcursor'
import { history, redo, undo } from 'prosemirror-history'
import { type InputRule, inputRules, undoInputRule } from 'prosemirror-inputrules'
import { keydownHandler } from 'prosemirror-keymap'
import type { Schema } from 'prosemirror-model'
import { type Command, Plugin } from 'prosemirror-state'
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

/** What a host binds a key to: a command name, a name with its arguments, or `false`. */
export type KeyBinding = string | readonly [string, ...unknown[]] | false

/** The host's keymap, checked: commands made from their names, and the keys it frees. */
export type HostKeys = {
  readonly bindings: Readonly<Record<string, Command>>
  readonly freed: readonly string[]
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
    try {
      keydownHandler({ [key]: () => true })
    } catch (error) {
      throw new ConfigurationError(`${where}: ${(error as Error).message}`)
    }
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
 * Input rules first, then the `inner` plugins (the slash menu, whose keys come before the others),
 * the host's keys, the frame's keys, the definitions' keys and ProseMirror's base keys; a key the
 * host frees skips the last three, and goes on to the browser.
 */
export function pluginsOf(
  schema: Schema,
  definitions: readonly Definition[],
  inner: readonly Plugin[] = [],
  host: HostKeys = { bindings: {}, freed: [] },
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
  const handlers = [FRAME_KEYS, keys, base].map((map) => keydownHandler(map))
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
        return !freed(view, event) && handlers.some((handler) => handler(view, event))
      },
    },
  })
  return [inputRules({ rules }), ...inner, keyboard, cleanPaste(schema), history(), gapCursor()]
}
