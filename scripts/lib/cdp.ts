// SPDX-License-Identifier: CECILL-C
// A Chrome DevTools Protocol client for the end-to-end tests (ADR 0007, section 2), with no
// dependency: Chromium is started with --remote-debugging-pipe, reads commands on its file
// descriptor 3 and writes replies and events on 4, as JSON messages separated by NUL bytes.
// Only node:* APIs, so that it runs under Node and Bun.
import { spawn } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Readable, Writable } from 'node:stream'

export type CdpParams = Record<string, unknown>

export type CdpEvent = {
  readonly method: string
  readonly params: CdpParams
  readonly sessionId?: string
}

/** A failed command, a closed connection or a timeout, named with the CDP method it concerns. */
export class CdpError extends Error {
  override name = 'CdpError'
}

export type WaitOptions = {
  /** Only events of this session (a target attached with `flatten`). */
  readonly sessionId?: string
  readonly predicate?: (params: CdpParams) => boolean
  /** In milliseconds; the connection's timeout by default. */
  readonly timeout?: number
}

export type Connection = {
  send<T = CdpParams>(method: string, params?: CdpParams, sessionId?: string): Promise<T>
  /** Calls `listener` with every event; returns the function that unsubscribes it. */
  on(listener: (event: CdpEvent) => void): () => void
  /** The next event named `method` that matches the options. */
  waitForEvent(method: string, options?: WaitOptions): Promise<CdpEvent>
  /** The last commands, replies and events, cut to 300 characters each, for a failure report. */
  recent(): readonly string[]
  /** Settles when the connection is closed, from either side. */
  readonly closed: Promise<void>
  close(): void
}

export type ConnectOptions = {
  /** Bound of each command and each wait, in milliseconds; 10 s by default. */
  readonly timeout?: number
  /** How many entries `recent()` keeps; 40 by default. */
  readonly keep?: number
}

type Reply = {
  readonly id?: number
  readonly method?: string
  readonly params?: CdpParams
  readonly result?: CdpParams
  readonly error?: { readonly message: string }
  readonly sessionId?: string
}

type Pending = {
  readonly method: string
  readonly resolve: (value: CdpParams) => void
  readonly reject: (error: Error) => void
}

const ENTRY_LENGTH = 300
const cut = (text: string) =>
  text.length > ENTRY_LENGTH ? `${text.slice(0, ENTRY_LENGTH - 1)}…` : text

