// SPDX-License-Identifier: CECILL-C
// The end-to-end page helpers (ADR 0007, sections 2 to 5), each a thin layer over the CDP methods
// of section 3. The pages of dist/e2e/ are served by Fetch.fulfillRequest under
// https://belisama.test/ (a secure context, and no socket); a request to any other origin, from
// the page or from a worker or frame attached automatically, is refused and recorded, and the
// end-to-end setup fails the test that made it. Only node:* APIs.
import { readFileSync, statSync } from 'node:fs'
import { extname, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { type Browser, type CdpEvent, type CdpParams, type LaunchOptions, launch } from './cdp.ts'

export const ORIGIN = 'https://belisama.test'
/** The built pages (scripts/build-e2e.ts). */
export const PAGES_ROOT = fileURLToPath(new URL('../../dist/e2e/', import.meta.url))
/** The bound of `waitFor`, in milliseconds (ADR 0007, section 5). */
export const WAIT_BOUND = 5000

/** The file that serves `url`, inside `root`; undefined outside the origin or the folder. */
export function fileFor(url: string, root: string): string | undefined {
  if (!url.startsWith(`${ORIGIN}/`)) return undefined
  const { pathname } = new URL(url)
  const name = decodeURIComponent(pathname).replace(/^\/+/, '') || 'index.html'
  const base = resolve(root)
  const path = resolve(base, name)
  return path.startsWith(`${base}${sep}`) ? path : undefined
}

/** `served` by the pages folder, `local` (data:, blob:, about:) or `foreign`, which is refused. */
export function classify(url: string): 'served' | 'local' | 'foreign' {
  if (url.startsWith(`${ORIGIN}/`)) return 'served'
  return /^(?:data|blob|about):/.test(url) ? 'local' : 'foreign'
}

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
}

export const contentTypeOf = (path: string): string =>
  TYPES[extname(path)] ?? 'application/octet-stream'

export type Command = { readonly method: string; readonly params: CdpParams }

/**
 * A step of a composition: the composed text so far (the caret at its end, or `selection` inside
 * it, as an input method converting a clause selects it), or a key pressed while composing, as
 * Chromium delivers it (`"Process"`) or, with `keyCode: 229`, as Safari does: under its own name
 * with key code 229, the form belisama's key guards read; Safari sends Enter so just after
 * `compositionend`, where nothing else stops it.
 */
export type CompositionStep =
  | string
  | { readonly key: string; readonly keyCode?: undefined }
  | { readonly key: string; readonly keyCode: 229; readonly modifiers?: readonly Modifier[] }
  | { readonly text: string; readonly selection: readonly [number, number] }

const processKey = (code = ''): Command => ({
  method: 'Input.dispatchKeyEvent',
  params: {
    type: 'rawKeyDown',
    key: 'Process',
    code,
    windowsVirtualKeyCode: 229,
    nativeVirtualKeyCode: 229,
  },
})

/**
 * The commands of a composition, as a platform input method sends them (ADR 0007, section 2):
 * a key down 229 `"Process"` before each update and before the commit; a key pressed during the
 * composition reaches the page as that key down only, consumed by the input method. Without
 * `commit`, the composition stays open; without steps, an open one is committed.
 */
export function compositionCommands(steps: readonly CompositionStep[], commit?: string): Command[] {
  const commands: Command[] = []
  for (const step of steps) {
    if (typeof step === 'string' || 'text' in step) {
      const text = typeof step === 'string' ? step : step.text
      const [start, end] = typeof step === 'string' ? [text.length, text.length] : step.selection
      commands.push(processKey(), {
        method: 'Input.imeSetComposition',
        params: { text, selectionStart: start, selectionEnd: end },
      })
    } else if (step.keyCode === 229) {
      const modifiers = (step.modifiers ?? []).reduce((sum, name) => sum | MODIFIER_BITS[name], 0)
      commands.push({
        method: 'Input.dispatchKeyEvent',
        params: {
          type: 'rawKeyDown',
          key: step.key,
          code: definition(step.key).code,
          windowsVirtualKeyCode: 229,
          nativeVirtualKeyCode: 229,
          modifiers,
        },
      })
    } else {
      commands.push(processKey(KEYS[step.key]?.code ?? ''))
    }
  }
  if (commit !== undefined) {
    commands.push(processKey(), { method: 'Input.insertText', params: { text: commit } })
  }
  return commands
}

