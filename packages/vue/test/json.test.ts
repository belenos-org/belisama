// SPDX-License-Identifier: CECILL-C
// sameJSON, the equality the adapter uses to tell a host's copy of the document (ADR 0008,
// section 9, L5) or a new toolbar or review state (section 10, L15) from a change. Internal: it
// is not exported, and these tests pin the cases the component tests cannot reach.
import { describe, expect, it } from 'vitest'
import { sameJSON } from '../src/json.ts'

describe('Comparing two JSON values', () => {
  it('finds equal values with the same keys and values, whatever the key order', () => {
    expect(sameJSON({ type: 'text', text: 'A' }, { text: 'A', type: 'text' })).toBe(true)
    expect(sameJSON([1, { a: [2] }], [1, { a: [2] }])).toBe(true)
  })

  it('tells an array from an object with the same entries', () => {
    expect(sameJSON([], {})).toBe(false)
    expect(sameJSON(['a'], { 0: 'a' })).toBe(false)
  })

  it('tells apart objects whose different keys hold no value', () => {
    // Same number of keys, each missing from the other side: reading it gives undefined on both.
    expect(sameJSON({ a: undefined }, { b: undefined })).toBe(false)
  })

  it('tells apart values of different kinds, null and arrays of different lengths', () => {
    expect(sameJSON({ a: 1 }, null)).toBe(false)
    expect(sameJSON('1', 1)).toBe(false)
    expect(sameJSON([1], [1, 2])).toBe(false)
  })

  it('finds values JSON cannot hold, such as dates, equal only when they are the same object', () => {
    // A Date has no keys of its own: compared key by key, any two would be equal, and a toolbar
    // that shows one would never re-render for a new one.
    expect(sameJSON({ at: new Date(0) }, { at: new Date(1) })).toBe(false)
    const at = new Date(0)
    expect(sameJSON({ at }, { at })).toBe(true)
  })

  it('compares objects without a prototype as plain objects', () => {
    expect(sameJSON(Object.assign(Object.create(null), { a: 1 }), { a: 1 })).toBe(true)
  })
})
