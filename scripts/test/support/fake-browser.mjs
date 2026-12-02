// SPDX-License-Identifier: CECILL-C
// A fake browser for the CDP client's tests (scripts/test/cdp.test.ts): it reads commands on file
// descriptor 3 and answers on 4, as Chromium does with --remote-debugging-pipe. `Browser.close`
// ends it cleanly, `Fake.crash` kills it; with `--exit-at-once` it exits before answering.
import { createReadStream, writeSync } from 'node:fs'

if (process.argv.includes('--exit-at-once')) process.exit(3)

let pending = ''
const answer = (message) => writeSync(4, `${JSON.stringify(message)}\0`)
createReadStream(null, { fd: 3 }).on('data', (chunk) => {
  pending += chunk.toString('utf8')
  const parts = pending.split('\0')
  pending = parts.pop() ?? ''
  for (const part of parts) {
    const { id, method } = JSON.parse(part)
    if (method === 'Fake.crash') process.exit(1)
    if (method === 'Browser.close') {
      answer({ id, result: {} })
      process.exit(0)
    }
    answer(
      method === 'Browser.getVersion'
        ? { id, result: { product: 'Fake/1.0' } }
        : { id, error: { message: `'${method}' wasn't found` } },
    )
  }
})