/** A tap at a point of the viewport, in CSS pixels, as Input.dispatchTouchEvent parameters. */
export function touchEvents(x: number, y: number): CdpParams[] {
  return [
    { type: 'touchStart', touchPoints: [{ x, y }] },
    { type: 'touchEnd', touchPoints: [] },
  ]
}

export type Modifier = 'Alt' | 'Control' | 'Meta' | 'Shift'
const MODIFIER_BITS: Record<Modifier, number> = { Alt: 1, Control: 2, Meta: 4, Shift: 8 }

type KeyDefinition = { readonly code: string; readonly keyCode: number; readonly text?: string }
const KEYS: Record<string, KeyDefinition> = {
  Enter: { code: 'Enter', keyCode: 13, text: '\r' },
  Tab: { code: 'Tab', keyCode: 9 },
  Backspace: { code: 'Backspace', keyCode: 8 },
  Delete: { code: 'Delete', keyCode: 46 },
  Escape: { code: 'Escape', keyCode: 27 },
  Home: { code: 'Home', keyCode: 36 },
  End: { code: 'End', keyCode: 35 },
  PageUp: { code: 'PageUp', keyCode: 33 },
  PageDown: { code: 'PageDown', keyCode: 34 },
  ArrowLeft: { code: 'ArrowLeft', keyCode: 37 },
  ArrowUp: { code: 'ArrowUp', keyCode: 38 },
  ArrowRight: { code: 'ArrowRight', keyCode: 39 },
  ArrowDown: { code: 'ArrowDown', keyCode: 40 },
  F10: { code: 'F10', keyCode: 121 },
  ContextMenu: { code: 'ContextMenu', keyCode: 93 },
  ' ': { code: 'Space', keyCode: 32, text: ' ' },
}
const PUNCTUATION: Record<string, readonly [string, number]> = {
  '/': ['Slash', 191],
  '-': ['Minus', 189],
  '=': ['Equal', 187],
  '.': ['Period', 190],
  ',': ['Comma', 188],
  ';': ['Semicolon', 186],
  "'": ['Quote', 222],
  '`': ['Backquote', 192],
  '[': ['BracketLeft', 219],
  ']': ['BracketRight', 221],
  '\\': ['Backslash', 220],
  // Shifted digits of a US layout, as Chromium reports Ctrl+Shift+7 and Ctrl+Shift+8 there.
  '&': ['Digit7', 55],
  '*': ['Digit8', 56],
  // Ctrl+Shift+9 (a task's key, ADR 0010 section 4) on the same layout.
  '(': ['Digit9', 57],
}

function definition(key: string): KeyDefinition {
  const named = KEYS[key]
  if (named !== undefined) return named
  if ([...key].length !== 1) throw new Error(`unknown key "${key}"`)
  if (/^[a-z]$/i.test(key)) {
    const upper = key.toUpperCase()
    return { code: `Key${upper}`, keyCode: upper.charCodeAt(0), text: key }
  }
  if (/^\d$/.test(key)) return { code: `Digit${key}`, keyCode: key.charCodeAt(0), text: key }
  const [code, keyCode] = PUNCTUATION[key] ?? ['', 0]
  return { code, keyCode, text: key }
}

/**
 * The key down and key up of one key, as Input.dispatchKeyEvent parameters. A key with text and
 * no Control, Alt or Meta is a `keyDown` with its text; any other is a `rawKeyDown` without text.
 */
export function keyEvents(key: string, modifiers: readonly Modifier[] = []): CdpParams[] {
  const { code, keyCode, text } = definition(key)
  const bits = modifiers.reduce((sum, modifier) => sum | MODIFIER_BITS[modifier], 0)
  const command = modifiers.some((modifier) => modifier !== 'Shift')
  const base = { key, code, windowsVirtualKeyCode: keyCode }
  const down =
    text !== undefined && !command
      ? { type: 'keyDown', ...base, text, modifiers: bits }
      : { type: 'rawKeyDown', ...base, modifiers: bits }
  return [down, { type: 'keyUp', ...base, modifiers: bits }]
}

/** A file a native `paste` or `drop` event carried. */
export type CarriedFile = { readonly name: string; readonly type: string; readonly size: number }
/** What one native `paste` event carried, recorded by the page's capture listener. */
export type Pasted = {
  readonly types: string[]
  readonly html: string
  readonly text: string
  readonly files: CarriedFile[]
}

/** A point of the viewport, in CSS pixels. */
export type Point = { readonly x: number; readonly y: number }

