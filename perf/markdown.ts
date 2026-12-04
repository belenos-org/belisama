// SPDX-License-Identifier: CECILL-C
// The baseline's minimal host of core and `@belisama/core/markdown` (scripts/perf.ts): the editor
// starts empty and loads the shared article as Markdown, so that the parser runs during the load.
import { createEditor } from '@belisama/core'
import { setMarkdown } from '@belisama/core/markdown'
import { articleMarkdown, menuRenderer, mountPoints } from './lib/host.ts'

const { mount, layer } = mountPoints()
const editor = createEditor({ mount, onMenu: menuRenderer(layer) })
setMarkdown(editor, articleMarkdown())
