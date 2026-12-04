// SPDX-License-Identifier: CECILL-C
// The baseline's minimal host of core alone (scripts/perf.ts): the main entry, the shared article
// and a bare slash menu.
import { createEditor } from '@belisama/core'
import { article, menuRenderer, mountPoints } from './lib/host.ts'

const { mount, layer } = mountPoints()
createEditor({ mount, content: article(), onMenu: menuRenderer(layer) })
