// SPDX-License-Identifier: CECILL-C
// The demo page of core, for the manual criteria MC-1 and MC-2 (M1 specification). M1-T2 only
// builds and serves it offline; M1-T11 adds the editor, a toolbar, the slash-menu renderer and
// the test block.
import { packageName } from '../src/index.ts'

const app = document.getElementById('app')
if (app) app.textContent = `${packageName}: the demo arrives with M1-T11.`
