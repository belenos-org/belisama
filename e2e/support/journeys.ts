// SPDX-License-Identifier: CECILL-C
// What the journey files of M6 share (e2e/journeys.e2e.ts, e2e/block-journeys.e2e.ts): the
// writer's keys, counted as they are sent, so that each journey stays within its budget.
import type { CompositionStep, Modifier, Page } from '../../scripts/lib/page.ts'

/** The writer's keys: each key press, each typed character, each input-method step and commit. */
export type Keys = {
  count: number
  type(text: string): Promise<void>
  press(key: string, modifiers?: readonly Modifier[]): Promise<void>
  compose(steps: readonly CompositionStep[], committed?: string): Promise<void>
  paste(data: Parameters<Page['paste']>[0]): Promise<void>
}
export function keysOf(target: Page): Keys {
  const keys: Keys = {
    count: 0,
    async type(value) {
      keys.count += [...value].length
      await target.type(value)
    },
    async press(key, modifiers) {
      keys.count++
      await target.press(key, modifiers)
    },
    async compose(steps, committed) {
      keys.count += steps.length + (committed === undefined ? 0 : 1)
      await target.compose(steps, committed)
    },
    async paste(data) {
      keys.count++
      await target.paste(data)
    },
  }
  return keys
}
