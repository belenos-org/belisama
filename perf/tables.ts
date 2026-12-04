// SPDX-License-Identifier: CECILL-C
// The baseline's minimal host of core and `@belisama/core/tables` (scripts/perf.ts): the shared
// article with a table of a header row and three rows of three cells.
import { createEditor, type NodeJSON } from '@belisama/core'
import { tables } from '@belisama/core/tables'
import { article, menuRenderer, mountPoints } from './lib/host.ts'

const cell = (type: string, value: string): NodeJSON => ({
  type,
  attrs: { colspan: 1, rowspan: 1, colwidth: null, align: 'left' },
  content: [{ type: 'paragraph', content: [{ type: 'text', text: value }] }],
})
const row = (type: string, values: readonly string[]): NodeJSON => ({
  type: type === 'table_header' ? 'table_head' : 'table_row',
  content: values.map((value) => cell(type, value)),
})
const TABLE: NodeJSON = {
  type: 'table',
  content: [
    row('table_header', ['Entry', 'Purpose', 'Optional']),
    row('table_cell', ['core', 'The editor', 'no']),
    row('table_cell', ['tables', 'Tables', 'yes']),
    row('table_cell', ['markdown', 'Markdown', 'yes']),
  ],
}

const table = tables()
const { mount, layer } = mountPoints()
createEditor({
  mount,
  content: article([TABLE]),
  extensions: table.definitions,
  features: [table.feature],
  onMenu: menuRenderer(layer),
})