/** A CDP connection over a pair of streams: `output` to the browser, `input` from it. */
export function connect(
  output: Writable,
  input: Readable,
  options: ConnectOptions = {},
): Connection {
  const timeout = options.timeout ?? 10_000
  const keep = options.keep ?? 40
  const pending = new Map<number, Pending>()
  const listeners = new Set<(event: CdpEvent) => void>()
  const log: string[] = []
  let nextId = 0
  let buffer = Buffer.alloc(0)
  let ended: string | undefined
  let markClosed: () => void = () => {}
  const closed = new Promise<void>((resolve) => {
    markClosed = resolve
  })

  const record = (entry: string) => {
    log.push(cut(entry))
    if (log.length > keep) log.splice(0, log.length - keep)
  }

  const end = (reason: string) => {
    if (ended !== undefined) return
    ended = reason
    for (const { method, reject } of pending.values()) {
      reject(new CdpError(`${method}: ${reason}`))
    }
    pending.clear()
    for (const listener of [...listeners]) listener({ method: '', params: { closed: reason } })
    listeners.clear()
    input.off('data', onData)
    output.end()
    markClosed()
  }

  const dispatch = (message: Reply) => {
    const session = message.sessionId === undefined ? '' : `${message.sessionId} `
    if (message.id !== undefined) {
      const waiting = pending.get(message.id)
      if (message.error !== undefined) {
        record(`← ${session}#${message.id} error ${JSON.stringify(message.error)}`)
      }
      if (waiting === undefined) return
      pending.delete(message.id)
      if (message.error === undefined) waiting.resolve(message.result ?? {})
      else waiting.reject(new CdpError(`${waiting.method}: ${message.error.message}`))
      return
    }
    if (message.method === undefined) return
    const event: CdpEvent = {
      method: message.method,
      params: message.params ?? {},
      ...(message.sessionId !== undefined && { sessionId: message.sessionId }),
    }
    record(`← ${session}${event.method} ${JSON.stringify(event.params)}`)
    for (const listener of [...listeners]) listener(event)
  }

  function onData(chunk: Buffer | string) {
    buffer = Buffer.concat([buffer, typeof chunk === 'string' ? Buffer.from(chunk) : chunk])
    for (let index = buffer.indexOf(0); index !== -1; index = buffer.indexOf(0)) {
      const text = buffer.subarray(0, index).toString('utf8')
      buffer = buffer.subarray(index + 1)
      let message: Reply
      try {
        message = JSON.parse(text) as Reply
      } catch {
        end(`unreadable message from the browser: ${cut(text)}`)
        return
      }
      dispatch(message)
      if (ended !== undefined) return
    }
  }

  const onEnd = () => end('the browser closed the connection')
  input.on('data', onData)
  input.once('end', onEnd)
  input.once('close', onEnd)
  input.once('error', onEnd)
  output.once('error', onEnd)

  const send = <T = CdpParams>(
    method: string,
    params: CdpParams = {},
    sessionId?: string,
  ): Promise<T> => {
    if (ended !== undefined) return Promise.reject(new CdpError(`${method}: ${ended}`))
    nextId += 1
    const id = nextId
    const message = { id, method, params, ...(sessionId !== undefined && { sessionId }) }
    const text = JSON.stringify(message)
    record(
      `→ ${sessionId === undefined ? '' : `${sessionId} `}#${id} ${method} ${JSON.stringify(params)}`,
    )
    return new Promise<T>((resolve, reject) => {
      const timer = setTimeout(() => {
        pending.delete(id)
        reject(new CdpError(`${method}: no answer within ${timeout} ms`))
      }, timeout)
      pending.set(id, {
        method,
        resolve: (value) => {
          clearTimeout(timer)
          resolve(value as T)
        },
        reject: (error) => {
          clearTimeout(timer)
          reject(error)
        },
      })
      output.write(`${text}\0`)
    })
  }

  const on = (listener: (event: CdpEvent) => void) => {
    listeners.add(listener)
    return () => {
      listeners.delete(listener)
    }
  }

  const waitForEvent = (method: string, wait: WaitOptions = {}): Promise<CdpEvent> => {
    if (ended !== undefined) return Promise.reject(new CdpError(`${method}: ${ended}`))
    const bound = wait.timeout ?? timeout
    return new Promise<CdpEvent>((resolve, reject) => {
      const timer = setTimeout(() => {
        off()
        reject(new CdpError(`${method}: no event within ${bound} ms`))
      }, bound)
      const off = on((event) => {
        if (event.method === '' && ended !== undefined) {
          clearTimeout(timer)
          off()
          reject(new CdpError(`${method}: ${ended}`))
          return
        }
        if (event.method !== method) return
        if (wait.sessionId !== undefined && event.sessionId !== wait.sessionId) return
        if (wait.predicate !== undefined && !wait.predicate(event.params)) return
        clearTimeout(timer)
        off()
        resolve(event)
      })
    })
  }

  return {
    send,
    on: (listener) => on((event) => event.method !== '' && listener(event)),
    waitForEvent,
    recent: () => [...log],
    closed,
    close: () => end('the connection was closed'),
  }
}

/**
 * Chromium's command line (ADR 0007, sections 1 and 8): headless, driven over the pipe, with a
 * throw-away profile, no sandbox (the container is the boundary), /dev/shm left alone, and every
 * background service that could reach a network or report usage turned off.
 */
