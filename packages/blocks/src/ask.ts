// SPDX-License-Identifier: CECILL-C
// Slash entries that ask the host first (ADR 0004, section 3): the entry's command dispatches at
// once, so that the menu removes `/query` as one undo step, then asks the host once; its answer is
// inserted through core's composition guard, at the selection of that moment.
import { runCommand } from '@belisama/core'
import type { Command } from 'prosemirror-state'

/**
 * A command that asks the host with `request`, then runs `insert(answer)` as the command `name`;
 * nothing is inserted when `insert` gives `null` (a cancel) or the request fails. Focus returns
 * to the editor in every case.
 */
export const askHost =
  <T>(
    request: () => T | Promise<T>,
    insert: (answer: T) => Command | null,
    name: string,
  ): Command =>
  (state, dispatch, view) => {
    if (!view) return false
    if (!dispatch) return true
    dispatch(state.tr)
    const back = () => {
      if (!view.isDestroyed) view.focus()
    }
    let answer: Promise<T>
    try {
      answer = Promise.resolve(request())
    } catch (error) {
      answer = Promise.reject(error)
    }
    answer.then((value) => {
      try {
        const command = insert(value)
        if (command) runCommand(view, name, command)
      } finally {
        back() // even when the insertion throws, whose error stays visible as a rejection
      }
    }, back)
    return true
  }
