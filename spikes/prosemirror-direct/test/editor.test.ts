// SPDX-License-Identifier: CECILL-C
import '../../shared/dom.ts'
import type { CreateEditor } from '../../shared/contract.ts'
import { describeEditorSpike } from '../../shared/suite.ts'
import { createEditor } from '../src/index.ts'

describeEditorSpike('prosemirror-direct', createEditor satisfies CreateEditor)
