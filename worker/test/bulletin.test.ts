import { env } from 'cloudflare:workers'
import { beforeEach, describe, expect, it } from 'vitest'

import { addDays, todayIn } from '@beitecha/engine'
import type { Bulletin } from '@beitecha/importer'

import { CONNECTION, mail, publishBulletin, report } from '../bulletin'
import type { Env } from '../env'
import worker from '../index'

const e = env as unknown as Env
const TZ = 'America/Chicago'
let n = 0

async function call(path: string, token: string, body?: unknown, method = body ? 'POST' : 'GET') {
  const res = await worker.fetch(
    new Request(`https://beitecha.test${path}`, {
      method,
      headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined,
    }),
    e,
  )
  if (res.status >= 300) throw new Error(`${method} ${path}: ${res.status} ${await res.text()}`)
  return (await res.json()) as any
}

const today = todayIn(TZ)
const shabbos = addDays(today, (6 - new Date(`${today}T00:00:00Z`).getUTCDay() + 7) % 7)

const bulletin = (news: string, sponsor = 'Sponsored by the Alephs.'): Bulletin => ({
  from: shabbos,
  to: addDays(shabbos, 6),
  shabbos,
  announcementSponsors: ['The Beises upon a new home.'],
  sponsorships: [{ label: 'Main Kiddush', text: sponsor }],
  times: [],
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

let slug = ''
let owner = ''
beforeEach(async () => {
  slug = `bulletin-${++n}`
  owner = `owner-${n}`
  await call('/api/shuls', owner, {
    slug,
    profile: { name: { en: 'A Shul' }, city: 'St. Louis' },
    location: { latitude: 38.66, longitude: -90.33, timeZone: TZ, israel: false },
  })
  const record = await call(`/api/shuls/${slug}/admin`, owner)
  record.schedule.events = [
    {
      id: 'kiddush',
      name: { en: 'Kiddush' },
      kind: 'other',
      rules: [{ when: { tag: 'shabbos' }, time: { clock: '11:00' } }],
    },
  ]
  await call(
    `/api/shuls/${slug}`,
    owner,
    { schedule: record.schedule, baseRevision: record.revision },
    'PUT',
  )
  await call(`/api/shuls/${slug}/api`, owner, { enabled: true }, 'PUT')
  await call(`/api/shuls/${slug}/connections`, owner, {
    purpose: 'script',
    label: CONNECTION,
    scopes: ['sponsors', 'notices'],
    mode: 'publish',
    expiresInDays: 365,
  })
})

const schedule = async () => (await call(`/api/shuls/${slug}/admin`, owner)).schedule

describe('the bulletin by email', () => {
  it('puts up sponsorships and every announcement, and nothing else', async () => {
    const out = await publishBulletin(e, slug, bulletin('Meets Sunday.'))
    expect(out.skipped).toEqual([])
    expect(out.added).toHaveLength(15)
    const s = await schedule()
    expect(s.notices).toHaveLength(15)
    expect(s.yahrzeits ?? []).toEqual([])
    expect(s.cholim ?? []).toEqual([])
  })

  it('does nothing the second time, and updates its own when the wording changes', async () => {
    await publishBulletin(e, slug, bulletin('Meets Sunday.'))
    const again = await publishBulletin(e, slug, bulletin('Meets Sunday.'))
    expect([again.added, again.updated, again.skipped]).toEqual([[], [], []])
    const changed = await publishBulletin(
      e,
      slug,
      bulletin('Meets Monday instead.', 'Sponsored by the Gimmels.'),
    )
    expect(changed.updated).toHaveLength(2)
    expect(changed.added).toEqual([])
    const s = await schedule()
    expect(s.notices).toHaveLength(15)
    expect(JSON.stringify(s.notices)).toContain('Meets Monday instead.')
    expect(JSON.stringify(s.notices)).toContain('Gimmels')
  })

  it('leaves a notice edited by hand alone, and says so', async () => {
    await publishBulletin(e, slug, bulletin('Meets Sunday.'))
    const record = await call(`/api/shuls/${slug}/admin`, owner)
    record.schedule.notices.find((x: any) => x.title?.en === 'Book Club').text.en = 'Cancelled!'
    await call(
      `/api/shuls/${slug}`,
      owner,
      { schedule: record.schedule, baseRevision: record.revision },
      'PUT',
    )
    const out = await publishBulletin(e, slug, bulletin('Meets Monday instead.'))
    expect(out.updated).toEqual([])
    expect(out.skipped.join()).toContain('Cancelled!')
    expect(report(bulletin('x'), out).subject).toContain('1 not added')
  })

  it('names a long link by its site and keeps the link on the notice', async () => {
    const url = 'https://chat.whatsapp.com/abcdefghijklmnopqrstuvwxyz0123456789'
    const out = await publishBulletin(e, slug, bulletin(`Join at ${url}.`))
    expect(out.skipped).toEqual([])
    const notice = (await schedule()).notices.find((x: any) => x.title?.en === 'Book Club')
    expect(notice.text.en).toBe('Join at chat.whatsapp.com.')
    expect(notice.link).toBe(url)
  })

  it('ignores a week that is over', async () => {
    const old = { ...bulletin('x'), from: '2020-01-04', to: '2020-01-10', shabbos: '2020-01-04' }
    const out = await publishBulletin(e, slug, old)
    expect(out.added).toEqual([])
    expect(out.skipped[0]).toContain('ended')
  })

  it('writes a mail with a Hebrew-safe subject and body', () => {
    const raw = mail('a@example.com', 'b@example.com', 'שבת', 'שלום')
    expect(raw).toContain('Subject: =?UTF-8?B?')
    expect(raw).not.toContain('שלום')
  })
})