export function chromiumArguments(profile: string): string[] {
  return [
    '--headless',
    '--remote-debugging-pipe',
    `--user-data-dir=${profile}`,
    '--no-sandbox',
    '--disable-dev-shm-usage',
    '--disable-gpu',
    '--disable-background-networking',
    '--disable-component-update',
    '--disable-sync',
    '--disable-breakpad',
    '--disable-domain-reliability',
    '--no-first-run',
    '--no-default-browser-check',
    '--metrics-recording-only',
    'about:blank',
  ]
}

export type Browser = Connection & {
  /** The throw-away profile directory, removed by `close`. */
  readonly profile: string
  /** Closes the browser, kills it if it does not exit, and removes its profile. */
  close(): Promise<void>
}

export type LaunchOptions = ConnectOptions & {
  /**
   * The browser to run: Debian's binary by default, not its /usr/bin/chromium wrapper, which
   * exports Google API keys and adds flags (enable-remote-extensions) from /etc/chromium.d.
   */
  readonly executable?: string
  /** Arguments before Chromium's own, for a fake browser run by an interpreter. */
  readonly prefix?: readonly string[]
}

export const CHROMIUM = '/usr/lib/chromium/chromium'

/** Starts a browser on a fresh profile under the temporary directory, and connects to it. */
export async function launch(options: LaunchOptions = {}): Promise<Browser> {
  const executable = options.executable ?? process.env.BELISAMA_CHROMIUM ?? CHROMIUM
  const profile = mkdtempSync(join(tmpdir(), 'belisama-e2e-'))
  const child = spawn(executable, [...(options.prefix ?? []), ...chromiumArguments(profile)], {
    stdio: ['ignore', 'ignore', 'pipe', 'pipe', 'pipe'],
    // Its own process group, so that `kill` also stops the helper processes (renderers, the
    // zygote, utilities), which would otherwise outlive it and keep writing in the profile.
    detached: true,
  })
  let stderr = ''
  child.stderr?.on('data', (chunk: Buffer) => {
    stderr = (stderr + chunk.toString('utf8')).slice(-4000)
  })
  const exited = new Promise<void>((resolve) => {
    if (child.exitCode !== null || child.signalCode !== null) resolve()
    child.once('exit', () => resolve())
    child.once('error', () => resolve())
  })
  const kill = () => {
    try {
      if (child.pid !== undefined) process.kill(-child.pid, 'SIGKILL')
    } catch {
      // The group is gone already.
    }
    if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL')
  }
  process.once('exit', kill)
  // A helper process killed with the group may have been writing in the profile a moment before
  // (ENOTEMPTY was seen before the group was killed): rmSync retries if so.
  const removeProfile = () =>
    rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 50 })
  try {
    await new Promise<void>((resolve, reject) => {
      child.once('spawn', resolve)
      child.once('error', reject)
    })
  } catch (error) {
    process.off('exit', kill)
    removeProfile()
    throw new CdpError(`${executable}: ${(error as Error).message}`)
  }
  // The browser's end of the pipe: what it reads (3) and what it writes (4).
  const output = child.stdio[3] as Writable
  const input = child.stdio[4] as Readable
  const connection = connect(output, input, options)

  let closing: Promise<void> | undefined
  const close = (): Promise<void> => {
    closing ??= (async () => {
      // The browser exits by itself after Browser.close; it is killed after 2 s at most.
      await Promise.race([
        connection.send('Browser.close').then(
          () => exited,
          () => {},
        ),
        exited,
        new Promise((resolve) => setTimeout(resolve, 2000)),
      ])
      connection.close()
      kill()
      await exited
      process.off('exit', kill)
      removeProfile()
    })()
    return closing
  }

  try {
    await connection.send('Browser.getVersion')
  } catch (error) {
    await close()
    const tail = stderr.trim() === '' ? '' : `\n${stderr.trim()}`
    throw new CdpError(`${(error as Error).message}${tail}`)
  }
  return { ...connection, profile, close }
}
