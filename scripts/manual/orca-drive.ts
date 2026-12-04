// SPDX-License-Identifier: CECILL-C
// Drives the demo for scripts/manual/orca.sh with real key presses: they go through mutter
// (orca-keys.py, RemoteDesktop) like a physical AZERTY keyboard's, so Orca sees them (its key echo
// and its own commands) and the browser composes dead keys itself. Prints "STEP <time> <name>"
// before each step; with Chromium it also reads the page over the Chrome DevTools Protocol, for
// "STATE <time> <label>: <focus> || <last block>" lines and screenshots, but never acts through it.
// Orca's debug log has the speech with the same clock.
// `bun orca-drive.ts <chromium|firefox> <out> [editor|blocks]`: the editor's checks (MC-1 to MC-5),
// or block mode and its actions menu (M6 lot 2).
import { spawn } from 'node:child_process'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { createInterface } from 'node:readline'

const [browser = 'chromium', out = '.', scenario = 'editor'] = process.argv.slice(2)

// ─── Keys: evdev codes, and the characters of a French AZERTY layout ──────────────────────────────
const CODES: Record<string, number> = {
  Escape: 1,
  Backspace: 14,
  Tab: 15,
  Enter: 28,
  Control: 29,
  Shift: 42,
  Alt: 56,
  Space: 57,
  F10: 68,
  Home: 102,
  ArrowUp: 103,
  PageUp: 104,
  ArrowLeft: 105,
  ArrowRight: 106,
  End: 107,
  ArrowDown: 108,
  PageDown: 109,
  Insert: 110,
  Delete: 111,
  // Shortcut keys named by what they type on AZERTY: & and é are the keys of 1 and 2.
  '&': 2,
  é: 3,
  a: 16,
  z: 17,
  h: 35,
  DeadCircumflex: 26,
}
/** A character typed on AZERTY: its key and whether Shift is held. */
const AZERTY: Record<string, readonly [number, boolean]> = {
  ' ': [57, false],
  é: [3, false],
  è: [8, false],
  à: [11, false],
  ç: [10, false],
  ',': [50, false],
  ';': [51, false],
  ':': [52, false],
  '!': [53, false],
  '/': [52, true],
  '.': [51, true],
  '?': [50, true],
  '-': [7, false],
  "'": [5, false],
}
for (const [letter, code] of Object.entries({
  a: 16,
  z: 17,
  e: 18,
  r: 19,
  t: 20,
  y: 21,
  u: 22,
  i: 23,
  o: 24,
  p: 25,
  q: 30,
  s: 31,
  d: 32,
  f: 33,
  g: 34,
  h: 35,
  j: 36,
  k: 37,
  l: 38,
  m: 39,
  w: 44,
  x: 45,
  c: 46,
  v: 47,
  b: 48,
  n: 49,
})) {
  AZERTY[letter] = [code, false]
  AZERTY[letter.toUpperCase()] = [code, true]
}

const keys = spawn('python3', [join(import.meta.dirname, 'orca-keys.py')], {
  stdio: ['pipe', 'pipe', 'inherit'],
})
const answers = createInterface({ input: keys.stdout })
const waiting: ((line: string) => void)[] = []
answers.on('line', (line) => waiting.shift()?.(line))
const answer = () => new Promise<string>((done) => waiting.push(done))
const ready = await answer()
if (!ready.startsWith('ready')) throw new Error(`orca-keys: ${ready}`)
const event = async (code: number, down: boolean) => {
  keys.stdin.write(`code ${code} ${down ? 1 : 0}\n`)
  await answer()
}
const sleep = (ms: number) => new Promise((done) => setTimeout(done, ms))

/** Presses `key` (a name of CODES) with modifiers held. */
async function press(key: string, modifiers: string[] = [], pause = 350): Promise<void> {
  const code = CODES[key]
  if (code === undefined) throw new Error(`no key ${key}`)
  for (const modifier of modifiers) await event(CODES[modifier] as number, true)
  await event(code, true)
  await event(code, false)
  for (const modifier of [...modifiers].reverse()) await event(CODES[modifier] as number, false)
  await sleep(pause)
}
/** Types `text` on AZERTY; `^` and `¨` are the dead keys (press the vowel after them). */
async function type(text: string, pause = 300): Promise<void> {
  for (const char of text) {
    if (char === '^' || char === '¨') {
      if (char === '¨') await event(CODES.Shift as number, true)
      await event(CODES.DeadCircumflex as number, true)
      await event(CODES.DeadCircumflex as number, false)
      if (char === '¨') await event(CODES.Shift as number, false)
    } else {
      const [code, shift] = AZERTY[char] ?? []
      if (code === undefined) throw new Error(`no AZERTY key for ${char}`)
      if (shift) await event(CODES.Shift as number, true)
      await event(code, true)
      await event(code, false)
      if (shift) await event(CODES.Shift as number, false)
    }
    await sleep(pause)
  }
}

