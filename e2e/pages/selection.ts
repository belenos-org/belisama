// SPDX-License-Identifier: CECILL-C
// The page of e2e/selection-info.e2e.ts (M6-T10, ADR 0009 section 6): an editor of core's main
// entry in a narrow column, so that a paragraph wraps over several lines, with `selectionInfo`
// and the browser's own selection box on `window.e2e` for the tests' comparisons.
import { createEditor, selectionInfo } from '@belisama/core'
import { helpers } from './lib/host.ts'

const mount = document.getElementById('article') as HTMLElement
// Through the CSSOM, which the page's Content-Security-Policy allows (a style attribute it does not).
mount.style.width = '12em'
const editor = createEditor({ mount, content: { type: 'doc', content: [{ type: 'paragraph' }] } })

/** The box of the browser's selection (the DOM selection ProseMirror drew), for comparison. */
function domSelectionRect(): DOMRect | null {
  const selection = document.getSelection()
  return selection === null || selection.rangeCount === 0
    ? null
    : selection.getRangeAt(0).getBoundingClientRect()
}

Object.assign(window, {
  e2e: {
    editor,
    view: editor.view,
    info: () => selectionInfo(editor),
    domSelectionRect,
    ...helpers(editor),
  },
})