/**
 * What a drag carries, as Input.dragIntercepted reports it and Input.dispatchDragEvent takes it:
 * the page's `dataTransfer` items, files as paths on the browser's disk, and the allowed
 * operations (1 copy, 2 link, 16 move).
 */
export type DragData = {
  readonly items: readonly { readonly mimeType: string; readonly data: string }[]
  readonly files?: readonly string[]
  readonly dragOperationsMask: number
}

/** A click at a point of the viewport: the mouse moves there, then presses and releases its left button. */
export function clickEvents(at: Point): CdpParams[] {
  return [
    { type: 'mouseMoved', ...at, button: 'none', buttons: 0 },
    { type: 'mousePressed', ...at, button: 'left', buttons: 1, clickCount: 1 },
    { type: 'mouseReleased', ...at, button: 'left', buttons: 0, clickCount: 1 },
  ]
}

/**
 * The mouse events that start a drag from `from`: a move there, a press, then moves with the
 * button held, a little further to the right each time (so the pointer stays at the same height),
 * past the distance at which Chromium starts a drag.
 */
export function dragStartEvents(from: Point): CdpParams[] {
  const at = (dx: number) => ({ x: from.x + dx, y: from.y })
  const held = { button: 'left', buttons: 1 }
  return [
    { type: 'mouseMoved', ...at(0), button: 'none', buttons: 0 },
    { type: 'mousePressed', ...at(0), ...held, clickCount: 1 },
    ...[2, 5, 10].map((dx) => ({ type: 'mouseMoved', ...at(dx), ...held })),
  ]
}

/** A node of Chromium's accessibility tree (Accessibility.getFullAXTree). */
export type AXNode = {
  readonly nodeId: string
  readonly ignored: boolean
  readonly role?: { readonly value?: unknown }
  readonly name?: { readonly value?: unknown }
  readonly properties?: readonly { readonly name: string; readonly value: { value?: unknown } }[]
  readonly childIds?: readonly string[]
  readonly backendDOMNodeId?: number
}

export type Page = {
  readonly browser: Browser
  /**
   * Requests to an origin other than https://belisama.test, refused; the setup fails the test on
   * them, and `close` fails the file on those made after its last test.
   */
  readonly foreign: string[]
  /** Exceptions thrown in the page, Content-Security-Policy violations and missing files. */
  readonly errors: string[]
  /** Sends a CDP command to the page. */
  send<T = CdpParams>(method: string, params?: CdpParams): Promise<T>
  /** Opens a page of dist/e2e/ (`editor.html`) and waits for its load event. */
  open(path: string): Promise<void>
  /** Evaluates an expression in the page, awaits a promise, returns the value as JSON. */
  evaluate<T = unknown>(expression: string): Promise<T>
  /** Polls an expression on each animation frame until it is truthy; fails after 5 s. */
  waitFor<T = unknown>(expression: string, bound?: number): Promise<T>
  /** Runs a composition; without `commit` it stays open, and `compose([], text)` commits it. */
  compose(steps: readonly CompositionStep[], commit?: string): Promise<void>
  type(text: string): Promise<void>
  press(key: string, modifiers?: readonly Modifier[]): Promise<void>
  /** Taps the centre of the first element matching `selector`, with touch events. */
  tap(selector: string): Promise<void>
  /**
   * Writes on the clipboard, then runs the browser's native paste command; `png` is an image's
   * bytes in base64, which the paste event carries as a file.
   */
  paste(data: {
    readonly html?: string
    readonly text?: string
    readonly png?: string
  }): Promise<void>
  /**
   * Starts a drag from `from` with the mouse, intercepted (Input.setInterceptDrags): the page's
   * `dragstart` runs, and what it put in `dataTransfer` is returned for `dragOver` and `drop`.
   */
  startDrag(from: Point): Promise<DragData>
  /** Drags `data` over `at` (Input.dispatchDragEvent's dragEnter, then dragOver). */
  dragOver(at: Point, data: DragData): Promise<void>
  /** Drops `data` at `at`; after `startDrag`, releases the mouse there and ends the interception. */
  drop(at: Point, data: DragData): Promise<void>
  /** Moves the mouse to `at`, no button pressed. */
  hover(at: Point): Promise<void>
  /** Clicks `at` with the left button of the mouse. */
  click(at: Point): Promise<void>
  /** The centre of the first element matching `selector`, in the viewport. */
  centre(selector: string): Promise<Point>
  /** What each native `paste` event of the page carried, in order. */
  pasted(): Promise<Pasted[]>
  viewport(
    width: number,
    height: number,
    options?: { readonly mobile?: boolean; readonly touch?: boolean },
  ): Promise<void>
  axTree(): Promise<AXNode[]>
  /** The page's document as JSON, the recorded failures and the last CDP messages. */
  report(): Promise<string>
  close(): Promise<void>
}

