// SPDX-License-Identifier: CECILL-C
// Drives the demo over the Chrome DevTools Protocol while Orca listens (scripts/manual/orca.sh):
// the screen-reader steps of MC-1 to MC-5. Prints "STEP <time> <name>" before each step and
// "STATE <time> <label>: <focus> || live: <live regions>" at checkpoints; Orca's debug log has the
// speech with the same clock. Keys reach Chromium, not Orca: Orca's own commands (browse-mode
// reading, its key echo) are not exercised, only what it says on focus, state and live changes.
import { keyEvents, type Modifier } from '../lib/page.ts'

const targets = (await (await fetch('http://127.0.0.1:9222/json')).json()) as {
  type: string
  url: string
  webSocketDebuggerUrl: string
}[]
const target = targets.find((t) => t.type === 'page' && t.url.startsWith('http://127.0.0.1:8000'))
if (!target) throw new Error('no demo page')
const socket = new WebSocket(target.webSocketDebuggerUrl)
await new Promise((done) => socket.addEventListener('open', done, { once: true }))
let id = 0
const pending = new Map<number, (value: unknown) => void>()
socket.addEventListener('message', (event) => {
  const message = JSON.parse(String(event.data)) as {
    id?: number
    result?: unknown
    error?: unknown
  }
  if (message.id !== undefined) pending.get(message.id)?.(message.error ?? message.result)
})
const send = (method: string, params: object = {}) =>
  new Promise((done) => {
    const n = ++id
    pending.set(n, done)
    socket.send(JSON.stringify({ id: n, method, params }))
  })
const sleep = (ms: number) => new Promise((done) => setTimeout(done, ms))
const stamp = () => {
  const d = new Date()
  return `${d.toTimeString().slice(0, 8)}.${String(d.getMilliseconds()).padStart(3, '0')}000`
}
const step = async (name: string, action: () => Promise<void>, settle = 1500) => {
  console.log(`STEP ${stamp()} ${name}`)
  await action()
  await sleep(settle)
}
const press = async (key: string, modifiers: Modifier[] = []) => {
  for (const params of keyEvents(key, modifiers)) await send('Input.dispatchKeyEvent', params)
  await sleep(250)
}
const type = async (text: string) => {
  for (const char of text) await press(char)
}
const evaluate = (expression: string) =>
  send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true })
const where = async (label: string) => {
  const r = (await evaluate(
    `(() => { const a = document.activeElement; const d = (e) => e ? [e.tagName.toLowerCase(), e.getAttribute('role'), e.getAttribute('aria-label') || (e.textContent || '').trim().slice(0, 30), e.getAttribute('aria-disabled') || e.disabled].filter(Boolean).join(' | ') : 'none'; const live = [...document.querySelectorAll('[aria-live]')].map((n) => (n.textContent || '').trim()).filter(Boolean).join(' / '); return d(a) + ' || live: ' + live })()`,
  )) as { result?: { value?: string } }
  console.log(`STATE ${stamp()} ${label}: ${r.result?.value}`)
}
const focusButton = (label: string) =>
  evaluate(
    `[...document.querySelectorAll('button')].find((b) => b.textContent.trim() === ${JSON.stringify(label)})?.focus()`,
  )

await send('Page.bringToFront')
await send('Emulation.setFocusEmulationEnabled', { enabled: true })
await sleep(1000)

await step('MC-5 A1: Tab through the page from its start', async () => {
  await evaluate('document.activeElement?.blur(); window.focus()')
  for (let i = 0; i < 22; i++) {
    console.log(`STEP ${stamp()} Tab ${i + 1}`)
    await press('Tab')
    await sleep(700)
  }
})
await step('Editor: focus the end of the document', async () => {
  await evaluate(`document.querySelector('[aria-label="Article body"]').focus()`)
  await press('End', ['Control'])
  await press('Enter')
})
await step('MC-2: slash menu opened, filtered, moved, closed', async () => {
  await press('/')
  await sleep(1200)
  await type('ti')
  await sleep(1200)
  await press('ArrowDown')
  await sleep(1200)
  await where('menu after ArrowDown')
  await press('Escape')
})
await step('MC-1.5: toolbar buttons and their pressed state', async () => {
  await press('Backspace')
  await press('Backspace')
  await press('Backspace')
  await press('b', ['Control'])
  await where('before Shift+Tab')
  await press('Tab', ['Shift'])
  await sleep(1000)
  await where('after Shift+Tab')
  for (let i = 0; i < 4; i++) {
    await press('ArrowRight')
    await sleep(900)
    await where('after ArrowRight')
  }
  await press('Tab')
})
await step(
  'MC-3: insert an image by keyboard',
  async () => {
    await press('b', ['Control'])
    await type('/image')
    await sleep(800)
    await press('Enter')
    await sleep(1500)
    await where('picker opened?')
    await press('ArrowDown')
    await sleep(1000)
    await where('after ArrowDown in picker')
    await press('Tab')
    await sleep(1000)
    await where('after Tab in picker')
    await press('Enter')
    await sleep(1000)
    await where('after Insert')
  },
  2000,
)
await step(
  'MC-3: from the caption, the alternative-text field; emptied, refused',
  async () => {
    await type('A caption')
    await press('Tab')
    await sleep(1500)
    await where('after Tab from caption')
    await press('a', ['Control'])
    await press('Backspace')
    await press('Enter')
    await sleep(1500)
    await where('after Enter on empty alt')
    await press('Escape')
  },
  2000,
)
await step(
  'MC-4 A1: Ask the fake model',
  async () => {
    await focusButton('Ask the fake model')
    await sleep(1000)
    await press('Enter')
  },
  2500,
)
await step(
  'MC-4 A3: next suggestions, then back',
  async () => {
    await press('ArrowDown', ['Alt', 'Shift'])
    await sleep(2500)
    await press('ArrowDown', ['Alt', 'Shift'])
    await sleep(2500)
    await press('ArrowUp', ['Alt', 'Shift'])
  },
  2500,
)
await step(
  'MC-4 A4: apply, then undo',
  async () => {
    await press('Enter', ['Alt', 'Shift'])
    await sleep(2000)
    await press('z', ['Control'])
  },
  2000,
)
await step(
  'MC-4 A5: ignore the current one',
  async () => {
    await press('ArrowDown', ['Alt', 'Shift'])
    await sleep(2500)
    await press('Backspace', ['Alt', 'Shift'])
  },
  2000,
)
await step(
  'MC-4 C: dictation started, committed, ended',
  async () => {
    await evaluate(`document.querySelector('[aria-label="Article body"]').focus()`)
    await press('End', ['Control'])
    await focusButton('Dictate')
    await sleep(800)
    await press('Enter')
    await sleep(2000)
    await where('after Dictate')
    await focusButton('Commit now')
    await sleep(800)
    await where('Commit now focused')
    await press('Enter')
    await sleep(2000)
    await where('after Commit now')
    await focusButton('Dictate')
    await sleep(800)
    await press('Enter')
  },
  2500,
)
await where('end')
console.log(`STEP ${stamp()} END`)
socket.close()
