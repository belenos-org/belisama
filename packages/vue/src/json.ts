// SPDX-License-Identifier: CECILL-C
// Structural equality of JSON values: the document (ADR 0008, section 9, L5) and toolbar states
// (section 10, L15).

/** Whether a value is an array or a plain object, the only objects JSON holds. */
const plain = (value: object) => {
  const prototype = Object.getPrototypeOf(value)
  return prototype === Object.prototype || prototype === null || Array.isArray(value)
}

/**
 * Whether two JSON values are equal: same keys and values, key order ignored. Any other object,
 * such as a Date, equals only itself.
 */
export function sameJSON(a: unknown, b: unknown): boolean {
  if (a === b) return true
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return false
  if (!plain(a) || !plain(b) || Array.isArray(a) !== Array.isArray(b)) return false
  const left = a as Record<string, unknown>
  const right = b as Record<string, unknown>
  const keys = Object.keys(left)
  return (
    keys.length === Object.keys(right).length &&
    keys.every((key) => Object.hasOwn(right, key) && sameJSON(left[key], right[key]))
  )
}