/** Bound to the page as `belisamaReport`, by Runtime.addBinding. */
const BINDING = 'belisamaReport'
/** Runs before every document: records native paste events and reports CSP violations. */
const INIT_SCRIPT = `(() => {
  const pastes = []
  Object.defineProperty(window, '__belisamaPastes', { value: pastes })
  addEventListener('paste', (event) => {
    const data = event.clipboardData
    pastes.push({
      types: [...(data ? data.types : [])],
      html: data ? data.getData('text/html') : '',
      text: data ? data.getData('text/plain') : '',
      files: [...(data ? data.files : [])].map(({ name, type, size }) => ({ name, type, size })),
    })
  }, true)
  addEventListener('securitypolicyviolation', (event) => {
    globalThis.${BINDING}('Content-Security-Policy: ' + event.violatedDirective + ' refused ' + event.blockedURI)
  }, true)
})()`

const DEFAULT_VIEWPORT = { width: 1024, height: 768 }
const pages = new Set<Page>()

/** The pages open in this test file, for the end-to-end setup. */
export const openPages = (): readonly Page[] => [...pages]

/**
 * Takes what the pages did against the end-to-end rules since the last call (requests to another
 * origin, exceptions, Content-Security-Policy violations, missing files), as messages; the setup
 * fails a test on any.
 */
export const takeProblems = (list: readonly Page[] = openPages()): string[] =>
  list.flatMap((page) => [
    ...page.foreign.splice(0).map((url) => `request to another origin: ${url}`),
    ...page.errors.splice(0),
  ])

type Exception = { exceptionDetails?: { text?: string; exception?: { description?: string } } }

