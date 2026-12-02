// SPDX-License-Identifier: CECILL-C
// The CDP client of the end-to-end tests (ADR 0007, section 2), against a fake pipe and a fake
// browser process: framing, replies, errors, events, timeouts and every exit path.
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { PassThrough } from 'node:stream'
import { describe, expect, it } from 'vitest'
import { CdpError, chromiumArguments, connect, launch } from '../lib/cdp.ts'

/** A fake pipe: what the client writes, read back as messages, and a way to answer. */
function fakePipe(options: { timeout?: number; keep?: number } = {}) {
  const toBrowser = new PassThrough()
  const fromBrowser = new PassThrough()
  const sent: Record<string, unknown>[] = []
  let pending = ''
  toBrowser.on('data', (chunk: Buffer) => {
    pending += chunk.toString('utf8')
    const parts = pending.split('\0')
    pending = parts.pop() ?? ''
    for (const part of parts) sent.push(JSON.parse(part) as Record<string, unknown>)
  })
  const connection = connect(toBrowser, fromBrowser, options)
  const answer = (message: unknown) => fromBrowser.write(`${JSON.stringify(message)}\0`)
  return { connection, sent, fromBrowser, answer }
}

const tick = () => new Promise((resolve) => setImmediate(resolve))
const FAKE_BROWSER = join(import.meta.dirname, 'support', 'fake-browser.mjs')

describe('connect', () => {
  it('sends each command as one NUL-terminated JSON message, with its session', async () => {
    const { connection, sent, answer } = fakePipe()
    const first = connection.send('Browser.getVersion')
    const second = connection.send('Runtime.evaluate', { expression: '1' }, 'S1')
    await tick()
    expect(sent).toEqual([
      { id: 1, method: 'Browser.getVersion', params: {} },
      { id: 2, method: 'Runtime.evaluate', params: { expression: '1' }, sessionId: 'S1' },
    ])
    answer({ id: 2, result: { value: 2 }, sessionId: 'S1' })
    answer({ id: 1, result: { product: 'Chrome' } })
    expect(await first).toEqual({ product: 'Chrome' })
    expect(await second).toEqual({ value: 2 })
    connection.close()
  })

  it('reads messages split across chunks, several in one chunk, and split characters', async () => {
    const { connection, fromBrowser } = fakePipe()
    const events: string[] = []
    connection.on((event) => events.push(`${event.method}:${String(event.params.text)}`))
    const reply = connection.send('Input.insertText', { text: 'é' })
    const bytes = Buffer.from(
      `${JSON.stringify({ method: 'A.one', params: { text: 'é' } })}\0${JSON.stringify({ id: 1, result: {} })}\0${JSON.stringify({ method: 'A.two', params: { text: '´' } })}\0`,
      'utf8',
    )
    const split = bytes.indexOf(Buffer.from('é', 'utf8')) + 1 // inside the two bytes of é
    fromBrowser.write(bytes.subarray(0, split))
    await tick()
    expect(events).toEqual([])
    fromBrowser.write(bytes.subarray(split))
    expect(await reply).toEqual({})
    expect(events).toEqual(['A.one:é', 'A.two:´'])
    connection.close()
  })

  it("rejects a command with its method and the browser's message", async () => {
    const { connection, answer } = fakePipe()
    const reply = connection.send('Input.imeSetComposition', { text: 'x' })
    answer({ id: 1, error: { code: -32601, message: "'Input.imeSetComposition' wasn't found" } })
    await expect(reply).rejects.toThrow(
      new CdpError("Input.imeSetComposition: 'Input.imeSetComposition' wasn't found"),
    )
    connection.close()
  })

  it('delivers events to listeners until they unsubscribe, and to waiters that match', async () => {
    const { connection, answer } = fakePipe()
    const seen: string[] = []
    const off = connection.on((event) => seen.push(event.method))
    const load = connection.waitForEvent('Page.loadEventFired', { sessionId: 'S1' })
    const paused = connection.waitForEvent('Fetch.requestPaused', {
      predicate: (params) => params.requestId === 'r2',
    })
    answer({ method: 'Page.loadEventFired', params: {}, sessionId: 'S0' })
    answer({ method: 'Fetch.requestPaused', params: { requestId: 'r1' } })
    answer({ method: 'Page.loadEventFired', params: { timestamp: 1 }, sessionId: 'S1' })
    answer({ method: 'Fetch.requestPaused', params: { requestId: 'r2' } })
    expect(await load).toEqual({
      method: 'Page.loadEventFired',
      params: { timestamp: 1 },
      sessionId: 'S1',
    })
    expect((await paused).params).toEqual({ requestId: 'r2' })
    off()
    answer({ method: 'Late.event', params: {} })
    await tick()
    expect(seen).toEqual([
      'Page.loadEventFired',
      'Fetch.requestPaused',
      'Page.loadEventFired',
      'Fetch.requestPaused',
    ])
    connection.close()
  })

  it('rejects pending commands and waiters when the pipe ends, and every later command', async () => {
    const { connection, fromBrowser } = fakePipe()
    const reply = connection.send('Page.navigate', { url: 'https://belisama.test/' })
    const waiter = connection.waitForEvent('Page.loadEventFired')
    // Caught at once: Bun's `expect(…).rejects` on a pending promise would wait for it here.
    const failures = Promise.all([reply.catch(String), waiter.catch(String)])
    fromBrowser.end()
    expect(await failures).toEqual([
      'CdpError: Page.navigate: the browser closed the connection',
      'CdpError: Page.loadEventFired: the browser closed the connection',
    ])
    await connection.closed
    await expect(connection.send('Browser.getVersion')).rejects.toThrow(
      new CdpError('Browser.getVersion: the browser closed the connection'),
    )
  })

  it('closes on a message that is not JSON', async () => {
    const { connection, fromBrowser } = fakePipe()
    const reply = connection.send('Browser.getVersion')
    fromBrowser.write('not json\0')
    await expect(reply).rejects.toThrow(
      new CdpError('Browser.getVersion: unreadable message from the browser: not json'),
    )
  })

  it('bounds commands and waits by a timeout', async () => {
    const { connection } = fakePipe({ timeout: 5 })
    await expect(connection.send('Browser.getVersion')).rejects.toThrow(
      new CdpError('Browser.getVersion: no answer within 5 ms'),
    )
    await expect(connection.waitForEvent('Page.loadEventFired', { timeout: 5 })).rejects.toThrow(
      new CdpError('Page.loadEventFired: no event within 5 ms'),
    )
    connection.close()
  })

  it('keeps the last commands, replies and events for a failure report', async () => {
    const { connection, answer } = fakePipe({ keep: 3 })
    const reply = connection.send('Runtime.evaluate', { expression: 'x'.repeat(500) }, 'S1')
    answer({ method: 'Runtime.consoleAPICalled', params: { type: 'log' }, sessionId: 'S1' })
    answer({ id: 1, error: { message: 'boom' } })
    await expect(reply).rejects.toThrow(CdpError)
    answer({ method: 'Page.frameNavigated', params: {} })
    await tick()
    const recent = connection.recent()
    expect(recent).toHaveLength(3)
    expect(recent[0]).toBe('← S1 Runtime.consoleAPICalled {"type":"log"}')
    expect(recent[1]).toBe('← #1 error {"message":"boom"}')
    expect(recent[2]).toBe('← Page.frameNavigated {}')
    connection.close()
  })

  it('cuts long entries of the report', async () => {
    const { connection } = fakePipe()
    void connection.send('Runtime.evaluate', { expression: 'x'.repeat(500) }).catch(() => {})
    const [entry] = connection.recent()
    expect(entry?.startsWith('→ #1 Runtime.evaluate {"expression":"xxx')).toBe(true)
    expect(entry?.endsWith('…')).toBe(true)
    expect(entry?.length).toBeLessThanOrEqual(301)
    connection.close()
  })
})

