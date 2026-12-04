// SPDX-License-Identifier: CECILL-C
// The end-to-end page of `./html` output (M6-T29; ADR 0010, sections 4 and 6): a host renders a
// saved document with `renderHTML` and shows it read-only, as the core README says, making each
// table's wrapper a focusable, named region (`role="region"`, `tabindex="0"`, `aria-label` from
// `tableRegion(rows, columns)`), so that a keyboard can scroll a table wider than the column.
// `e2e.show(json)` renders a document into the page.
import type { NodeJSON } from '@belisama/core'
import { renderHTML } from '@belisama/core/html'
import { defaultTableStrings, tables } from '@belisama/core/tables'

const article = document.getElementById('article') as HTMLElement
const { definitions } = tables()

/** Renders `json` read-only, each table's wrapper a named region; 'done' or the error's message. */
function show(json: NodeJSON): string {
  try {
    article.innerHTML = renderHTML(json, { extensions: definitions })
  } catch (error) {
    return error instanceof Error ? `${error.name}: ${error.message}` : String(error)
  }
  for (const wrapper of article.querySelectorAll<HTMLElement>('.belisama-table')) {
    const table = wrapper.querySelector('table') as HTMLTableElement
    const columns = table.rows[0]?.cells.length ?? 0
    wrapper.setAttribute('role', 'region')
    wrapper.setAttribute('tabindex', '0')
    wrapper.setAttribute('aria-label', defaultTableStrings.tableRegion(table.rows.length, columns))
  }
  return 'done'
}

Object.assign(window, { e2e: { show } })