/** Launches a browser and prepares its page: interception, guards, focus and permissions. */
export async function newPage(
  options: { readonly root?: string; readonly launch?: LaunchOptions } = {},
): Promise<Page> {
  const root = options.root ?? PAGES_ROOT
  const browser = await launch(options.launch)
  const foreign: string[] = []
  const errors: string[] = []
  const { targetInfos } = await browser.send<{ targetInfos: { targetId: string; type: string }[] }>(
    'Target.getTargets',
  )
  const target = targetInfos.find(({ type }) => type === 'page')
  if (target === undefined) {
    await browser.close()
    throw new Error('the browser has no page')
  }
  const { sessionId } = await browser.send<{ sessionId: string }>('Target.attachToTarget', {
    targetId: target.targetId,
    flatten: true,
  })
  const send = <T = CdpParams>(method: string, params: CdpParams = {}) =>
    browser.send<T>(method, params, sessionId)
  const report = (problem: Promise<unknown>) =>
    problem.then(
      () => {},
      (error: Error) => {
        errors.push(error.message)
      },
    )

  const serve = (event: CdpEvent) => {
    const requestId = event.params.requestId
    const url = String((event.params.request as { url?: unknown } | undefined)?.url)
    const kind = classify(url)
    const session = event.sessionId
    if (kind === 'local') {
      void report(browser.send('Fetch.continueRequest', { requestId }, session))
      return
    }
    const file = kind === 'served' ? fileFor(url, root) : undefined
    if (kind === 'foreign' || file === undefined) {
      foreign.push(url)
      void report(
        browser.send('Fetch.failRequest', { requestId, errorReason: 'BlockedByClient' }, session),
      )
      return
    }
    let body: Buffer | undefined
    try {
      body = statSync(file).isFile() ? readFileSync(file) : undefined
    } catch {
      body = undefined
    }
    if (body === undefined) errors.push(`no file for ${url} in ${root}`)
    void report(
      browser.send(
        'Fetch.fulfillRequest',
        {
          requestId,
          responseCode: body === undefined ? 404 : 200,
          responseHeaders: [
            { name: 'Content-Type', value: contentTypeOf(file) },
            { name: 'Cache-Control', value: 'no-store' },
          ],
          body: (body ?? Buffer.alloc(0)).toString('base64'),
        },
        session,
      ),
    )
  }

  // Every target the page starts (frames, workers) is held until its requests are guarded. A
  // dedicated worker has no Fetch domain: its requests reach its page's interception (measured
  // by e2e/cdp.e2e.ts); service and shared workers, which belong to no page, are attached from
  // the browser.
  const guard = async (session: string, type: string) => {
    if (type !== 'worker') {
      await browser.send('Fetch.enable', { patterns: [{ urlPattern: '*' }] }, session)
    }
    await browser.send(
      'Target.setAutoAttach',
      { autoAttach: true, waitForDebuggerOnStart: true, flatten: true },
      session,
    )
  }
  const attached = async (event: CdpEvent) => {
    const child = String(event.params.sessionId)
    if (child === sessionId) return
    const info = event.params.targetInfo as { type?: string; url?: string } | undefined
    try {
      await guard(child, info?.type ?? '')
    } catch (error) {
      errors.push(`cannot guard the ${info?.type} target ${info?.url}: ${(error as Error).message}`)
    }
    await report(browser.send('Runtime.runIfWaitingForDebugger', {}, child))
  }

  browser.on((event) => {
    if (event.method === 'Fetch.requestPaused') serve(event)
    else if (event.method === 'Target.attachedToTarget') void attached(event)
    else if (event.method === 'Runtime.bindingCalled' && event.params.name === BINDING) {
      errors.push(String(event.params.payload))
    } else if (event.method === 'Runtime.exceptionThrown' && event.sessionId === sessionId) {
      const details = (event.params as Exception).exceptionDetails
      errors.push(`exception: ${details?.exception?.description ?? details?.text}`)
    }
  })

  await send('Page.enable')
  await send('Runtime.enable')
  await send('Runtime.addBinding', { name: BINDING })
  await send('Page.addScriptToEvaluateOnNewDocument', { source: INIT_SCRIPT })
  await guard(sessionId, 'page')
  await browser.send('Target.setAutoAttach', {
    autoAttach: true,
    waitForDebuggerOnStart: true,
    flatten: true,
    filter: [{ type: 'service_worker' }, { type: 'shared_worker' }],
  })
  await send('Emulation.setFocusEmulationEnabled', { enabled: true })
  await send('Emulation.setDeviceMetricsOverride', {
    ...DEFAULT_VIEWPORT,
    deviceScaleFactor: 1,
    mobile: false,
  })
  await browser.send('Browser.grantPermissions', {
    origin: ORIGIN,
    permissions: ['clipboardReadWrite', 'clipboardSanitizedWrite'],
  })

  const evaluate = async <T = unknown>(expression: string): Promise<T> => {
    const reply = await send<{ result: { value?: unknown } } & Exception>('Runtime.evaluate', {
      expression,
      returnByValue: true,
      awaitPromise: true,
      userGesture: true,
    })
    const failure = reply.exceptionDetails
    if (failure !== undefined) {
      throw new Error(`evaluate failed: ${failure.exception?.description ?? failure.text}`)
    }
    return reply.result.value as T
  }

  const waitFor = <T = unknown>(expression: string, bound = WAIT_BOUND): Promise<T> =>
    evaluate<T>(`new Promise((resolve, reject) => {
      const start = performance.now()
      const tick = () => {
        let value
        try { value = (${expression}) } catch (error) { reject(error); return }
        if (value) resolve(value)
        else if (performance.now() - start > ${bound}) {
          reject(new Error('waitFor: still false after ${bound} ms: ' + ${JSON.stringify(expression)}))
        } else requestAnimationFrame(tick)
      }
      tick()
    })`)

  const press = async (key: string, modifiers: readonly Modifier[] = []) => {
    for (const params of keyEvents(key, modifiers)) await send('Input.dispatchKeyEvent', params)
  }

  const pasted = () => evaluate<Pasted[]>('window.__belisamaPastes')

  const centre = async (selector: string): Promise<Point> => {
    const point = await evaluate<Point | null>(`(() => {
      const element = document.querySelector(${JSON.stringify(selector)})
      if (element === null) return null
      const box = element.getBoundingClientRect()
      return { x: box.left + box.width / 2, y: box.top + box.height / 2 }
    })()`)
    if (point === null) throw new Error(`no element matches ${selector}`)
    return point
  }

  /** Whether the mouse holds a drag that `startDrag` started. */
  let dragging = false
  const dragEvent = (type: string, at: Point, data: DragData) =>
    send('Input.dispatchDragEvent', { type, x: at.x, y: at.y, data })

  const page: Page = {
    browser,
    foreign,
    errors,
    send,
    async open(path) {
      const loaded = browser.waitForEvent('Page.loadEventFired', { sessionId })
      const { errorText } = await send<{ errorText?: string }>('Page.navigate', {
        url: `${ORIGIN}/${path}`,
      })
      if (errorText !== undefined) {
        void loaded.catch(() => {})
        throw new Error(`cannot open ${path}: ${errorText}`)
      }
      await loaded
    },
    evaluate,
    waitFor,
    async compose(steps, commit) {
      for (const { method, params } of compositionCommands(steps, commit)) {
        await send(method, params)
      }
    },
    async type(text) {
      for (const character of text) await press(character === '\n' ? 'Enter' : character)
    },
    press,
    async tap(selector) {
      const point = await centre(selector)
      for (const params of touchEvents(point.x, point.y)) {
        await send('Input.dispatchTouchEvent', params)
      }
    },
    async paste({ html, text, png }) {
      const items = {
        ...(html !== undefined && { 'text/html': html }),
        ...(text !== undefined && { 'text/plain': text }),
      }
      const image =
        png === undefined
          ? ''
          : `['image/png', new Blob([Uint8Array.from(atob(${JSON.stringify(png)}), (c) => c.charCodeAt(0))], { type: 'image/png' })],`
      await evaluate(`navigator.clipboard.write([new ClipboardItem(Object.fromEntries([
        ${image}
        ...Object.entries(${JSON.stringify(items)}).map(([type, value]) => [type, new Blob([value], { type })]),
      ]))])`)
      const before = (await pasted()).length
      const [down, up] = keyEvents('v', ['Control'])
      await send('Input.dispatchKeyEvent', { ...down, commands: ['paste'] })
      await send('Input.dispatchKeyEvent', up ?? {})
      await waitFor(`window.__belisamaPastes.length > ${before}`)
    },
    pasted,
    async startDrag(from) {
      await send('Input.setInterceptDrags', { enabled: true })
      const intercepted = browser.waitForEvent('Input.dragIntercepted', { sessionId })
      dragging = true
      try {
        for (const params of dragStartEvents(from)) await send('Input.dispatchMouseEvent', params)
        return (await intercepted).params.data as DragData
      } catch (error) {
        void intercepted.catch(() => {})
        throw error
      }
    },
    async dragOver(at, data) {
      await dragEvent('dragEnter', at, data)
      await dragEvent('dragOver', at, data)
    },
    async drop(at, data) {
      await dragEvent('drop', at, data)
      if (!dragging) return
      dragging = false
      await send('Input.dispatchMouseEvent', {
        type: 'mouseReleased',
        ...at,
        button: 'left',
        buttons: 0,
        clickCount: 1,
      })
      await send('Input.setInterceptDrags', { enabled: false })
    },
    async hover(at) {
      await send('Input.dispatchMouseEvent', {
        type: 'mouseMoved',
        ...at,
        button: 'none',
        buttons: 0,
      })
    },
    async click(at) {
      for (const params of clickEvents(at)) await send('Input.dispatchMouseEvent', params)
    },
    centre,
    async viewport(width, height, { mobile = false, touch = false } = {}) {
      await send('Emulation.setDeviceMetricsOverride', {
        width,
        height,
        deviceScaleFactor: 1,
        mobile,
      })
      await send('Emulation.setTouchEmulationEnabled', {
        enabled: touch,
        ...(touch && { maxTouchPoints: 5 }),
      })
    },
    async axTree() {
      const { nodes } = await send<{ nodes: AXNode[] }>('Accessibility.getFullAXTree')
      return nodes
    },
    async report() {
      let document: string
      try {
        document = await evaluate<string>(
          'JSON.stringify(globalThis.e2e?.editor?.getJSON() ?? null, null, 2)',
        )
      } catch (error) {
        document = `(unavailable: ${(error as Error).message})`
      }
      return [
        `document: ${document}`,
        `foreign requests: ${JSON.stringify(foreign)}`,
        `errors: ${JSON.stringify(errors)}`,
        'last CDP messages:',
        ...browser.recent().map((entry) => `  ${entry}`),
      ].join('\n')
    },
    async close() {
      pages.delete(page)
      await browser.close()
      // What the page did after the last test's check fails the file.
      const late = takeProblems([page])
      if (late.length > 0)
        throw new Error(`the page broke the end-to-end rules:\n${late.join('\n')}`)
    },
  }
  pages.add(page)
  return page
}