// ─── Reading the page (Chromium only, never acting) ──────────────────────────────────────────────
let send: ((method: string, params?: object) => Promise<unknown>) | undefined
if (browser === 'chromium') {
  const targets = (await (await fetch('http://127.0.0.1:9222/json')).json()) as {
    type: string
    url: string
    webSocketDebuggerUrl: string
  }[]
  const target = targets.find((t) => t.type === 'page' && t.url.startsWith('http://127.0.0.1:8000'))
  if (target) {
    const socket = new WebSocket(target.webSocketDebuggerUrl)
    await new Promise((done) => socket.addEventListener('open', done, { once: true }))
    let id = 0
    const pending = new Map<number, (value: unknown) => void>()
    socket.addEventListener('message', (message) => {
      const data = JSON.parse(String(message.data)) as { id?: number; result?: unknown }
      if (data.id !== undefined) pending.get(data.id)?.(data.result)
    })
    send = (method, params = {}) =>
      new Promise((done) => {
        const n = ++id
        pending.set(n, done)
        socket.send(JSON.stringify({ id: n, method, params }))
      })
  }
}
const stamp = () => {
  const d = new Date()
  return `${d.toTimeString().slice(0, 8)}.${String(d.getMilliseconds()).padStart(3, '0')}000`
}
let shots = 0
async function state(label: string): Promise<void> {
  if (!send) return
  const result = (await send('Runtime.evaluate', {
    returnByValue: true,
    expression: `(() => {
      const a = document.activeElement
      const role = a && a.getAttribute('role') ? '[' + a.getAttribute('role') + (a.getAttribute('aria-disabled') ? ' disabled' : '') + '] ' : ''
      const name = a ? role + (a.getAttribute('aria-label') || (a.textContent || '').trim().slice(0, 30)) : ''
      const blocks = [...document.querySelectorAll('.ProseMirror > *')]
      const last = blocks.at(-1)
      const live = [...document.querySelectorAll('[aria-live]')].map((r) => '"' + (r.textContent || '').slice(0, 40) + '"').join(' ')
      return (a ? a.tagName.toLowerCase() + ' ' + name : 'none') + ' || ' + (last ? last.tagName.toLowerCase() + ' "' + last.textContent + '"' : '') + ' || live ' + live
    })()`,
  })) as { result?: { value?: string } }
  console.log(`STATE ${stamp()} ${label}: ${result.result?.value}`)
  const shot = (await send('Page.captureScreenshot', { format: 'png' })) as { data?: string }
  if (shot.data) writeFileSync(join(out, `shot-${++shots}.png`), Buffer.from(shot.data, 'base64'))
}
/**
 * Throws unless the focus is on a button named `name` (Chromium only: Firefox has no page reader
 * here). Guards a Tab count, so that a new Tab stop on the page fails the drive instead of pressing
 * the wrong control.
 */
async function expectFocusOn(name: string): Promise<void> {
  if (!send) return
  const result = (await send('Runtime.evaluate', {
    returnByValue: true,
    expression: `(() => {
      const a = document.activeElement
      return a ? a.tagName.toLowerCase() + ' ' + (a.getAttribute('aria-label') || (a.textContent || '').trim()) : 'none'
    })()`,
  })) as { result?: { value?: string } }
  const focused = result.result?.value
  if (focused !== `button ${name}`)
    throw new Error(`expected the focus on button ${name}, not ${focused}`)
}
async function step(name: string, action: () => Promise<void>, settle = 1500): Promise<void> {
  console.log(`STEP ${stamp()} ${name}`)
  await action()
  await sleep(settle)
  await state(`after "${name}"`)
}

