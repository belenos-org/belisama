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
import type { Definition } from './definitions.ts'
import { outsideIsolating } from './isolating.ts'
import { cleanPaste } from './paste.ts'

const FRAME_KEYS: Readonly<Record<string, Command>> = {
  'Mod-z': undo,
  'Shift-Mod-z': redo,
  'Mod-y': redo,
  Backspace: undoInputRule,
}

/**
 * Input rules first, then the `inner` plugins (the slash menu, whose keys come before the others),
 * the frame's keys, the definitions' keys and ProseMirror's base keys.
 */
export function pluginsOf(
  schema: Schema,
  definitions: readonly Definition[],
  inner: readonly Plugin[] = [],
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
  // Keys that belong to a composition are left to the input method (FR-I2): prosemirror-view only
  // filters them once it has seen compositionstart.
  const keyboard = new Plugin({
    props: {
      handleKeyDown: (view, event) =>
        !(event.isComposing || event.keyCode === 229 || view.composing) &&
        handlers.some((handler) => handler(view, event)),
    },
  })
  return [inputRules({ rules }), ...inner, keyboard, cleanPaste(schema), history(), gapCursor()]
}
