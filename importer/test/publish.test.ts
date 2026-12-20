import { describe, expect, it } from 'vitest'

import { addDays, applyOperation, todayIn, type Operation, type Schedule } from '@beitecha/engine'

import { bulletinsIn } from '../src/email'
import type { Bulletin } from '../src/parse'
import { publish, Refused, report, type Api, type Memory } from '../src/publish'

const TZ = 'America/Chicago'
const today = todayIn(TZ)
const shabbos = addDays(today, (6 - new Date(`${today}T00:00:00Z`).getUTCDay() + 7) % 7)

const bulletin = (news: string, sponsor = 'Sponsored by the Alephs.'): Bulletin => ({
  from: shabbos,
  to: addDays(shabbos, 6),
  shabbos,
  announcementSponsors: ['The Beises upon a new home.'],
  sponsorships: [{ label: 'Main Kiddush', text: sponsor }],
  times: [],
  cancelled: [],
  yahrzeits: [{ day: 1, month: 10, name: 'Not Imported' }],
  cholim: ['לא מיובא'],
  news: [
    { section: 'shul', title: 'Book Club', text: news },
    ...Array.from({ length: 12 }, (_, i) => ({
      section: 'shul' as const,
      title: `Item ${i}`,
      text: `Something quite different number${i} happens${i} here${i}.`,
    })),
  ],
  warnings: [],
})

/** Beitecha, as far as the importer sees it: the engine's own operations over one schedule. */
function fake() {
  let schedule: Schedule = {
    settings: { location: { latitude: 38.66, longitude: -90.33, timeZone: TZ }, zmanim: {} },
    events: [
      {
        id: 'kiddush',
        name: { en: 'Kiddush' },
        kind: 'other',
        rules: [{ when: { tag: 'shabbos' }, time: { clock: '11:00' } }],
      },
      {
        id: 'shiur',
        name: { en: 'Pre Mincha Shiur' },
        kind: 'shiur',
        rules: [{ when: { tag: 'shabbos' }, time: { clock: '15:30' } }],
      },
      {
        id: 'mincha',
        name: { en: 'Mincha' },
        kind: 'minyan',
        rules: [{ when: { tag: 'shabbos' }, time: { clock: '16:10' } }],
      },
    ],
    exceptions: [],
    notices: [],
  } as unknown as Schedule
  const api: Api = {
    schedule: async () => schedule,
    write: async (op: Operation) => {
      const result = applyOperation(schedule, op, { today, connectionId: 'key-1' })
      if ('error' in result) throw new Refused(result.error.message)
      schedule = result.schedule
      return { status: 'applied', after: result.after }
    },
  }
  return { api, now: () => schedule }
}

const memory = (): Memory => ({ written: {} })