describe('chromiumArguments', () => {
  it('runs headless over the pipe, with a fresh profile and the flags of ADR 0007', () => {
    const args = chromiumArguments('/tmp/belisama-e2e-x')
    for (const flag of [
      '--headless',
      '--remote-debugging-pipe',
      '--user-data-dir=/tmp/belisama-e2e-x',
      '--no-sandbox',
      '--disable-dev-shm-usage',
      '--disable-background-networking',
      '--disable-component-update',
      '--disable-sync',
      '--disable-breakpad',
      '--disable-domain-reliability',
      '--no-first-run',
      '--metrics-recording-only',
    ]) {
      expect(args).toContain(flag)
    }
    expect(args.at(-1)).toBe('about:blank')
    expect(args.some((flag) => /remote-debugging-port|enable-remote-extensions/.test(flag))).toBe(
      false,
    )
  })
})

describe('launch', () => {
  it('speaks to the browser over file descriptors 3 and 4, then closes it and its profile', async () => {
    const browser = await launch({ executable: process.execPath, prefix: [FAKE_BROWSER] })
    expect(existsSync(browser.profile)).toBe(true)
    expect(await browser.send('Browser.getVersion')).toEqual({ product: 'Fake/1.0' })
    await browser.close()
    expect(existsSync(browser.profile)).toBe(false)
    await expect(browser.send('Browser.getVersion')).rejects.toThrow(CdpError)
    await browser.close() // closing twice is harmless
  })

  it('rejects pending commands when the browser dies, and still removes the profile', async () => {
    const browser = await launch({ executable: process.execPath, prefix: [FAKE_BROWSER] })
    await expect(browser.send('Fake.crash')).rejects.toThrow(
      new CdpError('Fake.crash: the browser closed the connection'),
    )
    await browser.close()
    expect(existsSync(browser.profile)).toBe(false)
  })

  it('reports a browser that cannot start', async () => {
    await expect(
      launch({ executable: process.execPath, prefix: [FAKE_BROWSER, '--exit-at-once'] }),
    ).rejects.toThrow(/the browser closed the connection/)
    await expect(launch({ executable: '/nonexistent/chromium' })).rejects.toThrow(
      /\/nonexistent\/chromium/,
    )
  })
})
