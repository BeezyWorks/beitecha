/** `pnpm dry-run <bulletin.pdf> [shul-slug] [--json]`: what the bulletin would change. Writes nothing. */
import { readFileSync } from 'node:fs'

import type { Schedule } from '@beitecha/engine'

import { parse } from './parse'
import { readPdf } from './pdf'
import { plan } from './plan'

const args = process.argv.slice(2)
const json = args.includes('--json')
const [file, slug = 'young-israel-of-st-louis'] = args.filter((a) => !a.startsWith('--'))
if (!file) throw new Error('Usage: pnpm dry-run <bulletin.pdf> [shul-slug] [--json]')

const { items, rules } = await readPdf(new Uint8Array(readFileSync(file)))
const bulletin = parse(items, rules)
const response = await fetch(`https://beitecha.baderech.app/api/shuls/${slug}`)
if (!response.ok) throw new Error(`Could not read the shul: ${response.status}`)
const { schedule } = (await response.json()) as { schedule: Schedule }
// The connection that already writes to this shul, so its limits count what it has up.
const connection = schedule.notices.find((n) => n.origin)?.origin?.connectionId ?? 'dry-run'
const result = plan(bulletin, schedule, { connectionId: connection })

if (json) console.log(JSON.stringify({ bulletin, plan: result }, null, 2))
else {
  console.log(`Bulletin ${bulletin.from} to ${bulletin.to}`)
  for (const [title, lines] of [
    ['Would add', result.add.map((a) => a.what)],
    ['Would update', result.update.map((a) => a.what)],
    ['Needs a person', result.review],
    ['Times that differ', result.times],
    ['Already there', result.already],
    ['Parser warnings', bulletin.warnings],
  ] as const) {
    console.log(`\n## ${title} (${lines.length})`)
    for (const line of lines) console.log(`  - ${line}`)
  }
}