describe('publishing a bulletin', () => {
  it('puts up sponsorships and every announcement, and nothing else', async () => {
    const { api, now } = fake()
    const out = await publish(api, bulletin('Meets Sunday.'), memory())
    expect(out.skipped).toEqual([])
    expect(out.added).toHaveLength(15)
    expect(now().notices).toHaveLength(15)
    expect(now().yahrzeits ?? []).toEqual([])
    expect(now().cholim ?? []).toEqual([])
  })

  it('does nothing the second time, and updates its own when the wording changes', async () => {
    const { api, now } = fake()
    const kept = memory()
    await publish(api, bulletin('Meets Sunday.'), kept)
    expect(kept.connectionId).toBe('key-1')
    const again = await publish(api, bulletin('Meets Sunday.'), kept)
    expect([again.added, again.updated, again.skipped]).toEqual([[], [], []])
    const changed = await publish(
      api,
      bulletin('Meets Monday instead.', 'Sponsored by the Gimmels.'),
      kept,
    )
    expect(changed.updated).toHaveLength(2)
    expect(changed.added).toEqual([])
    expect(now().notices).toHaveLength(15)
    expect(JSON.stringify(now().notices)).toContain('Meets Monday instead.')
    expect(JSON.stringify(now().notices)).toContain('Gimmels')
  })

  it('keeps the sponsor apart from the dedication', async () => {
    const { api, now } = fake()
    const kept = memory()
    const line = 'Sponsored by the Alephs in honor of a bat mitzvah.'
    await publish(api, bulletin('x', line), kept)
    const sponsors = () => now().notices.filter((n) => n.kind === 'sponsor')
    expect(sponsors()).toEqual([
      expect.objectContaining({
        sponsoredBy: { en: 'The Beises' },
        inHonorOf: { en: 'Upon a new home.' },
      }),
      expect.objectContaining({
        sponsoredBy: { en: 'the Alephs' },
        inHonorOf: { en: 'In honor of a bat mitzvah.' },
      }),
    ])
    const again = await publish(api, bulletin('x', line), kept)
    expect([again.added, again.updated, again.skipped]).toEqual([[], [], []])
    // A dedication that is dropped, and an announcement sponsor whose wording changes.
    const next = { ...bulletin('x', 'Sponsored by the Alephs.') }
    next.announcementSponsors = ['The Beises upon a lovely new home.']
    expect((await publish(api, next, kept)).updated).toHaveLength(2)
    expect(sponsors()[0].inHonorOf).toEqual({ en: 'Upon a lovely new home.' })
    expect(sponsors()[1].inHonorOf).toBeUndefined()
  })

  it('puts up two sponsors of one kiddush, also over a line that went up whole', async () => {
    const { api, now } = fake()
    const kept = memory()
    const two = bulletin('x', 'Sponsored by the Alephs in memory of Beis, and by the Gimmels.')
    await publish(api, bulletin('x', 'Sponsored in honor of everyone.'), kept)
    const out = await publish(api, two, kept)
    expect([out.added.length, out.updated.length, out.skipped]).toEqual([1, 1, []])
    const kiddush = () => now().notices.filter((n) => n.eventId === 'kiddush')
    expect(kiddush().map((n) => [n.sponsoredBy?.en, n.inHonorOf?.en])).toEqual([
      ['the Alephs', 'In memory of Beis'],
      ['the Gimmels', undefined],
    ])
    const again = await publish(api, two, kept)
    expect([again.added, again.updated, again.skipped]).toEqual([[], [], []])
    const one = await publish(api, bulletin('x', 'Sponsored by the Gimmels.'), kept)
    expect([one.added, one.updated]).toEqual([[], []])
    expect(one.skipped.join()).toContain('no longer in the bulletin')
    expect(kiddush()).toHaveLength(2)
  })

  it('says in the email which sponsor lines it could not part', async () => {
    const b = bulletin('x', 'Thanks to everyone who helped.')
    const { body } = report(b, await publish(fake().api, b, memory()))
    expect(body).toContain('could not be told apart (1)\n  - Main Kiddush: Thanks to everyone')
  })

  it('leaves a sponsor whose name was corrected by hand alone', async () => {
    const { api, now } = fake()
    const kept = memory()
    await publish(api, bulletin('x'), kept)
    now().notices.find((n) => n.eventId === 'kiddush')!.sponsoredBy = { en: 'the Daleds' }
    const out = await publish(api, bulletin('x', 'Sponsored by the Gimmels.'), kept)
    expect(out.updated).toEqual([])
    expect(out.skipped.join()).toContain('the Daleds')
  })

  it('parts a line an earlier version put up whole', async () => {
    const { api, now } = fake()
    const kept = memory()
    await publish(api, bulletin('x'), kept)
    const old = now().notices.find((n) => n.sponsors === 'notices')!
    delete old.sponsoredBy
    delete old.inHonorOf
    old.text = { en: 'The Beises upon a new home.' }
    kept.written[old.id] = old.text.en
    expect((await publish(api, bulletin('x'), kept)).updated).toHaveLength(1)
    expect(now().notices.find((n) => n.id === old.id)!.sponsoredBy).toEqual({ en: 'The Beises' })
  })

  it('leaves a notice edited by hand alone, and says so', async () => {
    const { api, now } = fake()
    const kept = memory()
    await publish(api, bulletin('Meets Sunday.'), kept)
    const notice = now().notices.find((n) => 'title' in n && n.title?.en === 'Book Club')!
    ;(notice as { text: { en: string } }).text = { en: 'Cancelled!' }
    const out = await publish(api, bulletin('Meets Monday instead.'), kept)
    expect(out.updated).toEqual([])
    expect(out.skipped.join()).toContain('Cancelled!')
    expect(report(bulletin('x'), out).subject).toContain('1 not added')
  })

  it('names a long link by its site and keeps the link on the notice', async () => {
    const { api, now } = fake()
    const url = 'https://chat.whatsapp.com/abcdefghijklmnopqrstuvwxyz0123456789'
    const out = await publish(api, bulletin(`Join at ${url}.`), memory())
    expect(out.skipped).toEqual([])
    expect(JSON.stringify(now().notices)).toContain('Join at chat.whatsapp.com.')
    expect(JSON.stringify(now().notices)).toContain(url)
  })

  it('stops, to try again later, when every write would fail', async () => {
    const { api } = fake()
    api.write = async () => {
      throw new Error('Beitecha: A valid API key is required')
    }
    await expect(publish(api, bulletin('x'), memory())).rejects.toThrow('API key')
  })

  it('cancels what the bulletin says won’t happen, once', async () => {
    const { api, now } = fake()
    const off = {
      ...bulletin('x'),
      cancelled: [{ dates: [shabbos], label: 'Pre-Mincha Shiur', note: 'no shiur this week' }],
    }
    const out = await publish(api, off, memory())
    expect(out.added).toContain(`Cancelled: Pre-Mincha Shiur on ${shabbos} (“no shiur this week”)`)
    expect(now().exceptions).toEqual([
      expect.objectContaining({ eventId: 'shiur', date: shabbos, type: 'cancel' }),
    ])
    const again = await publish(api, off, memory())
    expect(again.already.join()).toContain('Cancelled: Pre-Mincha Shiur')
    expect(now().exceptions).toHaveLength(1)
  })

  it('asks a person when nothing that day goes by that name', async () => {
    const off = {
      ...bulletin('x'),
      cancelled: [{ dates: [shabbos], label: 'Daf Yomi', note: 'cancelled' }],
    }
    const out = await publish(fake().api, off, memory())
    expect(out.skipped.join()).toContain('Beitecha has nothing by that name')
  })

  it('ignores a week that is over', async () => {
    const old = { ...bulletin('x'), from: '2020-01-04', to: '2020-01-10', shabbos: '2020-01-04' }
    const out = await publish(fake().api, old, memory())
    expect(out.added).toEqual([])
    expect(out.skipped[0]).toContain('ended')
  })
})

describe('the email', () => {
  it('takes only the announcements PDF', async () => {
    const part = (name: string, body: string) =>
      `--b\r\nContent-Type: application/pdf\r\nContent-Disposition: attachment; filename="${name}"\r\n\r\n${body}\r\n`
    const raw =
      'Subject: [yistl] announcements\r\nContent-Type: multipart/mixed; boundary=b\r\n\r\n' +
      part('Chanukah flyer.pdf', 'flyer') +
      part('Announcements 12-5-2026-V1 .pdf', 'bulletin') +
      '--b--\r\n'
    const { subject, pdfs } = await bulletinsIn(raw)
    expect(subject).toContain('announcements')
    expect(pdfs.map((p) => new TextDecoder().decode(p).trim())).toEqual(['bulletin'])
  })
})
