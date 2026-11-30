// SPDX-License-Identifier: CECILL-C
// Commands from ports and node views (ADR 0004, section 3): `runCommand` finds the composition
// guard of the editor that owns a view through a plugin state, not a module-level registry.
import { closeHistory } from 'prosemirror-history'
import { type Command, Plugin, PluginKey } from 'prosemirror-state'
import type { EditorView } from 'prosemirror-view'
import type { Outcome } from './composition.ts'

/** What the editor puts in its runner plugin's state; `run` is gone once it is destroyed. */
export type Runner = { run?: ((name: string, command: Command) => Outcome) | undefined }

const RUNNER = new PluginKey<Runner>('belisama-runner')

/** The plugin that carries `runner` through every state of the editor, replaced ones included. */
export const runnerPlugin = (runner: Runner): Plugin =>
  new Plugin({ key: RUNNER, state: { init: () => runner, apply: (_, value) => value } })

/**
 * Runs `command` through the composition guard of the editor that owns `view`: `done` as its own
 * undo step, `queued` during a composition (then `onSettled` with `name`), `refused` when it does
 * not apply, or when no belisama editor owns the view or it was destroyed.
 */
export function runCommand(view: EditorView, name: string, command: Command): Outcome {
  const run = RUNNER.getState(view.state)?.run
  return run ? run(name, command) : 'refused'
}

/** Runs `command` on the view as one undo step: the history group is closed before and after. */
export function runAlone(view: EditorView, command: Command): boolean {
  const applied = command(view.state, (tr) => view.dispatch(closeHistory(tr)), view)
  if (applied) view.dispatch(closeHistory(view.state.tr))
  return applied
}
