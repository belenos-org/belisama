// SPDX-License-Identifier: CECILL-C
// Merges the steps of orca-drive.ts with what Orca said (its debug log's "SPEECH OUTPUT" lines),
// in time order: `bun scripts/manual/orca-transcript.ts <drive.log> <orca.log>`.
import { readFileSync } from 'node:fs'

const [drivePath, orcaPath] = process.argv.slice(2)
if (drivePath === undefined || orcaPath === undefined) {
  console.error('usage: orca-transcript.ts <drive.log> <orca.log>')
  process.exit(1)
}
type Line = { time: string; kind: string; text: string }
const lines: Line[] = []
for (const line of readFileSync(drivePath, 'utf8').split('\n')) {
  const match = /^(STEP|STATE) (\d\d:\d\d:\d\d\.\d+) (.*)$/.exec(line)
  if (match) {
    lines.push({
      time: match[2] ?? '',
      kind: match[1] === 'STEP' ? 'step' : 'state',
      text: match[3] ?? '',
    })
  } else if (line.trim() !== '') {
    lines.push({ time: '99', kind: 'drive', text: line.trim() })
  }
}
for (const line of readFileSync(orcaPath, 'utf8').split('\n')) {
  const match = /^(\d\d:\d\d:\d\d\.\d+) - SPEECH OUTPUT: '(.*?)'(?: \{.*)?$/.exec(line)
  if (match) lines.push({ time: match[1] ?? '', kind: 'said', text: match[2] ?? '' })
}
lines.sort((a, b) => (a.time < b.time ? -1 : a.time > b.time ? 1 : 0))
const label: Record<string, string> = { step: '==>', state: '...', said: ' said ', drive: '!!!' }
for (const { time, kind, text } of lines) console.log(`${time.slice(0, 12)} ${label[kind]} ${text}`)
