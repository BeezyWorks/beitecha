/** Puts up one bulletin's sponsorships, announcements and cancellations through Beitecha's API, and says what became of each. */
import { todayIn, type Entry, type Notice, type Operation, type Schedule } from '@beitecha/engine'

import type { Bulletin } from './parse'
import { splitSponsors } from './sponsor'
import { plan, said, type Change } from './plan'

export interface Api {
  schedule(): Promise<Schedule>
  /** Throws `Refused` when it is this one operation that Beitecha won't take; anything else is worth retrying. */
  write(op: Operation): Promise<{ status: string; after: Entry[]; reason?: string }>
}

export class Refused extends Error {}

/** What the importer remembers between bulletins. */
export interface Memory {
  /** The API key's connection, learned from the first write. */
  connectionId?: string
  /** What it last wrote to each notice (`said`): one that differs now was edited by hand, and is left alone. */
  written: Record<string, string>
}

export interface Outcome {
  added: string[]
  updated: string[]
  waiting: string[]
  skipped: string[]
  already: string[]
}

export async function publish(api: Api, bulletin: Bulletin, memory: Memory): Promise<Outcome> {
  const schedule = await api.schedule()
  const today = todayIn(schedule.settings.location.timeZone)
  const out: Outcome = { added: [], updated: [], waiting: [], skipped: [], already: [] }
  if (bulletin.to < today) {
    out.skipped.push(`The whole bulletin: its week ended on ${bulletin.to}`)
    return out
  }

  const planned = plan(bulletin, schedule, {
    connectionId: memory.connectionId ?? 'bulletin-import',
    today,
    written: new Map(Object.entries(memory.written)),
    announcementsOnly: true,
  })
  out.already = planned.already
  out.skipped = [...planned.review]

  const write = async ({ op, what }: Change, done: string[]) => {
    try {
      const result = await api.write(op)
      if (result.status === 'pending') {
        out.waiting.push(`${what}\n      ${result.reason ?? ''}`)
        return
      }
      for (const { list, item } of result.after)
        if (list === 'notices') {
          const notice = item as Notice
          memory.written[item.id] = said(notice)
          memory.connectionId = notice.origin?.connectionId ?? memory.connectionId
        }
      done.push(what)
    } catch (e) {
      if (!(e instanceof Refused)) throw e
      out.skipped.push(`${what}: ${e.message}`)
    }
  }
  for (const change of planned.add) await write(change, out.added)
  for (const change of planned.update) await write(change, out.updated)
  return out
}

export function report(bulletin: Bulletin, outcome: Outcome): { subject: string; body: string } {
  const unparted = [
    ...bulletin.announcementSponsors.map((line) => ({ what: 'Announcement sponsor', line })),
    ...bulletin.sponsorships.map((s) => ({ what: s.label, line: s.text, labelled: true })),
  ]
    .filter(({ line, ...s }) => !splitSponsors(line, 'labelled' in s)[0].sponsoredBy)
    .map(({ what, line }) => `${what}: ${line}`)
  const sections: [string, string[]][] = [
    ['Not added', outcome.skipped],
    ['As written, since the sponsor and dedication could not be told apart', unparted],
    ['Waiting for approval', outcome.waiting],
    ['Added', outcome.added],
    ['Updated', outcome.updated],
    ['Already there', outcome.already],
    ["Lines in the PDF that couldn't be read", bulletin.warnings],
  ]
  const counts = [
    `${outcome.added.length} added`,
    `${outcome.updated.length} updated`,
    `${outcome.skipped.length} not added`,
    ...(outcome.waiting.length ? [`${outcome.waiting.length} waiting`] : []),
  ].join(', ')
  return {
    subject: `Bulletin of ${bulletin.shabbos}: ${counts}`,
    body: [
      ...sections
        .filter(([, lines]) => lines.length)
        .map(
          ([title, lines]) =>
            `${title} (${lines.length})\n${lines.map((l) => `  - ${l}`).join('\n')}`,
        ),
      'Yahrzeits, refuah names and times are not imported; only what the bulletin cancels is.',
    ].join('\n\n'),
  }
}