// ─── Block mode and its actions menu (M6 lot 2) ───────────────────────────────────────────────────
await sleep(1500)
if (scenario === 'blocks') {
  await step('Ctrl+Home, then Tab to the editor, Ctrl+Home to its first block', async () => {
    await press('Home', ['Control'], 900)
    for (let i = 0; i < 4; i++) await press('Tab', [], 900)
    await press('Home', ['Control'], 1500)
  })
  await step('Escape: block mode on the first block', async () => press('Escape', [], 2500))
  await step('Shift+F10: the actions menu opens on Move up (disabled)', async () =>
    press('F10', ['Shift'], 3000),
  )
  for (const item of ['Move down', 'Duplicate', 'Delete', 'Select block', 'Move up (wraps)']) {
    await step(`Down: ${item}`, async () => press('ArrowDown', [], 2500))
  }
  await step('Down: Move down', async () => press('ArrowDown', [], 2500))
  await step('Enter on Move down: the block moves to position 2', async () =>
    press('Enter', [], 3000),
  )
  await step('Escape: block mode ends', async () => press('Escape', [], 2500))
  console.log(`STEP ${stamp()} END`)
  keys.stdin.end()
  process.exit(0)
}

// ─── The editor's checks ──────────────────────────────────────────────────────────────────────────
await step(
  'MC-5 A1: browse mode, Down through the start of the page, then H to the next headings',
  async () => {
    for (let i = 0; i < 10; i++) await press('ArrowDown', [], 900)
    for (let i = 0; i < 3; i++) await press('h', [], 900)
  },
)
await step('MC-5 A1: Ctrl+Home, then Tab to the editor', async () => {
  await press('Home', ['Control'], 900)
  for (let i = 0; i < 4; i++) await press('Tab', [], 900)
})
await step('MC-1.3 and MC-5 B1: dead keys in a new paragraph (fête, naïf, ê alone)', async () => {
  await press('End', ['Control'])
  await press('Enter')
  await type('Une f^ete na¨if ^e')
})
await step(
  'MC-1 AZERTY: Ctrl+Alt+1 (the & key) makes it a heading 1, Ctrl+Alt+2 (é) a heading 2',
  async () => {
    await press('&', ['Control', 'Alt'], 1200)
    await state('after Ctrl+Alt+1')
    await press('é', ['Control', 'Alt'], 1200)
  },
)
await step('MC-2: slash menu with the real keyboard', async () => {
  await press('End', ['Control'])
  await press('Enter')
  // One "KEY" line per key of the menu, so that the transcript splits the speech by key.
  const key = (name: string) => console.log(`STEP ${stamp()} KEY ${name}`)
  for (const char of '/ti') {
    key(char)
    await type(char, 1200)
  }
  key('ArrowDown')
  await press('ArrowDown', [], 1200)
  key('Escape')
  await press('Escape', [], 1200)
  key('Backspace ×3')
  for (let i = 0; i < 3; i++) await press('Backspace')
})
await step(
  'MC-4 A1: Tab past the block handle to Ask the fake model, Enter',
  async () => {
    for (let i = 0; i < 3; i++) await press('Tab', [], 900)
    await expectFocusOn('Ask the fake model')
    await press('Enter', [], 2000)
  },
  2500,
)
await step(
  'MC-4 B: Alt+Shift+PageDown twice, Alt+Shift+PageUp; nothing typed, no screen-reader command',
  async () => {
    await press('PageDown', ['Alt', 'Shift'], 2500)
    await press('PageDown', ['Alt', 'Shift'], 2500)
    await press('PageUp', ['Alt', 'Shift'], 2500)
  },
  2000,
)
await step(
  'MC-4 A10: read the line with the current suggestion (Down, then Up)',
  async () => {
    await press('ArrowDown', [], 2500)
    await press('ArrowUp', [], 3000)
    await press('ArrowRight', ['Control'], 1500)
    await press('ArrowRight', ['Control'], 1500)
  },
  2000,
)
await step(
  'MC-4 A4 and B: Alt+Shift+Enter applies, Ctrl+Z restores',
  async () => {
    await press('Enter', ['Alt', 'Shift'], 2500)
    await press('z', ['Control'], 2500)
  },
  2000,
)
await step(
  'MC-4 A5 and B: Alt+Shift+Backspace ignores',
  async () => {
    await press('Backspace', ['Alt', 'Shift'], 2500)
  },
  2000,
)
await step(
  'Orca+A switches between focus and browse mode, twice',
  async () => {
    await press('a', ['Insert'], 2000)
    await press('a', ['Insert'], 2000)
  },
  1500,
)
console.log(`STEP ${stamp()} END`)
keys.stdin.end()
process.exit(0)
